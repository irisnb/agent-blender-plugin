/** blender_inspect：只读命令目录与执行（help 只列可执行只读命令）。 */
import { vTool } from '../../contracts/tool.js'
import type { HostContext } from '../../host/context.js'
import { T } from '../../constants.js'
import { renderOne } from '../../ui/cards.js'
import { executeInspect } from './execute.js'

function buildInspectTool(ctx: HostContext, port: number) {
  return vTool({
    name: 'blender_inspect',
    description:
      '【只读检查】help 列出 addon 的可执行只读命令；command=<name> args={...} 执行其中一条。' +
      '另内置两条 MCP 快捷只读命令：command=sent_selection（读取用户在 Blender N 面板点“发送选中到 MCP”推上来的物体，也可读资源 blender://selection/latest）与 command=scene_items（极速读取场景对象/材质/集合清单）。' +
      '内部传输命令（execute_code / get_viewport_screenshot / send_*）不列出也不可执行：执行 Python 用 blender_py，截图/看视口用 blender_see，作业用 blender_run。',
    parameters: {
      command: {
        type: 'string',
        description: '只读命令名；省略=help（列目录）。参数见 help 的 name(args)',
      },
      args: { type: 'json', description: '命令参数对象，例如 {"name":"Cube"}（可选）' },
      session_id: {
        type: 'string',
        description: '目标 GUI 会话 id；多实例必填（action=list 可看）',
      },
    },
    annotations: {
      title: 'Blender Read-Only Inspect',
      readOnlyHint: true,
      destructiveHint: false,
      idempotentHint: true,
      openWorldHint: false,
    },
    output: { render: renderOne },
    isConcurrencySafe: () => true,
    timeoutMs: T.cmd,
    async execute(args: Record<string, unknown>) {
      return executeInspect(port, args)
    },
  })
}

export function registerInspect(ctx: HostContext, port: number): void {
  ctx.effect(() => ctx.tools.register(buildInspectTool(ctx, port)), 'dsh-blender-plugin: inspect')
}
