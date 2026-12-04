import { useSessionStore } from "../../stores/sessionStore";
import { ContextBar } from "./ContextBar";
import { TerminalView } from "./TerminalView";
import { DiffBar } from "./DiffBar";

/** 中间工作区：标签页 + 上下文条 + 终端 + Diff 预览条 */
export function Workspace() {
  const activeDevice = useSessionStore((s) =>
    s.devices.find((d) => d.id === s.activeDeviceId)
  );

  return (
    <div className="workspace">
      <div className="tabs">
        <div className="tab active">
          {activeDevice ? `${activeDevice.name} · ${activeDevice.kind === "switch" ? "Console" : "SSH"}` : "本地 Shell"}
          <span style={{ color: "var(--text-faint)" }}>×</span>
        </div>
        <button className="tab-add" title="新建会话">+</button>
      </div>
      <ContextBar />
      <div className="stage">
        <TerminalView />
        <DiffBar />
      </div>
    </div>
  );
}
