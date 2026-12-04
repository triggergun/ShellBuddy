import { useSessionStore } from "../../stores/sessionStore";

/** 上下文条：展示当前设备关键信息（后续接入指标采集接口） */
export function ContextBar() {
  const activeDevice = useSessionStore((s) =>
    s.devices.find((d) => d.id === s.activeDeviceId)
  );

  return (
    <div className="ctx-bar">
      <div className="ctx-item">
        <span>{activeDevice?.kind === "server" ? "主机" : "设备"}</span>
        <strong>{activeDevice?.name ?? "local"}</strong>
      </div>
      <div className="ctx-sep" />
      <div className="ctx-item">
        <span>IP</span>
        <strong>{activeDevice?.ip ?? "127.0.0.1"}</strong>
      </div>
      <div className="ctx-sep" />
      <div className="ctx-item">
        <span>类型</span>
        <strong>{activeDevice?.kind === "server" ? "服务器" : "交换机"}</strong>
      </div>
      <div className="ctx-sep" />
      <div className="ctx-item">
        <span>状态</span>
        <strong style={{ color: activeDevice?.status === "warn" ? "var(--amber)" : "var(--green)" }}>
          {activeDevice?.status === "warn" ? "warn" : "ok"}
        </strong>
      </div>
    </div>
  );
}
