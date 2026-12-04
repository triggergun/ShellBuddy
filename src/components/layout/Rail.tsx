import { useState } from "react";

const ITEMS: { icon: string; title: string }[] = [
  { icon: "◈", title: "资产" },
  { icon: "⌨", title: "终端" },
  { icon: "⚙", title: "配置" },
  { icon: "▤", title: "知识库" },
  { icon: "▷", title: "任务" },
];

/** 左侧 Activity Rail：功能导航（框架阶段仅占位） */
export function Rail() {
  const [active, setActive] = useState(0);

  return (
    <div className="rail">
      {ITEMS.map((item, i) => (
        <button
          key={item.title}
          className={`rail-btn${i === active ? " active" : ""}`}
          title={item.title}
          onClick={() => setActive(i)}
        >
          {item.icon}
        </button>
      ))}
      <div className="rail-spacer" />
      <button className="rail-btn" title="设置">⋯</button>
    </div>
  );
}
