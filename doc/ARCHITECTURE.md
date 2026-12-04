# ShellBuddy 架构文档

> 面向读者：贡献者 / 二次开发者。先讲清「现状为什么这样设计」，再给「演进怎么加」。
> 配套阅读：`AI-RESEARCH.md`（AI 能力路线）、`EXTENSIONS.md`（扩展体系）、`ROADMAP-VS-TRADITIONAL.md`（产品路线）。

## 1. 技术选型与理由

| 层 | 选型 | 为什么 |
|---|---|---|
| 应用框架 | **Tauri 2**（Rust 后端 + WebView 前端） | 安装包 < 15MB、内存占用低（对标 FinalShell 的核心卖点）；Rust 生态有 russh/rusqlite，SSH 与存储不用出进程 |
| 前端 | **React 19 + Zustand + Vite** | 无 Router 需求（单窗口工作台），Zustand 比 Redux 轻；Vite 秒级 HMR |
| 终端 | **xterm.js**（+ fit/search/web-links addon） | 浏览器生态最成熟的终端模拟器，VSCode 同款 |
| SSH | **russh 0.65**（纯 Rust） | 免去 ssh 二进制依赖，可编程控制通道（PTY、exec、隧道、SFTP 子系统） |
| SFTP | **russh-sftp 2** | 与 russh 共享连接，不额外建连 |
| 本地终端 | **portable-pty** | 无凭证设备走本地 Shell，同一套 xterm 视图 |
| 存储 | **SQLite（rusqlite bundled）** | 单文件、零运维；凭证/审计/会话全在本地 |
| AI 通信 | **reqwest**（OpenAI 兼容协议） | 直连 DeepSeek/Kimi/通义/Ollama，靠 `base_url` 抽象厂商 |

**刻意不引入的**：Electron（内存杀手）、远程账号体系（本地优先原则）、重型前端框架（不需要）。

## 2. 系统总览

```mermaid
flowchart LR
    subgraph FE["前端（WebView / React）"]
        UI[TitleBar / SidePanel / Workspace / AiCopilot / BottomPanel]
        ST[stores: session / ai / terminal / log]
        SVC[services/tauri.ts invoke 封装]
        UI --> ST --> SVC
    end

    subgraph BE["后端（Rust / Tauri Core）"]
        CMD[tauri commands]
        SSH[ssh:: SshManager 会话池]
        SFTP[sftp:: SftpManager]
        AI2[ai:: Agent Loop]
        DB[(db:: SQLite)]
        PTY[pty:: 本地终端]
    end

    SRV[(SSH 服务器)]
    LLM[(LLM API: DeepSeek / Ollama / ...)]

    SVC -- invoke --> CMD
    CMD --> SSH --> SRV
    CMD --> SFTP --> SRV
    CMD --> AI2 --> LLM
    AI2 --> SSH
    AI2 --> DB
    CMD --> DB
    CMD --> PTY
    SSH -- "emit ssh-output:{id}" --> ST
    PTY -- "emit pty-output:{id}" --> ST
    AI2 -- "emit ai-tool / ai-confirm" --> ST
```

三条数据通道：
1. **invoke（请求/响应）**：前端命令 → 后端执行 → 返回值
2. **emit（事件流）**：终端输出、AI 工具活动、确认请求等持续数据推送到前端
3. **直连**：AI → LLM API 走 reqwest（代理三级探测）；SSH → 服务器走 russh

## 3. 后端模块设计

```
src-tauri/src/
├── lib.rs          # 组装：manage 状态池 + 注册命令（唯一入口）
├── error.rs        # AppError 统一错误
├── db/mod.rs       # SQLite：SCHEMA、迁移、audit 哈希链
├── ssh/mod.rs      # SSH：会话池、连接、终端执行、ANSI 清理
├── sftp/mod.rs     # SFTP：会话缓存、目录/读写/分片上传
├── pty/mod.rs      # 本地终端（portable-pty）
└── ai/mod.rs       # Agent Loop、Provider、确认管理器、审计接入
```

### 3.1 状态池（lib.rs `.manage()`）

| 状态 | 类型 | 职责 |
|---|---|---|
| `Db` | `Mutex<Connection>` | SQLite 连接（std 锁，**不跨 await 持有**） |
| `SshManager` | `Mutex<HashMap<sid, SshSession>>` | SSH 会话池，key = `ssh-{device_id}` |
| `SftpManager` | 同上 | SFTP 客户端缓存（与 SSH 会话联动失效重建） |
| `PtyManager` | HashMap | 本地终端会话 |
| `ConfirmManager` | `Mutex<HashMap<id, oneshot::Sender<bool>>>` | AI 命令确认挂起点 |

**并发原则**：
- `std::sync::Mutex`（Db）只做同步短临界区，锁内不做 I/O 等待
- `tokio::sync::Mutex`（会话池）保护跨 await 的异步资源
- 会话池 key 统一 `ssh-{device_id}` → **一台设备一个连接**，终端、AI、SFTP 共享（心智模型：设备即会话）

### 3.2 SSH 模块（核心，选讲三个设计）

**① `connect_session()` 统一入口**：终端连接、AI 自动连接、SFTP 拉起全部走它（幂等：已连接直接返回）。改认证方式（密钥登录）只需改这一处。

```mermaid
sequenceDiagram
    participant C as 调用方(终端/AI/SFTP)
    participant CS as connect_session
    participant DB as SQLite
    participant S as 服务器
    C->>CS: device_id
    CS->>CS: 已存在会话? → 直接返回 sid（幂等）
    CS->>DB: device_credentials(device_id)
    CS->>S: TCP + 认证(密码/密钥)
    CS->>S: request_pty + request_shell
    CS->>CS: channel.split() → 读半部 spawn 后台循环
    Note over CS: 读循环三件事：<br/>① push_outbuf 环形缓存(64KB)<br/>② emit ssh-output:{sid}<br/>③ 断开时 emit ssh-exit:{sid}
    CS-->>C: session_id
```

**② 输出缓存（outbuf）**：AI「在终端执行命令」的实现基础。`exec_in_shell` 写入 Shell 输入 → 轮询 outbuf 直到连续 750ms 无新增（输出静止）→ 以执行前 200 字符尾部为增量基准提取本次输出 → `strip_ansi` 清洗。**AI 与用户看的是同一个流，这是「用户可见执行」的机制保证**。

**③ 危险命令拦截**：`is_dangerous_command` 黑名单在 `execute_tool` 入口处，先于确认卡片，AI 无法绕过。

### 3.3 AI 模块

```mermaid
flowchart TB
    REQ[AiChatRequest<br/>history+device+terminalContext] --> SP[system_prompt:<br/>角色+设备+工具规约+注入防御标注]
    SP --> LOOP{Agent Loop<br/>≤4 轮}
    LOOP --> LLM[OpenAiCompatProvider<br/>raw_turn: tools+messages]
    LLM -->|tool_calls| GUARD[黑名单检查]
    GUARD --> CONFIRM{ai_confirm_exec?}
    CONFIRM -->|是| CARD[emit ai-confirm<br/>挂起 oneshot ≤180s]
    CARD -->|approved| EXEC[exec_in_shell / db 操作]
    CONFIRM -->|否| EXEC
    EXEC --> AUDIT[(audit_log 哈希链)]
    EXEC --> EVT[emit ai-tool start/done]
    EXEC --> LOOP
    LOOP -->|final content| RES[返回 Markdown 文本]
```

关键决策：
- **Provider 抽象**（`ChatProvider` trait + OpenAI 兼容实现）：换厂商 = 改 base_url/model，非 OpenAI 协议再实现 trait
- **代理三级探测**（设置 > 环境变量 > Windows 注册表系统代理）+ 多链路回退（HTTP↔SOCKS → 直连）：解决代理软件环境必踩的坑
- **历史角色映射**：前端展示角色 `ai` ↔ 协议角色 `assistant`，在后端转换
- **工具结果同源双发**：`emit("ai-tool")` 与 `messages.push(tool)` 同源；前端工具卡片不回传给模型（不污染历史）

### 3.4 数据模型（SQLite）

```sql
devices(id, name, ip, port, kind[switch|server], grp, status)
credentials(device_id, username, password)   -- 明文存储，已知限制，路线图接入 Keychain
sessions(id, device_id, kind, created_at)
chat_messages(id, device_id, role, content, created_at)
settings(key, value)                          -- AI 配置 / 开关 / 代理
audit_log(id, ts, device, kind, content, prev_hash, hash)  -- hash = sha256(prev+device+kind+content+ts)
```

**迁移策略**：`CREATE TABLE IF NOT EXISTS` 幂等建表 + `migrate()` 处理旧库加列。**不引入 ORM/迁移框架**——表数量 < 10，徒增复杂度。

## 4. 前端设计

### 4.1 目录与职责

```
src/
├── App.tsx              # 布局骨架 + 面板拖拽（rAF 节流）+ 主题
├── stores/              # Zustand
│   ├── sessionStore.ts  # 设备/活动设备/布局尺寸/折叠态（localStorage 持久化）
│   ├── aiStore.ts       # 聊天消息/发送/确认回复/ai-tool 与 ai-confirm 监听
│   ├── terminalStore.ts # 终端会话注册与最近输出（供 AI 上下文）
│   └── logStore.ts      # 底部日志
├── services/tauri.ts    # 全部 invoke 调用的唯一封装层（类型化）
├── components/
│   ├── layout/          # TitleBar / Rail / SidePanel / BottomPanel / AuditPanel
│   ├── workspace/       # TerminalView(xterm) / FilePanel(树形 SFTP)
│   └── ai/              # AiCopilot / Markdown / AiSettingsDialog
└── styles/global.css    # 主题变量（三套）+ 全部样式
```

**原则**：
- **`services/tauri.ts` 是前后端唯一边界**——组件不直接 `invoke`，改后端命令签名只动一个文件
- **Store 之间不互写状态**：跨 store 协调用 `getState()` 读取（如 aiStore 读 sessionStore 的活动设备），避免循环依赖
- **事件监听集中在 store 初始化**（`initToolListener`），组件只消费状态

### 4.2 终端视图（TerminalView）

- 每个设备一个会话 id，xterm 实例与 `listen("ssh-output:{id}")` 绑定（本地设备走 `pty-output:{id}`）
- 主题切换 = 读 CSS 变量重建 xterm theme（**含 selection 颜色**——浅色主题必须显式指定，否则选区不可见）
- `Ctrl+Shift+C/V` 复制粘贴（Ctrl+C 保留为 SIGINT），经 `attachCustomKeyEventHandler` 拦截
- AI 在终端执行 → 命令与输出自然出现在此视图（与用户共享同一个流）

### 4.3 AI 聊天流的消息类型

`role: user | ai | tool | confirm` —— tool（🔧命令卡片）与 confirm（⚡确认卡片）是**本地渲染态**，发送历史时过滤掉，只回传 user/ai。保证「UI 表达自由」与「协议纯净」解耦。

## 5. 跨切面

### 5.1 安全架构

| 风险 | 防线 |
|---|---|
| AI 执行破坏性命令 | 黑名单（先于确认）+ 确认卡片（默认开，可关）+ 计划模式（未来） |
| **终端输出注入指令给 AI**（本项目特有高危面） | 工具结果「数据/指令分离」包裹标注、ANSI/零宽字符剥离、外联特征红色警告、输出截断（AI-RESEARCH §1.6） |
| 凭证泄露 | 当前明文 SQLite（已知限制）；路线图：OS Keychain / 主密码加密 |
| 扩展执行任意代码 | 分层扩展：声明式 JSON（无代码）→ WASM 沙箱（宿主只暴露 exec-on-device + 只读设置），杜绝裸代码插件 |
| 审计篡改 | 哈希链 hash=sha256(prev+...)，任何改动后续全部失配；JSONL 导出 git 留痕 |

### 5.2 错误处理约定

- 后端命令一律 `Result<T, String>`，错误消息**面向用户**（含诊断链与建议），前端直接展示
- 网络错误走 `describe_network_error` 展开完整 reqwest 错误链 + 分级建议
- 前端 `catch` 统一写 `logStore`（底部执行日志）+ 组件内展示

### 5.3 性能约定

- 拖拽 rAF 节流（终端 ResizeObserver 开销大，每帧一次布局更新）
- 终端输出环形缓存 64KB（内存上限可控）
- AI 历史 16 条 + 工具输出 4000 字符截断（token 预算）
- 文件上传 256KB 分片（IPC 稳定 + 进度可见）

## 6. 演进路线：新功能怎么加（架构预留的插槽）

| 功能 | 插槽 | 预估 |
|---|---|---|
| SSH 密钥登录 | `credentials` 加列 + `connect_session` 认证分支 + 设置 UI | 2–3 天 |
| 端口转发/隧道 | `SshSession` 增加 channel 容器 + `tunnels` 表 + 管理 UI（russh `direct_tcpip`） | 1 周 |
| 监控仪表盘 | 复用 `exec_in_shell` 定时只读轮询 → emit `metrics:{id}` → 前端图表 | 1 周 |
| 批量巡检 | `run_ssh_batch` 工具（tokio join 并发）→ 结构化汇总 | 3–4 天 |
| 设备记忆 | `device_facts` 表 + `remember_device_fact` 工具 + prompt 注入 | 3 天 |
| 自定义 AI 工具 | `tools` 声明加载 → 合并 `tool_schemas()` → `execute_tool` 分发 | 1 周 |
| MCP 接入 | 第三层扩展宿主实现 MCP server 协议 | 2 周 |

## 7. 测试策略（现状缺口 → 目标）

| 层 | 现状 | 目标 |
|---|---|---|
| Rust 单元测试 | 仅靠 cargo check | `strip_ansi` / `is_dangerous_command` / 哈希链校验 / 危险命令特征等纯函数补 `#[test]`（不依赖网络，成本低收益高） |
| Agent 回归 | 无 | `tests/agent/` 场景集：mock 设备 + 期望行为，脚本化跑评分（AI-RESEARCH §2.4） |
| 前端 | 无 | 先保证 `npm run build`（tsc 严格模式）进 CI；关键 store 逻辑可加 vitest |
| 手工冒烟 | 发布前 checklist（RELEASE.md §1.3） | 持续沿用 |

## 8. 已知技术债

1. **凭证明文入库**——v0.2 最高优先级换 Keychain
2. **`is_dangerous_command` 黑名单可被变形绕过**（如 `r m -rf`、变量拼接）——长期方案是语义审查（双 agent）+ 权限分级，黑名单只兜底
3. **AI 命令串行执行**——并发化见 AI-RESEARCH §1.2
4. **xterm 实例与 store 无生命周期管理**——设备删除后残留监听（量小，暂不影响）
5. **单窗口单终端**——多标签/分屏需要 TerminalView 改为实例化组件（React 已支持，改造成本可控）
