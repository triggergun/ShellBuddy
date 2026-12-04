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

/** 复制到剪贴板（navigator.clipboard 不可用时回退 execCommand） */
async function copyToClipboard(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
    } catch {
      /* 忽略 */
    }
    ta.remove();
  }
}

/** 读取剪贴板文本（失败返回空串） */
async function readClipboard() {
  try {
    return await navigator.clipboard.readText();
  } catch {
    return "";
  }
}

/** 从当前主题 CSS 变量读取终端配色（含选中高亮，浅色主题必须显式指定否则看不见选区） */
function currentTermTheme() {
  const s = getComputedStyle(document.documentElement);
  const bg = s.getPropertyValue("--bg-term").trim() || "#0b0e12";
  const fg = s.getPropertyValue("--term-text").trim() || "#c6d0dc";
  const sel = s.getPropertyValue("--term-selection").trim();
  const selFg = s.getPropertyValue("--term-selection-fg").trim();
  return {
    background: bg,
    foreground: fg,
    cursor: fg,
    cursorAccent: bg,
    ...(sel ? { selectionBackground: sel } : {}),
    ...(selFg ? { selectionForeground: selFg } : {}),
  };
}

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
    term.options.theme = currentTermTheme();
  }, [theme]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const isRemote = !!activeDevice?.hasAuth;
    const sessionId = isRemote
      ? `ssh-${activeDevice.id}`
      : `local-${activeDevice?.id ?? "default"}`;
    const eventName = isRemote ? `ssh-output:${sessionId}` : `pty-output:${sessionId}`;

    const term = new Terminal({
      fontSize: 13,
      fontFamily: 'Consolas, "Cascadia Code", monospace',
      cursorBlink: true,
      // 终端底色与选中色跟随当前主题（读取 CSS 变量）
      theme: currentTermTheme(),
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

      // Ctrl+Shift+C 复制选中内容、Ctrl+Shift+V 粘贴（Ctrl+C 仍为中断信号）
      term.attachCustomKeyEventHandler((e) => {
        if (e.type !== "keydown") return true;
        const combo = (e.ctrlKey || e.metaKey) && e.shiftKey;
        if (!combo) return true;
        if (e.code === "KeyC") {
          const sel = term.getSelection();
          if (sel) copyToClipboard(sel);
          return false;
        }
        if (e.code === "KeyV") {
          readClipboard().then((text) => {
            if (!text) return;
            isRemote ? sshWrite(sessionId, text) : ptyWrite(sessionId, text);
          });
          return false;
        }
        return true;
      });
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
