import { existsSync } from 'node:fs'
import { join } from 'node:path'

let cachedIconPath: string | null | undefined

/**
 * Resuelve la ruta absoluta al ícono propio de Nexo (.ico multi-resolución en Windows
 * o .png en otras plataformas), compatible tanto en desarrollo como empaquetado.
 */
export function resolveAppIconPath(): string | undefined {
  if (cachedIconPath !== undefined) {
    return cachedIconPath ?? undefined
  }

  const fileNames =
    process.platform === 'win32' ? ['icon.ico', 'icon.png'] : ['icon.png', 'icon.ico']

  const baseDirs = [
    join(__dirname, '../../resources'),
    join(process.cwd(), 'resources'),
    ...(typeof process.resourcesPath === 'string'
      ? [process.resourcesPath, join(process.resourcesPath, 'resources')]
      : [])
  ]

  for (const dir of baseDirs) {
    for (const fileName of fileNames) {
      const candidate = join(dir, fileName)
      if (existsSync(candidate)) {
        cachedIconPath = candidate
        return candidate
      }
    }
  }

  cachedIconPath = null
  return undefined
}
