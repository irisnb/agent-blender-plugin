/**
 * Native MCP tool definition wrapper and JSON Schema builder.
 * Zero @deepseek-ai/dsh-tools or schemastery dependencies.
 */
import { PLUGIN_VERSION } from '../constants.js'
import { callerFromExec, EXEC_CTX } from '../host/exec-context.js'
import type { McpToolDefinition, ToolAnnotations, ToolExecMeta } from '../host/context.js'
import { isRecord } from './dynamic.js'
import { losslessSanitize } from './lossless.js'

export interface ToolSpecInput {
  name: string
  description: string
  parameters?: Record<string, unknown>
  annotations?: ToolAnnotations
  timeoutMs?: number
  isConcurrencySafe?: () => boolean
  output?: {
    schema?: unknown
    render?: (args: unknown, value: unknown) => unknown[]
  }
  execute: (args: Record<string, unknown>, exec?: ToolExecMeta) => Promise<unknown> | unknown
}

/**
 * Convert the plugin's compact parameter table into a standard JSON Schema object
 * suitable for MCP `tools/list`.
 *
 * - `type: 'json'` becomes an unconstrained JSON value schema (accepts objects, arrays, primitives).
 * - `required: true` on a property is lifted into the top-level `required` array.
 */
export function buildJsonSchema(parameters: Record<string, unknown> = {}): Record<string, unknown> {
  const properties: Record<string, unknown> = {}
  const required: string[] = []

  for (const [key, rawDef] of Object.entries(parameters)) {
    if (!isRecord(rawDef)) continue
    const prop: Record<string, unknown> = {}

    if (rawDef.required === true) {
      required.push(key)
    }

    if (typeof rawDef.description === 'string') {
      prop.description = rawDef.description
    }

    if (Array.isArray(rawDef.oneOf)) {
      prop.oneOf = rawDef.oneOf
    } else if (rawDef.type === 'json') {
      // Any valid JSON value (object, array, string, number, boolean, null)
    } else if (typeof rawDef.type === 'string') {
      prop.type = rawDef.type
    }

    if (Array.isArray(rawDef.enum)) {
      prop.enum = rawDef.enum
    }

    if (rawDef.default !== undefined) {
      prop.default = rawDef.default
    }

    properties[key] = prop
  }

  const schema: Record<string, unknown> = {
    type: 'object',
    properties,
  }
  if (required.length > 0) {
    schema.required = required
  }
  return schema
}

/**
 * Wrap one tool specification with shared behaviour:
 * - version prefix in description
 * - standard JSON Schema generation
 * - EXEC_CTX async propagation
 * - losslessSanitize output guard
 */
export function vTool(spec: ToolSpecInput): McpToolDefinition {
  if (typeof spec.execute !== 'function') {
    throw new TypeError('tool spec.execute must be a function')
  }
  const parameters = spec.parameters ?? {}
  const inputSchema = buildJsonSchema(parameters)

  return {
    name: spec.name,
    description: `[v${PLUGIN_VERSION}] ${String(spec.description || '')}`,
    parameters,
    inputSchema,
    ...(spec.annotations ? { annotations: spec.annotations } : {}),
    ...(spec.timeoutMs !== undefined ? { timeoutMs: spec.timeoutMs } : {}),
    ...(spec.isConcurrencySafe ? { isConcurrencySafe: spec.isConcurrencySafe } : {}),
    ...(spec.output?.render ? { output: { render: spec.output.render } } : {}),
    execute: async (args: Record<string, unknown>, exec?: ToolExecMeta) => {
      const signal = isRecord(exec) && exec.signal instanceof AbortSignal ? exec.signal : undefined
      const raw = await EXEC_CTX.run({ signal, caller: callerFromExec(exec) }, () =>
        spec.execute(args, exec),
      )
      const { value, fixes } = losslessSanitize(raw)
      if (fixes.length > 0) {
        const note =
          '⚠️ 回执已消毒 ' +
          String(fixes.length) +
          ' 处非 lossless-JSON 值：' +
          fixes.slice(0, 6).join(' · ') +
          (fixes.length > 6 ? ' …等' : '')
        try {
          if (isRecord(value) && typeof value.text === 'string') {
            value.text += '\n' + note
          } else if (isRecord(value)) {
            value.__losslessNote = note
          }
          console.error('[agent-blender-mcp] ' + note)
        } catch {
          /* ignore */
        }
      }
      return value
    },
  }
}
