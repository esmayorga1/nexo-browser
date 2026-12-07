import { useState, type FormEvent, type JSX } from 'react'
import { Check, Pencil, Plus, Trash2 } from 'lucide-react'
import { GROUP_COLORS } from '@shared/constants'
import { useNexoExtensionStore } from '../../store/useNexoExtensionStore'

export function WorkspaceSwitcher(): JSX.Element {
  const workspaces = useNexoExtensionStore((s) => s.persisted.workspaces)
  const activeWorkspaceId = useNexoExtensionStore((s) => s.persisted.activeWorkspaceId)
  const switchWorkspace = useNexoExtensionStore((s) => s.switchWorkspace)
  const createWorkspace = useNexoExtensionStore((s) => s.createWorkspace)
  const updateWorkspace = useNexoExtensionStore((s) => s.updateWorkspace)
  const deleteWorkspace = useNexoExtensionStore((s) => s.deleteWorkspace)

  const [isCreating, setIsCreating] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [color, setColor] = useState<string>(GROUP_COLORS[1])

  const openCreate = (): void => {
    setEditingId(null)
    setName('')
    setColor(GROUP_COLORS[workspaces.length % GROUP_COLORS.length])
    setIsCreating((prev) => !prev)
  }

  const openEdit = (ws: { id: string; name: string; color: string }): void => {
    setIsCreating(false)
    setEditingId(ws.id)
    setName(ws.name)
    setColor(ws.color)
  }

  const handleSubmit = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    if (editingId) {
      const ok = await updateWorkspace(editingId, { name, color })
      if (ok) {
        setEditingId(null)
        setName('')
      }
      return
    }
    const ok = await createWorkspace(name, color)
    if (ok) {
      setName('')
      setIsCreating(false)
    }
  }

  return (
    <section
      aria-label="Espacios de trabajo"
      className="select-none px-2.5 pt-2 pb-1"
    >
      <div className="flex flex-wrap items-center gap-1.5">
        {workspaces.map((ws) => {
          const isActive = ws.id === activeWorkspaceId
          return (
            <div
              key={ws.id}
              className={`group inline-flex max-w-full items-center rounded-lg text-[11.5px] transition-all ${
                isActive
                  ? 'bg-white font-semibold text-[#0f172a] shadow-2xs ring-1 ring-black/[0.07] dark:bg-[#1e2433] dark:text-[#f8fafc] dark:ring-white/[0.08]'
                  : 'text-[#64748b] hover:bg-black/[0.045] hover:text-[#1e293b] dark:text-[#94a3b8] dark:hover:bg-white/[0.06] dark:hover:text-[#f1f5f9]'
              }`}
            >
              <button
                type="button"
                onClick={() => void switchWorkspace(ws.id)}
                className="inline-flex items-center gap-1.5 px-2.5 py-1"
                title={
                  isActive
                    ? `Espacio activo: ${ws.name}`
                    : `Cambiar a ${ws.name} (${ws.savedTabs.length} pestañas guardadas)`
                }
              >
                <span
                  className={`h-2 w-2 shrink-0 rounded-full transition-transform ${
                    isActive ? 'scale-105' : 'opacity-75'
                  }`}
                  style={{ backgroundColor: ws.color }}
                />
                <span className="max-w-[110px] truncate">{ws.name}</span>
                {!isActive && ws.savedTabs.length > 0 && (
                  <span className="rounded bg-black/[0.05] px-1 text-[10px] font-medium opacity-75 dark:bg-white/[0.08]">
                    {ws.savedTabs.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={() => openEdit(ws)}
                title={`Editar espacio ${ws.name}`}
                className="hidden rounded-md p-1 text-[#64748b] hover:bg-black/5 hover:text-[#111827] group-hover:inline-flex dark:text-[#94a3b8] dark:hover:text-white"
              >
                <Pencil className="h-2.5 w-2.5" />
              </button>
              {workspaces.length > 1 && !isActive && (
                <button
                  type="button"
                  onClick={() => void deleteWorkspace(ws.id)}
                  title={`Eliminar espacio ${ws.name}`}
                  className="mr-0.5 hidden rounded-md p-1 text-[#64748b] hover:bg-rose-500/15 hover:text-rose-600 group-hover:inline-flex dark:text-[#94a3b8] dark:hover:text-rose-400"
                >
                  <Trash2 className="h-2.5 w-2.5" />
                </button>
              )}
            </div>
          )
        })}

        <button
          type="button"
          onClick={openCreate}
          title="Nuevo espacio de trabajo"
          aria-label="Nuevo espacio de trabajo"
          className="inline-flex h-6 w-6 items-center justify-center rounded-lg border border-dashed border-[#cbd5e1] text-[#64748b] transition-colors hover:border-[#94a3b8] hover:bg-white hover:text-[#111827] dark:border-[#2e3648] dark:text-[#94a3b8] dark:hover:border-[#475569] dark:hover:bg-[#1e2433] dark:hover:text-white"
        >
          <Plus className="h-3 w-3" />
        </button>
      </div>

      {(isCreating || editingId !== null) && (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="mt-1.5 space-y-2 rounded-lg border border-[#e2e5ec] bg-white p-2 dark:border-[#2a303d] dark:bg-[#161a24]"
        >
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Nombre del espacio (Trabajo, Estudio...)"
            maxLength={40}
            autoFocus
            className="w-full select-text rounded-md border border-[#d6dbe5] bg-[#f8f9fb] px-2 py-1 text-xs text-[#111827] outline-none focus:border-[#2563eb] dark:border-[#2e3545] dark:bg-[#111318] dark:text-[#f3f4f6]"
          />
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              {GROUP_COLORS.map((hex) => (
                <button
                  key={hex}
                  type="button"
                  onClick={() => setColor(hex)}
                  className={`h-3.5 w-3.5 rounded-full transition-transform ${
                    color === hex
                      ? 'scale-110 ring-2 ring-[#2563eb] ring-offset-1 dark:ring-offset-[#161a24]'
                      : ''
                  }`}
                  style={{ backgroundColor: hex }}
                  aria-label={`Color ${hex}`}
                />
              ))}
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  setIsCreating(false)
                  setEditingId(null)
                }}
                className="rounded px-2 py-0.5 text-[11px] text-[#64748b]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-md bg-[#2563eb] px-2 py-0.5 text-[11px] font-medium text-white hover:bg-[#1d4ed8]"
              >
                <Check className="h-3 w-3" />
                <span>{editingId ? 'Guardar' : 'Crear'}</span>
              </button>
            </div>
          </div>
        </form>
      )}
    </section>
  )
}
