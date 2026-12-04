import { useState, type KeyboardEvent } from "react";
import { useAiStore } from "../../stores/aiStore";
import { useSessionStore } from "../../stores/sessionStore";

/** 右侧 AI 副驾：携带当前设备上下文的自然语言交互入口 */
export function AiCopilot() {
  const messages = useAiStore((s) => s.messages);
  const sending = useAiStore((s) => s.sending);
  const send = useAiStore((s) => s.send);
  const activeDevice = useSessionStore((s) =>
    s.devices.find((d) => d.id === s.activeDeviceId)
  );
  const [input, setInput] = useState("");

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

  return (
    <div className="ai">
      <div className="ai-head">
        <div className="ai-avatar">AI</div>
        <div>
          <div className="ai-head-title">ShellBuddy Copilot</div>
          <div className="ai-head-sub">
            上下文：{activeDevice?.name ?? "local"}
          </div>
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
            placeholder="用自然语言描述意图，例如：检查所有 Trunk 口的 native vlan 一致性…"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKey}
          />
          <div className="ai-input-toolbar">
            <span className="chip active">⚡ 读终端上下文</span>
            <span className="chip">📎 引用选中输出</span>
            <button className="send-btn" onClick={doSend} disabled={sending}>↑</button>
          </div>
        </div>
      </div>
    </div>
  );
}
