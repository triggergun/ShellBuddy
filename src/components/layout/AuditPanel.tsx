import { useCallback, useEffect, useState } from "react";
import { auditExport, auditList, type AuditRecord } from "../../services/tauri";
import { log } from "../../stores/logStore";

const KIND_LABEL: Record<string, string> = {
  ssh: "命令",
  upload: "上传",
  delete: "删除",
  mkdir: "目录",
  device: "设备",
};

const pad = (v: number) => String(v).padStart(2, "0");
const formatTs = (ts: number) => {
  const d = new Date(ts * 1000);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}:${pad(d.getSeconds())}`;
};

/**
 * 变更记录面板：所有 AI 命令、文件上传/删除都会写入哈希链。
 * hash = sha256(上一条 hash + 设备 + 类型 + 内容 + 时间)，任何记录被改动后续 hash 全部失配。
 * 可导出 JSONL 提交到 git，逐行 diff / 追溯 / 回滚。
 */
export function AuditPanel() {
  const [records, setRecords] = useState<AuditRecord[]>([]);
  const [expanded, setExpanded] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setRecords(await auditList(200));
    } catch (e) {
      log("ERROR", `读取变更记录失败：${String(e)}`);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const exportJsonl = async () => {
    try {
      const text = await auditExport();
      const blob = new Blob([text], { type: "application/x-ndjson" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "shellbuddy-audit.jsonl";
      a.click();
      URL.revokeObjectURL(url);
      log("OK", `已导出 ${records.length} 条变更记录`);
    } catch (e) {
      log("ERROR", `导出失败：${String(e)}`);
    }
  };

  return (
    <div className="audit-panel">
      <div className="audit-toolbar">
        <span className="audit-hint">
          哈希链审计 · 共 {records.length} 条 · 导出后可提交到 git 做版本对比
        </span>
        <button className="file-btn" onClick={load} disabled={loading}>
          {loading ? "刷新中…" : "刷新"}
        </button>
        <button className="file-btn primary" onClick={exportJsonl}>导出 JSONL</button>
      </div>
      {records.length === 0 && !loading && (
        <div className="bottom-empty">
          暂无记录 · AI 执行命令、上传或删除文件后会自动写入（不可篡改）
        </div>
      )}
      {records.map((r) => (
        <div className="audit-row" key={r.id} onClick={() => setExpanded(expanded === r.id ? null : r.id)}>
          <div className="audit-line">
            <span className="audit-time">{formatTs(r.ts)}</span>
            <span className={`audit-kind ${r.kind}`}>{KIND_LABEL[r.kind] ?? r.kind}</span>
            <span className="audit-device">{r.device}</span>
            <span className="audit-preview">
              {r.content.split("\n")[0].slice(0, 120)}
            </span>
            <span className="audit-hash" title={`hash: ${r.hash}\nprev: ${r.prevHash}`}>
              {r.hash.slice(0, 8)}
            </span>
          </div>
          {expanded === r.id && <pre className="audit-content">{r.content}</pre>}
        </div>
      ))}
    </div>
  );
}
