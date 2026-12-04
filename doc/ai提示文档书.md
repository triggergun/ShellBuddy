# 目的
我要做一个shellbuddy。适合windows、linux、mac的多平台。通过ai实现交换机的配置。服务器运维配置。请给出界面长什么样？参考codeBuddy的技术站给出ui界面长什么样比较合理。



# 界面
参考用

```html
<!DOCTYPE html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>ShellBuddy · AI 运维工作台</title>
    <style>
      :root {
        --bg-app: #0e1116;
        --bg-rail: #12161d;
        --bg-side: #161b23;
        --bg-panel: #1b212b;
        --bg-elevated: #202836;
        --bg-hover: #252e3d;
        --border: #2a3342;
        --border-soft: #232b38;
        --text: #d7dee9;
        --text-dim: #8b97a8;
        --text-faint: #5c6878;
        --accent: #5b9dff;
        --accent-soft: rgba(91, 157, 255, 0.12);
        --green: #3dd68c;
        --amber: #f5b544;
        --red: #f06a6a;
        --purple: #a78bfa;
        --mono: "SFMono-Regular", "Cascadia Code", "JetBrains Mono", Consolas, monospace;
        --sans: -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
        --radius: 8px;
        --radius-sm: 5px;
      }
      * { box-sizing: border-box; margin: 0; padding: 0; }
      body {
        background: var(--bg-app);
        color: var(--text);
        font-family: var(--sans);
        font-size: 13px;
        height: 100vh;
        overflow: hidden;
        display: flex;
        flex-direction: column;
        -webkit-font-smoothing: antialiased;
      }
      button { font-family: inherit; cursor: pointer; border: none; background: none; color: inherit; }
      ::-webkit-scrollbar { width: 8px; height: 8px; }
      ::-webkit-scrollbar-thumb { background: #2d3748; border-radius: 4px; }
      ::-webkit-scrollbar-track { background: transparent; }

      /* ===== 顶部标题栏 ===== */
      .titlebar {
        height: 42px;
        background: var(--bg-rail);
        border-bottom: 1px solid var(--border);
        display: flex;
        align-items: center;
        padding: 0 14px;
        gap: 16px;
        flex-shrink: 0;
      }
      .brand { display: flex; align-items: center; gap: 9px; font-weight: 650; font-size: 14px; letter-spacing: .2px; }
      .brand-mark {
        width: 24px; height: 24px; border-radius: 7px;
        background: linear-gradient(135deg, #5b9dff, #a78bfa);
        display: grid; place-items: center;
        font-size: 11px; font-weight: 800; color: #fff;
        font-family: var(--mono);
      }
      .brand span { color: var(--text-dim); font-weight: 400; font-size: 12px; margin-left: 2px; }
      .env-switch {
        display: flex; background: var(--bg-panel); border-radius: var(--radius-sm);
        border: 1px solid var(--border); padding: 2px;
      }
      .env-switch button {
        padding: 4px 12px; border-radius: 4px; font-size: 12px; color: var(--text-dim);
        display: flex; align-items: center; gap: 6px;
      }
      .env-switch button.active { background: var(--bg-elevated); color: var(--text); box-shadow: 0 1px 2px rgba(0,0,0,.3); }
      .env-switch .dot { width: 6px; height: 6px; border-radius: 50%; }
      .dot.switch-device { background: var(--amber); }
      .dot.server-device { background: var(--green); }
      .titlebar-spacer { flex: 1; }
      .exec-boundary {
        display: flex; align-items: center; gap: 6px;
        background: rgba(245, 181, 68, .08);
        border: 1px solid rgba(245, 181, 68, .25);
        border-radius: 20px; padding: 4px 11px; font-size: 11px; color: var(--amber);
        }
  .exec-boundary .lock { font-size: 10px; }
  .win-controls { display: flex; gap: 14px; margin-left: 4px; color: var(--text-faint); font-size: 12px; }

  /* ===== 主布局 ===== */
  .shell { display: flex; flex: 1; min-height: 0; }

  /* Activity Rail */
  .rail {
    width: 48px; background: var(--bg-rail); border-right: 1px solid var(--border);
    display: flex; flex-direction: column; align-items: center; padding: 8px 0; gap: 2px;
    flex-shrink: 0;
  }
  .rail-btn {
    width: 36px; height: 36px; border-radius: 8px; display: grid; place-items: center;
    color: var(--text-faint); font-size: 16px; position: relative;
  }
  .rail-btn:hover { background: var(--bg-hover); color: var(--text-dim); }
  .rail-btn.active { color: var(--accent); background: var(--accent-soft); }
  .rail-btn.active::before {
    content: ""; position: absolute; left: -6px; top: 8px; bottom: 8px;
    width: 2px; background: var(--accent); border-radius: 2px;
  }
  .rail-spacer { flex: 1; }

  /* Side Panel */
  .side {
    width: 252px; background: var(--bg-side); border-right: 1px solid var(--border);
    display: flex; flex-direction: column; flex-shrink: 0;
  }
  .side-head {
    padding: 12px 14px 8px; font-size: 11px; font-weight: 600;
    color: var(--text-faint); text-transform: uppercase; letter-spacing: .7px;
    display: flex; align-items: center; justify-content: space-between;
  }
  .side-head .add { color: var(--text-faint); font-size: 15px; }
  .search-box {
    margin: 0 12px 10px; background: var(--bg-panel); border: 1px solid var(--border);
    border-radius: var(--radius-sm); padding: 7px 10px; display: flex; align-items: center; gap: 7px;
    color: var(--text-faint); font-size: 12px;
  }
  .tree { flex: 1; overflow-y: auto; padding: 0 8px 8px; }
  .tree-group { margin-bottom: 6px; }
  .tree-group-label {
    font-size: 11px; font-weight: 600; color: var(--text-dim);
    padding: 7px 8px 5px; display: flex; align-items: center; gap: 6px;
  }
  .tree-item {
    display: flex; align-items: center; gap: 9px; padding: 7px 8px;
    border-radius: var(--radius-sm); color: var(--text-dim); font-size: 12.5px;
    cursor: default;
  }
  .tree-item:hover { background: var(--bg-hover); color: var(--text); }
  .tree-item.active { background: var(--accent-soft); color: var(--text); }
  .tree-item .ico { font-size: 13px; width: 16px; text-align: center; opacity: .85; }
  .tree-item .meta { margin-left: auto; font-size: 10px; color: var(--text-faint); font-family: var(--mono); }
  .tree-item .status { width: 6px; height: 6px; border-radius: 50%; background: var(--green); }
  .tree-item .status.warn { background: var(--amber); }

  /* ===== 中间工作区 ===== */
  .workspace { flex: 1; display: flex; flex-direction: column; min-width: 0; background: var(--bg-panel); }

  .tabs {
    height: 38px; background: var(--bg-side); border-bottom: 1px solid var(--border);
    display: flex; align-items: stretch; overflow-x: auto; flex-shrink: 0;
  }
  .tab {
    padding: 0 14px; display: flex; align-items: center; gap: 7px;
    font-size: 12px; color: var(--text-dim); border-right: 1px solid var(--border-soft);
    white-space: nowrap;
  }
  .tab.active { background: var(--bg-panel); color: var(--text); box-shadow: inset 0 -1px 0 var(--bg-panel), inset 0 1px 0 var(--accent); }
  .tab .close { color: var(--text-faint); font-size: 14px; margin-left: 4px; }
  .tab-add { padding: 0 12px; color: var(--text-faint); font-size: 16px; display: flex; align-items: center; }

  /* 上下文条 */
  .ctx-bar {
    height: 34px; border-bottom: 1px solid var(--border-soft);
    display: flex; align-items: center; padding: 0 14px; gap: 18px;
    font-size: 11.5px; color: var(--text-dim); flex-shrink: 0; overflow-x: auto;
  }
  .ctx-item { display: flex; align-items: center; gap: 5px; white-space: nowrap; }
  .ctx-item strong { color: var(--text); font-weight: 500; font-family: var(--mono); font-size: 11px; }
  .ctx-sep { width: 1px; height: 12px; background: var(--border); }
  .metric-bar { width: 44px; height: 4px; background: var(--bg-elevated); border-radius: 2px; overflow: hidden; }
  .metric-fill { height: 100%; border-radius: 2px; }

  /* 终端 / 配置区 */
  .stage { flex: 1; display: flex; flex-direction: column; min-height: 0; }
  .terminal {
    flex: 1; background: #0b0e12; padding: 14px 16px; overflow-y: auto;
    font-family: var(--mono); font-size: 12.5px; line-height: 1.72; color: #c6d0dc;
    min-height: 0;
  }
  .terminal .prompt { color: var(--green); }
  .terminal .path { color: var(--accent); }
  .terminal .cmd { color: #e6edf5; }
  .terminal .out { color: var(--text-dim); }
  .terminal .hl { color: var(--amber); }
  .terminal .err { color: var(--red); }
  .terminal .comment { color: var(--text-faint); font-style: italic; }
  .terminal .cursor {
    display: inline-block; width: 7px; height: 14px; background: var(--accent);
    vertical-align: text-bottom; margin-left: 1px; animation: blink 1.1s step-end infinite;
  }
  @keyframes blink { 50% { opacity: 0; } }

  .term-input-line { display: flex; align-items: center; padding: 9px 16px; border-top: 1px solid var(--border-soft); background: #0b0e12; font-family: var(--mono); font-size: 12.5px; }
  .term-input-line .prompt { color: var(--green); margin-right: 6px; }
  .term-input-line input {
    flex: 1; background: transparent; border: none; outline: none; color: var(--text);
    font-family: var(--mono); font-size: 12.5px;
  }
  .term-input-line .hint { color: var(--text-faint); font-size: 11px; }

  /* 交换机模式：配置差异预览条 */
  .diff-bar {
    display: none; padding: 10px 14px; background: rgba(245, 181, 68, .06);
    border-top: 1px solid rgba(245, 181, 68, .2); font-family: var(--mono);
    font-size: 11.5px; line-height: 1.6; flex-shrink: 0;
  }
  .diff-bar.visible { display: block; }
  .diff-bar .label { color: var(--amber); font-size: 10px; font-family: var(--sans); text-transform: uppercase; letter-spacing: .5px; margin-bottom: 5px; }
  .diff-line.add { color: var(--green); }
  .diff-line.del { color: var(--red); }
  .diff-actions { display: flex; gap: 8px; margin-top: 8px; }
  .btn-sm {
    padding: 4px 11px; border-radius: 4px; font-size: 11px; border: 1px solid var(--border);
    color: var(--text-dim); background: var(--bg-elevated);
  }
  .btn-sm.primary { background: var(--accent); color: #fff; border-color: var(--accent); }
  .btn-sm.danger { color: var(--red); border-color: rgba(240, 106, 106, .3); }

  /* ===== AI 副驾 ===== */
  .ai {
    width: 340px; background: var(--bg-side); border-left: 1px solid var(--border);
    display: flex; flex-direction: column; flex-shrink: 0;
  }
  .ai-head {
    padding: 11px 14px; border-bottom: 1px solid var(--border);
    display: flex; align-items: center; gap: 9px;
  }
  .ai-avatar {
    width: 26px; height: 26px; border-radius: 7px;
    background: linear-gradient(135deg, #a78bfa, #5b9dff);
    display: grid; place-items: center; font-size: 12px; font-weight: 700; color: #fff;
  }
  .ai-head-title { font-size: 12.5px; font-weight: 600; }
  .ai-head-sub { font-size: 10.5px; color: var(--text-faint); margin-top: 1px; }
  .ai-head .more { margin-left: auto; color: var(--text-faint); font-size: 16px; }
  .ai-context {
    padding: 8px 14px; font-size: 11px; color: var(--text-dim);
    background: rgba(91, 157, 255, .05); border-bottom: 1px solid var(--border-soft);
    display: flex; align-items: center; gap: 6px;
  }
  .ai-context .pin { color: var(--accent); font-size: 10px; }
  .ai-messages { flex: 1; overflow-y: auto; padding: 12px 14px; display: flex; flex-direction: column; gap: 12px; }
  .msg { display: flex; flex-direction: column; gap: 5px; }
  .msg-role { font-size: 10px; font-weight: 600; color: var(--text-faint); text-transform: uppercase; letter-spacing: .5px; }
  .msg.user .msg-role { color: var(--accent); }
  .msg-body { font-size: 12.5px; line-height: 1.65; color: var(--text-dim); }
  .msg.user .msg-body {
    background: var(--bg-elevated); border-radius: var(--radius); padding: 9px 11px; color: var(--text);
  }
  .msg.ai .msg-body { padding: 0 2px; }
  .code-block {
    background: #0b0e12; border: 1px solid var(--border); border-radius: var(--radius-sm);
    padding: 9px 11px; font-family: var(--mono); font-size: 11.5px; line-height: 1.6;
    color: #c6d0dc; margin-top: 6px; overflow-x: auto; white-space: pre;
  }
  .code-block .kw { color: var(--purple); }
  .code-block .str { color: var(--green); }
  .ai-risk {
    display: flex; align-items: flex-start; gap: 7px; margin-top: 8px;
    padding: 8px 10px; border-radius: var(--radius-sm);
    background: rgba(245, 181, 68, .07); border: 1px solid rgba(245, 181, 68, .2);
    font-size: 11px; color: var(--amber); line-height: 1.5;
  }
  .ai-actions { display: flex; gap: 6px; margin-top: 8px; flex-wrap: wrap; }
  .ai-input-area { padding: 10px 14px 12px; border-top: 1px solid var(--border); }
  .ai-input-wrap {
    background: var(--bg-panel); border: 1px solid var(--border); border-radius: var(--radius);
    padding: 9px 11px;
  }
  .ai-input-wrap:focus-within { border-color: var(--accent); }
  .ai-input-wrap textarea {
    width: 100%; background: transparent; border: none; outline: none; resize: none;
    color: var(--text); font-family: var(--sans); font-size: 12.5px; line-height: 1.5;
    height: 42px;
  }
  .ai-input-wrap textarea::placeholder { color: var(--text-faint); }
  .ai-input-toolbar { display: flex; align-items: center; margin-top: 6px; gap: 8px; }
  .chip {
    padding: 2px 8px; border-radius: 10px; font-size: 10px; background: var(--bg-elevated);
    color: var(--text-dim); border: 1px solid var(--border-soft);
  }
  .chip.active { color: var(--accent); border-color: rgba(91, 157, 255, .3); background: var(--accent-soft); }
  .send-btn {
    margin-left: auto; width: 28px; height: 28px; border-radius: 7px;
    background: var(--accent); color: #fff; display: grid; place-items: center; font-size: 13px;
  }

  /* ===== 底部面板 ===== */
  .bottom {
    height: 132px; background: var(--bg-rail); border-top: 1px solid var(--border);
    display: flex; flex-direction: column; flex-shrink: 0;
  }
  .bottom-tabs {
    height: 30px; display: flex; align-items: stretch; padding: 0 10px; gap: 2px;
    border-bottom: 1px solid var(--border-soft);
  }
  .btab {
    padding: 0 12px; font-size: 11px; color: var(--text-faint); display: flex; align-items: center;
    border-bottom: 2px solid transparent;
  }
  .btab.active { color: var(--text); border-bottom-color: var(--accent); }
  .bottom-body { flex: 1; overflow-y: auto; padding: 6px 14px; font-family: var(--mono); font-size: 11.5px; line-height: 1.65; color: var(--text-dim); }
  .log-line { display: flex; gap: 12px; white-space: nowrap; }
  .log-time { color: var(--text-faint); flex-shrink: 0; }
  .log-level { width: 44px; flex-shrink: 0; font-weight: 600; }
  .log-level.info { color: var(--accent); }
  .log-level.ok { color: var(--green); }
  .log-level.warn { color: var(--amber); }

  /* 响应式 */
  @media (max-width: 1180px) {
    .ai { width: 300px; }
    .side { width: 220px; }
  }
</style>
</head>
<body>

<!-- 标题栏 -->
<div class="titlebar">
  <div class="brand">
    <div class="brand-mark">&gt;_</div>
    ShellBuddy <span>AI Ops Workbench</span>
  </div>
  <div class="env-switch" id="envSwitch">
    <button class="active" data-env="switch">
      <span class="dot switch-device"></span> 交换机
    </button>
    <button data-env="server">
      <span class="dot server-device"></span> 服务器
    </button>
  </div>
  <div class="titlebar-spacer"></div>
  <div class="exec-boundary">
    <span class="lock">🔒</span> 执行边界：确认后执行
  </div>
  <div class="win-controls">— □ ×</div>
</div>

<div class="shell">

  <!-- Activity Rail -->
  <div class="rail">
    <button class="rail-btn active" title="资产">◈</button>
    <button class="rail-btn" title="终端">⌨</button>
    <button class="rail-btn" title="配置">⚙</button>
    <button class="rail-btn" title="知识库">▤</button>
    <button class="rail-btn" title="任务">▷</button>
    <div class="rail-spacer"></div>
    <button class="rail-btn" title="设置">⋯</button>
  </div>

  <!-- Side Panel: 资产库 -->
  <div class="side">
    <div class="side-head">
      <span>资产 / 设备</span>
      <button class="add">+</button>
    </div>
    <div class="search-box">
      <span>⌕</span> 搜索主机、设备、IP…
    </div>
    <div class="tree">
      <div class="tree-group">
        <div class="tree-group-label">▾ 数据中心 · 核心</div>
        <div class="tree-item active">
          <span class="ico">▣</span> core-sw-01
          <span class="status"></span>
          <span class="meta">10.0.1.1</span>
        </div>
        <div class="tree-item">
          <span class="ico">▣</span> core-sw-02
          <span class="status"></span>
          <span class="meta">10.0.1.2</span>
        </div>
        <div class="tree-item">
          <span class="ico">▣</span> border-fw-01
          <span class="status warn"></span>
          <span class="meta">10.0.1.254</span>
        </div>
      </div>
      <div class="tree-group">
        <div class="tree-group-label">▾ 生产 · 服务器</div>
        <div class="tree-item">
          <span class="ico">▤</span> prod-app-01
          <span class="status"></span>
          <span class="meta">10.0.20.11</span>
        </div>
        <div class="tree-item">
          <span class="ico">▤</span> prod-db-01
          <span class="status warn"></span>
          <span class="meta">10.0.20.21</span>
        </div>
        <div class="tree-item">
          <span class="ico">▤</span> prod-cache-01
          <span class="status"></span>
          <span class="meta">10.0.20.31</span>
        </div>
      </div>
      <div class="tree-group">
        <div class="tree-group-label">▸ 测试 · 实验室</div>
      </div>
    </div>
  </div>

  <!-- 主工作区 -->
  <div class="workspace">
    <div class="tabs">
      <div class="tab active">core-sw-01 · Console <span class="close">×</span></div>
      <div class="tab">prod-app-01 · SSH <span class="close">×</span></div>
      <button class="tab-add">+</button>
    </div>

    <!-- 上下文条（随交换机/服务器模式变化） -->
    <div class="ctx-bar" id="ctxBar">
      <!-- JS 注入 -->
    </div>

    <div class="stage">
      <!-- 终端 -->
      <div class="terminal" id="terminal">
        <!-- 交换机模式内容 -->
        <div id="termSwitch">
          <div><span class="prompt">core-sw-01#</span> <span class="cmd">show running-config interface Vlan100</span></div>
          <div class="out">interface Vlan100</div>
          <div class="out"> description office-users</div>
          <div class="out"> ip address <span class="hl">10.10.100.1/24</span></div>
          <div class="out"> no shutdown</div>
          <div>&nbsp;</div>
          <div class="comment"># AI 待执行变更 · 基于意图：“把 Vlan100 网关改成 .254”</div>
          <div class="out">- ip address 10.10.100.1/24</div>
          <div><span class="hl">+ ip address 10.10.100.254/24</span></div>
          <div>&nbsp;</div>
          <div><span class="prompt">core-sw-01#</span> <span class="cursor"></span></div>
        </div>
        <!-- 服务器模式内容（默认隐藏） -->
        <div id="termServer" style="display:none;">
          <div><span class="prompt">root@prod-app-01:~#</span> <span class="cmd">systemctl status nginx --no-pager</span></div>
          <div class="out">● nginx.service - A high performance web server</div>
          <div class="out">   Loaded: loaded (/lib/systemd/system/nginx.service; enabled)</div>
          <div class="out">   Active: <span class="hl">active (running)</span> since Wed 2026-11-17 09:12:04 UTC</div>
          <div class="out">     Docs: man:nginx(8)</div>
          <div class="out"> Main PID: 1842 (nginx)</div>
          <div class="out">    Tasks: 5 (limit: 4915)</div>
          <div class="out">   Memory: 12.4M</div>
          <div>&nbsp;</div>
          <div><span class="prompt">root@prod-app-01:~#</span> <span class="cursor"></span></div>
        </div>
      </div>

      <!-- 交换机差异预览条 -->
      <div class="diff-bar visible" id="diffBar">
        <div class="label">待提交配置差异 · Vlan100</div>
        <div class="diff-line del">- ip address 10.10.100.1/24</div>
        <div class="diff-line add">+ ip address 10.10.100.254/24</div>
        <div class="diff-actions">
          <button class="btn-sm primary">确认执行</button>
          <button class="btn-sm">在编辑器中打开</button>
          <button class="btn-sm danger">丢弃</button>
        </div>
      </div>

      <div class="term-input-line">
        <span class="prompt" id="inputPrompt">core-sw-01#</span>
        <input type="text" placeholder="输入命令，或让 AI 帮你翻译意图…" />
        <span class="hint">⏎ 执行 · ⇧⏎ 换行</span>
      </div>
    </div>
  </div>

  <!-- AI 副驾 -->
  <div class="ai">
    <div class="ai-head">
      <div class="ai-avatar">AI</div>
      <div>
        <div class="ai-head-title">ShellBuddy Copilot</div>
        <div class="ai-head-sub" id="aiSub">上下文：core-sw-01 · Vlan100</div>
      </div>
      <button class="more">⋯</button>
    </div>
    <div class="ai-context">
      <span class="pin">◆</span> 已固定当前设备上下文 · <span id="aiCtxName">core-sw-01</span>
    </div>
    <div class="ai-messages">
      <div class="msg user">
        <div class="msg-role">你</div>
        <div class="msg-body">把 Vlan100 的网关地址改成 10.10.100.254，然后确认接口状态。</div>
      </div>
      <div class="msg ai">
        <div class="msg-role">ShellBuddy</div>
        <div class="msg-body">
          已根据当前设备 <strong>core-sw-01</strong> 生成配置变更。该设备为 Cisco IOS-XE，Vlan100 当前网关为 <code>10.10.100.1/24</code>。
          <div class="code-block"><span class="kw">configure terminal</span>
interface Vlan100
 ip address <span class="str">10.10.100.254 255.255.255.0</span>
end
<span class="kw">write memory</span></div>
          <div class="ai-risk">⚠ 变更将短暂中断 Vlan100 的网关可达性。建议在维护窗口执行，或先确认无活跃管理连接依赖该地址。</div>
          <div class="ai-actions">
            <button class="btn-sm primary">应用到终端</button>
            <button class="btn-sm">仅查看 Diff</button>
            <button class="btn-sm">解释风险</button>
          </div>
        </div>
      </div>
    </div>
    <div class="ai-input-area">
      <div class="ai-input-wrap">
        <textarea placeholder="用自然语言描述意图，例如：检查所有 Trunk 口的 native vlan 一致性…"></textarea>
        <div class="ai-input-toolbar">
          <span class="chip active">⚡ 读终端上下文</span>
          <span class="chip">📎 引用选中输出</span>
          <button class="send-btn">↑</button>
        </div>
      </div>
    </div>
  </div>

</div>

<!-- 底部面板 -->
<div class="bottom">
  <div class="bottom-tabs">
    <button class="btab active">执行日志</button>
    <button class="btab">任务追踪</button>
    <button class="btab">AI 验证记录</button>
  </div>
  <div class="bottom-body">
    <div class="log-line"><span class="log-time">09:42:11</span><span class="log-level info">INFO</span><span>ShellBuddy 已连接 core-sw-01 (10.0.1.1) · 凭证：SSH Key</span></div>
    <div class="log-line"><span class="log-time">09:42:13</span><span class="log-level ok">OK</span><span>设备识别完成：Cisco IOS-XE 17.12 · 角色：核心交换机</span></div>
    <div class="log-line"><span class="log-time">09:42:18</span><span class="log-level info">INFO</span><span>AI 生成候选配置 3 行 · 语法检查通过 · 差异 1 处</span></div>
    <div class="log-line"><span class="log-time">09:42:18</span><span class="log-level warn">WAIT</span><span>等待人工确认 · 执行边界策略：确认后执行</span></div>
  </div>
</div>

<script>
  const ctxBar = document.getElementById('ctxBar');
  const termSwitch = document.getElementById('termSwitch');
  const termServer = document.getElementById('termServer');
  const diffBar = document.getElementById('diffBar');
  const inputPrompt = document.getElementById('inputPrompt');
  const aiSub = document.getElementById('aiSub');
  const aiCtxName = document.getElementById('aiCtxName');
  const envSwitch = document.getElementById('envSwitch');

  const contexts = {
    switch: {
      ctx: `
        <div class="ctx-item"><span>设备</span><strong>core-sw-01</strong></div>
        <div class="ctx-sep"></div>
        <div class="ctx-item"><span>型号</span><strong>Cisco C9350-48P</strong></div>
        <div class="ctx-sep"></div>
        <div class="ctx-item"><span>OS</span><strong>IOS-XE 17.12</strong></div>
        <div class="ctx-sep"></div>
        <div class="ctx-item"><span>CPU</span><div class="metric-bar"><div class="metric-fill" style="width:34%;background:var(--green)"></div></div><strong>34%</strong></div>
        <div class="ctx-item"><span>内存</span><div class="metric-bar"><div class="metric-fill" style="width:52%;background:var(--amber)"></div></div><strong>52%</strong></div>
        <div class="ctx-item"><span>接口</span><strong>24 up / 48</strong></div>
      `,
      prompt: 'core-sw-01#',
      ai: '上下文：core-sw-01 · Vlan100',
      aiName: 'core-sw-01'
    },
    server: {
      ctx: `
        <div class="ctx-item"><span>主机</span><strong>prod-app-01</strong></div>
        <div class="ctx-sep"></div>
        <div class="ctx-item"><span>系统</span><strong>Ubuntu 24.04 LTS</strong></div>
        <div class="ctx-sep"></div>
        <div class="ctx-item"><span>CPU</span><div class="metric-bar"><div class="metric-fill" style="width:67%;background:var(--amber)"></div></div><strong>67%</strong></div>
        <div class="ctx-item"><span>内存</span><div class="metric-bar"><div class="metric-fill" style="width:81%;background:var(--red)"></div></div><strong>81%</strong></div>
        <div class="ctx-item"><span>负载</span><strong>2.41 / 1.92</strong></div>
        <div class="ctx-item"><span>Nginx</span><strong style="color:var(--green)">running</strong></div>
      `,
      prompt: 'root@prod-app-01:~#',
      ai: '上下文：prod-app-01 · systemd / nginx',
      aiName: 'prod-app-01'
    }
  };

  function setEnv(env) {
    const data = contexts[env];
    ctxBar.innerHTML = data.ctx;
    inputPrompt.textContent = data.prompt;
    aiSub.textContent = data.ai;
    aiCtxName.textContent = data.aiName;

    if (env === 'switch') {
      termSwitch.style.display = 'block';
      termServer.style.display = 'none';
      diffBar.classList.add('visible');
    } else {
      termSwitch.style.display = 'none';
      termServer.style.display = 'block';
      diffBar.classList.remove('visible');
    }

    envSwitch.querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.env === env));
  }

  envSwitch.addEventListener('click', (e) => {
    const btn = e.target.closest('button');
    if (btn && btn.dataset.env) setEnv(btn.dataset.env);
  });

  // 初始化
  setEnv('switch');
</script>
</body>
</html>
```

## <font style="color:rgb(15, 17, 21);">界面结构说明</font>
<font style="color:rgb(15, 17, 21);">这个布局把 ShellBuddy 的核心工作流压缩在一个窗口内，避免在 SSH 客户端、浏览器搜索、AI 聊天框之间反复切换</font><font style="color:rgb(15, 17, 21);">。</font>

**<font style="color:rgb(15, 17, 21);">左侧资产库</font>**<font style="color:rgb(15, 17, 21);">：按“数据中心 / 生产 / 测试”分组展示交换机与服务器，每行带有状态点和 IP。点击设备后，右侧终端和 AI 上下文同步切换——这是“一终端一会话，互不串台”的资产层实现。</font>

**<font style="color:rgb(15, 17, 21);">中间工作区</font>**<font style="color:rgb(15, 17, 21);">：顶部标签页承载多个会话；下方的</font>**<font style="color:rgb(15, 17, 21);">上下文条</font>**<font style="color:rgb(15, 17, 21);">是交换机/服务器差异的核心体现。交换机模式展示型号、OS、CPU/内存条、接口 up 数；服务器模式展示系统版本、负载、关键服务状态。终端区域在交换机模式下会额外出现</font>**<font style="color:rgb(15, 17, 21);">配置差异预览条</font>**<font style="color:rgb(15, 17, 21);">（diff bar），用红绿行高亮待提交变更，并在执行前提供“确认执行 / 在编辑器中打开 / 丢弃”三个动作，对应 OpenOcta 所强调的“三档执行边界”中“确认后执行”的落地形态</font><font style="color:rgb(15, 17, 21);">。</font>

**<font style="color:rgb(15, 17, 21);">右侧 AI 副驾</font>**<font style="color:rgb(15, 17, 21);">：始终携带当前设备上下文（“已固定当前设备上下文 · core-sw-01”）。AI 回答中包含</font>**<font style="color:rgb(15, 17, 21);">可执行的配置代码块、风险提示、以及“应用到终端 / 仅查看 Diff / 解释风险”的操作按钮</font>**<font style="color:rgb(15, 17, 21);">。这借鉴了 SmartCLAI 的“检索 + 生成 + 验证”闭环思路：AI 不只是给命令，而是把设备手册、当前配置和验证反馈一起呈现给操作者</font><font style="color:rgb(15, 17, 21);">。</font>

**<font style="color:rgb(15, 17, 21);">底部面板</font>**<font style="color:rgb(15, 17, 21);">：执行日志、任务追踪、AI 验证记录并列。日志中明确标记“等待人工确认 · 执行边界策略：确认后执行”，把安全控制显式化，而不是藏在设置里。</font>

# <font style="color:rgb(15, 17, 21);">推荐技术栈</font>
<font style="color:rgb(15, 17, 21);">面向 Windows / Linux / macOS 多平台，且需要真实 PTY、SSH、网络设备协议和本地 AI 推理的 ShellBuddy，建议采用 </font>**<font style="color:rgb(15, 17, 21);">Tauri 2.0 + Rust 后端 + React 前端</font>**<font style="color:rgb(15, 17, 21);"> 的组合。</font>

| <font style="color:rgb(15, 17, 21);">层</font> | <font style="color:rgb(15, 17, 21);">选型</font> | <font style="color:rgb(15, 17, 21);">理由</font> |
| --- | --- | --- |
| <font style="color:rgb(15, 17, 21);">桌面外壳</font> | **<font style="color:rgb(15, 17, 21);">Tauri 2.0</font>** | <font style="color:rgb(15, 17, 21);">安装包 2–20 MB，空闲内存约 30–40 MB，远低于 Electron 的 150–300 MB；适合需要长期驻留的运维工作台</font> |
| <font style="color:rgb(15, 17, 21);">前端框架</font> | **<font style="color:rgb(15, 17, 21);">React 19 + TypeScript + Vite</font>** | <font style="color:rgb(15, 17, 21);">与 CodeBuddy 生态及主流 AI 终端项目（如 Hermes-Studio、Terminal-64）一致，组件化支撑多窗格、流式 AI 对话、Diff 视图</font> |
| <font style="color:rgb(15, 17, 21);">终端渲染</font> | **<font style="color:rgb(15, 17, 21);">xterm.js</font>**<font style="color:rgb(15, 17, 21);">（+ fit / search / web-links 插件）</font> | <font style="color:rgb(15, 17, 21);">支持 WebGL 加速与完整转义序列，是 Tauri 终端项目的标准选择</font> |
| <font style="color:rgb(15, 17, 21);">本地 PTY</font> | **<font style="color:rgb(15, 17, 21);">Rust </font>**`**<font style="color:rgb(15, 17, 21);background-color:rgb(235, 238, 242);">portable-pty</font>**` | <font style="color:rgb(15, 17, 21);">在 Windows（ConPTY）、Linux、macOS 上提供真实 PTY；Rust 侧管理会话，通过 Tauri events 流式推送到 xterm.js</font> |
| <font style="color:rgb(15, 17, 21);">远程 SSH / 网络设备</font> | **<font style="color:rgb(15, 17, 21);">Rust </font>**`**<font style="color:rgb(15, 17, 21);background-color:rgb(235, 238, 242);">russh</font>**`<br/>**<font style="color:rgb(15, 17, 21);"> 或 </font>**`**<font style="color:rgb(15, 17, 21);background-color:rgb(235, 238, 242);">ssh2</font>**`<br/>**<font style="color:rgb(15, 17, 21);"> + </font>**`**<font style="color:rgb(15, 17, 21);background-color:rgb(235, 238, 242);">scrapli</font>**`<br/>**<font style="color:rgb(15, 17, 21);">/</font>**`**<font style="color:rgb(15, 17, 21);background-color:rgb(235, 238, 242);">netmiko</font>**`<br/>**<font style="color:rgb(15, 17, 21);"> 思路的 Rust 实现</font>** | <font style="color:rgb(15, 17, 21);">SSH 会话在 Rust 侧维护；交换机可通过 SSH CLI 或 </font>**<font style="color:rgb(15, 17, 21);">NETCONF/YANG</font>**<font style="color:rgb(15, 17, 21);">（</font>`<font style="color:rgb(15, 17, 21);background-color:rgb(235, 238, 242);">netconf-client</font>`<br/><font style="color:rgb(15, 17, 21);"> 类库）下发配置，YANG 模型提供跨厂商的结构化抽象</font> |
| <font style="color:rgb(15, 17, 21);">配置编辑器 / Diff</font> | **<font style="color:rgb(15, 17, 21);">Monaco Editor</font>** | <font style="color:rgb(15, 17, 21);">用于交换机配置片段编辑、Diff overlay，提供语法高亮和 IntelliSense</font> |
| <font style="color:rgb(15, 17, 21);">AI 编排</font> | **<font style="color:rgb(15, 17, 21);">Rust 侧 Agent Loop + 前端流式渲染</font>** | <font style="color:rgb(15, 17, 21);">AI 调用、RAG 检索（厂商手册 / 当前配置）、CLI 生成后的</font>**<font style="color:rgb(15, 17, 21);">语法/语义验证层</font>**<font style="color:rgb(15, 17, 21);">放在后端，前端只负责展示与确认，保证“生成—验证—执行”链路的可控性</font> |
| <font style="color:rgb(15, 17, 21);">状态与本地存储</font> | **<font style="color:rgb(15, 17, 21);">SQLite（</font>**`**<font style="color:rgb(15, 17, 21);background-color:rgb(235, 238, 242);">rusqlite</font>**`<br/>**<font style="color:rgb(15, 17, 21);">）+ 前端 Zustand</font>** | <font style="color:rgb(15, 17, 21);">主机库、凭证引用、会话历史、AI 对话记录落 SQLite；前端 Zustand 管理 UI 状态</font> |


**<font style="color:rgb(15, 17, 21);">不推荐 Electron 的理由</font>**<font style="color:rgb(15, 17, 21);">：ShellBuddy 是运维场景下的常驻工具，用户对安装体积和内存敏感；Tauri 2.0 在保持 Web 前端开发效率的同时，把外壳开销降了一个数量级</font><font style="color:rgb(15, 17, 21);">。只有当团队完全没有 Rust 储备、且需要像素级一致的 Chromium 渲染时，才应退回 Electron。</font>

**<font style="color:rgb(15, 17, 21);">交换机 AI 配置的关键工程点</font>**<font style="color:rgb(15, 17, 21);">：不要让 LLM 直接“裸写 CLI”。参考 SmartCLAI 的做法，在 AI 与设备之间插入</font>**<font style="color:rgb(15, 17, 21);">检索层 + 验证层</font>**<font style="color:rgb(15, 17, 21);">——检索当前 running-config 和厂商手册，生成候选 CLI 后做语法/模式检查，再呈现给操作者确认。这与界面中的 Diff 预览条和“确认后执行”边界是同一套设计逻辑。</font>

# 初始化项目

创建项目工程，工程的每一个目录文件的作用标明清楚。工程目录结构给出。

写出readme文档。













