# ShellBuddy 打包发布指南

> 适用版本：Tauri 2.x ·  Node.js ≥ 18 · Rust stable

## 1. 发布前准备

### 1.1 版本号与元数据

版本号需要**三处一致**（Tauri 会以 `tauri.conf.json` 为准同步生成安装包元数据）：

| 文件 | 字段 |
|---|---|
| `package.json` | `version` |
| `src-tauri/Cargo.toml` | `[package] version` |
| `src-tauri/tauri.conf.json` | `version` |

`tauri.conf.json` 关键字段检查：

```json
{
  "productName": "ShellBuddy",
  "identifier": "com.triggergun.shellbuddy",   // 唯一，勿用默认 localhost 前缀
  "bundle": {
    "active": true,
    "targets": ["nsis", "msi"],                // Windows 两种安装器
    "icon": ["icons/32x32.png", "icons/128x128.png", "icons/icon.ico"]
  }
}
```

### 1.2 应用图标

用项目根目录的 `app-icon.png`（1024×1024 透明底 PNG）一键生成全套平台图标：

```bash
npm run tauri icon app-icon.png
# 自动生成 src-tauri/icons/ 下 ico/icns/各尺寸 png
```

### 1.3 发布前检查清单

```bash
# 1. TypeScript 类型检查 + 前端构建
npm run build

# 2. Rust 全量编译（release 模式）
cd src-tauri && cargo build --release

# 3. 手工冒烟测试清单
#    [ ] SSH 连接 / 断开 / 重连
#    [ ] AI 对话 + 命令确认 + 终端执行
#    [ ] SFTP 上传/下载/树形浏览
#    [ ] 审计导出 JSONL
#    [ ] 浅色/深色/午夜三主题
#    [ ] 面板拖拽 + 双击复位
```

## 2. 打包命令

```bash
# Windows（当前开发环境）
npm run tauri build

# 产物位置 src-tauri/target/release/bundle/：
#   nsis/    ShellBuddy_0.1.0_x64-setup.exe    ← 推荐分发（安装向导）
#   msi/     ShellBuddy_0.1.0_x64_en-US.msi    ← 企业/域环境分发
#   可执行文件本体：src-tauri/target/release/ShellBuddy.exe（免安装绿色版）
```

### 2.1 交叉平台打包（本机无法直接出三平台包）

| 目标平台 | 方式 |
|---|---|
| Windows | 本机直接 `tauri build`，或 GitHub Actions（推荐） |
| Linux | GitHub Actions（`ubuntu-latest`），产物 `.deb` / `.rpm` / `.AppImage` |
| macOS | GitHub Actions（`macos-latest`），产物 `.dmg` / `.app`；签名需 Apple Developer 证书 |

### 2.2 NSIS 中文安装向导（可选）

`tauri.conf.json`：

```json
"bundle": {
  "windows": {
    "nsis": { "languages": ["SimpChinese", "English"], "displayLanguageSelector": true }
  }
}
```

## 3. GitHub Actions 三平台自动构建

在仓库创建 `.github/workflows/release.yml`，打 tag 即自动出全平台安装包并发布到 GitHub Release：

```yaml
name: Release
on:
  push:
    tags: ["v*"]

permissions:
  contents: write

jobs:
  build:
    strategy:
      fail-fast: false
      matrix:
        include:
          - platform: windows-latest
          - platform: ubuntu-latest
          - platform: macos-latest
    runs-on: ${{ matrix.platform }}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 20 }
      - uses: dtolnay/rust-toolchain@stable
      - name: Install Linux deps
        if: matrix.platform == 'ubuntu-latest'
        run: |
          sudo apt-get update
          sudo apt-get install -y libwebkit2gtk-4.1-dev libappindicator3-dev librsvg2-dev patchelf
      - run: npm ci
      - uses: tauri-apps/tauri-action@v0
        env:
          GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}
        with:
          tagName: ${{ github.ref_name }}
          releaseName: "ShellBuddy ${{ github.ref_name }}"
          releaseDraft: true        # 先出草稿，人工检查后 Publish
          prerelease: false
```

发布流程：改三处版本号 → `git tag v0.2.0 && git push --tags` → Actions 自动构建 → 到 Releases 检查草稿 → Publish。

## 4. 自动更新（可选，强烈建议）

Tauri 2 内置 updater 插件，用户端可自动升级：

```bash
# 生成签名密钥（只做一次，妥善保管私钥，公钥放代码里）
npx @tauri-apps/cli signer generate -w ~/.tauri/shellbuddy.key
```

```bash
npm i @tauri-apps/plugin-updater
```

`tauri.conf.json`：

```json
"plugins": {
  "updater": {
    "pubkey": "<上一步生成的公钥>",
    "endpoints": ["https://github.com/triggergun/ShellBuddy/releases/latest/download/latest.json"]
  }
}
```

tauri-action 会自动生成签名包与 `latest.json`，老版本客户端即可收到更新提示。

## 5. 体积与性能优化（Tauri 的卖点，别浪费）

- 已使用 `default-features = false` 的 russh，保持即可；不要随意加回全特性
- `cargo build --release` 默认开优化；可再压体积：`Cargo.toml` 加
  ```toml
  [profile.release]
  lto = true
  codegen-units = 1
  strip = true
  ```
  实测通常可减 20–30%
- 前端检查产物大小：`npm run build` 后看 vite 输出，xterm 是大头（约 300KB gzip 前），已按需引入 addon，保持现状
- 对比数据（写给用户看）：Electron 同类产品安装包 80–150MB / 内存 300MB+；Tauri 典型安装包 < 15MB / 空闲内存 < 100MB —— 这是宣发核心数字，建议在 README 放实测截图

## 6. 发布渠道

| 渠道 | 说明 |
|---|---|
| GitHub Releases | 主渠道，README 挂下载徽章 |
| 国内镜像 | Gitee Release / 蓝奏云 / 阿里云 OSS（国内下载 GitHub 慢） |
| winget | 提交 manifest 到 microsoft/winget-pkgs，Windows 用户 `winget install ShellBuddy` |
| Homebrew Cask | macOS 用户 `brew install --cask shellbuddy` |

> 安全说明（对外宣称口径）：密码明文存 SQLite 是已知限制，README 已注明「生产环境建议接入 OS Keychain」。v0.2 路线图第一项应完成 Keychain 接入后再大范围宣发。
