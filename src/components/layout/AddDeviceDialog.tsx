import { useEffect, useState } from "react";
import { useSessionStore } from "../../stores/sessionStore";
import { deviceAdd, deviceUpdate, credentialGetUsername } from "../../services/tauri";
import type { Device, EnvMode } from "../../types";

const KIND_ITEMS: { value: EnvMode; label: string; dot: string }[] = [
  { value: "switch", label: "交换机", dot: "switch-device" },
  { value: "server", label: "服务器", dot: "server-device" },
];

const GROUP_PRESETS = ["数据中心 · 核心", "生产 · 服务器", "测试 · 实验室", "未分组"];

/**
 * 设备对话框：新增（录入地址与账号密码，保存后自动连接）/ 编辑（修改全部字段）双模式。
 * 编辑时密码留空表示保持原密码。
 */
export function AddDeviceDialog({ device, onClose }: { device?: Device; onClose?: () => void }) {
  const closeDefault = () => useSessionStore.getState().setAddDialogOpen(false);
  const close = onClose ?? closeDefault;
  const loadDevices = useSessionStore((s) => s.loadDevices);
  const setActive = useSessionStore((s) => s.setActive);

  const editing = !!device;

  const [form, setForm] = useState({
    kind: device?.kind ?? ("server" as EnvMode),
    name: device?.name ?? "",
    ip: device?.ip ?? "",
    port: device ? String(device.port) : "22",
    username: "",
    password: "",
    group: device?.group ?? "生产 · 服务器",
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  // 编辑模式：回显用户名（密码出于安全不回显，留空即保持原密码）
  useEffect(() => {
    if (!device) return;
    (async () => {
      const username = await credentialGetUsername(device.id).catch(() => "");
      setForm((f) => ({ ...f, username: username || "root" }));
    })();
  }, [device]);

  const setField =
    (key: keyof typeof form) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async () => {
    if (!form.name.trim() || !form.ip.trim() || !form.username) {
      setError("请填写完整信息：名称、IP、用户名");
      return;
    }
    if (!editing && !form.password) {
      setError("请填写登录密码");
      return;
    }
    setSaving(true);
    setError("");
    try {
      if (editing && device) {
        await deviceUpdate({
          id: device.id,
          name: form.name.trim(),
          ip: form.ip.trim(),
          port: Number(form.port) || 22,
          username: form.username,
          password: form.password || undefined,
          kind: form.kind,
          group: form.group.trim() || "未分组",
        });
      } else {
        const created = await deviceAdd({
          name: form.name.trim(),
          ip: form.ip.trim(),
          port: Number(form.port) || 22,
          username: form.username,
          password: form.password,
          kind: form.kind,
          group: form.group.trim() || "未分组",
        });
        setActive(created.id); // 选中即触发终端自动连接
      }
      await loadDevices();
      close();
    } catch (e) {
      setError(String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="modal-overlay"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="modal">
        <div className="modal-head">
          <span>{editing ? `编辑设备 · ${device!.name}` : "添加设备"}</span>
          <button className="modal-close" onClick={close}>×</button>
        </div>
        <div className="modal-body">
          <div className="form-row">
            <label>设备类型</label>
            <div className="env-switch">
              {KIND_ITEMS.map((k) => (
                <button
                  key={k.value}
                  className={form.kind === k.value ? "active" : ""}
                  onClick={() => setForm((f) => ({ ...f, kind: k.value }))}
                >
                  <span className={`dot ${k.dot}`} /> {k.label}
                </button>
              ))}
            </div>
          </div>
          <div className="form-row">
            <label>名称</label>
            <input
              placeholder="例如：prod-app-02"
              value={form.name}
              onChange={setField("name")}
              autoFocus={!editing}
            />
          </div>
          <div className="form-cols">
            <div className="form-row" style={{ flex: 2 }}>
              <label>IP / 主机</label>
              <input
                placeholder="例如：10.0.20.12"
                value={form.ip}
                onChange={setField("ip")}
              />
            </div>
            <div className="form-row">
              <label>端口</label>
              <input
                type="number"
                value={form.port}
                onChange={setField("port")}
              />
            </div>
          </div>
          <div className="form-cols">
            <div className="form-row">
              <label>用户名</label>
              <input
                value={form.username}
                onChange={setField("username")}
                placeholder={editing ? "加载中…" : "root"}
              />
            </div>
            <div className="form-row">
              <label>密码{editing && "（留空保持原密码）"}</label>
              <input
                type="password"
                placeholder={editing ? "不修改请留空" : "登录密码"}
                value={form.password}
                onChange={setField("password")}
              />
            </div>
          </div>
          <div className="form-row">
            <label>分组</label>
            <select value={form.group} onChange={setField("group")}>
              {[...new Set([...GROUP_PRESETS, form.group])].map((g) => (
                <option key={g} value={g}>{g}</option>
              ))}
            </select>
          </div>
          {error && <div className="form-error">{error}</div>}
          <div className="form-hint">
            {editing
              ? "修改名称 / IP / 端口 / 凭证后，重新连接该设备即生效"
              : "保存后将使用该账号密码自动建立 SSH 连接"}
          </div>
        </div>
        <div className="modal-foot">
          <button className="btn" onClick={close}>取消</button>
          <button className="btn primary" onClick={submit} disabled={saving}>
            {saving ? "保存中…" : editing ? "保存修改" : "保存并连接"}
          </button>
        </div>
      </div>
    </div>
  );
}
