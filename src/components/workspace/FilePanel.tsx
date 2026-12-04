import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  sftpHome,
  sftpList,
  sftpMkdir,
  sftpRead,
  sftpRemove,
  sftpUploadChunk,
  type RemoteEntry,
} from "../../services/tauri";
import { useSessionStore } from "../../stores/sessionStore";
import { log } from "../../stores/logStore";

/** 拼接远端路径 */
const joinPath = (dir: string, name: string) =>
  dir.endsWith("/") ? `${dir}${name}` : `${dir}/${name}`;

const parentPath = (p: string) => {
  if (p === "/" || !p) return "/";
  const idx = p.replace(/\/$/, "").lastIndexOf("/");
  return idx <= 0 ? "/" : p.slice(0, idx);
};

const formatSize = (n: number) => {
  if (!n) return "-";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
};

const formatTime = (ts: number | null) => {
  if (!ts) return "-";
  const d = new Date(ts * 1000);
  const p = (v: number) => String(v).padStart(2, "0");
  return `${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

/** 分片大小：256KB，兼顾速度与 IPC 稳定性 */
const CHUNK = 256 * 1024;

/**
 * SFTP 文件面板（FinalShell 风格）：
 * 树形目录（按需展开）/ 点击表头路径跳转 / 分片上传（拖拽或选择）/ 下载 / 新建目录 / 删除二次确认
 */
export function FilePanel() {
  const device = useSessionStore((s) =>
    s.devices.find((d) => d.id === s.activeDeviceId)
  );

  // 目录树：路径 → 子项；展开集合
  const [tree, setTree] = useState<Record<string, RemoteEntry[]>>({});
  const [open, setOpen] = useState<Set<string>>(new Set(["/"]));
  const [rootPath, setRootPath] = useState("/");
  const [pathInput, setPathInput] = useState("/");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [mkdirOpen, setMkdirOpen] = useState(false);
  const [mkdirName, setMkdirName] = useState("");
  const [pendingDelete, setPendingDelete] = useState<RemoteEntry | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  /** 读取某个目录并写入树（不改动展开状态） */
  const loadDir = useCallback(
    async (dir: string) => {
      if (!device) return [] as RemoteEntry[];
      setLoading(true);
      setError("");
      try {
        const list = await sftpList(device.id, dir);
        setTree((t) => ({ ...t, [dir]: list }));
        return list;
      } catch (e) {
        setError(String(e));
        log("ERROR", `SFTP 读取目录失败：${String(e)}`);
        return [] as RemoteEntry[];
      } finally {
        setLoading(false);
      }
    },
    [device]
  );

  /** 打开（或折叠）某个目录 */
  const toggleDir = useCallback(
    async (dir: string) => {
      setOpen((prev) => {
        const next = new Set(prev);
        if (next.has(dir)) {
          next.delete(dir);
        } else {
          next.add(dir);
          if (!tree[dir]) void loadDir(dir);
        }
        return next;
      });
    },
    [tree, loadDir]
  );

  // 切换设备：进入家目录，重置树
  useEffect(() => {
    if (!device) {
      setTree({});
      return;
    }
    if (!device.hasAuth) {
      setTree({});
      setError("该设备未配置登录凭证，无法使用 SFTP");
      return;
    }
    setTree({});
    setOpen(new Set());
    sftpHome(device.id)
      .then(async (home) => {
        setRootPath(home);
        setPathInput(home);
        setOpen(new Set([home]));
        await loadDir(home);
      })
      .catch(async () => {
        setRootPath("/");
        setPathInput("/");
        setOpen(new Set(["/"]));
        await loadDir("/");
      });
  }, [device?.id, device?.hasAuth, loadDir]);

  /** 跳转到指定目录作为新的根 */
  const jumpTo = async (dir: string) => {
    setRootPath(dir);
    setPathInput(dir);
    setOpen((prev) => new Set(prev).add(dir));
    await loadDir(dir);
  };

  /** 刷新整棵树中已加载的目录 */
  const refreshAll = async () => {
    const dirs = Object.keys(tree);
    for (const d of dirs) await loadDir(d);
    await loadDir(rootPath);
  };

  /** 分片上传：先截断建文件，再逐片追加 */
  const uploadFiles = async (files: FileList | null) => {
    if (!files || !device) return;
    for (const file of Array.from(files)) {
      const target = joinPath(rootPath, file.name);
      const total = Math.max(1, Math.ceil(file.size / CHUNK));
      let failed = false;
      try {
        for (let i = 0; i < total; i++) {
          const slice = file.slice(i * CHUNK, Math.min((i + 1) * CHUNK, file.size));
          const buf = new Uint8Array(await slice.arrayBuffer());
          setBusy(`上传 ${file.name} · ${Math.round(((i + 1) / total) * 100)}%（${formatSize(
            Math.min((i + 1) * CHUNK, file.size)
          )} / ${formatSize(file.size)}）`);
          await sftpUploadChunk(device.id, target, Array.from(buf), i === 0);
        }
        log("OK", `上传完成：${target}（${formatSize(file.size)}）`);
      } catch (e) {
        failed = true;
        log("ERROR", `上传失败：${file.name} · ${String(e)}`);
        setError(`上传失败：${String(e)}`);
      }
      if (!failed) setError("");
    }
    setBusy("");
    if (fileRef.current) fileRef.current.value = "";
    refreshAll();
  };

  const download = async (entry: RemoteEntry) => {
    if (!device) return;
    setBusy(`下载 ${entry.name}…`);
    try {
      const bytes = await sftpRead(device.id, entry.path);
      const blob = new Blob([new Uint8Array(bytes)]);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = entry.name;
      a.click();
      URL.revokeObjectURL(url);
      log("OK", `下载完成：${entry.path}（${formatSize(bytes.length)}）`);
    } catch (e) {
      log("ERROR", `下载失败：${entry.name} · ${String(e)}`);
      setError(String(e));
    } finally {
      setBusy("");
    }
  };

  const doMkdir = async () => {
    if (!device || !mkdirName.trim()) return;
    const target = joinPath(rootPath, mkdirName.trim());
    try {
      await sftpMkdir(device.id, target);
      log("OK", `已创建目录：${target}`);
      setMkdirOpen(false);
      setMkdirName("");
      await loadDir(rootPath);
    } catch (e) {
      setError(String(e));
    }
  };

  const doDelete = async () => {
    if (!device || !pendingDelete) return;
    try {
      await sftpRemove(device.id, pendingDelete.path, pendingDelete.isDir);
      log("OK", `已删除：${pendingDelete.path}`);
      setPendingDelete(null);
      await refreshAll();
    } catch (e) {
      setError(String(e));
      setPendingDelete(null);
    }
  };

  if (!device) {
    return <div className="bottom-empty">请先在资产树中选择一台服务器</div>;
  }

  /** 递归渲染树行 */
  const renderRows = (dir: string, depth: number): ReactNode[] => {
    const entries = tree[dir] ?? [];
    return entries.flatMap((e) => {
      const expanded = open.has(e.path);
      const row = (
        <div
          className="file-row"
          key={e.path}
          style={{ paddingLeft: 10 + depth * 14 }}
          onDoubleClick={() => (e.isDir ? toggleDir(e.path) : download(e))}
        >
          <span
            className={`file-caret${e.isDir ? "" : " hidden"}`}
            onClick={(ev) => {
              ev.stopPropagation();
              if (e.isDir) toggleDir(e.path);
            }}
          >
            {expanded ? "▾" : "▸"}
          </span>
          <span className="file-icon">{e.isDir ? "📁" : "📄"}</span>
          <span className={`file-name${e.isDir ? " dir" : ""}`} title={e.path}>
            {e.name}
          </span>
          <span className="file-size">{e.isDir ? "-" : formatSize(e.size)}</span>
          <span className="file-time">{formatTime(e.modified)}</span>
          <span className="file-actions">
            {!e.isDir && <button onClick={() => download(e)}>下载</button>}
            <button className="danger" onClick={() => setPendingDelete(e)}>删除</button>
          </span>
        </div>
      );
      if (e.isDir && expanded) {
        return [row, ...renderRows(e.path, depth + 1)];
      }
      return [row];
    });
  };

  return (
    <div
      className={`file-panel${dragging ? " dragging" : ""}`}
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        uploadFiles(e.dataTransfer.files);
      }}
    >
      <div className="file-toolbar">
        <span className="file-device" title="当前设备">{device.name}</span>
        <button className="file-btn" onClick={() => jumpTo(parentPath(rootPath))} title="上级目录">↑</button>
        <input
          className="file-path"
          value={pathInput}
          onChange={(e) => setPathInput(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && jumpTo(pathInput.trim() || "/")}
          title="输入路径后回车跳转"
        />
        <button className="file-btn" onClick={refreshAll} title="刷新">⟳</button>
        <button className="file-btn" onClick={() => setMkdirOpen((v) => !v)} title="新建目录">＋目录</button>
        <button
          className="file-btn primary"
          onClick={() => fileRef.current?.click()}
          disabled={!!busy}
          title="上传文件到当前根目录（也支持直接拖入）"
        >
          上传文件
        </button>
        <input
          ref={fileRef}
          type="file"
          multiple
          hidden
          onChange={(e) => uploadFiles(e.target.files)}
        />
      </div>

      {mkdirOpen && (
        <div className="file-toolbar">
          <span className="file-hint">新目录名：</span>
          <input
            className="file-path"
            value={mkdirName}
            autoFocus
            placeholder="例如 logs"
            onChange={(e) => setMkdirName(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && doMkdir()}
          />
          <button className="file-btn" onClick={() => setMkdirOpen(false)}>取消</button>
          <button className="file-btn primary" onClick={doMkdir}>创建</button>
        </div>
      )}

      {busy && <div className="file-status">{busy}</div>}
      {error && <div className="file-status error">{error}</div>}

      <div className="file-list">
        {loading && <div className="bottom-empty">加载中…</div>}
        {!loading && (tree[rootPath] ?? []).length === 0 && !error && (
          <div className="bottom-empty">空目录 · 可直接把文件拖到这里上传</div>
        )}
        {renderRows(rootPath, 0)}
      </div>

      {/* 删除确认：危险操作，必须显式二次确认 */}
      {pendingDelete && (
        <div className="modal-overlay" onMouseDown={(e) => e.target === e.currentTarget && setPendingDelete(null)}>
          <div className="modal confirm-modal">
            <div className="modal-head danger">
              <span>⚠ 确认删除{pendingDelete.isDir ? "目录" : "文件"}</span>
              <button className="modal-close" onClick={() => setPendingDelete(null)}>×</button>
            </div>
            <div className="modal-body">
              <div className="confirm-path">{pendingDelete.path}</div>
              <div className="form-hint">
                设备：{device.name}
                <br />
                删除后<strong>不可恢复</strong>；目录仅能删除空目录，含文件的目录请先在终端清理。
              </div>
            </div>
            <div className="modal-foot">
              <button className="btn" onClick={() => setPendingDelete(null)}>取消</button>
              <button className="btn danger" onClick={doDelete}>确认删除</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
