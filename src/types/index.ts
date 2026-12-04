export type EnvMode = "switch" | "server";

/** 主题模式（VSCode 风格） */
export type ThemeMode = "dark" | "light" | "midnight";

export type DeviceStatus = "ok" | "warn";

/** 资产设备（交换机 / 服务器） */
export interface Device {
  id: string;
  name: string;
  ip: string;
  port: number;
  kind: EnvMode;
  group: string;
  status: DeviceStatus;
  /** 是否已配置登录凭证（有凭证才走 SSH 远程会话） */
  hasAuth: boolean;
}

/** 新增设备载荷（添加服务器对话框提交） */
export interface NewDevicePayload {
  name: string;
  ip: string;
  port: number;
  username: string;
  password: string;
  kind: EnvMode;
  group: string;
}

/** 编辑设备载荷（密码留空表示保持原密码） */
export interface DeviceUpdatePayload {
  id: string;
  name: string;
  ip: string;
  port: number;
  username: string;
  password?: string;
  kind: EnvMode;
  group: string;
}

/** AI 副驾消息 */
export interface ChatMessage {
  role: "user" | "ai" | "tool" | "confirm";
  content: string;
  /** 工具卡片专用字段 */
  name?: string;
  command?: string;
  ok?: boolean;
  output?: string;
  running?: boolean;
  /** 命令确认卡片专用字段 */
  id?: string;
  device?: string;
  explanation?: string;
  pending?: boolean;
  approved?: boolean;
}

/** 后端推送的 AI 工具活动事件 */
export interface AiToolEvent {
  phase: "start" | "done";
  name: string;
  command: string;
  ok?: boolean;
  output?: string;
}
