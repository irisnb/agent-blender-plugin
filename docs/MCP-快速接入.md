# agent-blender-mcp 快速接入指南

`agent-blender-mcp` 已完成彻底去 DSH 化重构，现为**零 DSH 依赖的标准 MCP Server**，保留完整 v3.1 核心能力（6 个模型工具、36 族 / 239 个算子、3 个 MCP Resources、3 个 MCP Prompts、常驻独立 Gateway 与 Blender 反向 WebSocket 桥接）。

## 1. 前置准备（Blender 端）

1. 打开 Blender（推荐 4.2 LTS）。
2. 打开 `Edit > Preferences > Extensions > Install from Disk...`，选择本仓库内的 [`blender/addon/dsh_blender_bridge.zip`](../blender/addon/dsh_blender_bridge.zip)。
3. 启用 **DSH Blender Bridge**，在 3D 视口按 `N` 打开侧栏，点击 **Connect**（若安装了旧版 `blender_mcp` / `MCP for Blender`，请先禁用避免冲突）。

## 2. 构建与冒烟自检

```powershell
cd D:\agent-blender-plugin
npm install
npm run build
npm run mcp:smoke
```

查看本机体检（确认 Gateway 与 Blender 连接状态）：

```powershell
node D:\agent-blender-plugin\bin\agent-blender-mcp.mjs --doctor
```

## 3. 各主流 AI Agent 接入配置

### 通用标准 `mcpServers` 配置（Antigravity / Cursor / Windsurf / Claude Desktop）

```json
{
  "mcpServers": {
    "blender": {
      "command": "node",
      "args": ["D:/agent-blender-plugin/bin/agent-blender-mcp.mjs"]
    }
  }
}
```

### Claude Code（CLI 一行添加）

```bash
claude mcp add blender -- node D:/agent-blender-plugin/bin/agent-blender-mcp.mjs
```

### 可选启动参数

| 参数 | 说明 |
| --- | --- |
| `--port <port>` | 指定 Gateway 端口（默认 `39877`） |
| `--blender-exe <path>` | 显式指定 `blender.exe` 路径（用于无头作业 `blender_run`） |
| `--allow-virtual-gui` | 允许 Agent 启动隔离的 `virtual-gui` 会话 |
| `--embedded` | 同进程直连模式（不启独立常驻 Gateway，随 MCP 客户端一起退出） |
| `--doctor` | 打印环境与连接体检 JSON 并退出 |

## 4. 暴露的 MCP 能力清单

* **6 个 Tools（带原生 Tool Annotations）**：
  * `blender_session` — 会话/归属/写作用域/体检与 `txn` 事务回滚
  * `blender_op` — 36 族 / 239 算子入口 + `loop` / `opt` / `preset`
  * `blender_py` — GUI 持久内核 Python 执行（可选 `see=true` 顺手回帧）
  * `blender_see`（`readOnlyHint: true`）— 视口/相机/自定义机位单帧或序列截帧
  * `blender_run` — 后台 `render` / `headless` 异步作业队列与多通道缓存
  * `blender_inspect`（`readOnlyHint: true`）— 只读命令查询与执行
* **3 个 Resources**：
  * `blender://skill/modeling` — 完整建模与门禁验收 SOP
  * `blender://catalog` — 36 族 / 239 算子完整索引
  * `blender://session/status` — 实时 Gateway 与会话状态
* **3 个 Prompts**：
  * `blender-modeling-workflow`
  * `blender-reference-modeling`
  * `blender-assembly-audit`
