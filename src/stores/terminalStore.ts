import { create } from "zustand";

/** 每个会话保留的输出字符上限（防止内存无限增长） */
const MAX_CHARS_PER_SESSION = 16_000;

interface TerminalState {
  /** sessionId -> 最近输出文本（按到达顺序拼接，超出上限裁剪头部） */
  outputs: Record<string, string>;
  /** 追加一段终端输出 */
  push: (sessionId: string, text: string) => void;
  /** 会话关闭时清理 */
  clear: (sessionId: string) => void;
}

export const useTerminalStore = create<TerminalState>((set) => ({
  outputs: {},

  push: (sessionId, text) =>
    set((s) => {
      const prev = (s.outputs[sessionId] ?? "") + text;
      const trimmed =
        prev.length > MAX_CHARS_PER_SESSION
          ? prev.slice(prev.length - MAX_CHARS_PER_SESSION)
          : prev;
      return { outputs: { ...s.outputs, [sessionId]: trimmed } };
    }),

  clear: (sessionId) =>
    set((s) => {
      const outputs = { ...s.outputs };
      delete outputs[sessionId];
      return { outputs };
    }),
}));

/** 获取指定会话最近输出（供 AI 上下文注入） */
export function getRecentOutput(sessionId: string): string {
  return useTerminalStore.getState().outputs[sessionId] ?? "";
}
