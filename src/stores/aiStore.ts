import { create } from "zustand";
import { listen } from "@tauri-apps/api/event";
import { aiChat, aiConfirmReply, settingGet } from "../services/tauri";
import type { AiToolEvent, ChatMessage } from "../types";
import { useSessionStore } from "./sessionStore";
import { getRecentOutput } from "./terminalStore";
import { log } from "./logStore";

const WELCOME =
  "我是 ShellBuddy Copilot，可以直接操作你的工作台：\n- 说「添加设备 root/123456@10.0.0.5」，我帮你入库\n- 「看看磁盘占用」，我会在当前设备 SSH 上执行并解读输出\n- 「列出所有设备」，我帮你查资产库\n\n执行命令前会先展示命令解析与预期效果，由你确认后才会在终端执行。";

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
  /** 确认/拒绝 AI 待执行的命令 */
  replyConfirm: (id: string, approved: boolean) => Promise<void>;
  /** 清空对话（保留欢迎语） */
  clear: () => void;
}

export const useAiStore = create<AiState>((set, get) => ({
  messages: [{ role: "ai", content: WELCOME }],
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
    const history = [...get().messages, { role: "user" as const, content: prompt }];
    set({ messages: history, sending: true });

    const session = useSessionStore.getState();
    const device = session.devices.find((d) => d.id === session.activeDeviceId);
    const sessionId = device?.hasAuth
      ? `ssh-${device.id}`
      : `local-${session.activeDeviceId ?? "default"}`;

    try {
      log(
        "INFO",
        `AI 请求已发送（设备：${device?.name ?? "local"}${get().useContext ? " · 含终端上下文" : ""}）`
      );
      const reply = await aiChat({
        // 工具卡片是本地展示用，不回传给模型；历史只保留 user/ai
        history: history
          .filter((m) => m.role !== "tool")
          .slice(-16)
          .map((m) => ({ role: m.role, content: m.content })),
        deviceId: device?.id,
        device: device?.name,
        deviceKind: device?.kind,
        deviceIp: device?.ip,
        terminalContext: get().useContext ? getRecentOutput(sessionId) : undefined,
      });
      log("OK", "AI 响应已接收");
      set((s) => ({ messages: [...s.messages, { role: "ai", content: reply }] }));
    } catch (e) {
      log("ERROR", `AI 调用失败：${String(e)}`);
      set((s) => ({
        messages: [...s.messages, { role: "ai", content: `调用失败：${String(e)}` }],
      }));
    } finally {
      set({ sending: false });
    }
  },

  replyConfirm: async (id, approved) => {
    try {
      await aiConfirmReply(id, approved);
    } catch (e) {
      log("ERROR", `确认回传失败：${String(e)}`);
    }
    set((s) => ({
      messages: s.messages.map((m) =>
        m.role === "confirm" && m.id === id ? { ...m, pending: false, approved } : m
      ),
    }));
    log(approved ? "OK" : "WARN", approved ? "已确认在终端执行命令" : "已取消执行命令");
  },

  clear: () => set({ messages: [{ role: "ai", content: WELCOME }] }),
}));

/** 监听后端 ai-tool 事件：AI 执行工具时在聊天流中插入实时命令卡片 */
let toolListenerBound = false;
export async function initToolListener() {
  if (toolListenerBound) return;
  toolListenerBound = true;
  await listen<AiToolEvent>("ai-tool", (e) => {
    const { phase, name, command, ok, output } = e.payload;
    if (phase === "start") {
      log("INFO", `AI 工具 · ${name}：${command}`);
      useAiStore.setState((s) => ({
        messages: [
          ...s.messages,
          { role: "tool", content: "", name, command, running: true },
        ],
      }));
    } else {
      log(ok ? "OK" : "ERROR", `AI 工具 · ${name} ${ok ? "完成" : "失败"}：${command}`);
      useAiStore.setState((s) => {
        const msgs = [...s.messages];
        for (let i = msgs.length - 1; i >= 0; i--) {
          if (msgs[i].role === "tool" && msgs[i].running) {
            msgs[i] = { ...msgs[i], running: false, ok, output: output ?? "" };
            break;
          }
        }
        return { messages: msgs };
      });
    }
  });

  // 命令执行确认请求：插入确认卡片
  await listen<{ id: string; command: string; device: string; explanation: string }>(
    "ai-confirm",
    (e) => {
      const p = e.payload;
      log("WARN", `等待确认：${p.command}（${p.device}）`);
      useAiStore.setState((s) => ({
        messages: [
          ...s.messages,
          {
            role: "confirm",
            content: "",
            id: p.id,
            command: p.command,
            device: p.device,
            explanation: p.explanation,
            pending: true,
          },
        ],
      }));
    }
  );
}
