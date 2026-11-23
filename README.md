# Nexo — Navegador Web de Escritorio para Windows

**Nexo** es un navegador web de escritorio moderno, rápido y seguro para Windows construido sobre **Electron 45 (Chromium)**, **React 19**, **TypeScript**, **Tailwind CSS 4** y **Zustand**. Está diseñado alrededor de una barra lateral vertical enfocada en organización real: perfiles aislados, espacios de trabajo, colecciones ocultables, biblioteca personal de herramientas, extensiones de Chrome, selector visual `Ctrl+Tab`, paleta rápida `Ctrl+K`, ahorro de memoria y panel lateral dividido para productividad e IA.

---

## Funcionalidades principales

- **Organización vertical y enfoque**:
  - **Perfiles independientes**: cada perfil usa su propia partición persistente de Chromium (`persist:profile-<id>`) con cookies, sesiones, historial, favoritos, herramientas, descargas, permisos y extensiones completamente aislados.
  - **Espacios de trabajo**: múltiples espacios por perfil con color e ícono propios y restauración perezosa de sesiones (*lazy restore*).
  - **Colecciones (grupos) ocultables**: agrupa pestañas por color, colapsa grupos, oculta colecciones en 1 clic (o activa *"Mostrar solo esta colección"*) sin cerrar sus pestañas y recupéralas al instante desde la bandeja de **Ocultas**.
  - **Pestañas fijadas y arrastrar y soltar**: fija pestañas importantes y reordena libremente entre fijadas, colecciones y pestañas normales.
- **Productividad avanzada**:
  - **Selector visual `Ctrl+Tab` estilo `Alt+Tab` de Windows**: pulsación rápida alterna al instante a la última pestaña usada (MRU); mantener `Ctrl` sostenido despliega una cuadrícula con miniaturas reales navegable con `Tab`, flechas o mouse.
  - **Paleta de comandos rápida (`Ctrl+K`)**: busca al instante entre pestañas abiertas (incluyendo colecciones ocultas), colecciones, espacios, herramientas, favoritos, historial y acciones rápidas.
  - **Panel lateral de IA / productividad (`Ctrl+Shift+A`)**: vista dividida real (`WebContentsView` aislado con la sesión del perfil activo) junto a la pestaña principal, con accesos rápidos a Gemini, ChatGPT, Claude, Notion o cualquier URL `https://`.
  - **Biblioteca personal de Herramientas**: sección independiente (separada de favoritos y pestañas) con categorías personalizables, favicon automático, guardado directo desde la barra de direcciones o menú contextual sin salir de la página, cero consumo en segundo plano y **Exportar / Importar** en JSON portable entre perfiles o equipos.
  - **Ahorro de memoria inteligente**: suspensión manual y automática (configurable por perfil) de pestañas inactivas para liberar RAM de Chromium, protegiendo pestañas activas, fijadas y con audio.
- **Extensiones de Chrome y funciones completas de navegador**:
  - Importación local desde perfiles de Google Chrome instalados en Windows o carga desde carpeta local, con soporte MV2/MV3 mediante `electron-chrome-extensions` (`chrome.tabs`, `chrome.windows`, `chrome.action`, `chrome.contextMenus`, popups reales e íconos fijables en la barra superior).
  - **Centro del navegador**: Historial buscable, Favoritos con carpetas, Herramientas, Descargas con pausa/reanudación, Permisos por origen, Rendimiento y tabla de Atajos.
  - Soporte de ventanas emergentes OAuth (Google, Apple, Notion, etc.) manteniendo el aislamiento y la seguridad.

---

## Stack tecnológico

| Capa | Tecnología |
| :--- | :--- |
| **Motor y escritorio** | Electron 45 (`BrowserWindow` + `WebContentsView`) |
| **Interfaz de usuario** | React 19, TypeScript (`strict`), Tailwind CSS 4, `lucide-react` |
| **Estado en UI** | Zustand 5 |
| **Compilación y empaquetado** | `electron-vite` 6 (Vite 8), `electron-builder` 26 (NSIS x64) |
| **Validación y contratos** | Zod 4 |
| **Extensiones Chromium** | `electron-chrome-extensions` 4 |
| **Pruebas** | Vitest 5 (unitarias) + suite E2E real con `electron.exe` / `Nexo.exe` |

---

## Arquitectura del sistema

Nexo sigue una arquitectura **estrictamente desacoplada por procesos** con separación clara entre la interfaz de usuario (chrome React) y el contenido web remoto:

```mermaid
flowchart LR
  subgraph Renderer["Proceso Renderer (UI React)"]
    UI["TopBar / Sidebar / Modales / Overlay"]
    Store["useBrowserStore (Zustand)"]
    UI <--> Store
  end

  subgraph Preload["Preload Sandboxed"]
    Bridge["contextBridge (window.nexoAPI congelado)"]
  end

  subgraph Main["Proceso Main (Autoritativo)"]
    IPC["registerIpcHandlers (Sender + Zod)"]
    Win["MainWindowManager"]
    Tabs["TabManager + TabSwitcherController"]
    Panel["SidePanelManager"]
    Services["Profile / Workspace / Tools / History / Bookmarks / Downloads / Permissions / Extensions"]
    Storage["FileStorageAdapter (Escritura atómica JSON)"]
    IPC --> Tabs
    IPC --> Panel
    IPC --> Services
    Tabs --> Win
    Panel --> Win
    Services --> Storage
  end

  subgraph Views["Contenido Web Remoto (Aislado)"]
    TabView["WebContentsView por pestaña (sin preload)"]
    PanelView["WebContentsView del panel lateral (sin preload)"]
    ExtPopup["BrowserWindow popup de extensión"]
  end

  Store <--> Bridge
  Bridge <--> IPC
  Tabs --> TabView
  Panel --> PanelView
  Services --> ExtPopup
```

### Principios arquitectónicos clave

1. **Estado autoritativo en `Main`**: toda la lógica de pestañas, navegación, sesiones, perfiles, extensiones, permisos, descargas y persistencia vive en `src/main/`. El renderer (`src/renderer/`) recibe instantáneas (`BrowserSnapshot`) y envía intenciones a través de `window.nexoAPI`.
2. **`WebContentsView` nativo + gestión de orden Z**:
   - Cada pestaña remota activa y el panel lateral derecho se renderizan mediante `WebContentsView` reales con `ResizeObserver` sincronizando sus coordenadas exactas.
   - Dado que `WebContentsView` se compone por encima del DOM de React, los modales (`BrowserHubModal`, `CommandPaletteModal`, `SaveToolModal`, etc.) y el selector `Ctrl+Tab` coordinan dos banderas independientes (`isOverlayVisible` e `isTabSwitcherOverlayVisible`) para desacoplar y reacoplar limpiamente tanto la vista principal como el panel lateral.
3. **Contratos compartidos en `src/shared/`**: tipos TypeScript, canales IPC, constantes, resolución segura de URLs y esquemas Zod son compartidos entre `main`, `preload`, `renderer` y `tests`.
4. **Puertos desacoplados para pruebas**: servicios de dominio (`ToolsService`, `BookmarkService`, `HistoryService`, `TabSwitcherController`, `memorySaver`, `commandPaletteSearch`) no dependen directamente de APIs de Electron, permitiendo pruebas unitarias rápidas en Node/Vitest.

---

## Estructura de carpetas

```text
proyectoNavegador/
├── docs/
│   └── ARCHITECTURE.md              # Decisiones arquitectónicas y análisis técnico
├── resources/
│   ├── icon.ico                     # Ícono multi-resolución para Windows (16..256 px)
│   └── icon.png                     # Ícono PNG transparente (256×256)
├── src/
│   ├── shared/                      # Contratos y utilidades compartidas
│   │   ├── constants.ts             # Límites, colores, presets de IA y categorías base
│   │   ├── ipc-channels.ts          # Canales IPC tipados (invoke y eventos)
│   │   ├── types.ts                 # Modelos de dominio y API del puente
│   │   ├── url.ts                   # Validación de protocolos y resolución omnibox
│   │   ├── validation.ts            # Esquemas Zod para IPC y persistencia
│   │   └── commandPaletteSearch.ts  # Motor de búsqueda y ranking para Ctrl+K
│   ├── preload/
│   │   ├── index.ts                 # Puente seguro contextBridge (window.nexoAPI)
│   │   └── index.d.ts               # Declaración global de tipos en Window
│   ├── main/                        # Proceso principal de Electron
│   │   ├── index.ts                 # Arranque, ciclo de vida, auto-suspensión y smoke tests
│   │   ├── window/                  # MainWindowManager y resolución de ícono (appIcon.ts)
│   │   ├── tabs/                    # TabManager, TabSwitcherController y memorySaver
│   │   ├── panel/                   # SidePanelManager (panel lateral dividido real)
│   │   ├── profiles/                # ProfileSessionService (particiones aisladas)
│   │   ├── workspaces/              # WorkspaceService
│   │   ├── navigation/              # NavigationPolicy (guardias, popups OAuth y atajos)
│   │   ├── extensions/              # ExtensionService, ChromeExtensionImporter, ChromeExtensionsRuntime, ExtensionPopupManager, ExtensionManifestReader
│   │   ├── tools/                   # ToolsService (biblioteca personal + exportar/importar)
│   │   ├── bookmarks/               # BookmarkService
│   │   ├── history/                 # HistoryService
│   │   ├── downloads/               # DownloadService
│   │   ├── permissions/             # PermissionService
│   │   ├── config/                  # AppConfigService
│   │   ├── persistence/             # StoragePort, FileStorageAdapter y SessionPersistenceService
│   │   └── ipc/                     # registerIpcHandlers (validación de remitente + Zod)
│   └── renderer/                    # Interfaz de usuario (React + Tailwind + Zustand)
│       ├── index.html               # HTML base con CSP estricta
│       ├── public/icon.png          # Favicon de la interfaz
│       └── src/
│           ├── App.tsx              # Composición principal del chrome y overlays
│           ├── store/               # useBrowserStore.ts (estado Zustand)
│           ├── hooks/               # useViewportSync.ts (sincronización de bounds)
│           ├── styles/              # globals.css (Tailwind CSS 4)
│           └── components/          # TopBar, AddressBar, Sidebar, TabGroupSection, TabItem,
│                                    # ProfileSwitcher, WorkspaceBar, SidePanelHost,
│                                    # TabSwitcherOverlay, CommandPaletteModal, BrowserHubModal,
│                                    # ToolsHubSection, SaveToolModal, ExtensionsToolbar,
│                                    # ExtensionsManagerModal, ProfileManagerModal,
│                                    # WorkspaceManagerModal, PermissionPromptBar, NewTabPage, ErrorBanner
├── tests/
│   ├── unit/                        # 10 suites de pruebas unitarias (Vitest)
│   └── integration/
│       └── electron-smoke.mjs       # Suite E2E real en Electron (2 ejecuciones con reinicio)
├── electron-builder.yml             # Configuración de instalador NSIS para Windows
├── electron.vite.config.ts          # Configuración de build main/preload/renderer
└── package.json                     # Scripts y dependencias
```

---

## Persistencia de datos por perfil

Los datos del usuario se almacenan en `%APPDATA%/nexo-browser/nexo-data/` mediante escrituras atómicas (archivo temporal + `rename`) y validación Zod al leer:

```text
nexo-data/
├── app-state.json                   # Perfil activo, visibilidad y ancho de barra lateral
├── profiles.json                    # Registro de perfiles creados
└── profiles/
    └── <profileId>/
        ├── config.json              # Tema, buscador, auto-suspensión y estado del panel lateral
        ├── session.json             # Espacios, colecciones (incluyendo isHidden) y pestañas
        ├── tools.json               # Biblioteca personal de Herramientas y categorías
        ├── bookmarks.json           # Favoritos del perfil
        ├── history.json             # Historial de navegación
        ├── downloads.json           # Registro de descargas
        ├── permissions.json         # Reglas de permisos por origen
        ├── extensions.json          # Metadatos de extensiones instaladas
        └── extensions/              # Carpetas desempaquetadas de extensiones del perfil
```

Las cookies, almacenamiento local, IndexedDB y caché web de cada perfil se aíslan en particiones persistentes independientes de Chromium (`persist:profile-<id>`).

---

## Modelo de seguridad

- **Aislamiento de procesos**: tanto el `BrowserWindow` de la interfaz como todos los `WebContentsView` remotos ejecutan con `contextIsolation: true`, `nodeIntegration: false`, `nodeIntegrationInSubFrames: false`, `sandbox: true`, `webSecurity: true`, `allowRunningInsecureContent: false` y `webviewTag: false`.
- **Cero APIs privilegiadas en sitios web**: los `WebContentsView` de páginas externas y del panel lateral no cargan ningún `preload` privilegiado de la aplicación.
- **IPC endurecido**: cada canal IPC verifica `event.sender.id === mainWindow.webContents.id` y valida cada parámetro en tiempo de ejecución con **Zod**. El puente `window.nexoAPI` se expone congelado con `Object.freeze` y nunca expone `ipcRenderer`.
- **Política estricta de URLs y navegación**: solo se permiten protocolos `http:` y `https:` para contenido remoto (más `nexo://newtab` interno). Esquemas como `javascript:`, `file:`, `data:` o `vbscript:` se bloquean en omnibox, `will-navigate`, `setWindowOpenHandler`, favoritos y herramientas.
- **Permisos *deny-by-default***: permisos sensibles (`media`, `geolocation`, `notifications`, `clipboard-read`, `fullscreen`) requieren aprobación interactiva explícita del usuario y se gestionan por origen y por perfil.
- **Protección contra *path traversal***: los identificadores de perfil y rutas en disco se validan estrictamente antes de operar sobre el sistema de archivos.

---

## Atajos de teclado principales

| Atajo | Acción |
| :--- | :--- |
| `Ctrl + T` | Abrir nueva pestaña |
| `Ctrl + W` | Cerrar pestaña actual |
| `Ctrl + Shift + T` | Reabrir última pestaña cerrada |
| `Ctrl + Tab` | Toque rápido: última pestaña (MRU) · Mantener `Ctrl`: selector visual con miniaturas |
| `Ctrl + Shift + Tab` | Retroceder en el selector visual de pestañas |
| `Ctrl + 1..9` | Saltar a la pestaña 1..8 (o última con `9`) |
| `Ctrl + K` | Abrir paleta de comandos rápida |
| `Ctrl + Shift + A` | Abrir o cerrar panel lateral de IA / productividad |
| `Ctrl + L` | Enfocar barra de direcciones |
| `Ctrl + B` | Mostrar u ocultar barra lateral izquierda |
| `Ctrl + R` / `F5` | Recargar página actual |
| `Alt + ←` / `Alt + →` | Ir atrás / adelante |
| `Ctrl + H` | Abrir historial |
| `Ctrl + D` | Añadir o quitar de favoritos |
| `Ctrl + Shift + O` | Abrir favoritos |
| `Ctrl + J` | Abrir descargas |

---

## Desarrollo, pruebas y empaquetado

### Requisitos
- Windows 10 u 11 (64 bits)
- Node.js 22+ y npm 10+

### Comandos disponibles

```bash
# Instalar dependencias
npm install

# Ejecutar en modo desarrollo (HMR)
npm run dev

# Compilar y ejecutar versión de producción local
npm start

# Verificación estricta de tipos TypeScript (node + web)
npm run typecheck

# Ejecutar pruebas unitarias (143 pruebas en 10 suites)
npm test

# Ejecutar suite E2E real en Electron (40 verificaciones con reinicio real)
npm run test:smoke

# Generar instalador .exe de Windows (release/Nexo-Setup-0.1.0.exe)
npm run dist:win

# Ejecutar suite E2E directamente sobre el binario empaquetado Nexo.exe (PowerShell)
$env:NEXO_PACKAGED_BIN = 'release\win-unpacked\Nexo.exe'; node tests/integration/electron-smoke.mjs
```

---

## Documentación adicional

- Consulta [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) para el análisis detallado de viabilidad técnica, consideraciones de Electron/Chromium y evolución arquitectónica del proyecto.
