/**
 * agent-blender-mcp —— 公共入口（entry-only）。
 *
 * 六个模型工具：blender_session / blender_op / blender_py / blender_see / blender_run / blender_inspect；
 * plan catalog 36 family / 239 op，配合持久内核 K 与常驻 Gateway（默认 127.0.0.1:39877）。
 */
export { name, apply, createHostContext, __internals } from './plugin.js'
export type { Config, HostContext } from './plugin.js'
export { frameDedupe, resetFrameCache } from './utils/frame-cache.js'
export { createBlenderMcpServer, startStdioServer } from './mcp/server.js'
export type { BlenderMcpOptions } from './mcp/server.js'
