/**
 * 配置差异预览条：由 AI 验证层产出的真实 Diff 数据驱动。
 * 当前验证层尚未接入，没有真实数据时不渲染任何静态占位内容。
 */
export function DiffBar() {
  // TODO: 接入 ai/mod.rs 验证层后，diff 数据经 diffStore 注入，
  // 渲染红/绿行 + 「确认执行 / 在编辑器中打开 / 丢弃」三档动作
  return null;
}
