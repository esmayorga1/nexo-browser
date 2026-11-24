import { describe, expect, it } from 'vitest'
import {
  autoSuspendMinutesSchema,
  clearBrowsingDataPayloadSchema,
  quickLinksListSchema,
  sidePanelNavigatePayloadSchema,
  sidePanelWidthSchema,
  suspendInactivePayloadSchema
} from '@shared/validation'
import {
  isTabEligibleForAutoSuspend,
  isTabEligibleForManualSuspend,
  type TabSuspensionCandidate
} from '../../src/main/tabs/memorySaver'
import {
  filterPaletteItems,
  type PaletteSearchItem
} from '@shared/commandPaletteSearch'

function makeCandidate(overrides: Partial<TabSuspensionCandidate> = {}): TabSuspensionCandidate {
  return {
    id: 'tab-1',
    isActive: false,
    isPinned: false,
    isInternal: false,
    isSuspended: false,
    hasLiveView: true,
    isAudible: false,
    isInHiddenGroup: false,
    lastActiveAt: 1_000_000,
    ...overrides
  }
}

describe('Fase 6 — Ahorro de memoria (suspensión de pestañas)', () => {
  it('permite suspender pestañas inactivas normales con vista activa', () => {
    expect(isTabEligibleForManualSuspend(makeCandidate())).toBe(true)
  })

  it('protege pestañas activas, fijadas, internas, audibles o sin vista viva', () => {
    expect(isTabEligibleForManualSuspend(makeCandidate({ isActive: true }))).toBe(false)
    expect(isTabEligibleForManualSuspend(makeCandidate({ isPinned: true }))).toBe(false)
    expect(isTabEligibleForManualSuspend(makeCandidate({ isInternal: true }))).toBe(false)
    expect(isTabEligibleForManualSuspend(makeCandidate({ isAudible: true }))).toBe(false)
    expect(isTabEligibleForManualSuspend(makeCandidate({ isSuspended: true }))).toBe(false)
    expect(isTabEligibleForManualSuspend(makeCandidate({ hasLiveView: false }))).toBe(false)
  })

  it('respeta el umbral de minutos y el modo desactivado (0) en auto-suspensión', () => {
    const baseTime = 10_000_000
    const twentyMinAgo = baseTime - 20 * 60_000
    const fortyMinAgo = baseTime - 40 * 60_000

    expect(
      isTabEligibleForAutoSuspend(makeCandidate({ lastActiveAt: fortyMinAgo }), baseTime, 0)
    ).toBe(false)
    expect(
      isTabEligibleForAutoSuspend(makeCandidate({ lastActiveAt: twentyMinAgo }), baseTime, 30)
    ).toBe(false)
    expect(
      isTabEligibleForAutoSuspend(makeCandidate({ lastActiveAt: fortyMinAgo }), baseTime, 30)
    ).toBe(true)
  })
})

describe('Fase 6 — Paleta de comandos rápida (Ctrl+K)', () => {
  const sampleItems: PaletteSearchItem[] = [
    {
      id: 'tab-1',
      category: 'tab',
      title: 'Google Gemini',
      subtitle: 'gemini.google.com',
      keywords: 'ia asistente'
    },
    {
      id: 'group-1',
      category: 'group',
      title: 'Mostrar colección "Productividad"',
      subtitle: '3 pestañas',
      keywords: 'coleccion grupo ocultar recuperar'
    },
    {
      id: 'action-1',
      category: 'action',
      title: 'Suspender pestañas inactivas para ahorrar memoria',
      keywords: 'ram rendimiento'
    },
    {
      id: 'tab-2',
      category: 'tab',
      title: 'ChatGPT',
      subtitle: 'chatgpt.com',
      keywords: 'openai ia'
    }
  ]

  it('busca sin distinguir tildes y prioriza coincidencias de título', () => {
    const results = filterPaletteItems(sampleItems, 'coleccion productividad')
    expect(results.map((r) => r.id)).toEqual(['group-1'])
  })

  it('encuentra pestañas por palabras clave y devuelve coincidencias exactas primero', () => {
    const results = filterPaletteItems(sampleItems, 'chatgpt')
    expect(results[0]?.id).toBe('tab-2')

    const aiResults = filterPaletteItems(sampleItems, 'ia')
    expect(aiResults.slice(0, 2).map((r) => r.id)).toEqual(['tab-1', 'tab-2'])
  })

  it('devuelve el orden original cuando la búsqueda está vacía', () => {
    const results = filterPaletteItems(sampleItems, '   ')
    expect(results.map((r) => r.id)).toEqual(['tab-1', 'group-1', 'action-1', 'tab-2'])
  })
})

describe('Fase 6 — Validación Zod de ahorro de memoria y panel lateral', () => {
  it('valida correctamente autoSuspendMinutesSchema', () => {
    expect(autoSuspendMinutesSchema.safeParse(0).success).toBe(true)
    expect(autoSuspendMinutesSchema.safeParse(15).success).toBe(true)
    expect(autoSuspendMinutesSchema.safeParse(60).success).toBe(true)
    expect(autoSuspendMinutesSchema.safeParse(2).success).toBe(false)
    expect(autoSuspendMinutesSchema.safeParse(-5).success).toBe(false)
    expect(autoSuspendMinutesSchema.safeParse(500).success).toBe(false)
  })

  it('valida correctamente sidePanelWidthSchema, sidePanelNavigatePayloadSchema y suspendInactivePayloadSchema', () => {
    expect(sidePanelWidthSchema.safeParse(420).success).toBe(true)
    expect(sidePanelWidthSchema.safeParse(100).success).toBe(false)
    expect(sidePanelWidthSchema.safeParse(900).success).toBe(false)

    expect(sidePanelNavigatePayloadSchema.safeParse({ input: 'https://chatgpt.com' }).success).toBe(
      true
    )
    expect(sidePanelNavigatePayloadSchema.safeParse({ input: '   ' }).success).toBe(false)

    expect(suspendInactivePayloadSchema.safeParse(undefined).success).toBe(true)
    expect(
      suspendInactivePayloadSchema.safeParse({ includeHiddenGroupsOnly: true }).success
    ).toBe(true)

    expect(
      quickLinksListSchema.safeParse([
        {
          id: 'ql-chatgpt',
          name: 'ChatGPT',
          description: 'Asistente IA',
          url: 'https://chatgpt.com/',
          color: '#059669',
          favicon: 'https://chatgpt.com/favicon.ico'
        }
      ]).success
    ).toBe(true)
    expect(
      quickLinksListSchema.safeParse([
        {
          id: 'ql-invalido',
          name: '',
          description: '',
          url: 'https://chatgpt.com/',
          color: '#059669',
          favicon: null
        }
      ]).success
    ).toBe(false)

    expect(
      clearBrowsingDataPayloadSchema.safeParse({
        cache: true,
        cookies: false,
        siteStorage: false,
        history: false
      }).success
    ).toBe(true)
    expect(clearBrowsingDataPayloadSchema.safeParse({ cache: 'si' }).success).toBe(false)
  })
})
