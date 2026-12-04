import { useEffect, useCallback, type CSSProperties } from "react";
import { TitleBar } from "./components/layout/TitleBar";
import { Rail } from "./components/layout/Rail";
import { SidePanel } from "./components/layout/SidePanel";
import { BottomPanel } from "./components/layout/BottomPanel";
import { Workspace } from "./components/workspace/Workspace";
import { AiCopilot } from "./components/ai/AiCopilot";
import { useSessionStore, clamp } from "./stores/sessionStore";
import { log } from "./stores/logStore";

type DragTarget = "side" | "ai" | "bottom";

export default function App() {
  const loadDevices = useSessionStore((s) => s.loadDevices);
  const layout = useSessionStore((s) => s.layout);
  const setLayout = useSessionStore((s) => s.setLayout);
  const sideCollapsed = useSessionStore((s) => s.sideCollapsed);
  const aiCollapsed = useSessionStore((s) => s.aiCollapsed);

  useEffect(() => {
    loadDevices();
    log("INFO", "ShellBuddy 已启动 · 数据库就绪");
  }, [loadDevices]);

  /** VSCode 式面板拖拽：侧栏 / AI 栏 / 底部面板均可拖动调宽调高 */
  const startDrag = useCallback(
    (target: DragTarget) => (e: React.MouseEvent) => {
      e.preventDefault();
      const startX = e.clientX;
      const startY = e.clientY;
      const init = useSessionStore.getState().layout;

      // rAF 节流：拖拽时每帧最多更新一次布局，保证顺滑不卡顿
      let raf = 0;
      let dx = 0;
      let dy = 0;
      const apply = () => {
        raf = 0;
        if (target === "side") {
          setLayout({ sidebar: clamp(init.sidebar + dx, 180, 480) });
        } else if (target === "ai") {
          setLayout({ ai: clamp(init.ai - dx, 260, 720) });
        } else {
          setLayout({ bottom: clamp(init.bottom - dy, 60, 400) });
        }
      };
      const move = (ev: MouseEvent) => {
        dx = ev.clientX - startX;
        dy = ev.clientY - startY;
        if (!raf) raf = requestAnimationFrame(apply);
      };
      const dragClass = target === "bottom" ? "dragging-row" : "dragging-col";
      const up = () => {
        window.removeEventListener("mousemove", move);
        window.removeEventListener("mouseup", up);
        if (raf) cancelAnimationFrame(raf);
        document.body.classList.remove(dragClass);
      };
      document.body.classList.add(dragClass);
      window.addEventListener("mousemove", move);
      window.addEventListener("mouseup", up);
    },
    [setLayout]
  );

  /** 双击分隔条：恢复该面板默认尺寸 */
  const resetPanel = useCallback(
    (target: DragTarget) => {
      if (target === "side") setLayout({ sidebar: 252 });
      else if (target === "ai") setLayout({ ai: 420 });
      else setLayout({ bottom: 132 });
    },
    [setLayout]
  );

  // CSS 变量放在 .app 根节点：底部面板高度等布局变量全局生效
  const appStyle = {
    "--sidebar-w": `${layout.sidebar}px`,
    "--ai-w": `${layout.ai}px`,
    "--bottom-h": `${layout.bottom}px`,
  } as CSSProperties;

  return (
    <div className="app" style={appStyle}>
      <TitleBar />
      <div className="shell">
        <Rail />
        <SidePanel />
        {!sideCollapsed && (
          <div
            className="panel-resizer v"
            title="拖拽调整宽度 · 双击恢复默认"
            onMouseDown={startDrag("side")}
            onDoubleClick={() => resetPanel("side")}
          />
        )}
        <Workspace />
        {!aiCollapsed && (
          <div
            className="panel-resizer v"
            title="拖拽调整宽度 · 双击恢复默认"
            onMouseDown={startDrag("ai")}
            onDoubleClick={() => resetPanel("ai")}
          />
        )}
        <AiCopilot />
      </div>
      <div
        className="panel-resizer h"
        title="拖拽调整高度 · 双击恢复默认"
        onMouseDown={startDrag("bottom")}
        onDoubleClick={() => resetPanel("bottom")}
      />
      <BottomPanel />
    </div>
  );
}
