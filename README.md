# ShellBuddy · AI 运维工作台

面向 Windows / Linux / macOS 的多平台 AI 运维工具：通过自然语言完成**交换机配置**与**服务器运维**操作。AI 不直接「裸写 CLI」，而是遵循「检索 → 生成 → 验证 → 人工确认」的安全链路。

## 技术栈

| 层 | 选型 |
| --- | --- |
| 桌面外壳 | Tauri 2.0（安装包小、内存占用低，适合常驻运维工具） |
| 前端框架 | React 19 + TypeScript + Vite |
| 终端渲染 | xterm.js（+ fit / search / web-links 插件） |
| 本地 PTY | Rust `portable-pty`（Windows ConPTY / Unix PTY） |
| 远程 SSH | Rust `russh`（预留） |
| 状态与本地存储 | 前端 Zustand + 后端 SQLite（`rusqlite`） |
| AI 编排 | Rust 侧 Agent Loop（检索 → 生成 → 验证），前端只负责展示与确认 |

## 工程目录结构

```
shellbuddy/
├── doc/                          # 设计文档（界面原型、技术选型说明）
│   └── ai提示文档书.md
├── index.html                    # Vite 入口 HTML
├── package.json                  # 前端依赖与脚本（dev / build / tauri）
├── vite.config.ts                # Vite 构建配置（Tauri 适配：端口、target）
├── tsconfig.json                 # TypeScript 配置
├── .gitignore
│
├── src/                          # ===== React 前端 =====
│   ├── main.tsx                  # 应用入口（挂载根组件、加载全局样式）
│   ├── App.tsx                   # 根布局：标题栏 + 三栏主区 + 底部面板
│   ├── styles/
│   │   └── global.css            # 设计系统：主题变量 + 全部组件样式（深色运维风）
│   ├── types/
│   │   └── index.ts              # 共享类型：Device、ChatMessage、EnvMode
│   ├── stores/                   # Zustand 状态
│   │   ├── sessionStore.ts       #   环境模式（交换机/服务器）、设备列表、当前设备
│   │   └── aiStore.ts            #   AI 副驾对话状态与发送逻辑
│   ├── services/
│   │   └── tauri.ts              # 后端命令封装层（pty/ssh/ai），组件不直接 invoke
│   └── components/
│       ├── layout/
│       │   ├── TitleBar.tsx      # 顶部标题栏：品牌、模式切换、执行边界提示
│       │   ├── Rail.tsx          # 左侧 Activity Rail（功能导航，占位）
│       │   ├── SidePanel.tsx     # 资产库树：按分组展示设备，点击切换会话上下文
│       │   └── BottomPanel.tsx   # 底部面板：执行日志 / 任务追踪 / AI 验证记录
│       ├── workspace/
│       │   ├── Workspace.tsx     # 中间工作区：标签页 + 上下文条 + 终端 + Diff 条
│       │   ├── ContextBar.tsx    # 当前设备上下文条（名称/IP/类型/状态）
│       │   ├── TerminalView.tsx  # xterm.js 终端，接收 PTY 输出事件流
│       │   └── DiffBar.tsx       # 配置差异预览条（确认执行/打开/丢弃，占位）
│       └── ai/
│           └── AiCopilot.tsx     # AI 副驾面板：对话流 + 意图输入框
│
└── src-tauri/                    # ===== Rust 后端 =====
    ├── Cargo.toml                # Rust 依赖（tauri 2 / portable-pty / rusqlite / russh）
    ├── tauri.conf.json           # Tauri 配置：窗口、开发服务器、打包
    ├── build.rs                  # Tauri 构建脚本
    ├── capabilities/
    │   └── default.json          # IPC 能力权限清单（core:default）
    └── src/
        ├── main.rs               # 程序入口（release 下隐藏控制台窗口）
        ├── lib.rs                # Builder：初始化 DB、注册状态与全部命令
        ├── error.rs              # 统一错误类型 AppError / AppResult
        ├── pty/mod.rs            # 本地 PTY：spawn/write/resize/kill + 输出事件流
        ├── ssh/mod.rs            # SSH 远程会话（russh，预留 TODO）
        ├── ai/mod.rs             # AI Agent Loop（检索→生成→验证，预留 TODO）
        └── db/mod.rs             # SQLite 初始化、schema、种子设备、device_list 命令
```

## 快速开始

### 环境要求

- Node.js ≥ 18
- Rust（rustup）稳定版工具链
- Windows：WebView2（Win11 自带）；Linux：webkit2gtk；macOS：Xcode CLT

### 运行

```bash
# 1. 安装前端依赖
npm install

# 2. 开发模式（同时启动 Vite 与 Tauri 窗口）
npm run tauri dev

# 3. 打包发布
npm run tauri build
```

## 当前框架状态

已完成（可运行）：

- 三栏深色工作台 UI（资产树 / 终端 / AI 副驾 / 底部日志），与设计文档原型一致
- 本地 PTY 终端：`portable-pty` + xterm.js，真实可交互的本地 Shell
- SQLite 设备库：初始化、种子数据、`device_list` 命令，前端资产树已接入
- AI 副驾对话流：前后端命令链路已通（后端返回占位回复）

待实现（代码中已留 TODO）：

- [ ] `ssh/mod.rs`：基于 russh 的 SSH 会话（密码/密钥认证、厂商探测）
- [ ] `ai/mod.rs`：LLM Provider 接入、RAG 检索层（running-config + 厂商手册）、语法验证层、流式输出
- [ ] Diff 预览条数据化：由 AI 验证层产出真实 Diff，三档执行动作落地
- [ ] Monaco Editor 配置编辑器 / Diff overlay
- [ ] NETCONF/YANG 结构化配置通道
- [ ] 会话历史、AI 对话记录持久化（表结构已建好）
