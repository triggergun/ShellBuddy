import { useEffect, useState } from "react";
import { aiTest, settingGet, settingSet } from "../../services/tauri";
import { useAiStore } from "../../stores/aiStore";

/** 服务商预设：选厂商自动填充 Base URL 与模型，无需手动输入链接格式 */
const PROVIDER_PRESETS: {
  name: string;
  baseUrl: string;
  model: string;
  keyHint: string;
}[] = [
  { name: "DeepSeek（默认）", baseUrl: "https://api.deepseek.com", model: "deepseek-chat", keyHint: "platform.deepseek.com 申请（sk-…）" },
  { name: "Kimi · 月之暗面", baseUrl: "https://api.moonshot.cn/v1", model: "moonshot-v1-8k", keyHint: "platform.moonshot.cn 申请" },
  { name: "通义千问 · 阿里云", baseUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1", model: "qwen-max", keyHint: "阿里云百炼控制台申请" },
  { name: "OpenAI", baseUrl: "https://api.openai.com/v1", model: "gpt-4o-mini", keyHint: "platform.openai.com 申请" },
  { name: "本地 Ollama", baseUrl: "http://localhost:11434/v1", model: "qwen2.5:7b", keyHint: "无需 Key，随便填如 ollama" },
];

/** AI 服务设置对话框：预设服务商 + 自定义，兼容任意 OpenAI 兼容服务 */
export function AiSettingsDialog({ onClose }: { onClose: () => void }) {
  const setModel = useAiStore((s) => s.setModel);
  const [presetIndex, setPresetIndex] = useState<number | "custom">(-1);
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [model, setModelField] = useState("");
  const [confirmExec, setConfirmExec] = useState(true);
  const [proxy, setProxy] = useState("");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState("");

  useEffect(() => {
    (async () => {
      const [u, k, m, c, px] = await Promise.all([
        settingGet("ai_base_url"),
        settingGet("ai_api_key"),
        settingGet("ai_model"),
        settingGet("ai_confirm_exec"),
        settingGet("ai_proxy"),
      ]);
      setBaseUrl(u ?? "https://api.deepseek.com");
      setApiKey(k ?? "");
      setModelField(m ?? "deepseek-chat");
      setConfirmExec(c === null ? true : c === "1");
      setProxy(px ?? "");
      // 匹配已保存配置对应的预设
      const idx = PROVIDER_PRESETS.findIndex(
        (p) => p.baseUrl === (u ?? "https://api.deepseek.com")
      );
      setPresetIndex(idx >= 0 ? idx : "custom");
    })();
  }, []);

  const applyPreset = (idx: number | "custom") => {
    setPresetIndex(idx);
    if (idx !== "custom") {
      const p = PROVIDER_PRESETS[idx];
      setBaseUrl(p.baseUrl);
      setModelField(p.model);
    }
  };

  /** 落库当前表单配置 */
  const persist = async () => {
    await settingSet("ai_base_url", baseUrl.trim() || "https://api.deepseek.com");
    await settingSet("ai_api_key", apiKey.trim());
    await settingSet("ai_model", model.trim() || "deepseek-chat");
    await settingSet("ai_confirm_exec", confirmExec ? "1" : "0");
    await settingSet("ai_proxy", proxy.trim());
  };

  const save = async () => {
    if (!apiKey.trim()) {
      setError("API Key 不能为空（本地 Ollama 可随便填如 ollama）");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await persist();
      setModel(model.trim() || "deepseek-chat");
      onClose();
    } catch (e) {
      setError(String(e));
    } finally {
      setSaving(false);
    }
  };

  /** 保存并真实发一条请求验证连通性（网络 / Key / 模型 一次排查） */
  const testConn = async () => {
    if (!apiKey.trim()) {
      setTestResult("请先填写 API Key");
      return;
    }
    setTesting(true);
    setTestResult("");
    try {
      await persist();
      const r = await aiTest();
      setTestResult(`✓ ${r}`);
    } catch (e) {
      setTestResult(String(e));
    } finally {
      setTesting(false);
    }
  };

  const keyPlaceholder =
    presetIndex === "custom" || presetIndex === -1
      ? "sk-…"
      : PROVIDER_PRESETS[presetIndex].keyHint;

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
            <label>服务商</label>
            <select
              value={presetIndex === "custom" ? "custom" : String(presetIndex)}
              onChange={(e) =>
                applyPreset(e.target.value === "custom" ? "custom" : Number(e.target.value))
              }
            >
              {PROVIDER_PRESETS.map((p, i) => (
                <option key={p.name} value={i}>{p.name}</option>
              ))}
              <option value="custom">自定义（任意 OpenAI 兼容服务）</option>
            </select>
          </div>
          <div className="form-row">
            <label>API Key</label>
            <input
              type="password"
              placeholder={keyPlaceholder}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              autoFocus
            />
          </div>
          {presetIndex === "custom" && (
            <div className="form-row">
              <label>Base URL（OpenAI 兼容）</label>
              <input
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="https://your-endpoint/v1"
              />
            </div>
          )}
          <div className="form-row">
            <label>模型</label>
            <input
              value={model}
              onChange={(e) => setModelField(e.target.value)}
              placeholder="deepseek-chat"
            />
          </div>
          <div className="form-row">
            <label>网络代理（可选）</label>
            <input
              value={proxy}
              onChange={(e) => setProxy(e.target.value)}
              placeholder="留空自动识别 · 如 http://127.0.0.1:7890"
            />
          </div>
          <label className="setting-toggle">
            <input
              type="checkbox"
              checked={confirmExec}
              onChange={(e) => setConfirmExec(e.target.checked)}
            />
            <span>
              执行命令前需我确认
              <em>默认开启：AI 会先展示命令解析与预期效果，你批准后才在 SSH 终端执行。关闭后 AI 直接执行（高危命令仍会被拦截）。</em>
            </span>
          </label>
          <div className="form-hint">
            选择服务商后 Base URL 与模型自动填充，只需填 API Key。选「自定义」可接入任意
            OpenAI 兼容服务（中转站、企业网关、本地 Ollama 等）。
            代理留空时按「环境变量 → Windows 系统代理」自动识别（Clash/V2Ray 开系统代理即可）；填 <code>direct</code> 可强制直连。
          </div>
          {testResult && (
            <div className={`test-result${testResult.startsWith("✓") ? " ok" : " fail"}`}>
              {testResult}
            </div>
          )}
          {error && <div className="form-error">{error}</div>}
        </div>
        <div className="modal-foot">
          <button className="btn" onClick={testConn} disabled={testing}>
            {testing ? "测试中…" : "测试连接"}
          </button>
          <button className="btn" onClick={onClose}>取消</button>
          <button className="btn primary" onClick={save} disabled={saving}>
            {saving ? "保存中…" : "保存"}
          </button>
        </div>
      </div>
    </div>
  );
}
