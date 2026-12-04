import { useEffect, useRef } from "react";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import "@xterm/xterm/css/xterm.css";
import { useSessionStore } from "../../stores/sessionStore";
import { ptyKill, ptyResize, ptySpawn, ptyWrite } from "../../services/tauri";

/**
 * xterm.js 终端视图：
 * 后端 portable-pty 创建真实 PTY 会话，输出经 `pty-output:{sessionId}` 事件流式推送；
 * 用户输入与窗口尺寸变化回写后端。
 */
export function TerminalView() {
  const hostRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);
  const activeDeviceId = useSessionStore((s) => s.activeDeviceId);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const sessionId = `local-${activeDeviceId ?? "default"}`;
    const term = new Terminal({
      fontSize: 13,
      fontFamily: 'Consolas, "Cascadia Code", monospace',
      cursorBlink: true,
      theme: { background: "#0b0e12", foreground: "#c6d0dc" },
    });
    const fit = new FitAddon();
    term.loadAddon(fit);
    term.open(host);
    termRef.current = term;
    try { fit.fit(); } catch { /* 容器尚未完成布局时忽略 */ }

    let unlisten: UnlistenFn | undefined;
    let disposed = false;

    (async () => {
      unlisten = await listen<number[]>(`pty-output:${sessionId}`, ({ payload }) => {
        term.write(new Uint8Array(payload));
      });
      if (disposed) return;
      await ptySpawn(sessionId).catch((e) =>
        term.writeln(`\x1b[31mPTY 会话创建失败：${String(e)}\x1b[0m`)
      );
      term.onData((data) => ptyWrite(sessionId, data));
      term.onResize(({ cols, rows }) => ptyResize(sessionId, cols, rows));
      ptyResize(sessionId, term.cols, term.rows);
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
      ptyKill(sessionId).catch(() => {});
      term.dispose();
      termRef.current = null;
    };
  }, [activeDeviceId]);

  return (
    <div className="terminal">
      <div className="term-host" ref={hostRef} />
    </div>
  );
}
