export type EnvMode = "switch" | "server";

export type DeviceStatus = "ok" | "warn";

/** 资产设备（交换机 / 服务器） */
export interface Device {
  id: string;
  name: string;
  ip: string;
  kind: EnvMode;
  group: string;
  status: DeviceStatus;
}

/** AI 副驾消息 */
export interface ChatMessage {
  role: "user" | "ai";
  content: string;
}
