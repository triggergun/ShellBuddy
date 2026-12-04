import { useState } from "react";
import { useLogStore, type LogLevel } from "../../stores/logStore";
import { FilePanel } from "../workspace/FilePanel";

const TABS = ["执行日志", "文件传输", "任务追踪", "AI 验证记录"] as const;

const LEVEL_CLASS: Record<LogLevel, string> = {
  INFO: "info",
  OK: "ok",
  WARN: "warn",
  ERROR: "error",
};

/** 底部面板：执行日志（事件驱动真实数据）/ 任务追踪 / AI 验证记录 */
export function BottomPanel() {
  const [tab, setTab] = useState<(typeof TABS)[number]>("执行日志");
  const entries = useLogStore((s) => s.entries);
  const clear = useLogStore((s) => s.clear);

  return (
    <div className="bottom">
      <div className="bottom-tabs">
        {TABS.map((t) => (
          <button key={t} className={`btab${tab === t ? " active" : ""}`} onClick={() => setTab(t)}>
            {t}
            {t === "执行日志" && entries.length > 0 && (
              <span className="btab-count">{entries.length}</span>
            )}
          </button>
        ))}
        {tab === "执行日志" && entries.length > 0 && (
          <button className="btab-clear" onClick={clear} title="清空日志">清空</button>
        )}
      </div>
      <div className={`bottom-body${tab === "文件传输" ? " no-pad" : ""}`}>
        {tab === "执行日志" && (
          entries.length === 0 ? (
            <div className="bottom-empty">暂无日志 · 连接设备、添加资产或调用 AI 后此处会记录真实事件</div>
          ) : (
            entries.map((e, i) => (
              <div className="log-line" key={i}>
                <span className="log-time">{e.time}</span>
                <span className={`log-level ${LEVEL_CLASS[e.level]}`}>{e.level}</span>
                <span>{e.text}</span>
              </div>
            ))
          )
        )}
        {tab === "文件传输" && <FilePanel />}
        {tab === "任务追踪" && (
          <div className="bottom-empty">暂无任务 · 后续支持批量巡检、变更任务编排</div>
        )}
        {tab === "AI 验证记录" && (
          <div className="bottom-empty">暂无验证记录 · AI 配置验证层（生成 → 校验 → Diff）接入后在此展示</div>
        )}
      </div>
    </div>
  );
}
