/** blender_py：在 ready 的 GUI 会话里执行 Python（不启动 headless）。 */
import { vTool } from '../../contracts/tool.js'
import type { HostContext } from '../../host/context.js'
import { T } from '../../constants.js'
import { renderOne } from '../../ui/cards.js'
import { requireReadySession } from '../shared/session.js'
import { executePy } from './execute.js'

function buildPyTool(ctx: HostContext, port: number) {
  return vTool({
    name: 'blender_py',
    description:
      '【执行 Python】在 ready GUI 会话里跑 Python（持久内核 K，固定 exclusive）。' +
      '★ op-first：有 catalog 算子（shape_*/surface_*/human_*/vehicle_*/sculpt_*/sweep_*/generator_*/asm_*/audit_*/gate_*）必须先走 blender_op，禁止堆叠散盒子；' +
      '★ 单模型单网格：严禁用 Collection 装散件代替单个模型，每个资产必须是单网格物体（多材质槽、底部原点），建完须跑 audit_mesh + asm_scan + gate_*（degraded ≠ 通过）。重活转 blender_run。',
    parameters: {
      code: { type: 'string', description: '要执行的 Python 源码（与 file 二选一）' },
      file: { type: 'string', description: '要执行的 .py 文件路径（与 code 二选一）' },
      see: { type: 'boolean', description: '跑完是否抓当前视口一帧（默认 true）' },
      max_size: { type: 'integer', description: 'see 的最长边像素，默认 560' },
      force: { type: 'boolean', description: 'see：同画面默认不重复附图，true 强制重发' },
      wait_ms: {
        type: 'integer',
        description: '等待其它 py 释放的毫秒数（0–5000，默认 0；占用中返回 py_busy）',
      },
      session_id: {
        type: 'string',
        description: '目标 GUI 会话 id；多实例必填，blender_session action=list 可看',
      },
    },
    annotations: {
      title: 'Blender Persistent Python Kernel',
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: false,
      openWorldHint: false,
    },
    output: { render: renderOne },
    isConcurrencySafe: () => false,
    timeoutMs: T.act,
    async execute(args: Record<string, unknown>) {
      const ready = await requireReadySession(port, undefined, String(args.session_id || '').trim())
      if (!ready.ok) return ready.failure
      return executePy(ctx, port, args, ready.session)
    },
  })
}

export function registerPy(ctx: HostContext, port: number): void {
  ctx.effect(() => ctx.tools.register(buildPyTool(ctx, port)), 'dsh-blender-plugin: py')
}
