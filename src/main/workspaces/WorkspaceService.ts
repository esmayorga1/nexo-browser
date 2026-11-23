import { randomUUID } from 'node:crypto'
import {
  DEFAULT_WORKSPACE_COLOR,
  DEFAULT_WORKSPACE_ICON,
  DEFAULT_WORKSPACE_ID,
  DEFAULT_WORKSPACE_NAME,
  GROUP_COLORS,
  MAX_WORKSPACES_PER_PROFILE
} from '@shared/constants'
import type {
  CreateWorkspacePayload,
  UpdateWorkspacePayload,
  WorkspaceActionResult,
  WorkspaceIconId,
  WorkspaceSummary
} from '@shared/types'
import type { PersistedWorkspaceRecord } from '../persistence/StoragePort'

export interface WorkspaceRecord {
  id: string
  profileId: string
  name: string
  color: string
  icon: WorkspaceIconId
  createdAt: number
}

export interface DeleteWorkspaceResult {
  ok: boolean
  error?: string
  nextActiveWorkspaceId?: string
}

/**
 * Gestiona espacios de trabajo independientes por perfil.
 * Cada perfil cuenta siempre con al menos un espacio de trabajo activo.
 */
export class WorkspaceService {
  private readonly workspacesByProfile = new Map<string, WorkspaceRecord[]>()
  private readonly activeWorkspaceIdByProfile = new Map<string, string>()

  constructor(private readonly getActiveProfileId: () => string) {}

  public initializeProfileWorkspaces(
    profileId: string,
    persisted?: PersistedWorkspaceRecord[],
    preferredActiveId?: string
  ): WorkspaceRecord[] {
    let records: WorkspaceRecord[]

    if (persisted && persisted.length > 0) {
      const seenIds = new Set<string>()
      records = []

      for (const item of persisted) {
        if (seenIds.has(item.id) || records.length >= MAX_WORKSPACES_PER_PROFILE) {
          continue
        }
        seenIds.add(item.id)
        records.push({
          id: item.id,
          profileId,
          name: item.name.trim() || DEFAULT_WORKSPACE_NAME,
          color: item.color,
          icon: item.icon,
          createdAt: item.createdAt
        })
      }
    } else {
      records = []
    }

    if (records.length === 0) {
      records = [this.createDefaultWorkspaceRecord(profileId)]
    }

    this.workspacesByProfile.set(profileId, records)

    const hasPreferred =
      Boolean(preferredActiveId) && records.some((ws) => ws.id === preferredActiveId)
    this.activeWorkspaceIdByProfile.set(
      profileId,
      hasPreferred ? preferredActiveId! : records[0].id
    )

    return records.map((ws) => ({ ...ws }))
  }

  public listWorkspaces(
    profileId: string,
    getTabCount?: (workspaceId: string) => number
  ): WorkspaceSummary[] {
    const records = this.ensureProfileInitialized(profileId)
    return records.map((record) => this.toSummary(record, getTabCount))
  }

  public getActiveWorkspace(
    profileId?: string,
    getTabCount?: (workspaceId: string) => number
  ): WorkspaceSummary {
    const targetProfileId = profileId ?? this.getActiveProfileId()
    const records = this.ensureProfileInitialized(targetProfileId)
    const activeId = this.getActiveWorkspaceId(targetProfileId)
    const activeRecord = records.find((ws) => ws.id === activeId) ?? records[0]
    return this.toSummary(activeRecord, getTabCount)
  }

  public getActiveWorkspaceId(profileId: string): string {
    const records = this.ensureProfileInitialized(profileId)
    const activeId = this.activeWorkspaceIdByProfile.get(profileId)
    if (activeId && records.some((ws) => ws.id === activeId)) {
      return activeId
    }
    const fallbackId = records[0].id
    this.activeWorkspaceIdByProfile.set(profileId, fallbackId)
    return fallbackId
  }

  public createWorkspace(
    profileId: string,
    payload: CreateWorkspacePayload,
    getTabCount?: (workspaceId: string) => number
  ): WorkspaceActionResult {
    const records = this.ensureProfileInitialized(profileId)

    if (records.length >= MAX_WORKSPACES_PER_PROFILE) {
      return {
        ok: false,
        error: `Has alcanzado el límite máximo de ${MAX_WORKSPACES_PER_PROFILE} espacios de trabajo en este perfil.`
      }
    }

    const trimmedName = payload.name.trim()
    if (trimmedName.length === 0) {
      return {
        ok: false,
        error: 'El nombre del espacio de trabajo no puede estar vacío.'
      }
    }

    const duplicate = records.some(
      (ws) => ws.name.trim().toLowerCase() === trimmedName.toLowerCase()
    )
    if (duplicate) {
      return {
        ok: false,
        error: 'Ya existe un espacio de trabajo con ese nombre en este perfil.'
      }
    }

    const id = this.generateUniqueWorkspaceId(records)
    const record: WorkspaceRecord = {
      id,
      profileId,
      name: trimmedName,
      color: payload.color ?? GROUP_COLORS[records.length % GROUP_COLORS.length],
      icon: payload.icon ?? DEFAULT_WORKSPACE_ICON,
      createdAt: Date.now()
    }

    records.push(record)

    return {
      ok: true,
      workspace: this.toSummary(record, getTabCount)
    }
  }

  public updateWorkspace(
    profileId: string,
    payload: UpdateWorkspacePayload,
    getTabCount?: (workspaceId: string) => number
  ): WorkspaceActionResult {
    const records = this.ensureProfileInitialized(profileId)
    const target = records.find((ws) => ws.id === payload.workspaceId)
    if (!target) {
      return {
        ok: false,
        error: 'No se encontró el espacio de trabajo que intentas actualizar.'
      }
    }

    if (payload.name !== undefined) {
      const trimmedName = payload.name.trim()
      if (trimmedName.length === 0) {
        return {
          ok: false,
          error: 'El nombre del espacio de trabajo no puede estar vacío.'
        }
      }

      const duplicate = records.some(
        (ws) =>
          ws.id !== target.id && ws.name.trim().toLowerCase() === trimmedName.toLowerCase()
      )
      if (duplicate) {
        return {
          ok: false,
          error: 'Ya existe otro espacio de trabajo con ese nombre en este perfil.'
        }
      }

      target.name = trimmedName
    }

    if (payload.color !== undefined) {
      target.color = payload.color
    }

    if (payload.icon !== undefined) {
      target.icon = payload.icon
    }

    return {
      ok: true,
      workspace: this.toSummary(target, getTabCount)
    }
  }

  public switchWorkspace(
    profileId: string,
    workspaceId: string,
    getTabCount?: (workspaceId: string) => number
  ): WorkspaceActionResult {
    const records = this.ensureProfileInitialized(profileId)
    const target = records.find((ws) => ws.id === workspaceId)
    if (!target) {
      return {
        ok: false,
        error: 'No se encontró el espacio de trabajo seleccionado.'
      }
    }

    this.activeWorkspaceIdByProfile.set(profileId, target.id)

    return {
      ok: true,
      workspace: this.toSummary(target, getTabCount)
    }
  }

  public canDeleteWorkspace(
    profileId: string,
    workspaceId: string
  ): { ok: boolean; error?: string } {
    const records = this.ensureProfileInitialized(profileId)
    const exists = records.some((ws) => ws.id === workspaceId)
    if (!exists) {
      return {
        ok: false,
        error: 'No se encontró el espacio de trabajo que intentas eliminar.'
      }
    }

    if (records.length <= 1) {
      return {
        ok: false,
        error: 'No puedes eliminar el último espacio de trabajo del perfil.'
      }
    }

    return { ok: true }
  }

  public deleteWorkspace(profileId: string, workspaceId: string): DeleteWorkspaceResult {
    const validation = this.canDeleteWorkspace(profileId, workspaceId)
    if (!validation.ok) {
      return validation
    }

    const records = this.ensureProfileInitialized(profileId)
    const index = records.findIndex((ws) => ws.id === workspaceId)
    records.splice(index, 1)

    const currentActiveId = this.activeWorkspaceIdByProfile.get(profileId)
    if (currentActiveId === workspaceId) {
      const nextActiveWorkspaceId = records[0].id
      this.activeWorkspaceIdByProfile.set(profileId, nextActiveWorkspaceId)
      return {
        ok: true,
        nextActiveWorkspaceId
      }
    }

    return { ok: true }
  }

  public removeProfile(profileId: string): void {
    this.workspacesByProfile.delete(profileId)
    this.activeWorkspaceIdByProfile.delete(profileId)
  }

  public exportPersistedWorkspaces(
    profileId: string,
    getActiveTabId: (workspaceId: string) => string | null
  ): PersistedWorkspaceRecord[] {
    const records = this.ensureProfileInitialized(profileId)
    return records.map((ws) => ({
      id: ws.id,
      name: ws.name,
      color: ws.color,
      icon: ws.icon,
      activeTabId: getActiveTabId(ws.id),
      createdAt: ws.createdAt
    }))
  }

  private ensureProfileInitialized(profileId: string): WorkspaceRecord[] {
    let records = this.workspacesByProfile.get(profileId)
    if (!records || records.length === 0) {
      records = [this.createDefaultWorkspaceRecord(profileId)]
      this.workspacesByProfile.set(profileId, records)
      this.activeWorkspaceIdByProfile.set(profileId, records[0].id)
    }
    return records
  }

  private createDefaultWorkspaceRecord(profileId: string): WorkspaceRecord {
    return {
      id: DEFAULT_WORKSPACE_ID,
      profileId,
      name: DEFAULT_WORKSPACE_NAME,
      color: DEFAULT_WORKSPACE_COLOR,
      icon: DEFAULT_WORKSPACE_ICON,
      createdAt: Date.now()
    }
  }

  private generateUniqueWorkspaceId(existing: WorkspaceRecord[]): string {
    let candidate = `ws-${randomUUID().slice(0, 8)}`
    while (existing.some((ws) => ws.id === candidate)) {
      candidate = `ws-${randomUUID().slice(0, 8)}`
    }
    return candidate
  }

  private toSummary(
    record: WorkspaceRecord,
    getTabCount?: (workspaceId: string) => number
  ): WorkspaceSummary {
    return {
      id: record.id,
      name: record.name,
      profileId: record.profileId,
      color: record.color,
      icon: record.icon,
      tabCount: getTabCount ? getTabCount(record.id) : 0,
      createdAt: record.createdAt
    }
  }
}
