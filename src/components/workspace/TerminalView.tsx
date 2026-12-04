import { useEffect, useRef } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import "@xterm/xterm/css/xterm.css";
import { useSessionStore } from "../../stores/sessionStore";
import { useTerminalStore } from "../../stores/terminalStore";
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
  const activeDevice = useSessionStore((s) =>
    s.devices.find((d) => d.id === s.activeDeviceId)
  );

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const isRemote = !!activeDevice?.hasAuth;
    const sessionId = isRemote
      ? `ssh-${activeDevice.id}`
      : `local-${activeDevice?.id ?? "default"}`;
    const eventName = isRemote ? `ssh-output:${sessionId}` : `pty-output:${sessionId}`;

    // 终端底色跟随当前主题（读取 CSS 变量；切换主题需重连会话才会生效）
    const rootStyle = getComputedStyle(document.documentElement);
    const termBg = rootStyle.getPropertyValue("--bg-term").trim() || "#0b0e12";
    const termFg = rootStyle.getPropertyValue("--term-text").trim() || "#c6d0dc";

    const term = new Terminal({
      fontSize: 13,
      fontFamily: 'Consolas, "Cascadia Code", monospace',
      cursorBlink: true,
      theme: { background: termBg, foreground: termFg },
    });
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
        await sshConnect(sessionId, activeDevice.id).catch((e) => {
          term.writeln(`\x1b[31mSSH 连接失败：${String(e)}\x1b[0m`);
          term.writeln("\x1b[90m请检查设备地址、端口与账号密码。\x1b[0m");
        });
      } else {
        await ptySpawn(sessionId).catch((e) =>
          term.writeln(`\x1b[31mPTY 会话创建失败：${String(e)}\x1b[0m`)
        );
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
      isRemote ? sshKill(sessionId).catch(() => {}) : ptyKill(sessionId).catch(() => {});
      useTerminalStore.getState().clear(sessionId);
      term.dispose();
    };
  }, [activeDevice?.id, activeDevice?.hasAuth]);

  return (
    <div className="terminal">
      <div className="term-host" ref={hostRef} />
    </div>
  );
}
