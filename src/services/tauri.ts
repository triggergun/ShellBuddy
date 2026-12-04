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

/** AI 对话请求载荷（Agent Loop：AI 可调用工具操作设备与 SSH） */
export interface AiChatPayload {
  /** 前端维护的对话历史 */
  history: { role: string; content: string }[];
  prompt?: string;
  deviceId?: string;
  device?: string;
  deviceKind?: string;
  deviceIp?: string;
  /** 指定终端的最近输出（AI 上下文） */
  terminalContext?: string;
}

/** AI 对话（DeepSeek / OpenAI 兼容服务 + 工具调用） */
export const aiChat = (payload: AiChatPayload) =>
  invoke<string>("ai_chat", { req: payload });

/** AI 命令执行确认结果回传 */
export const aiConfirmReply = (id: string, approved: boolean) =>
  invoke<void>("ai_confirm_reply", { id, approved });

/** 测试 AI 服务连通性（设置页按钮） */
export const aiTest = () => invoke<string>("ai_test");

// ===== SFTP 文件传输 =====

/** 远端文件条目 */
export interface RemoteEntry {
  name: string;
  path: string;
  isDir: boolean;
  size: number;
  modified: number | null;
}

/** 远端登录用户家目录 */
export const sftpHome = (deviceId: string) =>
  invoke<string>("sftp_home", { deviceId });

/** 浏览远端目录 */
export const sftpList = (deviceId: string, path: string) =>
  invoke<RemoteEntry[]>("sftp_list", { deviceId, path });

/** 新建远端目录 */
export const sftpMkdir = (deviceId: string, path: string) =>
  invoke<void>("sftp_mkdir", { deviceId, path });

/** 删除远端文件 / 空目录 */
export const sftpRemove = (deviceId: string, path: string, isDir: boolean) =>
  invoke<void>("sftp_remove", { deviceId, path, isDir });

/** 重命名 / 移动远端文件 */
export const sftpRename = (deviceId: string, from: string, to: string) =>
  invoke<void>("sftp_rename", { deviceId, from, to });

/** 下载远端文件（字节数组） */
export const sftpRead = (deviceId: string, path: string) =>
  invoke<number[]>("sftp_read", { deviceId, path });

/** 上传文件（字节数组，适合小文件） */
export const sftpWrite = (deviceId: string, path: string, data: number[]) =>
  invoke<number>("sftp_write", { deviceId, path, data });

/** 分片上传：first=true 时截断建文件，之后追加 */
export const sftpUploadChunk = (
  deviceId: string,
  path: string,
  data: number[],
  first: boolean
) => invoke<number>("sftp_upload_chunk", { deviceId, path, data, first });

// ===== 操作记录（哈希链审计） =====

export interface AuditRecord {
  id: string;
  ts: number;
  device: string;
  kind: string;
  content: string;
  prevHash: string;
  hash: string;
}

/** 最近操作记录（倒序） */
export const auditList = (limit = 200) =>
  invoke<AuditRecord[]>("audit_list", { limit });

/** 导出全部记录为 JSONL（可提交到 git 做版本管理） */
export const auditExport = () => invoke<string>("audit_export");

/** 通用设置读写（AI 配置等） */
export const settingGet = (key: string) =>
  invoke<string | null>("setting_get", { key });

export const settingSet = (key: string, value: string) =>
  invoke<void>("setting_set", { key, value });
