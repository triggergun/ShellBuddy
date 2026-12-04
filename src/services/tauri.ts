import { invoke } from "@tauri-apps/api/core";

/**
 * Tauri 后端命令封装层。
 * 前端组件不直接调用 invoke，统一从这里走，便于 mock 与类型收敛。
 */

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

/** SSH 远程会话（后端尚未实现） */
export const sshConnect = (host: string, port: number, username: string) =>
  invoke<string>("ssh_connect", { host, port, username });

/** AI 生成候选配置（后端 Agent Loop 尚未实现，返回占位） */
export const aiGenerate = (prompt: string, device: string) =>
  invoke<string>("ai_generate", { prompt, device });
