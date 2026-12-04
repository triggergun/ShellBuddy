<div align="center">

# ShellBuddy · AI Ops Workbench

**Cross-platform AI ops workbench: manage switches & servers from natural language. SSH/PTY terminal + AI copilot + config diff review. Built with Tauri, lightweight and resident.**

[![License: GPL-3.0](https://img.shields.io/badge/License-GPL--3.0-blue.svg)](./LICENSE)
[![Platform](https://img.shields.io/badge/Platform-Windows%20%7C%20Linux%20%7C%20macOS-brightgreen.svg)]()
[![Tauri](https://img.shields.io/badge/Built%20with-Tauri%202.0-24C8DB.svg)](https://tauri.app)
[![React](https://img.shields.io/badge/Frontend-React%2019-61DAFB.svg)]()

English | [简体中文](./README.zh-CN.md)

**GitHub**: [github.com/triggergun/ShellBuddy](https://github.com/triggergun/ShellBuddy)

</div>

---

> **Repo About description (copy-paste ready)**
>
> `Cross-platform AI ops workbench: manage switches & servers from natural language. SSH/PTY terminal + AI copilot + config diff review. Built with Tauri. GPL-3.0.`

## Introduction

ShellBuddy integrates the SSH client, AI chat and ops knowledge into a single window, so you never have to switch between tools. The AI follows a "**Retrieve → Generate → Verify → Human Confirm**" safety loop — it never writes raw CLI to devices directly. All change operations are presented with a diff and risk notes first, and only executed after explicit human confirmation.

## Features

- ✅ **Three-pane workbench**: asset tree (SQLite) / tabbed terminal / AI copilot / bottom log panel, dark ops-style UI
- ✅ **Local terminal**: `portable-pty` (Windows ConPTY / Unix PTY) + xterm.js, fully interactive
- ✅ **SSH remote sessions**: `russh` password auth + interactive PTY, credentials stored locally
- ✅ **Add / edit / delete devices**: dialog for address & credentials, auto-connect on save
- ✅ **Group management**: create / rename / delete groups via right-click
- ✅ **AI copilot (DeepSeek)**: integrates [DeepSeek](https://deepseek.com) (OpenAI-compatible); switch to any compatible service (Kimi / Qwen / OpenAI / local Ollama) with zero code changes
- ✅ **AI reads terminal context**: the AI can read recent output of a specified terminal and answers based on real device state instead of guessing
- ✅ **Theme switcher**: Dark+ / Light+ / Midnight, VSCode-style one-click switching with persistence
- ✅ **Resizable panels**: drag dividers like VSCode (sidebar / AI panel / bottom panel)
- ✅ **Explicit execution boundary**: bottom logs clearly mark "waiting for human confirmation · confirm-before-execute"
- ⬜ Data-driven config diff preview (AI verification layer producing real diffs)
- ⬜ SSH key auth / known_hosts fingerprint verification
- ⬜ NETCONF/YANG structured config channel
- ⬜ Monaco config editor / diff overlay
- ⬜ RAG retrieval layer: vendor manuals + running-config

## Tech Stack

| Layer | Choice |
| --- | --- |
| Desktop shell | Tauri 2.0 (small installer, low memory footprint) |
| Frontend | React 19 + TypeScript + Vite + Zustand |
| Terminal rendering | xterm.js |
| Local PTY | Rust `portable-pty` |
| Remote SSH | Rust `russh` (ring crypto backend, no NASM required) |
| Local storage | SQLite (`rusqlite`, bundled) |
| AI | Rust provider abstraction + DeepSeek / OpenAI-compatible API (`reqwest`) |

## Getting Started

```bash
# Clone
git clone https://github.com/triggergun/ShellBuddy.git
cd ShellBuddy

# Requirements: Node.js >= 18, stable Rust toolchain
npm install

# Development
npm run tauri dev

# Build for release
npm run tauri build
```

After the first launch: click `+` in the sidebar to add a server or switch (IP / port / username / password) to establish an SSH session; right-click a device to edit or delete it; click `⚙` in the AI panel header to enter your DeepSeek API key and start chatting.

## AI Service Configuration

| Setting | Default | Description |
| --- | --- | --- |
| API Key | empty | From the DeepSeek console (sk-…) |
| Base URL | `https://api.deepseek.com` | Any OpenAI-compatible endpoint |
| Model | `deepseek-chat` | e.g. `deepseek-reasoner`, `qwen-max`, local `llama3` (Ollama) |

## License & Commercial Licensing

This project is open-sourced under **[GPL-3.0](./LICENSE)**:

- Anyone may freely use, modify and distribute it, but **derivative works must also be licensed under GPL-3.0**;
- For **proprietary commercial licensing** (OEM, on-premise deployment, custom development), contact the author via the sponsorship channels below;
- Dual licensing (GPL + Commercial) is the recommended model for individual developers to protect their IP while earning revenue.

## Sponsorship

If ShellBuddy helps you, please consider sponsoring ongoing development:

- **GitHub Sponsors**: `https://github.com/sponsors/triggergun`
- **Ko-fi**: `https://ko-fi.com/<your-id>`
- **Afdian** (China): `https://afdian.net/a/<your-id>`

Stars, issues and PRs are also very welcome.

## Project Structure

Full directory documentation: [`doc/ai提示文档书.md`](./doc/ai提示文档书.md). Core layout:

```
shellbuddy/
├── src/                  # React frontend (components / stores / services / styles / types)
├── src-tauri/            # Rust backend (pty / ssh / ai / db / error)
├── doc/                  # Design docs
├── LICENSE               # GPL-3.0
└── README.md / README.zh-CN.md
```
