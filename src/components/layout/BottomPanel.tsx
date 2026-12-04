import { useState } from "react";
import { useAiStore } from "../../stores/aiStore";

const TABS = ["执行日志", "任务追踪", "AI 验证记录"] as const;

/** 底部面板：执行日志 / 任务追踪 / AI 验证记录（框架阶段日志为占位数据） */
export function BottomPanel() {
  const [tab, setTab] = useState<(typeof TABS)[number]>("执行日志");
  const messageCount = useAiStore((s) => s.messages.length);

  return (
    <div className="bottom">
      <div className="bottom-tabs">
        {TABS.map((t) => (
          <button key={t} className={`btab${tab === t ? " active" : ""}`} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </div>
      <div className="bottom-body">
        <div className="log-line"><span className="log-time">--:--:--</span><span className="log-level info">INFO</span><span>ShellBuddy 框架已就绪 · 本地 PTY 会话可用 · SSH / AI Agent Loop 待实现</span></div>
        <div className="log-line"><span className="log-time">--:--:--</span><span className="log-level ok">OK</span><span>资产库已加载（SQLite） · AI 对话消息数：{messageCount}</span></div>
        <div className="log-line"><span className="log-time">--:--:--</span><span className="log-level warn">WAIT</span><span>执行边界策略：确认后执行 · 所有变更类操作需人工确认</span></div>
      </div>
    </div>
  );
}
