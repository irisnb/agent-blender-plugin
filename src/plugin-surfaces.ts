/** MCP 工具面装配：六个模型工具按固定顺序注册。 */
import type { HostContext } from './host/context.js'
import { registerTools } from './tools/index.js'

export function registerToolSurface(ctx: HostContext, port: number): void {
  registerTools(ctx, port)
}
