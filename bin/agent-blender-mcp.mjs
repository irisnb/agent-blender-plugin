#!/usr/bin/env node
/**
 * agent-blender-mcp CLI entrypoint.
 *
 * Default: starts the universal stdio MCP server backed by a persistent Gateway daemon (127.0.0.1:39877).
 * Flags:
 *   --port <number>         Override Gateway HTTP/WS port (default 39877)
 *   --blender-exe <path>    Override Blender executable path
 *   --allow-virtual-gui     Allow agent to start virtual-gui sessions
 *   --embedded              Run Gateway engine in-process (no detached daemon)
 *   --no-autostart          Do not auto-spawn Gateway on startup
 *   --doctor                Run environment & Gateway health check and exit
 *   --help / -h             Show usage
 *   --version / -v          Show version
 */
import process from 'node:process'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const pkg = require('../package.json')

const argv = process.argv.slice(2)

function getFlagValue(flag) {
  const idx = argv.indexOf(flag)
  if (idx >= 0 && idx + 1 < argv.length) return argv[idx + 1]
  const prefix = flag + '='
  const found = argv.find((a) => a.startsWith(prefix))
  return found ? found.slice(prefix.length) : undefined
}

if (argv.includes('--help') || argv.includes('-h')) {
  process.stderr.write(
    [
      `${pkg.name} v${pkg.version}`,
      '',
      'Usage: agent-blender-mcp [options]',
      '',
      'Options:',
      '  --port <port>          Gateway HTTP/WS port (default: 39877)',
      '  --blender-exe <path>   Explicit path to blender executable',
      '  --allow-virtual-gui    Allow agent-initiated virtual-gui sessions',
      '  --embedded             Run Gateway in-process instead of detached daemon',
      '  --no-autostart         Do not automatically launch Gateway daemon',
      '  --doctor               Print local Gateway/Blender health report and exit',
      '  -v, --version          Print version',
      '  -h, --help             Print this help',
      '',
    ].join('\n'),
  )
  process.exit(0)
}

if (argv.includes('--version') || argv.includes('-v')) {
  process.stdout.write(`${pkg.version}\n`)
  process.exit(0)
}

// Support clean AGENT_BLENDER_* env var aliases alongside legacy DSH_BLENDER_*
if (process.env.AGENT_BLENDER_EXE && !process.env.DSH_BLENDER_EXE) {
  process.env.DSH_BLENDER_EXE = process.env.AGENT_BLENDER_EXE
}
if (process.env.AGENT_BLENDER_PORT && !process.env.DSH_BLENDER_GATEWAY_PORT) {
  process.env.DSH_BLENDER_GATEWAY_PORT = process.env.AGENT_BLENDER_PORT
}
if (process.env.AGENT_BLENDER_HOME && !process.env.DSH_BLENDER_HOME) {
  process.env.DSH_BLENDER_HOME = process.env.AGENT_BLENDER_HOME
}
if (process.env.AGENT_BLENDER_ALLOW_VIRTUAL_GUI && !process.env.DSH_BLENDER_ALLOW_VIRTUAL_GUI) {
  process.env.DSH_BLENDER_ALLOW_VIRTUAL_GUI = process.env.AGENT_BLENDER_ALLOW_VIRTUAL_GUI
}

const portRaw = getFlagValue('--port')
const port = portRaw ? Number.parseInt(portRaw, 10) : undefined
if (portRaw && (!Number.isFinite(port) || port <= 0)) {
  process.stderr.write(`Invalid --port value: ${portRaw}\n`)
  process.exit(2)
}

const blenderExe = getFlagValue('--blender-exe')
if (blenderExe) {
  process.env.DSH_BLENDER_EXE = blenderExe
}

const allowVirtualGui = argv.includes('--allow-virtual-gui')
const embedded = argv.includes('--embedded')
const autoStart = !argv.includes('--no-autostart')

if (argv.includes('--doctor')) {
  const targetPort = port ?? Number(process.env.DSH_BLENDER_GATEWAY_PORT || 39877)
  try {
    const res = await fetch(`http://127.0.0.1:${targetPort}/doctor`, {
      signal: AbortSignal.timeout(4000),
    })
    const body = await res.json()
    process.stdout.write(JSON.stringify(body, null, 2) + '\n')
    process.exit(body && body.kind === 'ok' ? 0 : 1)
  } catch (e) {
    process.stdout.write(
      JSON.stringify(
        {
          kind: 'gateway_unreachable',
          port: targetPort,
          node: process.version,
          error: e instanceof Error ? e.message : String(e),
          hint: 'Start agent-blender-mcp (or Gateway) and connect the Blender addon (blender/addon/dsh_blender_bridge.zip).',
        },
        null,
        2,
      ) + '\n',
    )
    process.exit(1)
  }
}

const { startStdioServer } = await import('../lib/mcp/server.js')
await startStdioServer({
  ...(port ? { port } : {}),
  allowVirtualGui,
  embedded,
  autoStart,
})
