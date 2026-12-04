import { useCallback, useEffect, useRef, useState } from "react";
import {
  sftpHome,
  sftpList,
  sftpMkdir,
  sftpRead,
  sftpRemove,
  sftpWrite,
  type RemoteEntry,
} from "../../services/tauri";
import { useSessionStore } from "../../stores/sessionStore";
import { log } from "../../stores/logStore";

/** 拼接远端路径 */
const joinPath = (dir: string, name: string) =>
  dir.endsWith("/") ? `${dir}${name}` : `${dir}/${name}`;

/** 取上级目录 */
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
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

/** SFTP 文件面板（FinalShell 风格）：浏览远端目录、上传、下载、新建目录、删除 */
export function FilePanel() {
  const device = useSessionStore((s) =>
    s.devices.find((d) => d.id === s.activeDeviceId)
  );
  const [path, setPath] = useState("/");
  const [entries, setEntries] = useState<RemoteEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [mkdirOpen, setMkdirOpen] = useState(false);
  const [mkdirName, setMkdirName] = useState("");
  const [pendingDelete, setPendingDelete] = useState<RemoteEntry | null>(null);
  const [dragging, setDragging] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(
    async (target: string) => {
      if (!device) return;
      setLoading(true);
      setError("");
      try {
        const list = await sftpList(device.id, target);
        setEntries(list);
        setPath(target);
      } catch (e) {
        setError(String(e));
        log("ERROR", `SFTP 读取目录失败：${String(e)}`);
      } finally {
        setLoading(false);
      }
    },
    [device]
  );

  // 切换设备时回到根目录
  useEffect(() => {
    if (!device) {
      setEntries([]);
      return;
    }
    if (!device.hasAuth) {
      setEntries([]);
      setError("该设备未配置登录凭证，无法使用 SFTP");
      return;
    }
    // 连接后先进入登录用户家目录（FinalShell 行为），失败回退根目录
    sftpHome(device.id)
      .then((home) => load(home))
      .catch(() => load("/"));
  }, [device?.id, device?.hasAuth, load]);

  const uploadFiles = async (files: FileList | null) => {
    if (!files || !device) return;
    for (const file of Array.from(files)) {
      setBusy(`上传 ${file.name}…`);
      try {
        const buf = new Uint8Array(await file.arrayBuffer());
        const target = joinPath(path, file.name);
        await sftpWrite(device.id, target, Array.from(buf));
        log("OK", `上传完成：${target}（${formatSize(buf.length)}）`);
      } catch (e) {
        log("ERROR", `上传失败：${file.name} · ${String(e)}`);
        setError(String(e));
      }
    }
    setBusy("");
    if (fileRef.current) fileRef.current.value = "";
    load(path);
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
    try {
      await sftpMkdir(device.id, joinPath(path, mkdirName.trim()));
      log("OK", `已创建目录：${joinPath(path, mkdirName.trim())}`);
      setMkdirOpen(false);
      setMkdirName("");
      load(path);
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
      load(path);
    } catch (e) {
      setError(String(e));
    }
  };

  if (!device) {
    return <div className="bottom-empty">请先在资产树中选择一台服务器</div>;
  }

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
        <button className="file-btn" title="上级目录" onClick={() => load(parentPath(path))}>↑</button>
        <input
          className="file-path"
          value={path}
          onChange={(e) => setPath(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && load(path)}
        />
        <button className="file-btn" onClick={() => load(path)} title="刷新">⟳</button>
        <button className="file-btn" onClick={() => setMkdirOpen((v) => !v)} title="新建目录">＋目录</button>
        <button
          className="file-btn primary"
          onClick={() => fileRef.current?.click()}
          title="上传文件到此目录"
          disabled={!!busy}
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

      {pendingDelete && (
        <div className="file-toolbar danger">
          <span className="file-hint">确认删除 {pendingDelete.isDir ? "目录" : "文件"} {pendingDelete.path} ？</span>
          <button className="file-btn" onClick={() => setPendingDelete(null)}>取消</button>
          <button className="file-btn danger" onClick={doDelete}>删除</button>
        </div>
      )}

      {busy && <div className="file-status">{busy}</div>}
      {error && <div className="file-status error">{error}</div>}

      <div className="file-list">
        {loading && <div className="bottom-empty">加载中…</div>}
        {!loading && entries.length === 0 && !error && (
          <div className="bottom-empty">空目录 · 可直接把文件拖到这里上传</div>
        )}
        {entries.map((e) => (
          <div className="file-row" key={e.path}>
            <span className="file-icon">{e.isDir ? "📁" : "📄"}</span>
            <span
              className={`file-name${e.isDir ? " dir" : ""}`}
              onDoubleClick={() => (e.isDir ? load(e.path) : download(e))}
              title={e.isDir ? "双击进入目录" : "双击下载"}
            >
              {e.name}
            </span>
            <span className="file-size">{e.isDir ? "-" : formatSize(e.size)}</span>
            <span className="file-time">{formatTime(e.modified)}</span>
            <span className="file-actions">
              {!e.isDir && (
                <button onClick={() => download(e)} title="下载到本地">下载</button>
              )}
              <button className="danger" onClick={() => setPendingDelete(e)} title="删除">删除</button>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
