import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import type { ChatMessage } from "../types";
import { useSessionStore } from "./sessionStore";

/** AI 副驾对话状态 */
interface AiState {
  messages: ChatMessage[];
  sending: boolean;
  send: (prompt: string) => Promise<void>;
}

export const useAiStore = create<AiState>((set, get) => ({
  messages: [
    {
      role: "ai",
      content:
        "我是 ShellBuddy Copilot。当前为框架演示模式：可输入意图（如「把 Vlan100 网关改成 10.10.100.254」）。接入 LLM 后，这里会返回候选配置、Diff 与风险提示。",
    },
  ],
  sending: false,

  send: async (prompt) => {
    if (!prompt.trim() || get().sending) return;
    set((s) => ({
      messages: [...s.messages, { role: "user", content: prompt }],
      sending: true,
    }));
    const device = useSessionStore.getState().activeDevice?.name ?? "unknown";
    try {
      const reply = await invoke<string>("ai_generate", { prompt, device });
      set((s) => ({
        messages: [...s.messages, { role: "ai", content: reply }],
      }));
    } catch (e) {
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
