import { create } from "zustand";

export type LogLevel = "INFO" | "OK" | "WARN" | "ERROR";

export interface LogEntry {
  time: string;
  level: LogLevel;
  text: string;
}

/** 运行日志：事件驱动，由各功能模块写入（不再有静态占位数据） */
interface LogState {
  entries: LogEntry[];
  push: (level: LogLevel, text: string) => void;
  clear: () => void;
}

const MAX_ENTRIES = 500;

export const useLogStore = create<LogState>((set) => ({
  entries: [],

  push: (level, text) =>
    set((s) => ({
      entries: [
        ...s.entries.slice(-(MAX_ENTRIES - 1)),
        {
          time: new Date().toLocaleTimeString("zh-CN", { hour12: false }),
          level,
          text,
        },
      ],
    })),

  clear: () => set({ entries: [] }),
}));

/** 非响应式写日志入口（供任意模块调用） */
export const log = (level: LogLevel, text: string) =>
  useLogStore.getState().push(level, text);
