import { useState, type KeyboardEvent } from "react";
import { useAiStore } from "../../stores/aiStore";
import { useSessionStore } from "../../stores/sessionStore";
import { AiSettingsDialog } from "./AiSettingsDialog";

/** 右侧 AI 副驾：携带当前设备上下文 + 终端输出的自然语言交互入口 */
export function AiCopilot() {
  const messages = useAiStore((s) => s.messages);
  const sending = useAiStore((s) => s.sending);
  const send = useAiStore((s) => s.send);
  const useContext = useAiStore((s) => s.useContext);
  const toggleContext = useAiStore((s) => s.toggleContext);
  const model = useAiStore((s) => s.model);
  const loadModel = useAiStore((s) => s.loadModel);
  const collapsed = useSessionStore((s) => s.aiCollapsed);
  const setAiCollapsed = useSessionStore((s) => s.setAiCollapsed);
  const activeDevice = useSessionStore((s) =>
    s.devices.find((d) => d.id === s.activeDeviceId)
  );
  const [input, setInput] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);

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

  // 折叠态：窄栏 + 展开按钮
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
            {model ? `模型：${model}` : "未配置"} · 上下文：{activeDevice?.name ?? "local"}
          </div>
        </div>
        <div className="ai-head-actions">
          <button
            className="icon-btn"
            title="AI 服务设置（API Key / 模型）"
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
      <div className="ai-context">
        <span className="pin">◆</span>
        已固定当前设备上下文 · <span>{activeDevice?.name ?? "local"}</span>
      </div>
      <div className="ai-messages">
        {messages.map((m, i) => (
          <div className={`msg ${m.role}`} key={i}>
            <div className="msg-role">{m.role === "user" ? "你" : "ShellBuddy"}</div>
            <div className="msg-body">{m.content}</div>
          </div>
        ))}
        {sending && (
          <div className="msg ai">
            <div className="msg-role">ShellBuddy</div>
            <div className="msg-body">思考中…</div>
          </div>
        )}
      </div>
      <div className="ai-input-area">
        <div className="ai-input-wrap">
          <textarea
            placeholder="描述运维意图，例如：检查所有 Trunk 口的 native vlan 一致性…"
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
              ⚡ 读终端上下文 {useContext ? "开" : "关"}
            </button>
            <span className="chip" title="后续支持引用选中输出">📎 引用选中输出</span>
            <button className="send-btn" onClick={doSend} disabled={sending}>↑</button>
          </div>
        </div>
      </div>
      {settingsOpen && <AiSettingsDialog onClose={() => setSettingsOpen(false)} />}
    </div>
  );
}
