# 用户自定义扩展方案设计

> 目标：让用户不修改 ShellBuddy 源码就能扩展能力。按「从零门槛到高自由度」分四层，逐层演进，不要一步到位。

## 1. 总体设计原则

1. **声明式优先**：能用配置解决的绝不写代码（覆盖 80% 需求）
2. **沙箱隔离**：用户代码永远跑在受限环境，不给文件系统/网络裸权限
3. **扩展即审计**：自定义工具执行的每条命令同样进哈希链
4. **与 AI 融合**：所有用户扩展自动变成 AI 可调用的工具（这是和传统软件扩展最大的区别）

## 2. 第一层：命令片段（Snippets）——零门槛

**形式**：JSON 配置，无代码。

```json
{
  "name": "查看端口占用",
  "command": "ss -tlnp | grep {{port}}",
  "group": "网络排查",
  "params": [{ "key": "port", "label": "端口号", "default": "8080" }]
}
```

- 侧栏「片段」面板：分组树 + 点击发送到当前终端（填参弹窗）
- 支持 `{{placeholder}}`；可导入/导出 JSON
- **AI 联动**：AI 排障时可以引用片段（作为 `run_snippet` 工具），也可以建议用户"保存为片段"

**实现工作量**：约 2 天。表 `snippets(id, name, command, group, params_json)`。

## 3. 第二层：自定义 AI 工具（推荐主打）——低门槛高回报

**这是本项目扩展体系的核心**：让用户把自己的脚本/接口注册成 AI 工具。

**形式**：JSON 声明 + 执行器模板。

```json
{
  "tools": [
    {
      "name": "nginx_reload",
      "description": "检查 nginx 配置语法并平滑重载（仅在配置正确时执行）",
      "device": "any",
      "confirm": true,
      "steps": ["nginx -t", "systemctl reload nginx"]
    },
    {
      "name": "query_zabbix",
      "description": "查询监控平台当前告警",
      "executor": "http",
      "url": "https://zabbix.example.com/api/alerts",
      "method": "GET"
    }
  ]
}
```

**实现要点**：
- 后端：`tools` 表或 `~/.shellbuddy/tools.json` 加载 → 合并进 `tool_schemas()` → `execute_tool()` 按声明执行（shell steps 走 `exec_in_shell`，逐条进审计链）
- `confirm: true` 强制走现有确认卡片流程
- `device: "any"` 时 AI 可传目标设备名
- LLM 只看到 `name + description + parameters`，用户写好 description，AI 就会用对——**工具的可用性取决于描述质量，文档里必须强调这点**

**价值**：企业可以把内部的发布脚本、工单接口、CMDB 查询接入，AI 立刻学会调用——这是 Xshell 类产品结构上永远做不到的事。

## 4. 第三层：脚本扩展（WASM 沙箱）——进阶

第二层是「命令编排」，如果需要**逻辑**（条件、循环、解析输出再决策），上脚本。

**选型对比**：

| 方案 | 优点 | 缺点 |
|---|---|---|
| **WASM (wasmtime)** | 完全沙箱、语言不限（Rust/Go 编译成 wasm）、性能好 | 用户写门槛高 |
| rquickjs (JS) | 用户群体广、上手快 | 沙箱逃逸风险需仔细配置 |
| Lua (mlua) | 轻量、生态成熟 | 用户面窄 |

**结论**：三层并存的务实做法——
- 大多数用户停在第二层（JSON 声明）
- 提供「用 AI 帮我写扩展」：用户描述需求 → AI 生成 WASM 插件源码 → 内置编译/装载流程。**用 AI 降低 WASM 的门槛**，形成闭环

WIT 接口草案：

```wit
package shellbuddy:plugin;
interface host {
  record exec-result { ok: bool, output: string }
  exec-on-device: func(device: string, command: string) -> exec-result;
  get-setting: func(key: string) -> option<string>;
}
world plugin {
  import host;
  export run: func(input: string) -> string;
}
```

宿主只暴露 `exec-on-device`（自动过黑名单 + 审计）和只读设置，**不暴露文件系统与任意网络**。

## 5. 第四层：主题/外观包——生态润滑剂

- 主题 = 一组 CSS 变量（已有三套内置，抽出为 JSON 即可用户自定义）
- 终端配色 = xterm theme JSON（可导入 iTerm2/Windows Terminal 的 .json 配色，零成本兼容生态）

## 6. 演进路线

| 阶段 | 内容 | 前置条件 |
|---|---|---|
| v0.3 | 片段库（第一层） | 无 |
| v0.4 | 自定义 AI 工具（第二层） | 工具执行已模块化（`tool_schemas`/`execute_tool`） |
| v0.5 | WASM 插件 + AI 生成插件（第三层） | 接口稳定、审计完善 |
| 持续 | 主题市场 | 社区形成后 |

**刻意不做**：开放式「执行任意用户代码」的插件商店。扩展生态的正确姿势是：声明式为主、沙箱为界、审计兜底。
