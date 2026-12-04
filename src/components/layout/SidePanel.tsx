import { useMemo, useState } from "react";
import { useSessionStore } from "../../stores/sessionStore";
import { AddDeviceDialog } from "./AddDeviceDialog";
import { ContextMenu, type MenuItem } from "./ContextMenu";
import { deviceDelete } from "../../services/tauri";
import { log } from "../../stores/logStore";
import type { Device } from "../../types";

type GroupModal = { mode: "create" } | { mode: "rename"; old: string } | null;

/** 左侧资产库：分组管理（CRUD）+ 设备删除 + 搜索过滤，全部数据来自 SQLite */
export function SidePanel() {
  const devices = useSessionStore((s) => s.devices);
  const groups = useSessionStore((s) => s.groups);
  const activeDeviceId = useSessionStore((s) => s.activeDeviceId);
  const setActive = useSessionStore((s) => s.setActive);
  const dialogOpen = useSessionStore((s) => s.addDialogOpen);
  const setAddDialogOpen = useSessionStore((s) => s.setAddDialogOpen);
  const sideCollapsed = useSessionStore((s) => s.sideCollapsed);
  const setSideCollapsed = useSessionStore((s) => s.setSideCollapsed);
  const loadDevices = useSessionStore((s) => s.loadDevices);
  const createGroup = useSessionStore((s) => s.createGroup);
  const renameGroup = useSessionStore((s) => s.renameGroup);
  const deleteGroup = useSessionStore((s) => s.deleteGroup);

  const [keyword, setKeyword] = useState("");
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const [confirmDevice, setConfirmDevice] = useState<Device | null>(null);
  const [editingDevice, setEditingDevice] = useState<Device | null>(null);
  const [groupModal, setGroupModal] = useState<GroupModal>(null);
  const [groupName, setGroupName] = useState("");
  const [error, setError] = useState("");

  const groupsWithDevices = useMemo(() => {
    const kw = keyword.trim().toLowerCase();
    const filtered = devices.filter(
      (d) => !kw || d.name.toLowerCase().includes(kw) || d.ip.includes(kw)
    );
    const map = new Map<string, Device[]>();
    for (const g of groups) map.set(g, []);
    for (const d of filtered) {
      if (!map.has(d.group)) map.set(d.group, []);
      map.get(d.group)!.push(d);
    }
    return [...map.entries()];
  }, [devices, groups, keyword]);

  const deviceMenu = (e: React.MouseEvent, d: Device) => {
    e.preventDefault();
    e.stopPropagation();
    setMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        { label: "连接设备", onClick: () => setActive(d.id) },
        { label: "编辑设备…", onClick: () => setEditingDevice(d) },
        { label: "删除设备…", danger: true, onClick: () => setConfirmDevice(d) },
      ],
    });
  };

  const groupMenu = (e: React.MouseEvent, g: string) => {
    e.preventDefault();
    e.stopPropagation();
    setMenu({
      x: e.clientX,
      y: e.clientY,
      items: [
        { label: "重命名分组…", onClick: () => openGroupModal("rename", g) },
        { label: "删除分组（设备移入未分组）", danger: true, onClick: () => doDeleteGroup(g) },
      ],
    });
  };

  const doDeleteDevice = async () => {
    if (!confirmDevice) return;
    const name = confirmDevice.name;
    try {
      await deviceDelete(confirmDevice.id);
      log("OK", `设备 ${name} 已删除（含登录凭证）`);
      await loadDevices();
    } catch (e) {
      log("ERROR", `删除设备失败：${String(e)}`);
      setError(String(e));
    }
    setConfirmDevice(null);
  };

  const doDeleteGroup = async (g: string) => {
    try {
      await deleteGroup(g);
      log("OK", `分组「${g}」已删除，设备移入「未分组」`);
    } catch (e) {
      log("ERROR", `删除分组失败：${String(e)}`);
    }
  };

  const openGroupModal = (mode: "create" | "rename", old?: string) => {
    setGroupName(mode === "rename" ? (old ?? "") : "");
    setError("");
    setGroupModal(mode === "rename" ? { mode, old: old! } : { mode });
  };

  const submitGroup = async () => {
    if (!groupModal) return;
    if (!groupName.trim()) {
      setError("分组名称不能为空");
      return;
    }
    try {
      if (groupModal.mode === "rename") {
        await renameGroup(groupModal.old, groupName);
        log("OK", `分组「${groupModal.old}」已重命名为「${groupName.trim()}」`);
      } else {
        await createGroup(groupName);
        log("OK", `分组「${groupName.trim()}」已创建`);
      }
      setGroupModal(null);
    } catch (e) {
      setError(String(e));
    }
  };

  // 折叠态：窄栏 + 展开按钮（VSCode 式）
  if (sideCollapsed) {
    return (
      <div className="side collapsed">
        <div className="side-collapsed-bar">
          <button className="ai-collapse-toggle" title="展开资产栏" onClick={() => setSideCollapsed(false)}>
            ⟩
          </button>
          <button className="ai-collapse-toggle" title="展开并添加设备" onClick={() => { setSideCollapsed(false); setAddDialogOpen(true); }}>
            ＋
          </button>
          <span className="side-collapsed-label">资 产</span>
        </div>
      </div>
    );
  }

  return (
    <div className="side">
      <div className="side-head">
        <span>资产 / 设备</span>
        <div style={{ display: "flex", gap: 6 }}>
          <button className="side-add" title="收起资产栏" onClick={() => setSideCollapsed(true)}>⟨</button>
          <button className="side-add" title="新建分组" onClick={() => openGroupModal("create")}>📁</button>
          <button className="side-add" title="添加设备" onClick={() => setAddDialogOpen(true)}>+</button>
        </div>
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
        {groupsWithDevices.length === 0 && (
          <div className="tree-empty">
            暂无设备。点击右上角 <b>+</b> 添加服务器/交换机，或 <b>📁</b> 新建分组。
          </div>
        )}
        {groupsWithDevices.map(([group, items]) => (
          <div className="tree-group" key={group}>
            <div
              className="tree-group-label"
              onContextMenu={(e) => groupMenu(e, group)}
              title="右键管理分组"
            >
              ▾ {group}
              {items.length > 0 && <span className="tree-count">{items.length}</span>}
            </div>
            {items.map((d) => (
              <div
                key={d.id}
                className={`tree-item${d.id === activeDeviceId ? " active" : ""}`}
                onClick={() => setActive(d.id)}
                onContextMenu={(e) => deviceMenu(e, d)}
                title={d.hasAuth ? `SSH · ${d.ip}（右键管理）` : `${d.ip}（右键管理）`}
              >
                <span className="ico">{d.kind === "switch" ? "▣" : "▤"}</span>
                {d.name}
                {d.hasAuth && <span className="auth-flag" title="已配置凭证">🔑</span>}
                <span className={`status${d.status === "warn" ? " warn" : ""}`} />
                <span className="meta">{d.ip}</span>
                <button
                  className="del"
                  title="删除设备"
                  onClick={(e) => {
                    e.stopPropagation();
                    setConfirmDevice(d);
                  }}
                >
                  ✕
                </button>
              </div>
            ))}
            {items.length === 0 && <div className="tree-empty-sm">空分组 · 添加设备时选择该分组</div>}
          </div>
        ))}
      </div>

      {menu && (
        <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} />
      )}
      {dialogOpen && <AddDeviceDialog />}
      {editingDevice && (
        <AddDeviceDialog device={editingDevice} onClose={() => setEditingDevice(null)} />
      )}

      {confirmDevice && (
        <div className="modal-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) setConfirmDevice(null); }}>
          <div className="modal">
            <div className="modal-head">
              <span>删除设备</span>
              <button className="modal-close" onClick={() => setConfirmDevice(null)}>×</button>
            </div>
            <div className="modal-body">
              <div className="form-hint" style={{ fontSize: 12.5, color: "var(--text)" }}>
                确认删除设备 <b>{confirmDevice.name}</b>（{confirmDevice.ip}）？
              </div>
              <div className="form-hint">将同时删除该设备的登录凭证，操作不可恢复。</div>
            </div>
            <div className="modal-foot">
              <button className="btn" onClick={() => setConfirmDevice(null)}>取消</button>
              <button className="btn danger" onClick={doDeleteDevice}>确认删除</button>
            </div>
          </div>
        </div>
      )}

      {groupModal && (
        <div className="modal-overlay" onMouseDown={(e) => { if (e.target === e.currentTarget) setGroupModal(null); }}>
          <div className="modal">
            <div className="modal-head">
              <span>{groupModal.mode === "create" ? "新建分组" : "重命名分组"}</span>
              <button className="modal-close" onClick={() => setGroupModal(null)}>×</button>
            </div>
            <div className="modal-body">
              <div className="form-row">
                <label>分组名称</label>
                <input
                  value={groupName}
                  onChange={(e) => setGroupName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && submitGroup()}
                  placeholder="例如：数据中心 · 核心"
                  autoFocus
                />
              </div>
              {error && <div className="form-error">{error}</div>}
            </div>
            <div className="modal-foot">
              <button className="btn" onClick={() => setGroupModal(null)}>取消</button>
              <button className="btn primary" onClick={submitGroup}>
                {groupModal.mode === "create" ? "创建" : "保存"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
