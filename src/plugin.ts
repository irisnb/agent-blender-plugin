/**
 * agent-blender-mcp —— 宿主生命周期与六个模型工具装配（纯血 MCP，零 DSH 依赖）。
 */
import { PLUGIN_VERSION } from './constants.js'
import { asRecord } from './contracts/dynamic.js'
import { losslessSanitize } from './contracts/lossless.js'
import { resolveHttpPort } from './host/backend/index.js'
import { createHostContext } from './host/context.js'
import type { HostContext } from './host/context.js'
import { ensureGpuDiyAsset, ensureHostHomeLayout } from './host/dnn-home.js'
import {
  applyPluginSettingsEnv,
  normalizePluginSettings,
  repairPluginSettings,
  validatePluginSettings,
} from './host/plugin-settings.js'
import {
  BUNDLED_SKILL_DIR,
  parseSkillFrontmatter,
  readBundledSkill,
} from './host/skill.js'
import { configureVirtualGuiPermission } from './host/virtual-gui-permission.js'
import { registerLifecycle } from './plugin-lifecycle.js'
import { registerToolSurface } from './plugin-surfaces.js'
import { errorLine, redactSecrets, toolError } from './tools/errors.js'
import {
  HEADLESS_WAIT_MS,
  headlessReceipt,
  promotedReceipt,
  receiptEnvelope,
} from './headless/receipts/index.js'
import { CARD_SPECS, cardPresenters } from './ui/cards.js'
import { frameDedupe, resetFrameCache } from './utils/frame-cache.js'

export const name = 'agent-blender-mcp'

export interface Config {
  port?: number
  autoStart?: boolean
  /** 默认是否允许 agent 启动 virtual-gui（默认 false，可通过 --allow-virtual-gui 或 env 开启） */
  allowVirtualGui?: boolean
  /** 实验性 DNN（默认关闭）；打开后 vision_detect 才可用 */
  features?: { dnn?: boolean }
  /** render pass 缓存上限（条目数 / 字节数 / 保留天数） */
  cache?: {
    render?: { maxEntries?: number; maxBytes?: number; ttlDays?: number }
  }
  /** vision worker 解释器与模型选择；空字符串表示自动发现 */
  vision?: {
    python?: string
    venv?: string
    model?: string
    dnn?: { backend?: 'opencv' | 'onnxruntime'; device?: 'cpu' | 'auto' | 'gpu' }
  }
}

/** 把插件配置规范化、校验、修复后写进网关的环境变量。 */
function applyPluginSettings(input: unknown): void {
  const normalized = normalizePluginSettings(input)
  const check = validatePluginSettings(normalized)
  const warnIssues = (issues: readonly unknown[]): void => {
    for (const issue of issues) {
      console.error(
        '[agent-blender-mcp] 插件设置 cache.render 非法，已回落文档默认值：' +
          JSON.stringify(issue),
      )
    }
  }
  if (check.ok) {
    warnIssues(applyPluginSettingsEnv(input))
    if (check.warnings.length > 0) {
      console.error('[agent-blender-mcp] 插件设置提示：' + check.warnings.join('；'))
    }
    return
  }
  const repaired = repairPluginSettings(normalized)
  console.error(
    '[agent-blender-mcp] 插件设置非法，已回落安全值：' +
      check.errors.join('；') +
      (repaired.repairs.length > 0 ? '；' + repaired.repairs.join('；') : ''),
  )
  warnIssues(applyPluginSettingsEnv(input, repaired.settings))
}

/** 装配宿主上下文、Gateway 生命周期和六个模型工具。 */
export function apply(ctx: HostContext, config: Config = {}): { port: number; autoStart: boolean } {
  applyPluginSettings(config)

  const homeLayout = ensureHostHomeLayout()
  if (!homeLayout.ok) {
    console.warn('[agent-blender-mcp] home_unwritable: ' + JSON.stringify(homeLayout.error))
  }

  const cfgIn = asRecord(config)
  const port =
    Number.isFinite(Number(cfgIn.port)) && Number(cfgIn.port) > 0
      ? Number(cfgIn.port)
      : resolveHttpPort()
  const autoStart = cfgIn.autoStart === undefined ? true : Boolean(cfgIn.autoStart)

  configureVirtualGuiPermission(
    cfgIn.allowVirtualGui === true || process.env.DSH_BLENDER_ALLOW_VIRTUAL_GUI === '1',
  )
  if (homeLayout.ok) ensureGpuDiyAsset()

  registerLifecycle(ctx, port, autoStart)
  registerToolSurface(ctx, port)
  return { port, autoStart }
}

export { createHostContext }
export type { HostContext }

export const __internals = {
  frameDedupe,
  resetFrameCache,
  losslessSanitize,
  toolError,
  redactSecrets,
  errorLine,
  receiptEnvelope,
  headlessReceipt,
  promotedReceipt,
  HEADLESS_WAIT_MS,
  PLUGIN_VERSION,
  bundledSkill: {
    dir: BUNDLED_SKILL_DIR,
    read: readBundledSkill,
    parseFrontmatter: parseSkillFrontmatter,
  },
  cards: { specs: CARD_SPECS, presenters: cardPresenters },
}
