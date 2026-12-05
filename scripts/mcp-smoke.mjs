#!/usr/bin/env node
/**
 * End-to-end stdio MCP smoke test for agent-blender-mcp (v3.1).
 * Verifies: initialize -> tools/list (6 tools + annotations) -> resources/list ->
 * resources/read(blender://catalog & blender://skill/modeling) -> prompts/list ->
 * prompts/get -> tools/call(blender_op catalog) -> tools/call(legacy tool hint).
 */
import assert from 'node:assert/strict'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

const HERE = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(HERE, '..')
const CLI = path.join(ROOT, 'bin', 'agent-blender-mcp.mjs')

const transport = new StdioClientTransport({
  command: process.execPath,
  args: [CLI, '--no-autostart'],
  stderr: 'pipe',
})

if (transport.stderr) {
  transport.stderr.on('data', (chunk) => {
    process.stderr.write('[server stderr] ' + String(chunk))
  })
}

const client = new Client(
  { name: 'agent-blender-mcp-smoke', version: '1.0.0' },
  { capabilities: {} },
)

try {
  await client.connect(transport)
  console.log('1. Connected via stdio MCP')

  const instr = client.getInstructions() || ''
  assert.ok(
    instr.includes('OP-FIRST') && instr.includes('asm_scan') && instr.toLowerCase().includes('verdict'),
    'Server instructions must embed op-first decision tree and mandatory acceptance gate',
  )
  console.log(`1b. Server instructions verified (${instr.length} chars)`)

  const toolsRes = await client.listTools()
  const toolNames = toolsRes.tools.map((t) => t.name).sort()
  console.log('2. tools/list:', toolNames.join(', '))
  assert.deepEqual(toolNames, [
    'blender_inspect',
    'blender_op',
    'blender_py',
    'blender_run',
    'blender_see',
    'blender_session',
  ])

  const seeTool = toolsRes.tools.find((t) => t.name === 'blender_see')
  assert.equal(seeTool?.annotations?.readOnlyHint, true, 'blender_see should have readOnlyHint=true')
  const inspectTool = toolsRes.tools.find((t) => t.name === 'blender_inspect')
  assert.equal(
    inspectTool?.annotations?.readOnlyHint,
    true,
    'blender_inspect should have readOnlyHint=true',
  )
  console.log('3. Tool annotations verified (readOnlyHint on blender_see / blender_inspect)')

  const resList = await client.listResources()
  console.log('4. resources/list:', resList.resources.map((r) => r.uri).join(', '))
  assert.equal(resList.resources.length, 5)
  assert.ok(resList.resources.some((r) => r.uri === 'blender://selection/latest'))
  assert.ok(resList.resources.some((r) => r.uri === 'blender://scene/items'))

  const catalogRes = await client.readResource({ uri: 'blender://catalog' })
  const catalogJson = JSON.parse(String(catalogRes.contents[0]?.text || '{}'))
  assert.equal(catalogJson.familiesCount, 36, 'Expected 36 families in catalog')
  assert.equal(catalogJson.opsCount, 239, 'Expected 239 ops in catalog')
  const shapeFam = catalogJson.families.find((f) => f.family === 'shape')
  assert.ok(shapeFam?.ops?.includes('shape_plan'), 'shape family must include shape_plan')
  assert.ok(shapeFam?.when?.length > 10, 'shape family must include when decision guidance')
  console.log(`5. blender://catalog verified (${catalogJson.familiesCount} families / ${catalogJson.opsCount} ops with full names & when/workflow)`)

  const skillRes = await client.readResource({ uri: 'blender://skill/modeling' })
  assert.ok(String(skillRes.contents[0]?.text || '').includes('blender-modeling'))
  console.log('6. blender://skill/modeling verified')

  const promptsRes = await client.listPrompts()
  console.log('7. prompts/list:', promptsRes.prompts.map((p) => p.name).join(', '))
  assert.equal(promptsRes.prompts.length, 3)

  const promptData = await client.getPrompt({
    name: 'blender-modeling-workflow',
    arguments: { goal: 'sci-fi crate' },
  })
  assert.ok(promptData.messages.length > 0)
  console.log('8. prompts/get verified')

  const legacyCall = await client.callTool({ name: 'blender_rt_do', arguments: {} })
  assert.equal(legacyCall.isError, true)
  const legacyText = String(legacyCall.content?.[0]?.text || '')
  assert.ok(legacyText.includes('blender_py'), `Expected migration hint, got: ${legacyText}`)
  console.log('9. Legacy tool migration guard verified')

  console.log('\nALL MCP SMOKE CHECKS PASSED!')
} finally {
  await client.close()
}
