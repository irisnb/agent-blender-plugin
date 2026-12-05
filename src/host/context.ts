/**
 * Native MCP host context — replaces DSH Cordis Context / ToolRegistry / Attachments.
 * Zero @deepseek-ai/* dependencies.
 */

export interface ToolAnnotations {
  title?: string
  readOnlyHint?: boolean
  destructiveHint?: boolean
  idempotentHint?: boolean
  openWorldHint?: boolean
}

export interface ToolExecMeta {
  signal?: AbortSignal
  caller?: string
  onProgress?: (progress: number, total?: number, message?: string) => void
}

export interface McpToolDefinition {
  name: string
  description: string
  parameters: Record<string, unknown>
  inputSchema: Record<string, unknown>
  annotations?: ToolAnnotations
  timeoutMs?: number
  isConcurrencySafe?: () => boolean
  output?: {
    render?: (args: unknown, value: unknown) => unknown[]
  }
  execute: (args: Record<string, unknown>, exec?: ToolExecMeta) => Promise<unknown>
}

export interface ImageRecord {
  attachmentId: string
  data: Buffer
  mediaType: string
  bytes: number
  width: number
  height: number
  name: string
}

export interface SaveImageInput {
  data: Uint8Array
  mediaType: string
  name: string
}

export interface ImageStore {
  imageLimits: { mediaTypes: string[] }
  saveImage(input: SaveImageInput): Promise<Omit<ImageRecord, 'data'>>
  get(attachmentId: string): ImageRecord | undefined
  clear(): void
}

export interface ToolRegistry {
  register(tool: McpToolDefinition): () => void
  guard(fn: (exec: { name: string }) => string | undefined | null): () => void
  list(): McpToolDefinition[]
  get(name: string): McpToolDefinition | undefined
  checkGuard(name: string): string | undefined
}

export interface HostContext {
  tools: ToolRegistry
  images: ImageStore
  effect(fn: () => void | (() => void), label?: string): void
  get(name: string): unknown
  dispose(): void
}

function pngDimensions(buf: Buffer): { width: number; height: number } {
  if (buf.length < 24) return { width: 0, height: 0 }
  if (buf[0] !== 0x89 || buf[1] !== 0x50 || buf[2] !== 0x4e || buf[3] !== 0x47) {
    return { width: 0, height: 0 }
  }
  return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }
}

export function createImageStore(maxEntries = 32): ImageStore {
  const store = new Map<string, ImageRecord>()
  let seq = 0

  return {
    imageLimits: { mediaTypes: ['image/png', 'image/jpeg', 'image/webp'] },
    async saveImage(input: SaveImageInput) {
      const data = Buffer.isBuffer(input.data) ? input.data : Buffer.from(input.data)
      const mediaType = String(input.mediaType || 'image/png')
      const name = String(input.name || 'frame.png')
      const attachmentId = `mcp-img-${process.pid}-${++seq}`
      const { width, height } = pngDimensions(data)
      const rec: ImageRecord = {
        attachmentId,
        data,
        mediaType,
        bytes: data.length,
        width,
        height,
        name,
      }
      store.set(attachmentId, rec)
      while (store.size > maxEntries) {
        const oldest = store.keys().next().value
        if (oldest !== undefined) store.delete(oldest)
      }
      return { attachmentId, mediaType, bytes: rec.bytes, width, height, name }
    },
    get(attachmentId: string) {
      return store.get(attachmentId)
    },
    clear() {
      store.clear()
    },
  }
}

export function createHostContext(): HostContext {
  const toolMap = new Map<string, McpToolDefinition>()
  const guards: Array<(exec: { name: string }) => string | undefined | null> = []
  const disposers: Array<() => void> = []
  const images = createImageStore()

  const tools: ToolRegistry = {
    register(tool: McpToolDefinition) {
      toolMap.set(tool.name, tool)
      return () => {
        if (toolMap.get(tool.name) === tool) toolMap.delete(tool.name)
      }
    },
    guard(fn) {
      guards.push(fn)
      return () => {
        const idx = guards.indexOf(fn)
        if (idx >= 0) guards.splice(idx, 1)
      }
    },
    list() {
      return [...toolMap.values()]
    },
    get(name: string) {
      return toolMap.get(name)
    },
    checkGuard(name: string) {
      for (const fn of guards) {
        const msg = fn({ name })
        if (typeof msg === 'string' && msg.length > 0) return msg
      }
      return undefined
    },
  }

  return {
    tools,
    images,
    effect(fn) {
      const cleanup = fn()
      if (typeof cleanup === 'function') disposers.push(cleanup)
    },
    get(name: string) {
      if (name === 'attachments') return images
      return undefined
    },
    dispose() {
      for (let i = disposers.length - 1; i >= 0; i -= 1) {
        try {
          disposers[i]()
        } catch {
          /* ignore cleanup errors */
        }
      }
      disposers.length = 0
      toolMap.clear()
      guards.length = 0
      images.clear()
    },
  }
}
