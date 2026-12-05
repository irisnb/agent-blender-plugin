/**
 * Native universal MCP Server for agent-blender-mcp (v3.1).
 *
 * - Default mode: persistent background Gateway (127.0.0.1:39877) shared across sessions/agents.
 * - Optional `--embedded` mode: runs the Gateway engine inside the MCP process (zero local HTTP hop).
 * - Exposes 6 tools with MCP Tool Annotations, 3 MCP Resources, 3 MCP Prompts, and progress notifications.
 */
import { Server } from '@modelcontextprotocol/sdk/server/index.js'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import {
  CallToolRequestSchema,
  GetPromptRequestSchema,
  ListPromptsRequestSchema,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  ReadResourceRequestSchema,
} from '@modelcontextprotocol/sdk/types.js'
import { PLUGIN_VERSION } from '../constants.js'
import { isRecord } from '../contracts/dynamic.js'
import { hostIdentity } from '../host/backend/host-id.js'
import type { HostContext, McpToolDefinition } from '../host/context.js'
import { apply, createHostContext, name as SERVER_NAME } from '../plugin.js'
import type { Config } from '../plugin.js'
import { getMcpPrompt, MCP_PROMPTS } from './prompts.js'
import { MCP_RESOURCES, readMcpResource } from './resources.js'

export interface BlenderMcpOptions extends Config {
  /** Run Gateway engine in-process instead of spawning/reusing a detached Gateway daemon. */
  embedded?: boolean
}

type McpContentBlock =
  | { type: 'text'; text: string }
  | { type: 'image'; data: string; mimeType: string }

interface EmbeddedGatewayHandle {
  stop: () => void
}

async function startEmbeddedGateway(port: number): Promise<EmbeddedGatewayHandle> {
  // Align embedded Gateway owner hostId with the host's stable identity so ownership checks pass.
  if (!process.env.DSH_HOST_ID) {
    process.env.DSH_HOST_ID = hostIdentity()
  }
  // Dynamic URL resolution keeps src/ compile-time boundaries clean while loading built runtime/.
  const appCtxMod = (await import(
    new URL('../runtime/app-context.js', import.meta.url).href
  )) as { createRuntimeEnv: () => unknown }
  const homeMod = (await import(new URL('../runtime/home.js', import.meta.url).href)) as {
    ensureHomeLayout: () => unknown
  }
  const buildMod = (await import(
    new URL('../runtime/gateway/build.js', import.meta.url).href
  )) as {
    buildGatewayApp: (opts: {
      runtime: unknown
      port: number
      host: string
      homeLayout: unknown
    }) => {
      start: () => Promise<{ ok: boolean; error?: unknown }>
      stop: () => void
    }
  }

  const runtime = appCtxMod.createRuntimeEnv()
  const homeLayout = homeMod.ensureHomeLayout()
  const app = buildMod.buildGatewayApp({ runtime, port, host: '127.0.0.1', homeLayout })
  const started = await app.start()
  if (!started.ok) {
    throw new Error('Failed to start embedded Gateway: ' + JSON.stringify(started.error))
  }
  return { stop: () => app.stop() }
}

function renderBlocksToMcpContent(
  tool: McpToolDefinition,
  ctx: HostContext,
  args: Record<string, unknown>,
  result: unknown,
): McpContentBlock[] {
  const content: McpContentBlock[] = []
  const rawBlocks = tool.output?.render ? tool.output.render(args, result) : null

  if (Array.isArray(rawBlocks) && rawBlocks.length > 0) {
    for (const block of rawBlocks) {
      if (!isRecord(block)) continue
      if (block.type === 'text' && typeof block.text === 'string') {
        if (block.text.length > 0) content.push({ type: 'text', text: block.text })
      } else if (block.type === 'image') {
        const att = isRecord(block.attachment) ? block.attachment : null
        const id = att && typeof att.attachmentId === 'string' ? att.attachmentId : ''
        const stored = id ? ctx.images.get(id) : undefined
        if (stored) {
          content.push({
            type: 'image',
            data: stored.data.toString('base64'),
            mimeType: stored.mediaType,
          })
        }
      }
    }
  }

  if (content.length === 0) {
    if (isRecord(result) && typeof result.text === 'string') {
      content.push({ type: 'text', text: result.text })
    } else if (typeof result === 'string') {
      content.push({ type: 'text', text: result })
    } else {
      content.push({ type: 'text', text: JSON.stringify(result, null, 2) })
    }
  }

  return content
}

const MCP_SERVER_INSTRUCTIONS = [
  'You are connected to agent-blender-mcp (v3.1, 6 tools, 36 families / 239 ops). Follow these mandatory engineering rules for ALL Blender modeling tasks:',
  '',
  '1. IRON RULE A — OP-FIRST (Never lazily stack raw boxes in blender_py when a dedicated operator exists):',
  '   - Always start by inspecting the scene (`blender_inspect(command="scene_items")`) and checking `blender_op(op="catalog")` or resource `blender://catalog` / `blender://skill/modeling`.',
  '   - Choose the right modeling method BEFORE writing geometry:',
  '     * Reference-image restoration / complex silhouettes -> `shape_draft` -> `shape_plan` -> `shape_sections` -> `shape_loft` / `shapesolve_solve` (measure first with `img_digest` / `img_measure` / `img_calib`; never invent mm without calibration).',
  '     * Smooth curved shells / loft / sweep / 4-sided patch -> `surface_loft` / `surface_sweep` / `surface_patch` -> `surface_tessellate` -> `surface_validate`.',
  '     * Pipes / cables / rails -> `sweep_build`.',
  '     * Organic forms -> `sculpt_*` (numpy displacement brushes).',
  '     * Humanoid / mecha / vehicle bases -> `human_*` / `vehicle_*` / `shape_*`.',
  '     * Parametric repeated arrays -> `generator_*`.',
  '     * Hard-surface faceted vs smooth -> use real `bmesh` inset/extrude/bevel + Subdivision (Bevel BEFORE SubSurf) + boolean cuts via `K.api("geometry.geo")`; do NOT fake windows/details by pasting flat boxes on surfaces, and merge multi-part assets into clean objects with bottom-center pivots.',
  '',
  '2. IRON RULE B — EVIDENCE-FIRST:',
  '   - Iterate step-by-step and verify visually (`blender_see`) AND numerically (`audit_mesh`, `asm_scan`, `gate_run`). Never build an entire complex model blind.',
  '',
  '3. IRON RULE C — VERDICT-FIRST (Mandatory Acceptance Gate — NEVER SKIP):',
  '   - Before claiming ANY modeling task is complete, you MUST run:',
  '     (a) `blender_op(op="audit_mesh", ...)` for mesh topology/normals/self-intersections,',
  '     (b) `blender_op(op="asm_scan")` for multi-part clash / float / gap / unresolved checks (fix clashes with `asm_repair` or geometry edits until clash=0 and float=0),',
  '     (c) `blender_op(op="gate_checkpoint")` or `gate_run` / `gate_deliver` before export.',
  '   - Verdicts are three-state (`pass` | `fail` | `degraded`). `ok: true` only means the script finished — `degraded` is NOT a pass and MUST be resolved or explicitly reported with honest limits.',
  '',
  '4. IRON RULE D — ONE MODEL = ONE SINGLE MESH OBJECT (FORBID USING A COLLECTION AS A MODEL):',
  '   - Every standalone model/asset (e.g., a train car, a bench, a lamp post, a mech, a building, a prop) MUST be ONE single mesh object (with multiple material slots and origin/pivot at bottom-center).',
  '   - NEVER use a Collection of separate boxes/parts to represent a single model! Collections may ONLY group multiple distinct assets at scene level, never split one model into loose parts (no `Bench_Leg_1` + `Bench_Seat` + `Bench_Back` or `Train_Body` + `Train_Doors` + `Train_Windows`).',
  '   - Build geometry as unified topology inside one mesh (continuous `bmesh` extrude, loop cuts, real `inset` recesses, `bevel`, `SubSurf`, boolean cuts, or `surface_*` loft/sweep/patch). If built in helper steps, you MUST join/weld them into a single clean mesh object with bottom-center origin before running `audit_mesh` + `asm_scan`.',
  '',
  '5. USER SELECTION FROM BLENDER:',
  '   - When the user clicks "发送选中到 MCP" in Blender, read it via `blender_inspect(command="sent_selection")` or resource `blender://selection/latest`.',
].join('\n')

export async function createBlenderMcpServer(options: BlenderMcpOptions = {}): Promise<{
  server: Server
  ctx: HostContext
  port: number
  close: () => Promise<void>
}> {
  const ctx = createHostContext()
  const isEmbedded = options.embedded === true
  const { port } = apply(ctx, {
    ...options,
    autoStart: isEmbedded ? false : (options.autoStart ?? true),
  })

  let embeddedHandle: EmbeddedGatewayHandle | null = null
  if (isEmbedded) {
    embeddedHandle = await startEmbeddedGateway(port)
  }

  const server = new Server(
    { name: SERVER_NAME, version: PLUGIN_VERSION },
    {
      capabilities: {
        tools: {},
        resources: {},
        prompts: {},
      },
      instructions: MCP_SERVER_INSTRUCTIONS,
    },
  )

  server.setRequestHandler(ListToolsRequestSchema, async () => {
    const tools = ctx.tools.list().map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: t.inputSchema,
      ...(t.annotations ? { annotations: t.annotations } : {}),
    }))
    return { tools }
  })

  server.setRequestHandler(CallToolRequestSchema, async (request, extra) => {
    const toolName = request.params.name
    const rawArgs = isRecord(request.params.arguments) ? request.params.arguments : {}

    const guardHint = ctx.tools.checkGuard(toolName)
    if (guardHint) {
      return {
        isError: true,
        content: [{ type: 'text', text: guardHint }],
      }
    }

    const tool = ctx.tools.get(toolName)
    if (!tool) {
      const available = ctx.tools
        .list()
        .map((t) => t.name)
        .join(', ')
      return {
        isError: true,
        content: [{ type: 'text', text: `Unknown tool: ${toolName}. Available tools: ${available}` }],
      }
    }

    const progressToken = request.params._meta?.progressToken
    const onProgress =
      progressToken !== undefined
        ? (progress: number, total?: number, message?: string) => {
            void server.notification({
              method: 'notifications/progress',
              params: {
                progressToken,
                progress,
                ...(total !== undefined ? { total } : {}),
                ...(message !== undefined ? { message } : {}),
              },
            })
          }
        : undefined

    try {
      const result = await tool.execute(rawArgs, {
        signal: extra.signal,
        onProgress,
      })
      const content = renderBlocksToMcpContent(tool, ctx, rawArgs, result)
      const isErr = isRecord(result) && result.ok === false
      return {
        content,
        ...(isErr ? { isError: true } : {}),
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e)
      return {
        isError: true,
        content: [{ type: 'text', text: `Tool ${toolName} failed: ${msg}` }],
      }
    }
  })

  server.setRequestHandler(ListResourcesRequestSchema, async () => ({
    resources: [...MCP_RESOURCES],
  }))

  server.setRequestHandler(ReadResourceRequestSchema, async (request) => {
    const item = await readMcpResource(request.params.uri, port)
    return { contents: [item] }
  })

  server.setRequestHandler(ListPromptsRequestSchema, async () => ({
    prompts: [...MCP_PROMPTS],
  }))

  server.setRequestHandler(GetPromptRequestSchema, async (request) => {
    const args = isRecord(request.params.arguments)
      ? (request.params.arguments as Record<string, string | undefined>)
      : {}
    return getMcpPrompt(request.params.name, args)
  })

  const close = async () => {
    try {
      await server.close()
    } catch {
      /* ignore */
    }
    ctx.dispose()
    if (embeddedHandle) {
      embeddedHandle.stop()
      embeddedHandle = null
    }
  }

  return { server, ctx, port, close }
}

export async function startStdioServer(options: BlenderMcpOptions = {}): Promise<void> {
  // Never let stray console.log corrupt MCP JSON-RPC stdout.
  console.log = (...args: unknown[]) => {
    console.error('[agent-blender-mcp]', ...args)
  }

  const { server, close } = await createBlenderMcpServer(options)
  const transport = new StdioServerTransport()
  await server.connect(transport)

  const shutdown = () => {
    void close().finally(() => process.exit(0))
  }
  process.once('SIGINT', shutdown)
  process.once('SIGTERM', shutdown)
}
