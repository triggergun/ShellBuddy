import { useSessionStore } from "../../stores/sessionStore";
import { ThemeSwitcher } from "./ThemeSwitcher";

/** 顶部标题栏：品牌 + 交换机/服务器模式切换 + 执行边界提示 + 主题切换 */
export function TitleBar() {
  const env = useSessionStore((s) => s.env);
  const setEnv = useSessionStore((s) => s.setEnv);

  return (
    <div className="titlebar">
      <div className="brand">
        <div className="brand-mark">&gt;_</div>
        ShellBuddy <span>AI Ops Workbench</span>
      </div>
      <div className="env-switch">
        <button className={env === "switch" ? "active" : ""} onClick={() => setEnv("switch")}>
          <span className="dot switch-device" /> 交换机
        </button>
        <button className={env === "server" ? "active" : ""} onClick={() => setEnv("server")}>
          <span className="dot server-device" /> 服务器
        </button>
      </div>
      <div className="titlebar-spacer" />
      <div className="exec-boundary">
        <span>🔒</span> 执行边界：确认后执行
      </div>
      <ThemeSwitcher />
    </div>
  );
}
