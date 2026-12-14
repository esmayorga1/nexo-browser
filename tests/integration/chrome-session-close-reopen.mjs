import http from 'node:http'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const CHROME_CANDIDATES = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'
]

const chromePath = CHROME_CANDIDATES.find((p) => existsSync(p))
if (!chromePath) {
  console.error('No se encontró chrome.exe.')
  process.exit(1)
}

const extensionDir = resolve(process.cwd(), 'extension/dist')
if (!existsSync(join(extensionDir, 'manifest.json'))) {
  console.error('Falta extension/dist/manifest.json. Ejecuta npm run ext:build primero.')
  process.exit(1)
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

function killProcessTree(pid) {
  if (!pid) return
  spawnSync('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' })
}

async function waitForDevToolsWsUrl(userDataDir, timeoutMs = 15000) {
  const portFile = join(userDataDir, 'DevToolsActivePort')
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    if (existsSync(portFile)) {
      const lines = readFileSync(portFile, 'utf8').trim().split(/\r?\n/)
      if (lines.length >= 2 && lines[0] && lines[1]) {
        return `ws://127.0.0.1:${lines[0].trim()}${lines[1].trim()}`
      }
    }
    await sleep(150)
  }
  throw new Error('No se encontró DevToolsActivePort tras iniciar Chrome.')
}

class CdpClient {
  constructor(ws) {
    this.ws = ws
    this.nextId = 1
    this.pending = new Map()
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data))
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve: res, reject: rej } = this.pending.get(msg.id)
        this.pending.delete(msg.id)
        if (msg.error) rej(new Error(`${msg.error.code}: ${msg.error.message}`))
        else res(msg.result)
      }
    })
  }

  static async connect(wsUrl) {
    const ws = new WebSocket(wsUrl)
    await new Promise((res, rej) => {
      ws.addEventListener('open', res, { once: true })
      ws.addEventListener('error', (e) => rej(new Error(`WS error: ${e.message ?? 'unknown'}`)), {
        once: true
      })
    })
    return new CdpClient(ws)
  }

  send(method, params = {}) {
    const id = this.nextId++
    return new Promise((resolvePromise, rejectPromise) => {
      this.pending.set(id, { resolve: resolvePromise, reject: rejectPromise })
      this.ws.send(JSON.stringify({ id, method, params }))
    })
  }

  close() {
    try {
      this.ws.close()
    } catch {
      // Ignorar
    }
  }
}

async function waitForExit(proc, timeoutMs) {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    if (proc.exitCode !== null) return true
    await sleep(200)
  }
  return false
}

const events = []
let phase = 'FIRST_OPEN'
let firstAppOk = false
let secondAppHits = 0
let secondAppAuthenticated = false

const server = http.createServer((req, res) => {
  const url = req.url || '/'
  const cookieHeader = req.headers.cookie || ''

  if (url === '/login') {
    events.push(`[${phase}] GET /login -> emitiendo cookie temporal ESTSAUTH=pre_login_temp (sin Expires)`)
    res.writeHead(200, {
      'Set-Cookie': [
        'ESTSAUTH=pre_login_temp; Path=/; HttpOnly; SameSite=Lax',
        'nexo_session_token=token_activo_456; Path=/; SameSite=Lax'
      ],
      'Content-Type': 'text/html; charset=utf-8'
    })
    // Simular flujo real de Microsoft/SSO: 1s después del pre-login se reemplaza ESTSAUTH por el token real autenticado
    res.end('<!doctype html><script>setTimeout(() => { location.href = "/mfa"; }, 900);</script>')
    return
  }

  if (url === '/mfa') {
    events.push(`[${phase}] GET /mfa -> reemplazando ESTSAUTH=real_mfa_token_789 (sin Expires ni Max-Age)`)
    res.writeHead(302, {
      'Set-Cookie': ['ESTSAUTH=real_mfa_token_789; Path=/; HttpOnly; SameSite=Lax'],
      Location: '/app'
    })
    res.end()
    return
  }

  if (url === '/app') {
    const hasHttpOnly = cookieHeader.includes('ESTSAUTH=real_mfa_token_789')
    const hasToken = cookieHeader.includes('nexo_session_token=token_activo_456')
    const authenticated = hasHttpOnly && hasToken
    events.push(
      `[${phase}] GET /app -> hasHttpOnly=${hasHttpOnly} hasToken=${hasToken} => ${authenticated ? 'SESION_ABIERTA' : 'PIDE_CONTRASENA'}`
    )

    if (phase === 'FIRST_OPEN' && authenticated) {
      firstAppOk = true
    } else if (phase === 'AFTER_REOPEN') {
      secondAppHits += 1
      if (authenticated) {
        secondAppAuthenticated = true
      }
    }

    res.writeHead(authenticated ? 200 : 401, { 'Content-Type': 'text/html; charset=utf-8' })
    res.end(
      authenticated
        ? '<!doctype html><title>App Autenticada</title><h1>SESION_ABIERTA</h1>'
        : '<!doctype html><title>Iniciar sesion</title><h1>PIDE_CONTRASENA</h1>'
    )
    return
  }

  res.writeHead(200, { 'Content-Type': 'text/plain' })
  res.end('ok')
})

await new Promise((res) => server.listen(0, '127.0.0.1', res))
const addr = server.address()
const port = typeof addr === 'object' && addr ? addr.port : 0
const baseUrl = `http://127.0.0.1:${port}`
const userDataDir = mkdtempSync(join(tmpdir(), 'nexo-session-e2e-'))

let proc1 = null
let proc2 = null

try {
  console.log('=== PRUEBA E2E REAL EN GOOGLE CHROME 158 (CIERRE Y REAPERTURA) ===')
  console.log(`Servidor: ${baseUrl}`)
  console.log(`Extensión: ${extensionDir}`)

  const baseArgs = [
    `--user-data-dir=${userDataDir}`,
    '--remote-debugging-port=0',
    '--enable-unsafe-extension-debugging',
    '--no-first-run',
    '--no-default-browser-check',
    '--window-size=920,680'
  ]

  // 1. Primera apertura de Chrome
  proc1 = spawn(chromePath, baseArgs, { stdio: 'ignore' })
  const wsUrl1 = await waitForDevToolsWsUrl(userDataDir)
  const cdp1 = await CdpClient.connect(wsUrl1)

  // Cargar extensión descomprimida exactamente como en chrome://extensions
  const loadRes = await cdp1.send('Extensions.loadUnpacked', { path: extensionDir })
  console.log(`Extensión Nexo cargada en Chrome 158: id=${loadRes.id}`)
  await sleep(1200)

  // Abrir la página de login (emite cookies session: true y redirige a /app)
  await cdp1.send('Target.createTarget', { url: `${baseUrl}/login` })

  const wait1 = Date.now()
  while (!firstAppOk && Date.now() - wait1 < 15000) {
    await sleep(200)
  }
  if (!firstAppOk) {
    throw new Error('No cargó /app autenticado en la primera apertura.')
  }

  // Esperar 3.5s a que el Service Worker de Nexo persista cookies + respaldo de sesión
  await sleep(3500)

  // Inspeccionar cookies reales en Chrome ANTES de cerrar
  const { cookies: cookiesBeforeClose } = await cdp1.send('Storage.getCookies', {})
  const ourCookies = cookiesBeforeClose.filter(
    (c) => c.name === 'ESTSAUTH' || c.name === 'nexo_session_token'
  )
  console.log('Cookies en Chrome ANTES de cerrar:')
  for (const c of ourCookies) {
    console.log(
      `  - ${c.name}: session=${c.session} expires=${c.expires} httpOnly=${c.httpOnly} sameSite=${c.sameSite}`
    )
  }

  const convertedBeforeClose =
    ourCookies.length === 2 && ourCookies.every((c) => c.session === false && c.expires > Date.now() / 1000)

  // 2. Cerrar Chrome limpiamente (equivalente a cerrar el navegador con la X)
  console.log('Cerrando Chrome limpiamente (Browser.close)...')
  try {
    await cdp1.send('Browser.close')
  } catch {
    // Puede cortar WS al cerrar
  }
  cdp1.close()

  const exited1 = await waitForExit(proc1, 10000)
  console.log(`Chrome cerró limpiamente: ${exited1}`)
  if (!exited1) {
    killProcessTree(proc1.pid)
  }
  await sleep(1500)

  // Eliminar DevToolsActivePort antiguo si quedó
  try {
    rmSync(join(userDataDir, 'DevToolsActivePort'), { force: true })
  } catch {
    // Ignorar
  }

  // 3. Volver a abrir Chrome en el MISMO perfil SIN pasar URLs (arranque por defecto con Nueva pestaña)
  phase = 'AFTER_REOPEN'
  console.log('Reabriendo Chrome en el mismo perfil sin URLs...')
  proc2 = spawn(chromePath, baseArgs, { stdio: 'ignore' })
  const wsUrl2 = await waitForDevToolsWsUrl(userDataDir)
  const cdp2 = await CdpClient.connect(wsUrl2)

  // Verificar si la extensión Nexo siguió cargada tras reabrir (en CDP loadUnpacked es por sesión; volver a montar el mismo dist sobre el mismo userDataDir conservando storage y cookies)
  const targets2 = await cdp2.send('Target.getTargets', {})
  let swLoaded = targets2.targetInfos.some((t) => String(t.url).includes(loadRes.id))
  if (!swLoaded) {
    const reloadRes = await cdp2.send('Extensions.loadUnpacked', { path: extensionDir })
    swLoaded = reloadRes.id === loadRes.id
  }
  console.log(`Extensión Nexo montada en la segunda apertura (mismo ID=${loadRes.id}): ${swLoaded}`)

  // Esperar a que la extensión Nexo restaure automáticamente /app SIN abrirla manualmente
  const wait2 = Date.now()
  while (!secondAppAuthenticated && Date.now() - wait2 < 10000) {
    await sleep(300)
  }

  const autoReopenedTab = secondAppHits > 0
  if (!autoReopenedTab) {
    console.log('FALLO: /app NO se reabrió automáticamente tras reabrir Chrome.')
  }

  const { cookies: cookiesAfterReopen } = await cdp2.send('Storage.getCookies', {})
  const ourCookiesAfter = cookiesAfterReopen.filter(
    (c) => c.name === 'ESTSAUTH' || c.name === 'nexo_session_token'
  )
  console.log('Cookies en Chrome DESPUÉS de reabrir:')
  for (const c of ourCookiesAfter) {
    console.log(
      `  - ${c.name}: session=${c.session} expires=${c.expires} httpOnly=${c.httpOnly}`
    )
  }

  try {
    await cdp2.send('Browser.close')
  } catch {
    // Ignorar
  }
  cdp2.close()
  await waitForExit(proc2, 6000)

  console.log('\n--- Eventos registrados en el servidor ---')
  for (const e of events) console.log(' ', e)

  console.log('\n--- Resumen E2E Chrome 158 ---')
  console.log(`1. Primera sesión iniciada: ${firstAppOk}`)
  console.log(`2. Cookies convertidas de sesión a persistentes antes de cerrar: ${convertedBeforeClose}`)
  console.log(`3. Pestaña /app reabierta automáticamente al reabrir Chrome: ${autoReopenedTab}`)
  console.log(`4. Sesión autenticada conservada SIN pedir contraseña tras cerrar y reabrir: ${secondAppAuthenticated}`)

  if (!firstAppOk || !convertedBeforeClose || !autoReopenedTab || !secondAppAuthenticated) {
    process.exitCode = 1
  } else {
    console.log('\nRESULTADO E2E: PASS 100% EN GOOGLE CHROME 158 REAL!')
  }
} finally {
  if (proc1 && proc1.exitCode === null) killProcessTree(proc1.pid)
  if (proc2 && proc2.exitCode === null) killProcessTree(proc2.pid)
  server.close()
  await sleep(600)
  try {
    rmSync(userDataDir, { recursive: true, force: true })
  } catch {
    // Ignorar
  }
}
