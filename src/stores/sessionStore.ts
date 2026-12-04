import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import type { Device, ThemeMode } from "../types";

const THEME_KEY = "shellbuddy.theme";
const AI_COLLAPSED_KEY = "shellbuddy.aiCollapsed";

function initialTheme(): ThemeMode {
  const saved = localStorage.getItem(THEME_KEY) as ThemeMode | null;
  return saved === "light" || saved === "midnight" || saved === "dark" ? saved : "dark";
}

function applyTheme(theme: ThemeMode) {
  document.documentElement.dataset.theme = theme;
}

/** 全局会话状态：主题 + 环境模式 + 资产设备 + 当前选中设备 + 对话框 */
interface SessionState {
  theme: ThemeMode;
  env: "switch" | "server";
  devices: Device[];
  activeDeviceId: string | null;
  addDialogOpen: boolean;
  aiCollapsed: boolean;
  setTheme: (theme: ThemeMode) => void;
  setEnv: (env: "switch" | "server") => void;
  setActive: (id: string) => void;
  setAddDialogOpen: (open: boolean) => void;
  setAiCollapsed: (collapsed: boolean) => void;
  loadDevices: () => Promise<void>;
}

const initialThemeValue = initialTheme();
applyTheme(initialThemeValue);

export const useSessionStore = create<SessionState>((set) => ({
  theme: initialThemeValue,
  env: "switch",
  devices: [],
  activeDeviceId: null,
  addDialogOpen: false,
  aiCollapsed: localStorage.getItem(AI_COLLAPSED_KEY) === "1",

  setTheme: (theme) => {
    applyTheme(theme);
    localStorage.setItem(THEME_KEY, theme);
    set({ theme });
  },

  setEnv: (env) => set({ env }),

  setActive: (id) =>
    set((s) => ({
      activeDeviceId: id,
      // 选中设备时同步切换环境模式
      env: s.devices.find((d) => d.id === id)?.kind ?? s.env,
    })),

  setAddDialogOpen: (open) => set({ addDialogOpen: open }),

  setAiCollapsed: (collapsed) => {
    localStorage.setItem(AI_COLLAPSED_KEY, collapsed ? "1" : "0");
    set({ aiCollapsed: collapsed });
  },

  loadDevices: async () => {
    const devices = await invoke<Device[]>("device_list").catch(() => []);
    set((s) => ({
      devices,
      activeDeviceId: s.activeDeviceId ?? devices[0]?.id ?? null,
    }));
  },
}));
