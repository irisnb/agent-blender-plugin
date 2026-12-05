/**
 * Native MCP Resources: exposes modeling skill, 36-family/239-op catalog, live session status,
 * latest Blender-pushed selection (/host/selection/latest), and fast scene items (/host/scene-items).
 */
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { readBundledSkill } from '../host/skill.js'
import { backendJson } from '../host/http.js'

export interface McpResourceDef {
  uri: string
  name: string
  description: string
  mimeType: string
}

export const MCP_RESOURCES: readonly McpResourceDef[] = [
  {
    uri: 'blender://skill/modeling',
    name: 'Blender Modeling SOP & Guidelines',
    description:
      'Complete Blender modeling, reference measurement, assembly audit, visual QC, and delivery gate workflow (skills/blender-modeling/SKILL.md).',
    mimeType: 'text/markdown',
  },
  {
    uri: 'blender://catalog',
    name: 'Blender Operation Catalog (36 Families / 239 Ops)',
    description:
      'Compact JSON index of all 36 operation families and 239 ops available via blender_op.',
    mimeType: 'application/json',
  },
  {
    uri: 'blender://session/status',
    name: 'Live Gateway & Blender Session Status',
    description:
      'Real-time status of the local Gateway, connected Blender GUI instances, presence, lease, and active jobs.',
    mimeType: 'application/json',
  },
  {
    uri: 'blender://selection/latest',
    name: 'Latest Sent Selection from Blender',
    description:
      'Most recent object/collection selection pushed from the Blender N-panel "Send Selection to MCP" button (/host/selection/latest).',
    mimeType: 'application/json',
  },
  {
    uri: 'blender://scene/items',
    name: 'Blender Scene Items Index',
    description:
      'Fast read-only index of objects, materials, and collections in the active Blender scene (/host/scene-items).',
    mimeType: 'application/json',
  },
]

const CATALOG_SOURCE_PATH = fileURLToPath(
  new URL('../../contracts/source/catalog.json', import.meta.url),
)

function readCatalogSummary(): string {
  try {
    const raw = readFileSync(CATALOG_SOURCE_PATH, 'utf8')
    const parsed = JSON.parse(raw) as {
      families?: Array<{
        f: string
        prefix?: string
        when?: string
        not?: string
        sk?: string
        ops?: Array<string | { op?: string; name?: string }>
      }>
    }
    const families = (parsed.families ?? []).map((fam) => {
      const prefix = typeof fam.prefix === 'string' ? fam.prefix : ''
      const ops = (fam.ops ?? [])
        .map((o) => {
          const rawName = typeof o === 'string' ? o : (o.op ?? o.name ?? '')
          if (!rawName) return ''
          return prefix && !rawName.startsWith(prefix) ? prefix + rawName : rawName
        })
        .filter(Boolean)
      return {
        family: fam.f,
        when: fam.when ?? '',
        not: fam.not ?? '',
        workflow: fam.sk ?? '',
        count: ops.length,
        ops,
      }
    })
    return JSON.stringify(
      {
        familiesCount: families.length,
        opsCount: families.reduce((acc, f) => acc + f.count, 0),
        hint: 'Use blender_op(op="catalog", args={"family":"<name>"}) or blender_op(op="<family>_help") for full parameter details.',
        families,
      },
      null,
      2,
    )
  } catch (e: unknown) {
    return JSON.stringify({
      error: 'catalog_unavailable',
      path: path.basename(CATALOG_SOURCE_PATH),
      message: e instanceof Error ? e.message : String(e),
    })
  }
}

async function readGatewayJsonResource(
  uri: string,
  port: number,
  endpoint: string,
): Promise<{ uri: string; mimeType: string; text: string }> {
  try {
    const data = await backendJson(port, endpoint, 5000)
    return {
      uri,
      mimeType: 'application/json',
      text: JSON.stringify(data, null, 2),
    }
  } catch (e: unknown) {
    return {
      uri,
      mimeType: 'application/json',
      text: JSON.stringify(
        {
          ok: false,
          gatewayPort: port,
          endpoint,
          status: 'unreachable',
          message: e instanceof Error ? e.message : String(e),
          hint: 'Run blender_session(action="doctor") or ensure Blender addon is connected.',
        },
        null,
        2,
      ),
    }
  }
}

export async function readMcpResource(
  uri: string,
  port: number,
): Promise<{ uri: string; mimeType: string; text: string }> {
  if (uri === 'blender://skill/modeling') {
    const skill = readBundledSkill()
    if (!skill) {
      return {
        uri,
        mimeType: 'text/markdown',
        text: '# Blender Modeling Skill\n\nBundled SKILL.md was not found on disk.',
      }
    }
    return {
      uri,
      mimeType: 'text/markdown',
      text: `# ${skill.name}\n\n> ${skill.description}\n\n${skill.content}`,
    }
  }

  if (uri === 'blender://catalog') {
    return {
      uri,
      mimeType: 'application/json',
      text: readCatalogSummary(),
    }
  }

  if (uri === 'blender://session/status') {
    return readGatewayJsonResource(uri, port, '/host/state')
  }

  if (uri === 'blender://selection/latest') {
    return readGatewayJsonResource(uri, port, '/host/selection/latest')
  }

  if (uri === 'blender://scene/items') {
    return readGatewayJsonResource(uri, port, '/host/scene-items')
  }

  throw new Error(`Unknown resource URI: ${uri}`)
}
