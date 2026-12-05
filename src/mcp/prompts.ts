/**
 * Native MCP Prompts: ready-to-use modeling, reference-driven, and assembly audit workflows.
 */

export interface McpPromptArg {
  name: string
  description: string
  required?: boolean
}

export interface McpPromptDef {
  name: string
  description: string
  arguments?: McpPromptArg[]
}

export const MCP_PROMPTS: readonly McpPromptDef[] = [
  {
    name: 'blender-modeling-workflow',
    description:
      'Standard GUI-first iterative Blender modeling workflow (freeze spec -> step-by-step build -> visual & numeric evidence -> gate delivery).',
    arguments: [
      {
        name: 'goal',
        description: 'What 3D asset or scene to build in Blender.',
        required: true,
      },
    ],
  },
  {
    name: 'blender-reference-modeling',
    description:
      'Reference-image driven modeling workflow (img_digest -> img_measure/calib -> blockout/shapesolve -> visualreport_report).',
    arguments: [
      {
        name: 'reference_path',
        description: 'Local file path to the reference image.',
        required: true,
      },
      {
        name: 'known_dimension_mm',
        description: 'Optional known physical dimension in mm for scale calibration.',
        required: false,
      },
    ],
  },
  {
    name: 'blender-assembly-audit',
    description:
      'Multi-part assembly validation, clash/gap/float classification, safe repair, and gated export workflow.',
    arguments: [
      {
        name: 'manifest_path',
        description: 'Optional path to assembly manifest JSON.',
        required: false,
      },
    ],
  },
]

export function getMcpPrompt(
  name: string,
  args: Record<string, string | undefined> = {},
): { description: string; messages: Array<{ role: 'user'; content: { type: 'text'; text: string } }> } {
  if (name === 'blender-modeling-workflow') {
    const goal = args.goal || 'the requested 3D model'
    return {
      description: 'Iterative Blender modeling workflow',
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: [
              `Target modeling goal: ${goal}`,
              '',
              'Follow this strict Blender workflow:',
              '1. First call `blender_session(action="doctor")` and `blender_session(action="list")` to verify an active GUI Blender session (or submit background jobs via `blender_run(kind="headless")` if no GUI is available).',
              '2. Before guessing any operator names, inspect `blender_op(op="catalog")` or read resource `blender://skill/modeling`.',
              '3. Freeze a clear spec (dimensions in mm, coordinate axes: -Y forward / +Z up, part list, material slots) before writing geometry.',
              '4. Iterate one small step at a time: execute via `blender_py` or `blender_op`, then verify immediately with `blender_see` and numeric checks (`audit_mesh`). Never build everything blind.',
              '5. Always check three-state `verdict` (`pass` / `fail` / `degraded`; `degraded` is NOT pass) and run `gate_deliver` before final export.',
            ].join('\n'),
          },
        },
      ],
    }
  }

  if (name === 'blender-reference-modeling') {
    const refPath = args.reference_path || '<reference_image_path>'
    const dim = args.known_dimension_mm
      ? `Known physical dimension: ${args.known_dimension_mm} mm.`
      : 'No known scale yet: keep measurements in pixel units (never invent mm) until calibrated.'
    return {
      description: 'Reference-image driven modeling workflow',
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: [
              `Reference image: ${refPath}`,
              dim,
              '',
              'Follow the reference-driven workflow:',
              '1. Measure first: run `blender_op(op="img_digest", args={"path": ...})`, then `img_probe` / `img_measure` / `img_calib` if scale is known.',
              '2. Build a declarative blockout (`blockout_base`) or parametric surface (`surface_*`) / contour solve (`shapesolve_solve`).',
              '3. Verify with same-camera visual QC via `blender_op(op="visualreport_report", ...)` and inspect `verdict`, `IoU`, and `top_defects`.',
            ].join('\n'),
          },
        },
      ],
    }
  }

  if (name === 'blender-assembly-audit') {
    const manifest = args.manifest_path
      ? `Assembly manifest path: ${args.manifest_path}`
      : 'Inspect the current scene collections and build or validate an assembly manifest first.'
    return {
      description: 'Assembly audit, repair, and gated export workflow',
      messages: [
        {
          role: 'user',
          content: {
            type: 'text',
            text: [
              manifest,
              '',
              'Follow the assembly audit pipeline via `blender_op`:',
              '1. `asm_manifest` to validate parts, interfaces, and allowed overlaps (`hidden_ok`).',
              '2. `asm_scan` to classify all pairs (`clash` / `hidden_ok` / `contact` / `gap` / `float` / `contained`).',
              '3. `asm_repair` with `policy="safe"` for low-risk alignment fixes (never run destructive booleans blindly).',
              '4. `asm_gate` to confirm `verdict="pass"` and `export_allowed=true`.',
              '5. `asm_export` to export GLB/FBX/OBJ together with manifest and merge ledger.',
            ].join('\n'),
          },
        },
      ],
    }
  }

  throw new Error(`Unknown prompt: ${name}`)
}
