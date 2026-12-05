/**
 * Virtual-GUI permission state (host-level opt-in via config / CLI --allow-virtual-gui / env).
 */

export type VirtualGuiPermissionSource = 'config' | 'runtime'

export interface VirtualGuiPermissionView {
  allowed: boolean
  source: VirtualGuiPermissionSource
}

let allowed = false
let source: VirtualGuiPermissionSource = 'config'

export function configureVirtualGuiPermission(defaultAllowed: boolean): void {
  allowed = Boolean(defaultAllowed)
  source = 'config'
}

export function virtualGuiAllowed(): boolean {
  return allowed
}

export function virtualGuiPermissionView(): VirtualGuiPermissionView {
  return { allowed, source }
}

export function setVirtualGuiAllowed(next: boolean): VirtualGuiPermissionView {
  allowed = Boolean(next)
  source = 'runtime'
  return virtualGuiPermissionView()
}
