import { invoke } from "@tauri-apps/api/core";
import type { Device, DeviceUpdatePayload, NewDevicePayload } from "../types";

/**
 * Tauri 后端命令封装层。
 * 前端组件不直接调用 invoke，统一从这里走，便于 mock 与类型收敛。
 */

// ===== 本地 PTY =====

/** 创建本地 PTY 会话（Windows ConPTY / Unix PTY） */
export const ptySpawn = (sessionId: string, shell?: string) =>
  invoke<void>("pty_spawn", { sessionId, shell });

/** 向 PTY 会话写入输入 */
export const ptyWrite = (sessionId: string, data: string) =>
  invoke<void>("pty_write", { sessionId, data });

/** 调整 PTY 尺寸 */
export const ptyResize = (sessionId: string, cols: number, rows: number) =>
  invoke<void>("pty_resize", { sessionId, cols, rows });

/** 关闭 PTY 会话 */
export const ptyKill = (sessionId: string) =>
  invoke<void>("pty_kill", { sessionId });

// ===== SSH 远程会话 =====

/** 建立 SSH 连接（按设备 ID 从后端数据库读取凭证） */
export const sshConnect = (sessionId: string, deviceId: string) =>
  invoke<void>("ssh_connect", { sessionId, deviceId });

/** 向 SSH 会话写入输入 */
export const sshWrite = (sessionId: string, data: string) =>
  invoke<void>("ssh_write", { sessionId, data });

/** 调整 SSH 终端尺寸 */
export const sshResize = (sessionId: string, cols: number, rows: number) =>
  invoke<void>("ssh_resize", { sessionId, cols, rows });

/** 关闭 SSH 会话 */
export const sshKill = (sessionId: string) =>
  invoke<void>("ssh_kill", { sessionId });

// ===== 资产设备 =====

/** 新增设备（含账号密码），成功返回新设备 */
export const deviceAdd = (payload: NewDevicePayload) =>
  invoke<Device>("device_add", { device: payload });

/** 编辑设备（密码留空表示保持原密码） */
export const deviceUpdate = (payload: DeviceUpdatePayload) =>
  invoke<Device>("device_update", { device: payload });

/** 查询设备凭证的用户名（编辑对话框回显，不返回密码） */
export const credentialGetUsername = (deviceId: string) =>
  invoke<string>("credential_username", { deviceId });

/** 删除设备（连同登录凭证） */
export const deviceDelete = (deviceId: string) =>
  invoke<void>("device_delete", { deviceId });

/** 分组重命名（同步更新该分组下所有设备） */
export const groupRename = (oldName: string, newName: string) =>
  invoke<void>("group_rename", { old: oldName, newName });

/** 删除分组（该分组下设备移入「未分组」） */
export const groupDelete = (name: string) =>
  invoke<void>("group_delete", { name });

// ===== AI =====

/** AI 生成请求载荷 */
export interface AiGeneratePayload {
  prompt: string;
  device?: string;
  deviceKind?: string;
  deviceIp?: string;
  /** 指定终端的最近输出（AI 上下文） */
  terminalContext?: string;
}

/** AI 生成（DeepSeek / OpenAI 兼容服务） */
export const aiGenerate = (payload: AiGeneratePayload) =>
  invoke<string>("ai_generate", { req: payload });

/** 通用设置读写（AI 配置等） */
export const settingGet = (key: string) =>
  invoke<string | null>("setting_get", { key });

export const settingSet = (key: string, value: string) =>
  invoke<void>("setting_set", { key, value });
