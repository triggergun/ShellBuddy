import { useEffect, useState } from "react";
import { settingGet, settingSet } from "../../services/tauri";
import { useAiStore } from "../../stores/aiStore";

/** AI 服务设置对话框：DeepSeek（默认）或任意 OpenAI 兼容服务 */
export function AiSettingsDialog({ onClose }: { onClose: () => void }) {
  const setModel = useAiStore((s) => s.setModel);
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [model, setModelField] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    (async () => {
      const [u, k, m] = await Promise.all([
        settingGet("ai_base_url"),
        settingGet("ai_api_key"),
        settingGet("ai_model"),
      ]);
      setBaseUrl(u ?? "https://api.deepseek.com");
      setApiKey(k ?? "");
      setModelField(m ?? "deepseek-chat");
    })();
  }, []);

  const save = async () => {
    if (!apiKey.trim()) {
      setError("API Key 不能为空");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await settingSet("ai_base_url", baseUrl.trim() || "https://api.deepseek.com");
      await settingSet("ai_api_key", apiKey.trim());
      await settingSet("ai_model", model.trim() || "deepseek-chat");
      setModel(model.trim() || "deepseek-chat");
      onClose();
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
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal">
        <div className="modal-head">
          <span>AI 服务设置</span>
          <button className="modal-close" onClick={onClose}>×</button>
        </div>
        <div className="modal-body">
          <div className="form-row">
            <label>API Key</label>
            <input
              type="password"
              placeholder="DeepSeek API Key（sk-…）"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              autoFocus
            />
          </div>
          <div className="form-row">
            <label>Base URL（OpenAI 兼容）</label>
            <input
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              placeholder="https://api.deepseek.com"
            />
          </div>
          <div className="form-row">
            <label>模型</label>
            <input
              value={model}
              onChange={(e) => setModelField(e.target.value)}
              placeholder="deepseek-chat"
            />
          </div>
          <div className="form-hint">
            默认接入 DeepSeek（deepseek-chat）。修改 Base URL 与模型即可接入任意
            OpenAI 兼容服务：Kimi、通义千问、OpenAI、本地 Ollama 等，无需改代码。
          </div>
          {error && <div className="form-error">{error}</div>}
        </div>
        <div className="modal-foot">
          <button className="btn" onClick={onClose}>取消</button>
          <button className="btn primary" onClick={save} disabled={saving}>
            {saving ? "保存中…" : "保存"}
          </button>
        </div>
      </div>
    </div>
  );
}
