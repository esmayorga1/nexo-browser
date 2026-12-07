import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import http from 'node:http'
import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const SMOKE_TIMEOUT_MS = 45_000
const RESULT_PREFIX = 'NEXO_SMOKE_RESULT='

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const projectRoot = path.resolve(__dirname, '..', '..')
const require = createRequire(import.meta.url)

function createTestServer() {
  return http.createServer((req, res) => {
    const requestUrl = new URL(req.url || '/', 'http://127.0.0.1')

    if (requestUrl.pathname === '/page1') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(`<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <title>Nexo Prueba 1</title>
  </head>
  <body>
    <h1>Página de prueba 1</h1>
    <p>Contenido local para la prueba de integración de Nexo.</p>
    <a id="link-page2" href="/page2">Ir a página 2</a>
  </body>
</html>`)
      return
    }

    if (requestUrl.pathname === '/page2') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(`<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <title>Nexo Prueba 2</title>
  </head>
  <body>
    <h1>Página de prueba 2</h1>
    <p>Navegación completada correctamente en Nexo.</p>
  </body>
</html>`)
      return
    }

    if (requestUrl.pathname === '/set-cookie') {
      const value = requestUrl.searchParams.get('value') ?? ''
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Set-Cookie': `nexo_session=${value}; Path=/; SameSite=Lax`
      })
      res.end(`<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <title>Cookie fijada: ${value}</title>
  </head>
  <body>Cookie fijada: ${value}</body>
</html>`)
      return
    }

    if (requestUrl.pathname === '/read-cookie') {
      const cookieHeader = req.headers.cookie ?? ''
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store'
      })
      res.end(`<!doctype html>
<html lang="es">
  <head>
    <meta charset="utf-8" />
    <title>Cookies: ${cookieHeader}</title>
  </head>
  <body>${cookieHeader}</body>
</html>`)
      return
    }

    if (requestUrl.pathname === '/download-test') {
      res.writeHead(200, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Content-Disposition': 'attachment; filename="nexo-prueba.txt"',
        'Cache-Control': 'no-store'
      })
      res.end('Descarga verificada de Nexo Fase 4')
      return
    }

    if (requestUrl.pathname === '/oauth-popup') {
      const requestUserAgent = String(req.headers['user-agent'] ?? '')
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store'
      })
      res.end(`<!doctype html>
<html lang="es">
  <head><meta charset="utf-8" /><title>OAuth Popup</title></head>
  <body>
    <script>
      if (window.opener) {
        window.opener.postMessage({
          type: 'NEXO_OAUTH_OK',
          httpUa: ${JSON.stringify(requestUserAgent)},
          navUa: navigator.userAgent
        }, '*');
        window.close();
      }
    </script>
  </body>
</html>`)
      return
    }

    if (requestUrl.pathname === '/favicon.ico') {
      res.writeHead(204)
      res.end()
      return
    }

    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' })
    res.end('Ruta no encontrada')
  })
}

async function createSimulatedChromeUserData() {
  const chromeUserDataDir = await mkdtemp(path.join(os.tmpdir(), 'nexo-smoke-chrome-'))

  const localState = {
    profile: {
      info_cache: {
        Default: {
          name: 'Chrome Personal',
          user_name: 'prueba@gmail.com'
        }
      }
    }
  }

  await writeFile(
    path.join(chromeUserDataDir, 'Local State'),
    JSON.stringify(localState, null, 2),
    'utf8'
  )

  const extVersionDir = path.join(
    chromeUserDataDir,
    'Default',
    'Extensions',
    'abcdefghijklmnopabcdefghijklmnop',
    '1.2.0'
  )
  const localesEsDir = path.join(extVersionDir, '_locales', 'es')
  await mkdir(localesEsDir, { recursive: true })

  const manifest = {
    manifest_version: 3,
    name: '__MSG_extName__',
    default_locale: 'es',
    version: '1.2.0',
    permissions: ['tabs', 'storage'],
    action: {
      default_popup: 'popup.html'
    },
    content_scripts: [
      {
        matches: ['http://127.0.0.1/*'],
        js: ['content.js'],
        run_at: 'document_end'
      }
    ]
  }

  await writeFile(
    path.join(extVersionDir, 'manifest.json'),
    JSON.stringify(manifest, null, 2),
    'utf8'
  )

  await writeFile(
    path.join(localesEsDir, 'messages.json'),
    JSON.stringify({ extName: { message: 'Extensión Prueba Nexo' } }, null, 2),
    'utf8'
  )

  await writeFile(
    path.join(extVersionDir, 'popup.html'),
    '<!doctype html><html><head><meta charset="utf-8" /><title>Popup Nexo</title></head><body><script src="popup.js"></script></body></html>',
    'utf8'
  )

  await writeFile(
    path.join(extVersionDir, 'popup.js'),
    `if (typeof chrome !== 'undefined' && chrome.tabs && typeof chrome.tabs.query === 'function') {
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const activeTab = Array.isArray(tabs) ? tabs[0] : null;
    if (activeTab && typeof activeTab.id === 'number') {
      chrome.tabs.sendMessage(activeTab.id, { type: 'NEXO_AUTOFILL', value: 'bitwarden-ready' });
    }
  });
}
`,
    'utf8'
  )

  await writeFile(
    path.join(extVersionDir, 'content.js'),
    `document.documentElement.setAttribute('data-nexo-ext', 'loaded');
if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.onMessage) {
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message && message.type === 'NEXO_AUTOFILL') {
      document.documentElement.setAttribute('data-nexo-autofill', String(message.value || ''));
      sendResponse({ ok: true });
    }
  });
}
`,
    'utf8'
  )

  return chromeUserDataDir
}

function startServer(server) {
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      if (!address || typeof address === 'string') {
        reject(new Error('No se pudo obtener el puerto asignado al servidor HTTP local.'))
        return
      }
      resolve(address.port)
    })
  })
}

function stopServer(server) {
  return new Promise((resolve) => {
    server.close(() => resolve())
  })
}

function sleep(ms) {
  return new Promise((resolve) => {
    setTimeout(resolve, ms)
  })
}

function resolveElectronBinary() {
  const electronPath = require('electron')
  if (typeof electronPath !== 'string' || electronPath.length === 0) {
    throw new Error('No se pudo resolver la ruta del ejecutable local de Electron.')
  }
  return electronPath
}

function extractSmokeResult(stdout) {
  const lines = stdout.split(/\r?\n/)
  let rawJson = null

  for (const line of lines) {
    const trimmed = line.trim()
    if (trimmed.startsWith(RESULT_PREFIX)) {
      rawJson = trimmed.slice(RESULT_PREFIX.length).trim()
    }
  }

  if (!rawJson) {
    return {
      found: false,
      error: `No se encontró la línea "${RESULT_PREFIX}<JSON>" en la salida estándar de Electron.`
    }
  }

  try {
    const parsed = JSON.parse(rawJson)
    return { found: true, data: parsed }
  } catch (error) {
    return {
      found: false,
      error: `Error al parsear el JSON de ${RESULT_PREFIX}: ${error instanceof Error ? error.message : String(error)}`
    }
  }
}

function printSummary(title, result) {
  console.log(`\n=== ${title} ===`)

  let passedCount = 0
  let totalCount = 0

  if (Array.isArray(result.checks)) {
    for (const check of result.checks) {
      totalCount += 1
      const passed = Boolean(check?.ok ?? check?.passed)
      if (passed) passedCount += 1
      const label = check?.name ?? check?.label ?? check?.id ?? 'Verificación sin nombre'
      const detail = check?.detail ?? check?.message ?? check?.error ?? ''
      const badge = passed ? '[OK]' : '[FALLO]'
      console.log(`  ${badge} ${label}${detail ? ` — ${detail}` : ''}`)
    }
  } else if (result.checks && typeof result.checks === 'object') {
    for (const [name, value] of Object.entries(result.checks)) {
      totalCount += 1
      const passed =
        typeof value === 'boolean' ? value : Boolean(value?.ok ?? value?.passed)
      if (passed) passedCount += 1
      const detail =
        typeof value === 'object' && value !== null
          ? value.detail ?? value.message ?? value.error ?? ''
          : ''
      const badge = passed ? '[OK]' : '[FALLO]'
      console.log(`  ${badge} ${name}${detail ? ` — ${detail}` : ''}`)
    }
  } else {
    const extraEntries = Object.entries(result).filter(
      ([key]) => key !== 'ok' && key !== 'details'
    )
    for (const [key, value] of extraEntries) {
      const formatted = typeof value === 'object' ? JSON.stringify(value) : String(value)
      console.log(`  • ${key}: ${formatted}`)
    }
  }

  if (result.details && typeof result.details === 'object') {
    console.log('\nDetalles adicionales:')
    for (const [key, value] of Object.entries(result.details)) {
      const formatted = typeof value === 'object' ? JSON.stringify(value) : String(value)
      console.log(`  • ${key}: ${formatted}`)
    }
  }

  if (Array.isArray(result.errors) && result.errors.length > 0) {
    console.log('\nErrores reportados:')
    for (const err of result.errors) {
      console.log(`  - ${typeof err === 'string' ? err : JSON.stringify(err)}`)
    }
  }

  if (result.error) {
    console.log(`\nError principal: ${result.error}`)
  }

  if (totalCount > 0) {
    console.log(`\nVerificaciones superadas: ${passedCount}/${totalCount}`)
  }

  console.log(`Resultado de esta ejecución: ${result.ok === true ? 'APROBADO' : 'FALLIDO'}`)
}

function runElectronSmoke(
  electronBinary,
  baseUrl,
  userDataDir,
  chromeUserDataDir,
  downloadsDir,
  extraEnv = {}
) {
  return new Promise((resolve) => {
    const env = {
      ...process.env,
      NEXO_SMOKE_TEST: '1',
      NEXO_SMOKE_URL: baseUrl,
      NEXO_USER_DATA_DIR: userDataDir,
      NEXO_CHROME_USER_DATA_DIR: chromeUserDataDir,
      NEXO_DOWNLOADS_DIR: downloadsDir,
      ...extraEnv
    }
    delete env.ELECTRON_RUN_AS_NODE
    if (!('NEXO_SMOKE_RESTORE_CHECK' in extraEnv)) {
      delete env.NEXO_SMOKE_RESTORE_CHECK
    }

    const isPackagedBin = Boolean(process.env.NEXO_PACKAGED_BIN)
    const child = spawn(electronBinary, isPackagedBin ? [] : ['.'], {
      cwd: projectRoot,
      env,
      stdio: ['ignore', 'pipe', 'pipe']
    })

    let stdout = ''
    let stderr = ''
    let timedOut = false
    let spawnError = null

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString('utf8')
    })

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString('utf8')
    })

    let settled = false
    let forceResolveId = null
    const finish = (result) => {
      if (settled) return
      settled = true
      clearTimeout(timeoutId)
      if (forceResolveId) clearTimeout(forceResolveId)
      resolve(result)
    }

    const timeoutId = setTimeout(() => {
      timedOut = true
      try {
        child.kill()
      } catch {
        // Ignorar errores si el proceso ya terminó
      }
      forceResolveId = setTimeout(() => {
        finish({ exitCode: null, signal: 'SIGTERM', stdout, stderr, timedOut, spawnError })
      }, 2_000)
    }, SMOKE_TIMEOUT_MS)

    child.once('error', (error) => {
      spawnError = error
      finish({ exitCode: null, signal: null, stdout, stderr, timedOut, spawnError })
    })

    child.once('close', (exitCode, signal) => {
      finish({ exitCode, signal, stdout, stderr, timedOut, spawnError })
    })
  })
}

async function executePhase({
  label,
  electronBinary,
  baseUrl,
  userDataDir,
  chromeUserDataDir,
  downloadsDir,
  extraEnv
}) {
  console.log(`\nIniciando ${label}...`)
  const run = await runElectronSmoke(
    electronBinary,
    baseUrl,
    userDataDir,
    chromeUserDataDir,
    downloadsDir,
    extraEnv
  )

  if (run.spawnError) {
    console.error(`[${label}] Error al iniciar Electron: ${run.spawnError.message}`)
    return { ok: false, data: null }
  }

  if (run.timedOut) {
    console.error(
      `[${label}] La prueba de integración excedió el tiempo límite de ${SMOKE_TIMEOUT_MS / 1000} segundos.`
    )
    if (run.stdout.trim()) {
      console.error('\n--- Salida estándar (stdout) ---\n' + run.stdout.trim())
    }
    if (run.stderr.trim()) {
      console.error('\n--- Salida de error (stderr) ---\n' + run.stderr.trim())
    }
    return { ok: false, data: null }
  }

  const parsed = extractSmokeResult(run.stdout)
  if (!parsed.found) {
    console.error(`[${label}] ${parsed.error}`)
    console.error(`Código de salida de Electron: ${run.exitCode ?? 'desconocido'}`)
    if (run.stdout.trim()) {
      console.error('\n--- Salida estándar (stdout) ---\n' + run.stdout.trim())
    }
    if (run.stderr.trim()) {
      console.error('\n--- Salida de error (stderr) ---\n' + run.stderr.trim())
    }
    return { ok: false, data: null }
  }

  printSummary(label, parsed.data)

  const passed = parsed.data?.ok === true && run.exitCode === 0
  if (!passed) {
    if (run.exitCode !== 0) {
      console.error(
        `[${label}] Electron finalizó con un código de salida inesperado: ${run.exitCode ?? 'desconocido'}`
      )
    }
    if (run.stderr.trim()) {
      console.error('\n--- Salida de error (stderr) ---\n' + run.stderr.trim())
    }
  }

  return { ok: passed, data: parsed.data }
}

async function cleanupTempDir(dirPath, label) {
  if (!dirPath) return
  try {
    await rm(dirPath, {
      recursive: true,
      force: true,
      maxRetries: 5,
      retryDelay: 200
    })
  } catch (cleanupError) {
    console.warn(
      `Aviso: no se pudo eliminar completamente el directorio temporal (${label}) ${dirPath}: ${cleanupError instanceof Error ? cleanupError.message : String(cleanupError)}`
    )
  }
}

async function main() {
  const server = createTestServer()
  let tempUserDataDir = null
  let tempChromeUserDataDir = null
  let tempDownloadsDir = null
  let exitCode = 1

  try {
    tempUserDataDir = await mkdtemp(path.join(os.tmpdir(), 'nexo-smoke-userdata-'))
    tempChromeUserDataDir = await createSimulatedChromeUserData()
    tempDownloadsDir = await mkdtemp(path.join(os.tmpdir(), 'nexo-smoke-downloads-'))
    const port = await startServer(server)
    const baseUrl = `http://127.0.0.1:${port}`
    const electronBinary = process.env.NEXO_PACKAGED_BIN
      ? path.resolve(projectRoot, process.env.NEXO_PACKAGED_BIN)
      : resolveElectronBinary()

    console.log(`Servidor local de pruebas escuchando en ${baseUrl}`)
    console.log(`Directorio temporal aislado (NEXO_USER_DATA_DIR): ${tempUserDataDir}`)
    console.log(
      `Directorio simulado de Chrome (NEXO_CHROME_USER_DATA_DIR): ${tempChromeUserDataDir}`
    )
    console.log(`Directorio aislado de descargas (NEXO_DOWNLOADS_DIR): ${tempDownloadsDir}`)
    console.log(`Binario local de Electron: ${electronBinary}`)

    // Ejecución 1: Fases 1 + 2 + 3 + Extensiones + Fase 4 (historial, favoritos, descargas, permisos)
    const firstRun = await executePhase({
      label: 'Ejecución 1: Fases 1 + 2 + 3 + Extensiones + Fase 4',
      electronBinary,
      baseUrl,
      userDataDir: tempUserDataDir,
      chromeUserDataDir: tempChromeUserDataDir,
      downloadsDir: tempDownloadsDir
    })

    if (!firstRun.ok) {
      console.error('\nSe detiene la suite: la Ejecución 1 no aprobó al 100 %.')
      return
    }

    // Breve espera para asegurar liberación completa de archivos de bloqueo en Windows
    await sleep(250)

    // Ejecución 2: Reinicio real sobre el mismo directorio de usuario para verificar restauración completa
    const secondRun = await executePhase({
      label: 'Ejecución 2: Recuperación de sesión, extensiones y Fase 4 tras reinicio real',
      electronBinary,
      baseUrl,
      userDataDir: tempUserDataDir,
      chromeUserDataDir: tempChromeUserDataDir,
      downloadsDir: tempDownloadsDir,
      extraEnv: {
        NEXO_SMOKE_RESTORE_CHECK: '1'
      }
    })

    const restoreChecks = secondRun.data?.checks
    const requiredRestoreChecks = [
      'restoredWorkspaces',
      'restoredCollapsedGroup',
      'restoredPinnedAndGroupedTabs',
      'lazyRestoreLoadsRealPage'
    ]
    const allRestoreChecksPresentAndOk =
      Boolean(restoreChecks && typeof restoreChecks === 'object') &&
      requiredRestoreChecks.every((key) => restoreChecks[key] === true)

    if (!secondRun.ok || !allRestoreChecksPresentAndOk) {
      if (secondRun.ok && !allRestoreChecksPresentAndOk) {
        console.error(
          '\nFaltan verificaciones obligatorias de restauración en la Ejecución 2.'
        )
      }
      console.error('\nResultado global del Smoke Test: FALLIDO')
      return
    }

    console.log('\nResultado global del Smoke Test (Ejecución 1 + Ejecución 2): APROBADO')
    exitCode = 0
  } catch (error) {
    console.error(
      `Error inesperado en la prueba de integración: ${error instanceof Error ? error.message : String(error)}`
    )
    exitCode = 1
  } finally {
    await stopServer(server)
    await cleanupTempDir(tempUserDataDir, 'NEXO_USER_DATA_DIR')
    await cleanupTempDir(tempChromeUserDataDir, 'NEXO_CHROME_USER_DATA_DIR')
    await cleanupTempDir(tempDownloadsDir, 'NEXO_DOWNLOADS_DIR')
    process.exit(exitCode)
  }
}

void main()
