import { useEffect } from "react";
import { TitleBar } from "./components/layout/TitleBar";
import { Rail } from "./components/layout/Rail";
import { SidePanel } from "./components/layout/SidePanel";
import { BottomPanel } from "./components/layout/BottomPanel";
import { Workspace } from "./components/workspace/Workspace";
import { AiCopilot } from "./components/ai/AiCopilot";
import { useSessionStore } from "./stores/sessionStore";

export default function App() {
  const loadDevices = useSessionStore((s) => s.loadDevices);

  useEffect(() => {
    loadDevices();
  }, [loadDevices]);

  return (
    <div className="app">
      <TitleBar />
      <div className="shell">
        <Rail />
        <SidePanel />
        <Workspace />
        <AiCopilot />
      </div>
      <BottomPanel />
    </div>
  );
}
