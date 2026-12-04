import { create } from "zustand";
import { aiGenerate, settingGet } from "../services/tauri";
import type { ChatMessage } from "../types";
import { useSessionStore } from "./sessionStore";
import { getRecentOutput } from "./terminalStore";
import { log } from "./logStore";

/** AI 副驾对话状态 */
interface AiState {
  messages: ChatMessage[];
  sending: boolean;
  /** 是否随请求注入当前终端最近输出 */
  useContext: boolean;
  /** 已配置的模型名（用于展示） */
  model: string;
  toggleContext: () => void;
  setModel: (model: string) => void;
  loadModel: () => Promise<void>;
  send: (prompt: string) => Promise<void>;
}

export const useAiStore = create<AiState>((set, get) => ({
  messages: [
    {
      role: "ai",
      content:
        "我是 ShellBuddy Copilot。描述你的运维意图（如「把 Vlan100 网关改成 10.10.100.254」或「看下 nginx 为什么起不来」）。默认接入 DeepSeek；点击右上角 ⚙ 可配置 API Key 或切换 OpenAI 兼容服务。",
    },
  ],
  sending: false,
  useContext: true,
  model: "",

  toggleContext: () => set((s) => ({ useContext: !s.useContext })),

  setModel: (model) => set({ model }),

  loadModel: async () => {
    const model = (await settingGet("ai_model").catch(() => null)) || "deepseek-chat";
    set({ model });
  },

  send: async (prompt) => {
    if (!prompt.trim() || get().sending) return;
    set((s) => ({
      messages: [...s.messages, { role: "user", content: prompt }],
      sending: true,
    }));

    const session = useSessionStore.getState();
    const device = session.devices.find((d) => d.id === session.activeDeviceId);
    const sessionId = device?.hasAuth
      ? `ssh-${device.id}`
      : `local-${session.activeDeviceId ?? "default"}`;

    try {
      log("INFO", `AI 请求已发送（上下文：${device?.name ?? "local"}${get().useContext ? " · 含终端输出" : ""}）`);
      const reply = await aiGenerate({
        prompt,
        device: device?.name ?? "local",
        deviceKind: device?.kind,
        deviceIp: device?.ip,
        terminalContext: get().useContext ? getRecentOutput(sessionId) : undefined,
      });
      log("OK", "AI 响应已接收");
      set((s) => ({ messages: [...s.messages, { role: "ai", content: reply }] }));
    } catch (e) {
      log("ERROR", `AI 调用失败：${String(e)}`);
      set((s) => ({
        messages: [
          ...s.messages,
          { role: "ai", content: `调用失败：${String(e)}` },
        ],
      }));
    } finally {
      set({ sending: false });
    }
  },
}));
