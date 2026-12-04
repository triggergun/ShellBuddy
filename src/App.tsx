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

      const move = (ev: MouseEvent) => {
        if (target === "side") {
          setLayout({ sidebar: clamp(init.sidebar + (ev.clientX - startX), 180, 480) });
        } else if (target === "ai") {
          setLayout({ ai: clamp(init.ai - (ev.clientX - startX), 260, 640) });
        } else {
          setLayout({ bottom: clamp(init.bottom - (ev.clientY - startY), 60, 400) });
        }
      };
      const up = () => {
        window.removeEventListener("mousemove", move);
        window.removeEventListener("mouseup", up);
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
      };
      document.body.style.cursor = target === "bottom" ? "row-resize" : "col-resize";
      document.body.style.userSelect = "none";
      window.addEventListener("mousemove", move);
      window.addEventListener("mouseup", up);
    },
    [setLayout]
  );

  const shellStyle = {
    "--sidebar-w": `${layout.sidebar}px`,
    "--ai-w": `${layout.ai}px`,
  } as CSSProperties;

  return (
    <div className="app">
      <TitleBar />
      <div className="shell" style={shellStyle}>
        <Rail />
        <SidePanel />
        <div className="panel-resizer v" onMouseDown={startDrag("side")} />
        <Workspace />
        <div className="panel-resizer v" onMouseDown={startDrag("ai")} />
        <AiCopilot />
      </div>
      <div className="panel-resizer h" onMouseDown={startDrag("bottom")} />
      <BottomPanel />
    </div>
  );
}
