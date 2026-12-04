import { useEffect, useRef } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import "@xterm/xterm/css/xterm.css";
import { useSessionStore } from "../../stores/sessionStore";
import { useTerminalStore } from "../../stores/terminalStore";
import { log } from "../../stores/logStore";
import {
  ptyKill, ptyResize, ptySpawn, ptyWrite,
  sshConnect, sshKill, sshResize, sshWrite,
} from "../../services/tauri";

/**
 * xterm.js 终端视图，按设备类型自动选择会话：
 * - 本地设备（无凭证）：portable-pty 本地 Shell，事件 `pty-output:{id}`
 * - 远程设备（已配置凭证）：russh SSH 会话，事件 `ssh-output:{id}`
 */
export function TerminalView() {
  const hostRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const theme = useSessionStore((s) => s.theme);
  const activeDevice = useSessionStore((s) =>
    s.devices.find((d) => d.id === s.activeDeviceId)
  );

  // 修复：主题切换时实时更新终端配色（无需重连会话）
  useEffect(() => {
    const term = termRef.current;
    if (!term) return;
    const style = getComputedStyle(document.documentElement);
    term.options.theme = {
      background: style.getPropertyValue("--bg-term").trim() || "#0b0e12",
      foreground: style.getPropertyValue("--term-text").trim() || "#c6d0dc",
    };
  }, [theme]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const isRemote = !!activeDevice?.hasAuth;
    const sessionId = isRemote
      ? `ssh-${activeDevice.id}`
      : `local-${activeDevice?.id ?? "default"}`;
    const eventName = isRemote ? `ssh-output:${sessionId}` : `pty-output:${sessionId}`;

    // 终端底色跟随当前主题（读取 CSS 变量）
    const rootStyle = getComputedStyle(document.documentElement);
    const termBg = rootStyle.getPropertyValue("--bg-term").trim() || "#0b0e12";
    const termFg = rootStyle.getPropertyValue("--term-text").trim() || "#c6d0dc";

    const term = new Terminal({
      fontSize: 13,
      fontFamily: 'Consolas, "Cascadia Code", monospace',
      cursorBlink: true,
      theme: { background: termBg, foreground: termFg },
    });
    termRef.current = term;
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(host);
    try { fit.fit(); } catch { /* 容器尚未完成布局时忽略 */ }

    let unlisten: UnlistenFn | undefined;
    let disposed = false;

    (async () => {
      unlisten = await listen<string | number[]>(eventName, ({ payload }) => {
        const text = typeof payload === "string" ? payload : new TextDecoder().decode(new Uint8Array(payload));
        // 捕获输出供 AI 读取上下文（环形裁剪）
        useTerminalStore.getState().push(sessionId, text);
        if (typeof payload === "string") term.write(payload);
        else term.write(new Uint8Array(payload));
      });
      if (disposed) return;

      if (isRemote && activeDevice) {
        log("INFO", `正在连接 ${activeDevice.name}（${activeDevice.ip}）…`);
        await sshConnect(sessionId, activeDevice.id)
          .then(() => log("OK", `SSH 会话已建立：${activeDevice.name}`))
          .catch((e) => {
            log("ERROR", `SSH 连接失败：${activeDevice.name} · ${String(e)}`);
            term.writeln(`\x1b[31mSSH 连接失败：${String(e)}\x1b[0m`);
            term.writeln("\x1b[90m请检查设备地址、端口与账号密码。\x1b[0m");
          });
      } else {
        await ptySpawn(sessionId)
          .then(() => log("OK", "本地终端会话已建立"))
          .catch((e) => {
            log("ERROR", `PTY 会话创建失败：${String(e)}`);
            term.writeln(`\x1b[31mPTY 会话创建失败：${String(e)}\x1b[0m`);
          });
      }

      term.onData((data) => (isRemote ? sshWrite(sessionId, data) : ptyWrite(sessionId, data)));
      term.onResize(({ cols, rows }) =>
        isRemote ? sshResize(sessionId, cols, rows) : ptyResize(sessionId, cols, rows)
      );
      if (term.cols && term.rows) {
        isRemote ? sshResize(sessionId, term.cols, term.rows) : ptyResize(sessionId, term.cols, term.rows);
      }
    })();

    // 容器尺寸变化时自动适配
    const ro = new ResizeObserver(() => {
      try { fit.fit(); } catch { /* ignore */ }
    });
    ro.observe(host);

    return () => {
      disposed = true;
      unlisten?.();
      ro.disconnect();
      log("INFO", `会话已断开：${sessionId}`);
      isRemote ? sshKill(sessionId).catch(() => {}) : ptyKill(sessionId).catch(() => {});
      useTerminalStore.getState().clear(sessionId);
      term.dispose();
      termRef.current = null;
    };
  }, [activeDevice?.id, activeDevice?.hasAuth]);

  return (
    <div className="terminal">
      <div className="term-host" ref={hostRef} />
    </div>
  );
}
