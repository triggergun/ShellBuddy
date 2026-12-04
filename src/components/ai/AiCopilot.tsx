import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { initToolListener, useAiStore } from "../../stores/aiStore";
import { useSessionStore } from "../../stores/sessionStore";
import { AiSettingsDialog } from "./AiSettingsDialog";
import { Markdown } from "./Markdown";

/** AI 工具执行卡片：实时展示 AI 执行的命令与输出 */
function ToolCard({ m }: { m: { name?: string; command?: string; ok?: boolean; output?: string; running?: boolean } }) {
  return (
    <div className="tool-card">
      <div className="tool-head">
        <span className="tool-icon">🔧</span>
        <span className="tool-name">{m.name}</span>
        <span className="tool-cmd">{m.command}</span>
        {m.running ? (
          <span className="tool-status running">执行中…</span>
        ) : (
          <span className={`tool-status ${m.ok ? "ok" : "fail"}`}>{m.ok ? "✓" : "✗ 失败"}</span>
        )}
      </div>
      {m.output && <pre className="tool-out">{m.output}</pre>}
    </div>
  );
}

/** 命令确认卡片：展示命令解析、预期效果，由用户决定是否执行 */
function ConfirmCard({
  m,
  onReply,
}: {
  m: { id?: string; command?: string; device?: string; explanation?: string; pending?: boolean; approved?: boolean };
  onReply: (id: string, approved: boolean) => void;
}) {
  return (
    <div className={`confirm-card${m.pending ? " pending" : ""}`}>
      <div className="confirm-head">
        <span className="confirm-badge">待确认执行</span>
        <span className="confirm-device">{m.device}</span>
        {!m.pending && (
          <span className={`confirm-result ${m.approved ? "ok" : "cancel"}`}>
            {m.approved ? "已批准" : "已取消"}
          </span>
        )}
      </div>
      <pre className="confirm-cmd">{m.command}</pre>
      {m.explanation && <div className="confirm-explain">{m.explanation}</div>}
      {m.pending && (
        <div className="confirm-actions">
          <button className="btn" onClick={() => onReply(m.id!, false)}>取消</button>
          <button className="btn primary" onClick={() => onReply(m.id!, true)}>在终端执行</button>
        </div>
      )}
    </div>
  );
}

const QUICK_PROMPTS = [
  "列出所有设备",
  "添加设备 root/密码@10.0.0.5:22",
  "查看当前设备的磁盘占用",
];

/** 右侧 AI 副驾：Agent Loop（工具调用）+ Markdown 消息渲染 + 快捷指令 */
export function AiCopilot() {
  const messages = useAiStore((s) => s.messages);
  const sending = useAiStore((s) => s.sending);
  const send = useAiStore((s) => s.send);
  const useContext = useAiStore((s) => s.useContext);
  const toggleContext = useAiStore((s) => s.toggleContext);
  const model = useAiStore((s) => s.model);
  const loadModel = useAiStore((s) => s.loadModel);
  const replyConfirm = useAiStore((s) => s.replyConfirm);
  const clear = useAiStore((s) => s.clear);
  const collapsed = useSessionStore((s) => s.aiCollapsed);
  const setAiCollapsed = useSessionStore((s) => s.setAiCollapsed);
  const activeDevice = useSessionStore((s) =>
    s.devices.find((d) => d.id === s.activeDeviceId)
  );
  const [input, setInput] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);

  // 注册工具活动事件监听（一次）
  useEffect(() => {
    initToolListener();
  }, []);

  // 新消息自动滚动到底部
  useEffect(() => {
    bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, sending]);

  const doSend = () => {
    const prompt = input;
    setInput("");
    send(prompt);
  };

  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      doSend();
    }
  };

  if (collapsed) {
    return (
      <div className="ai collapsed">
        <div className="ai-collapsed-bar">
          <div className="ai-avatar" onClick={() => setAiCollapsed(false)}>AI</div>
          <button className="ai-expand" onClick={() => setAiCollapsed(false)}>
            AI 副驾
          </button>
          <button
            className="ai-collapse-toggle"
            title="展开面板"
            onClick={() => setAiCollapsed(false)}
          >
            ⟩
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="ai">
      <div className="ai-head">
        <div className="ai-avatar">AI</div>
        <div>
          <div className="ai-head-title">ShellBuddy Copilot</div>
          <div className="ai-head-sub">
            <span
              className={`ai-model-chip${model ? "" : " unconfigured"}`}
              title={model ? "当前模型" : "点击配置 API Key"}
              onClick={() => {
                loadModel();
                setSettingsOpen(true);
              }}
            >
              {model ? model : "未配置 AI Key"}
            </span>
            <span className="ai-device-chip" title="AI 命令默认在此设备执行">
              设备：{activeDevice?.name ?? "未选择"}
            </span>
          </div>
        </div>
        <div className="ai-head-actions">
          <button className="icon-btn" title="清空对话" onClick={clear}>🗑</button>
          <button
            className="icon-btn"
            title="AI 服务设置（API Key / 模型 / 执行确认）"
            onClick={() => {
              loadModel();
              setSettingsOpen(true);
            }}
          >
            ⚙
          </button>
          <button
            className="icon-btn"
            title="折叠面板"
            onClick={() => setAiCollapsed(true)}
          >
            ⟨
          </button>
        </div>
      </div>

      <div className="ai-messages" ref={bodyRef}>
        {messages.map((m, i) =>
          m.role === "tool" ? (
            <div className="msg tool" key={i}>
              <ToolCard m={m} />
            </div>
          ) : m.role === "confirm" ? (
            <div className="msg confirm" key={i}>
              <ConfirmCard m={m} onReply={replyConfirm} />
            </div>
          ) : (
            <div className={`msg ${m.role}`} key={i}>
              <div className="msg-role">
                {m.role === "user" ? "你" : "ShellBuddy"}
              </div>
              <div className="msg-body">
                {m.role === "ai" ? <Markdown content={m.content} /> : m.content}
              </div>
            </div>
          )
        )}
        {sending && (
          <div className="msg ai">
            <div className="msg-role">ShellBuddy</div>
            <div className="msg-body">
              <div className="thinking">
                <span /><span /><span />
              </div>
            </div>
          </div>
        )}
      </div>

      <div className="ai-input-area">
        <div className="ai-quick">
          {QUICK_PROMPTS.map((q) => (
            <button key={q} className="chip" onClick={() => send(q)} disabled={sending}>
              {q}
            </button>
          ))}
        </div>
        <div className="ai-input-wrap">
          <textarea
            placeholder="描述运维意图，或直接给账号密码让我添加设备…"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKey}
          />
          <div className="ai-input-toolbar">
            <button
              className={`chip${useContext ? " active" : ""}`}
              title="开启后 AI 会读取当前终端的最近输出作为上下文"
              onClick={toggleContext}
            >
              ⚡ 终端上下文 {useContext ? "开" : "关"}
            </button>
            <button className="send-btn" onClick={doSend} disabled={sending}>↑</button>
          </div>
        </div>
      </div>
      {settingsOpen && <AiSettingsDialog onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}
