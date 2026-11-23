export interface TabSuspensionCandidate {
  id: string
  isActive: boolean
  isPinned: boolean
  isInternal: boolean
  isSuspended: boolean
  hasLiveView: boolean
  isAudible: boolean
  isInHiddenGroup: boolean
  lastActiveAt: number
}

/**
 * Determina si una pestaña puede suspenderse de forma segura (liberando su proceso WebContentsView
 * de Chromium) sin afectar la experiencia actual del usuario.
 */
export function isTabEligibleForManualSuspend(candidate: TabSuspensionCandidate): boolean {
  if (candidate.isActive) return false
  if (candidate.isPinned) return false
  if (candidate.isInternal) return false
  if (candidate.isSuspended) return false
  if (!candidate.hasLiveView) return false
  if (candidate.isAudible) return false
  return true
}

/**
 * Determina si una pestaña inactiva debe suspenderse automáticamente según el umbral en minutos.
 */
export function isTabEligibleForAutoSuspend(
  candidate: TabSuspensionCandidate,
  nowMs: number,
  thresholdMinutes: number
): boolean {
  if (thresholdMinutes <= 0) return false
  if (!isTabEligibleForManualSuspend(candidate)) return false
  const elapsedMs = nowMs - candidate.lastActiveAt
  return elapsedMs >= thresholdMinutes * 60_000
}
