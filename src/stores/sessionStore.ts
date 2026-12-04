import { create } from "zustand";
import { invoke } from "@tauri-apps/api/core";
import type { Device } from "../types";

/** 全局会话状态：环境模式 + 资产设备 + 当前选中设备 */
interface SessionState {
  env: "switch" | "server";
  devices: Device[];
  activeDeviceId: string | null;
  setEnv: (env: "switch" | "server") => void;
  setActive: (id: string) => void;
  loadDevices: () => Promise<void>;
}

export const useSessionStore = create<SessionState>((set) => ({
  env: "switch",
  devices: [],
  activeDeviceId: null,

  setEnv: (env) => set({ env }),

  setActive: (id) =>
    set((s) => ({
      activeDeviceId: id,
      // 选中设备时同步切换环境模式
      env: s.devices.find((d) => d.id === id)?.kind ?? s.env,
    })),

  loadDevices: async () => {
    const devices = await invoke<Device[]>("device_list").catch(() => []);
    set({ devices, activeDeviceId: devices[0]?.id ?? null });
  },
}));
