import { useState } from "react";

/** 代码块：语言标签 + 一键复制 */
function CodeBlock({ lang, code }: { lang: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* 剪贴板不可用时忽略 */
    }
  };

  return (
    <div className="md-code">
      <div className="md-code-head">
        <span>{lang || "code"}</span>
        <button onClick={copy}>{copied ? "✓ 已复制" : "复制"}</button>
      </div>
      <pre>
        <code>{code}</code>
      </pre>
    </div>
  );
}

/** 行内格式：`code` 与 **bold** */
function renderInline(text: string, keyPrefix: string) {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).filter(Boolean);
  return parts.map((p, i) => {
    if (p.startsWith("`") && p.endsWith("`")) {
      return <code key={`${keyPrefix}-${i}`} className="md-inline-code">{p.slice(1, -1)}</code>;
    }
    if (p.startsWith("**") && p.endsWith("**")) {
      return <strong key={`${keyPrefix}-${i}`}>{p.slice(2, -2)}</strong>;
    }
    return <span key={`${keyPrefix}-${i}`}>{p}</span>;
  });
}

/** 拆分表格行：| a | b | → ["a", "b"] */
const splitRow = (line: string) =>
  line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());

/** 表格分隔行：|---|---| 或 |:--:|--:| */
const isTableDivider = (line: string) => /^\s*\|[\s:|-]+\|?\s*$/.test(line) && line.includes("-");

/**
 * 轻量 Markdown 渲染（无第三方依赖）：
 * 支持 ``` 代码块（带复制）、`行内代码`、**加粗**、- 列表、表格、换行。
 */
export function Markdown({ content }: { content: string }) {
  // 按 ``` 围栏切分
  const segments = content.split(/```(\w*)\n?([\s\S]*?)```/g);
  const nodes: React.ReactNode[] = [];

  for (let i = 0; i < segments.length; i += 3) {
    const text = segments[i];
    const lang = segments[i + 1];
    const code = segments[i + 2];

    if (text.trim()) {
      const lines = text.split("\n");
      let j = 0;
      while (j < lines.length) {
        const line = lines[j];
        const trimmed = line.trim();

        // 空行跳过
        if (!trimmed) {
          j++;
          continue;
        }

        // 表格：当前行以 | 开头，且下一行是分隔行
        if (
          trimmed.startsWith("|") &&
          j + 1 < lines.length &&
          isTableDivider(lines[j + 1])
        ) {
          const headers = splitRow(trimmed);
          const rows: string[][] = [];
          let k = j + 2;
          while (k < lines.length && lines[k].trim().startsWith("|")) {
            rows.push(splitRow(lines[k]));
            k++;
          }
          nodes.push(
            <div className="md-table-wrap" key={`tb-${i}-${j}`}>
              <table className="md-table">
                <thead>
                  <tr>
                    {headers.map((h, hi) => (
                      <th key={hi}>{renderInline(h, `th-${i}-${j}-${hi}`)}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, ri) => (
                    <tr key={ri}>
                      {r.map((c, ci) => (
                        <td key={ci}>{renderInline(c, `td-${i}-${j}-${ri}-${ci}`)}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
          j = k;
          continue;
        }

        // 无序列表
        if (/^[-*•]\s+/.test(trimmed)) {
          nodes.push(
            <div className="md-li" key={`l-${i}-${j}`}>
              <span className="md-li-dot">•</span>
              <span>{renderInline(trimmed.replace(/^[-*•]\s+/, ""), `li-${i}-${j}`)}</span>
            </div>
          );
          j++;
          continue;
        }

        // 普通段落
        nodes.push(<div key={`t-${i}-${j}`}>{renderInline(line, `t-${i}-${j}`)}</div>);
        j++;
      }
    }
    if (code !== undefined) {
      nodes.push(
        <CodeBlock key={`c-${i}`} lang={lang} code={code.replace(/\n$/, "")} />
      );
    }
  }

  return <div className="md">{nodes}</div>;
}
