import { useEffect, useState, type FormEvent, type JSX } from 'react'
import { Check, FolderPlus, Globe, Plus, Trash2, Wrench, X } from 'lucide-react'
import { GROUP_COLORS } from '@shared/constants'
import { useBrowserStore } from '@renderer/store/useBrowserStore'

function extractHost(rawUrl: string): string {
  try {
    const hasScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(rawUrl.trim())
    const parsed = new URL(hasScheme ? rawUrl.trim() : `https://${rawUrl.trim()}`)
    return parsed.host
  } catch {
    return ''
  }
}

export function SaveToolModal(): JSX.Element | null {
  const snapshot = useBrowserStore((state) => state.snapshot)
  const isSaveToolModalOpen = useBrowserStore((state) => state.isSaveToolModalOpen)
  const saveToolDraft = useBrowserStore((state) => state.saveToolDraft)
  const closeSaveToolModal = useBrowserStore((state) => state.closeSaveToolModal)
  const createToolCategory = useBrowserStore((state) => state.createToolCategory)
  const addTool = useBrowserStore((state) => state.addTool)
  const updateTool = useBrowserStore((state) => state.updateTool)
  const removeTool = useBrowserStore((state) => state.removeTool)
  const openHubModal = useBrowserStore((state) => state.openHubModal)

  const categories = snapshot?.tools.categories ?? []
  const isEditing = Boolean(saveToolDraft?.toolId)

  const [name, setName] = useState<string>(saveToolDraft?.name ?? '')
  const [url, setUrl] = useState<string>(saveToolDraft?.url ?? '')
  const [description, setDescription] = useState<string>(saveToolDraft?.description ?? '')
  const [categoryId, setCategoryId] = useState<string>(
    saveToolDraft?.categoryId || categories[0]?.id || ''
  )
  const [faviconError, setFaviconError] = useState<boolean>(false)
  const [formError, setFormError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState<boolean>(false)

  // Micro-formulario inline para crear una categoría sin salir del modal
  const [isCreatingCategory, setIsCreatingCategory] = useState<boolean>(false)
  const [newCatName, setNewCatName] = useState<string>('')
  const [newCatColor, setNewCatColor] = useState<string>(
    GROUP_COLORS[categories.length % GROUP_COLORS.length]
  )
  const [newCatError, setNewCatError] = useState<string | null>(null)

  useEffect(() => {
    if (!isSaveToolModalOpen || !saveToolDraft) return
    setName(saveToolDraft.name)
    setUrl(saveToolDraft.url)
    setDescription(saveToolDraft.description)
    setCategoryId(saveToolDraft.categoryId || categories[0]?.id || '')
    setFaviconError(false)
    setFormError(null)
    setIsCreatingCategory(false)
    setNewCatName('')
    setNewCatError(null)
  }, [isSaveToolModalOpen, saveToolDraft])

  useEffect(() => {
    if (!isSaveToolModalOpen) return
    const handleKeyDown = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') {
        event.preventDefault()
        void closeSaveToolModal()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isSaveToolModalOpen, closeSaveToolModal])

  if (!isSaveToolModalOpen || !saveToolDraft) {
    return null
  }

  const previewHost = extractHost(url)
  const previewFavicon =
    saveToolDraft.favicon || (previewHost ? `https://${previewHost}/favicon.ico` : null)

  const handleCreateCategoryInline = async (): Promise<void> => {
    const trimmed = newCatName.trim()
    if (!trimmed) {
      setNewCatError('Escribe un nombre para la categoría.')
      return
    }
    setNewCatError(null)
    const result = await createToolCategory({
      name: trimmed,
      color: newCatColor
    })
    if (!result.ok || !result.category) {
      setNewCatError(result.error ?? 'No se pudo crear la categoría.')
      return
    }
    setCategoryId(result.category.id)
    setNewCatName('')
    setNewCatColor(GROUP_COLORS[(categories.length + 1) % GROUP_COLORS.length])
    setIsCreatingCategory(false)
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (isSaving) return

    const cleanName = name.trim()
    const cleanUrl = url.trim()
    if (!cleanName) {
      setFormError('Escribe un nombre para la herramienta.')
      return
    }
    if (!cleanUrl) {
      setFormError('Escribe la URL de la herramienta.')
      return
    }
    const targetCategoryId = categoryId || categories[0]?.id
    if (!targetCategoryId) {
      setFormError('Selecciona o crea una categoría.')
      return
    }

    setIsSaving(true)
    setFormError(null)
    try {
      const result = isEditing && saveToolDraft.toolId
        ? await updateTool({
            toolId: saveToolDraft.toolId,
            name: cleanName,
            url: cleanUrl,
            description: description.trim(),
            categoryId: targetCategoryId,
            favicon: saveToolDraft.favicon
          })
        : await addTool({
            name: cleanName,
            url: cleanUrl,
            description: description.trim(),
            categoryId: targetCategoryId,
            favicon: saveToolDraft.favicon
          })

      if (!result.ok) {
        setFormError(result.error ?? 'No se pudo guardar la herramienta.')
        return
      }

      await closeSaveToolModal()
    } finally {
      setIsSaving(false)
    }
  }

  const handleRemove = async (): Promise<void> => {
    if (!saveToolDraft.toolId) return
    await removeTool(saveToolDraft.toolId)
    await closeSaveToolModal()
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="save-tool-title"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          void closeSaveToolModal()
        }
      }}
      className="fixed inset-0 z-[60] flex items-center justify-center bg-[#0f172a]/50 p-4 backdrop-blur-[2px] dark:bg-black/65"
    >
      <div className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-[#e2e5ec] bg-[#ffffff] text-[#111827] shadow-[0_24px_64px_-20px_rgba(15,23,42,0.35)] dark:border-[#2a303d] dark:bg-[#161922] dark:text-[#f3f4f6] dark:shadow-[0_24px_64px_-20px_rgba(0,0,0,0.7)]">
        {/* Cabecera */}
        <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[#e2e5ec] bg-[#f8f9fb] px-5 py-3.5 dark:border-[#2a303d] dark:bg-[#111318]">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[#2563eb]/10 text-[#2563eb] dark:bg-[#3b82f6]/15 dark:text-[#60a5fa]">
              <Wrench className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <h2 id="save-tool-title" className="text-sm font-semibold">
                {isEditing ? 'Editar herramienta' : 'Guardar en Herramientas'}
              </h2>
              <p className="text-[11px] text-[#64748b] dark:text-[#94a3b8]">
                Se guarda como referencia rápida sin consumir recursos en segundo plano.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => void closeSaveToolModal()}
            aria-label="Cerrar diálogo de herramienta"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[#64748b] transition-colors hover:bg-[#e8ebf1] hover:text-[#111827] dark:text-[#94a3b8] dark:hover:bg-[#222733] dark:hover:text-[#f3f4f6]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Formulario */}
        <form
          onSubmit={(event) => void handleSubmit(event)}
          className="nexo-scrollbar min-h-0 flex-1 space-y-4 overflow-y-auto p-5"
        >
          {/* Vista previa del sitio + Nombre */}
          <div className="space-y-1.5">
            <label
              htmlFor="tool-name-input"
              className="block text-xs font-medium text-[#334155] dark:text-[#cbd5e1]"
            >
              Nombre de la herramienta
            </label>
            <div className="flex items-center gap-2">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#e2e5ec] bg-[#f8f9fb] dark:border-[#2a303d] dark:bg-[#1c212d]">
                {previewFavicon && !faviconError ? (
                  <img
                    src={previewFavicon}
                    alt=""
                    referrerPolicy="no-referrer"
                    onError={() => setFaviconError(true)}
                    className="h-4 w-4 rounded-xs object-contain"
                  />
                ) : (
                  <Globe className="h-4 w-4 text-[#64748b] dark:text-[#94a3b8]" aria-hidden="true" />
                )}
              </div>
              <input
                id="tool-name-input"
                type="text"
                maxLength={120}
                value={name}
                onChange={(event) => {
                  setName(event.target.value)
                  if (formError) setFormError(null)
                }}
                placeholder="Ej. Excalidraw, ChatGPT, Figma..."
                autoFocus
                className="h-9 min-w-0 flex-1 rounded-lg border border-[#e2e5ec] bg-[#ffffff] px-3 text-xs text-[#111827] placeholder-[#94a3b8] outline-none focus:border-[#2563eb] dark:border-[#2a303d] dark:bg-[#1b202b] dark:text-[#f3f4f6] dark:placeholder-[#64748b] dark:focus:border-[#3b82f6]"
              />
            </div>
          </div>

          {/* URL */}
          <div className="space-y-1.5">
            <label
              htmlFor="tool-url-input"
              className="block text-xs font-medium text-[#334155] dark:text-[#cbd5e1]"
            >
              Dirección web (URL)
            </label>
            <input
              id="tool-url-input"
              type="text"
              maxLength={4096}
              value={url}
              onChange={(event) => {
                setUrl(event.target.value)
                setFaviconError(false)
                if (formError) setFormError(null)
              }}
              placeholder="https://ejemplo.com"
              className="h-9 w-full rounded-lg border border-[#e2e5ec] bg-[#ffffff] px-3 text-xs text-[#111827] placeholder-[#94a3b8] outline-none focus:border-[#2563eb] dark:border-[#2a303d] dark:bg-[#1b202b] dark:text-[#f3f4f6] dark:placeholder-[#64748b] dark:focus:border-[#3b82f6]"
            />
          </div>

          {/* Descripción opcional */}
          <div className="space-y-1.5">
            <label
              htmlFor="tool-desc-input"
              className="block text-xs font-medium text-[#334155] dark:text-[#cbd5e1]"
            >
              Descripción <span className="font-normal text-[#94a3b8]">(opcional)</span>
            </label>
            <textarea
              id="tool-desc-input"
              rows={2}
              maxLength={300}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="¿Para qué usas esta herramienta?"
              className="w-full resize-none rounded-lg border border-[#e2e5ec] bg-[#ffffff] px-3 py-2 text-xs text-[#111827] placeholder-[#94a3b8] outline-none focus:border-[#2563eb] dark:border-[#2a303d] dark:bg-[#1b202b] dark:text-[#f3f4f6] dark:placeholder-[#64748b] dark:focus:border-[#3b82f6]"
            />
          </div>

          {/* Categoría + creación rápida sin salir */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#334155] dark:text-[#cbd5e1]">
                Categoría
              </span>
              <button
                type="button"
                onClick={() => {
                  setIsCreatingCategory((prev) => !prev)
                  setNewCatError(null)
                }}
                className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-[#2563eb] transition-colors hover:bg-[#eff4ff] dark:text-[#60a5fa] dark:hover:bg-[#2563eb]/20"
              >
                <FolderPlus className="h-3 w-3" aria-hidden="true" />
                <span>{isCreatingCategory ? 'Cerrar nueva categoría' : 'Nueva categoría'}</span>
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {categories.map((cat) => {
                const selected = cat.id === categoryId
                return (
                  <button
                    key={cat.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => setCategoryId(cat.id)}
                    className={[
                      'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium transition-all',
                      selected
                        ? 'border-[#2563eb] bg-[#eff4ff] text-[#1d4ed8] ring-1 ring-[#2563eb]/30 dark:border-[#3b82f6] dark:bg-[#2563eb]/20 dark:text-[#93c5fd]'
                        : 'border-[#e2e5ec] bg-[#f8f9fb] text-[#475569] hover:border-[#cbd5e1] hover:text-[#111827] dark:border-[#2a303d] dark:bg-[#1b202b] dark:text-[#cbd5e1] dark:hover:border-[#3b4459]'
                    ].join(' ')}
                  >
                    <span
                      aria-hidden="true"
                      style={{ backgroundColor: cat.color }}
                      className="h-2 w-2 shrink-0 rounded-full"
                    />
                    <span>{cat.name}</span>
                  </button>
                )
              })}
            </div>

            {isCreatingCategory && (
              <div className="space-y-2 rounded-xl border border-[#dfe4ee] bg-[#f8f9fc] p-3 dark:border-[#2a3142] dark:bg-[#121621]">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    maxLength={48}
                    value={newCatName}
                    onChange={(event) => {
                      setNewCatName(event.target.value)
                      if (newCatError) setNewCatError(null)
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') {
                        event.preventDefault()
                        void handleCreateCategoryInline()
                      }
                    }}
                    placeholder="Nombre de la nueva categoría..."
                    className="h-8 min-w-0 flex-1 rounded-lg border border-[#dce2ee] bg-[#ffffff] px-2.5 text-xs text-[#111827] placeholder-[#94a3b8] outline-none focus:border-[#2563eb] dark:border-[#2c3447] dark:bg-[#1a1f2c] dark:text-[#f3f4f6]"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCreateCategoryInline()}
                    className="inline-flex h-8 items-center gap-1 rounded-lg bg-[#2563eb] px-3 text-xs font-medium text-white hover:bg-[#1d4ed8] dark:bg-[#3b82f6] dark:hover:bg-[#2563eb]"
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Crear</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {GROUP_COLORS.map((swatch) => {
                    const selected = newCatColor.toLowerCase() === swatch.toLowerCase()
                    return (
                      <button
                        key={swatch}
                        type="button"
                        onClick={() => setNewCatColor(swatch)}
                        aria-label={`Color ${swatch}`}
                        style={{ backgroundColor: swatch }}
                        className={[
                          'flex h-4 w-4 items-center justify-center rounded-full transition-transform hover:scale-110',
                          selected
                            ? 'ring-2 ring-[#111827] ring-offset-1 dark:ring-[#f3f4f6] dark:ring-offset-[#121621]'
                            : ''
                        ].join(' ')}
                      >
                        {selected && <Check className="h-2.5 w-2.5 text-white" aria-hidden="true" />}
                      </button>
                    )
                  })}
                </div>

                {newCatError && (
                  <p role="alert" className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                    {newCatError}
                  </p>
                )}
              </div>
            )}
          </div>

          {formError && (
            <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/40 dark:text-rose-300">
              {formError}
            </p>
          )}

          {/* Botones de acción */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e2e5ec] pt-3.5 dark:border-[#2a303d]">
            <div className="flex items-center gap-1.5">
              {isEditing && (
                <button
                  type="button"
                  onClick={() => void handleRemove()}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium text-rose-600 transition-colors hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Eliminar</span>
                </button>
              )}
              <button
                type="button"
                onClick={async () => {
                  await closeSaveToolModal()
                  await openHubModal('tools')
                }}
                className="rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#64748b] transition-colors hover:bg-[#edf0f5] hover:text-[#111827] dark:text-[#94a3b8] dark:hover:bg-[#23293a] dark:hover:text-[#f3f4f6]"
              >
                Ver biblioteca
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void closeSaveToolModal()}
                className="h-8 rounded-lg border border-[#e2e5ec] px-3 text-xs font-medium text-[#475569] transition-colors hover:bg-[#f2f4f8] dark:border-[#2a303d] dark:text-[#cbd5e1] dark:hover:bg-[#23293a]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="h-8 rounded-lg bg-[#2563eb] px-4 text-xs font-semibold text-white transition-colors hover:bg-[#1d4ed8] disabled:opacity-60 dark:bg-[#3b82f6] dark:hover:bg-[#2563eb]"
              >
                {isEditing ? 'Guardar cambios' : 'Guardar herramienta'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
