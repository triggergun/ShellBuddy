import { useMemo, useState } from "react";
import { useSessionStore } from "../../stores/sessionStore";
import { AddDeviceDialog } from "./AddDeviceDialog";

/** 左侧资产库：按分组展示交换机与服务器，点击切换终端会话上下文 */
export function SidePanel() {
  const devices = useSessionStore((s) => s.devices);
  const activeDeviceId = useSessionStore((s) => s.activeDeviceId);
  const setActive = useSessionStore((s) => s.setActive);
  const dialogOpen = useSessionStore((s) => s.addDialogOpen);
  const setAddDialogOpen = useSessionStore((s) => s.setAddDialogOpen);
  const [keyword, setKeyword] = useState("");

  const groups = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    const filtered = devices.filter(
      (d) => !kw || d.name.toLowerCase().includes(kw) || d.ip.includes(kw)
    );
    const map = new Map<string, typeof filtered>();
    for (const d of filtered) {
      if (!map.has(d.group)) map.set(d.group, []);
      map.get(d.group)!.push(d);
    }
    return map;
  }, [devices, keyword]);

  return (
    <div className="side">
      <div className="side-head">
        <span>资产 / 设备</span>
        <button title="添加设备" onClick={() => setAddDialogOpen(true)}>+</button>
      </div>
      <div className="search-box">
        <span>⌕</span>
        <input
          style={{ flex: 1, background: "transparent", border: "none", outline: "none", color: "inherit", fontSize: 12 }}
          placeholder="搜索主机、设备、IP…"
          value={keyword}
          onChange={(e) => setKeyword(e.target.value)}
        />
      </div>
      <div className="tree">
        {groups.size === 0 && <div className="tree-empty">暂无设备，点击右上角 + 添加</div>}
        {[...groups.entries()].map(([group, items]) => (
          <div className="tree-group" key={group}>
            <div className="tree-group-label">▾ {group}</div>
            {items.map((d) => (
              <div
                key={d.id}
                className={`tree-item${d.id === activeDeviceId ? " active" : ""}`}
                onClick={() => setActive(d.id)}
                title={d.hasAuth ? `SSH · ${d.ip}（已配置凭证）` : d.ip}
              >
                <span className="ico">{d.kind === "switch" ? "▣" : "▤"}</span>
                {d.name}
                {d.hasAuth && <span className="auth-flag" title="已配置凭证">🔑</span>}
                <span className={`status${d.status === "warn" ? " warn" : ""}`} />
                <span className="meta">{d.ip}</span>
              </div>
            ))}
          </div>
        ))}
      </div>
      {dialogOpen && <AddDeviceDialog />}
    </div>
  );
}
