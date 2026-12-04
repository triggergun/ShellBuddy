import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import type { Device, ThemeMode } from "../types";
import { groupDelete, groupRename, settingGet, settingSet } from "../services/tauri";

const THEME_KEY = "shellbuddy.theme";
const AI_COLLAPSED_KEY = "shellbuddy.aiCollapsed";
const LAYOUT_KEY = "shellbuddy.layout";
const GROUPS_KEY = "groups";

function initialTheme(): ThemeMode {
  const saved = localStorage.getItem(THEME_KEY) as ThemeMode | null;
  return saved === "light" || saved === "midnight" || saved === "dark" ? saved : "dark";
}

function applyTheme(theme: ThemeMode) {
  document.documentElement.dataset.theme = theme;
}

function loadLayout(): { sidebar: number; ai: number; bottom: number } {
  try {
    const saved = JSON.parse(localStorage.getItem(LAYOUT_KEY) ?? "{}");
    return {
      sidebar: Math.min(Math.max(saved.sidebar ?? 252, 180), 480),
      ai: Math.min(Math.max(saved.ai ?? 420, 260), 720),
      bottom: Math.min(Math.max(saved.bottom ?? 132, 60), 400),
    };
  } catch {
    return { sidebar: 252, ai: 420, bottom: 132 };
  }
}

const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);

interface Layout {
  sidebar: number;
  ai: number;
  bottom: number;
}

/** 全局会话状态：主题 + 布局尺寸 + 资产设备 + 分组 + 对话框 */
interface SessionState {
  theme: ThemeMode;
  layout: Layout;
  env: "switch" | "server";
  devices: Device[];
  /** 分组列表（用户自建空分组 + 设备实际分组并集） */
  groups: string[];
  activeDeviceId: string | null;
  addDialogOpen: boolean;
  aiCollapsed: boolean;
  sideCollapsed: boolean;
  setTheme: (theme: ThemeMode) => void;
  setLayout: (patch: Partial<Layout>) => void;
  setEnv: (env: "switch" | "server") => void;
  setActive: (id: string) => void;
  setAddDialogOpen: (open: boolean) => void;
  setAiCollapsed: (collapsed: boolean) => void;
  setSideCollapsed: (collapsed: boolean) => void;
  loadDevices: () => Promise<void>;
  createGroup: (name: string) => Promise<void>;
  renameGroup: (oldName: string, newName: string) => Promise<void>;
  deleteGroup: (name: string) => Promise<void>;
}

const initialThemeValue = initialTheme();
applyTheme(initialThemeValue);

const savedGroups = async (): Promise<string[]> => {
  const raw = await settingGet(GROUPS_KEY).catch(() => null);
  try {
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
};

export const useSessionStore = create<SessionState>((set, get) => ({
  theme: initialThemeValue,
  layout: loadLayout(),
  env: "switch",
  devices: [],
  groups: [],
  activeDeviceId: null,
  addDialogOpen: false,
  aiCollapsed: localStorage.getItem(AI_COLLAPSED_KEY) === "1",
  sideCollapsed: localStorage.getItem("shellbuddy.sideCollapsed") === "1",

  setTheme: (theme) => {
    applyTheme(theme);
    localStorage.setItem(THEME_KEY, theme);
    set({ theme });
  },

  setLayout: (patch) => {
    const next = { ...get().layout, ...patch };
    localStorage.setItem(LAYOUT_KEY, JSON.stringify(next));
    set({ layout: next });
  },

  setEnv: (env) => set({ env }),

  setActive: (id) =>
    set((s) => ({
      activeDeviceId: id || null,
      // 选中设备时同步切换环境模式
      env: s.devices.find((d) => d.id === id)?.kind ?? s.env,
    })),

  setAddDialogOpen: (open) => set({ addDialogOpen: open }),

  setAiCollapsed: (collapsed) => {
    localStorage.setItem(AI_COLLAPSED_KEY, collapsed ? "1" : "0");
    set({ aiCollapsed: collapsed });
  },

  setSideCollapsed: (collapsed) => {
    localStorage.setItem("shellbuddy.sideCollapsed", collapsed ? "1" : "0");
    set({ sideCollapsed: collapsed });
  },

  loadDevices: async () => {
    const [devices, stored] = await Promise.all([
      invoke<Device[]>("device_list").catch(() => []),
      savedGroups(),
    ]);
    // 分组 = 用户自建分组 + 设备实际分组（并集去重）
    const groups = [...new Set([...stored, ...devices.map((d) => d.group)])];
    set((s) => ({
      devices,
      groups,
      activeDeviceId: devices.some((d) => d.id === s.activeDeviceId)
        ? s.activeDeviceId
        : null,
    }));
  },

  createGroup: async (name) => {
    const n = name.trim();
    if (!n || get().groups.includes(n)) return;
    const groups = [...get().groups, n];
    await settingSet(GROUPS_KEY, JSON.stringify(groups));
    set({ groups });
  },

  renameGroup: async (oldName, newName) => {
    const n = newName.trim();
    if (!n) return;
    await groupRename(oldName, n);
    const groups = [...new Set(get().groups.map((g) => (g === oldName ? n : g)))];
    await settingSet(GROUPS_KEY, JSON.stringify(groups));
    set({ groups });
    await get().loadDevices();
  },

  deleteGroup: async (name) => {
    await groupDelete(name);
    const groups = get().groups.filter((g) => g !== name);
    await settingSet(GROUPS_KEY, JSON.stringify(groups));
    set({ groups });
    await get().loadDevices();
  },
}));

export { clamp };
