import { useSessionStore } from "../../stores/sessionStore";

/**
 * 配置差异预览条：交换机模式下展示待提交变更（红/绿行），
 * 提供「确认执行 / 在编辑器中打开 / 丢弃」三档动作。
 * 框架阶段为静态占位；接入 AI Agent Loop 后由后端 Diff 数据驱动。
 */
export function DiffBar() {
  const env = useSessionStore((s) => s.env);
  if (env !== "switch") return null;

  return (
    <div className="diff-bar">
      <div className="label">待提交配置差异 · 占位示例</div>
      <div className="diff-line del">- ip address 10.10.100.1/24</div>
      <div className="diff-line add">+ ip address 10.10.100.254/24</div>
      <div className="diff-actions">
        <button className="btn-sm primary">确认执行</button>
        <button className="btn-sm">在编辑器中打开</button>
        <button className="btn-sm danger">丢弃</button>
      </div>
    </div>
  );
}
