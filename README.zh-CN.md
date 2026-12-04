<div align="center">

# ShellBuddy · AI 运维工作台

**跨平台 AI 运维工作台：用自然语言管理交换机与服务器。SSH/PTY 终端 + AI 副驾 + 配置审查，Tauri 构建，轻量常驻。**

[![License: GPL-3.0](https://img.shields.io/badge/License-GPL--3.0-blue.svg)](./LICENSE)
[![Platform](https://img.shields.io/badge/Platform-Windows%20%7C%20Linux%20%7C%20macOS-brightgreen.svg)]()
[![Tauri](https://img.shields.io/badge/Built%20with-Tauri%202.0-24C8DB.svg)](https://tauri.app)
[![React](https://img.shields.io/badge/Frontend-React%2019-61DAFB.svg)]()

[English](./README.md) | 简体中文

**GitHub**：[github.com/triggergun/ShellBuddy](https://github.com/triggergun/ShellBuddy)

</div>

---

> **仓库 About 描述（复制粘贴用）**
>
> - 中文：`跨平台 AI 运维工作台：用自然语言管理交换机与服务器的终端工具。SSH/PTY 终端 + AI 副驾 + 配置 Diff 审查，Tauri 构建，轻量常驻。GPL-3.0 开源。`
> - English: `Cross-platform AI ops workbench: manage switches & servers from natural language. SSH/PTY terminal + AI copilot + config diff review. Built with Tauri. GPL-3.0.`

## 简介

ShellBuddy 把 SSH 客户端、AI 聊天框和运维知识整合进一个窗口，避免在多个工具间反复切换。AI 遵循「**检索 → 生成 → 验证 → 人工确认**」的安全链路，绝不直接对设备「裸写 CLI」——所有变更类操作都会先展示 Diff 与风险提示，人工确认后才执行。

## 功能特性

- ✅ **三栏工作台**：资产树（SQLite 存储）/ 多标签终端 / AI 副驾 / 底部日志，深色运维风格
- ✅ **本地终端**：`portable-pty`（Windows ConPTY / Unix PTY）+ xterm.js，真实可交互
- ✅ **SSH 远程会话**：`russh` 密码认证 + 交互式 PTY，账号密码入库管理
- ✅ **设备增删改**：对话框录入地址与凭证，保存后自动连接；右键可编辑、删除
- ✅ **分组管理**：右键新建 / 重命名 / 删除分组
- ✅ **AI 副驾（DeepSeek）**：接入 [DeepSeek](https://deepseek.com)（OpenAI 兼容协议），可一键切换任意兼容服务（Kimi / 通义 / OpenAI / 本地 Ollama），无需改代码
- ✅ **AI 读终端上下文**：AI 可读取指定终端的最近输出，基于真实设备状态回答，不凭空猜测
- ✅ **主题切换**：Dark+ / Light+ / Midnight 三套主题，VSCode 风格一键切换，自动记忆
- ✅ **面板可拖拽**：侧栏 / AI 栏 / 底部面板均可用分隔条拖拽调宽调高
- ✅ **执行边界显式化**：底部日志明确标记「等待人工确认 · 确认后执行」
- ⬜ 配置 Diff 预览数据化（AI 验证层产出真实 Diff，三档执行动作落地）
- ⬜ SSH 密钥认证 / known_hosts 主机指纹校验
- ⬜ NETCONF/YANG 结构化配置通道
- ⬜ Monaco 配置编辑器 / Diff overlay
- ⬜ RAG 检索层：厂商手册 + running-config

## 技术栈

| 层 | 选型 |
| --- | --- |
| 桌面外壳 | Tauri 2.0（安装包小、内存低，适合常驻运维工具） |
| 前端 | React 19 + TypeScript + Vite + Zustand |
| 终端渲染 | xterm.js |
| 本地 PTY | Rust `portable-pty` |
| 远程 SSH | Rust `russh`（ring 加密后端，免 NASM） |
| 本地存储 | SQLite（`rusqlite`，bundled） |
| AI | Rust Provider 抽象 + DeepSeek / OpenAI 兼容协议（`reqwest`） |

## 快速开始

```bash
# 克隆仓库
git clone https://github.com/triggergun/ShellBuddy.git
cd ShellBuddy

# 环境要求：Node.js ≥ 18、Rust 稳定版工具链
npm install

# 开发模式
npm run tauri dev

# 打包发布
npm run tauri build
```

首次运行后：点击侧栏 `+` 添加服务器（或交换机），填入 IP/端口/账号密码即可建立 SSH 会话；右键设备可编辑、删除；点击 AI 面板右上角 `⚙` 填入 DeepSeek API Key 开始 AI 对话。

## AI 服务配置

| 设置项 | 默认值 | 说明 |
| --- | --- | --- |
| API Key | 空 | DeepSeek 控制台申请（sk-…） |
| Base URL | `https://api.deepseek.com` | 任意 OpenAI 兼容服务地址 |
| Model | `deepseek-chat` | 模型名，如 `deepseek-reasoner`、`qwen-max`、本地 `llama3`（Ollama） |

## 开源协议与商业化

本项目采用 **[GPL-3.0](./LICENSE)** 协议开源：

- 任何个人或组织可自由使用、修改、分发，但**衍生作品必须以 GPL-3.0 开源**；
- 如需**闭源商业授权**（OEM、内网部署、二次开发），请通过下方赞助渠道或邮箱联系作者；
- 双重授权（GPL + Commercial）是个人开发者保护知识产权并获得回报的推荐模式。

## 赞助支持

如果 ShellBuddy 对你有帮助，欢迎赞助支持持续开发：

- **GitHub Sponsors**：`https://github.com/sponsors/triggergun`（在仓库设置中启用后自动展示按钮）
- **爱发电**（国内）：`https://afdian.net/a/<your-id>`
- **Ko-fi**：`https://ko-fi.com/<your-id>`

也欢迎 Star、提交 Issue 与 PR。

## 目录结构

完整目录说明见 [`doc/ai提示文档书.md`](./doc/ai提示文档书.md)，核心结构：

```
shellbuddy/
├── src/                  # React 前端（components / stores / services / styles / types）
├── src-tauri/            # Rust 后端（pty / ssh / ai / db / error）
├── doc/                  # 设计文档
├── LICENSE               # GPL-3.0
└── README.md / README.zh-CN.md
```
