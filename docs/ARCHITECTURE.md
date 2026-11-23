# Arquitectura de Nexo — Navegador Web Personalizado para Windows

## 1. Análisis de viabilidad técnica

La arquitectura propuesta (**Electron + Chromium + React + TypeScript + Vite + Tailwind CSS + Zustand + SQLite**) es **plenamente viable** para construir un navegador web de escritorio real, rápido, seguro y extensible para Windows.

### Decisiones tecnológicas clave y recomendaciones

| Capa | Elección | Justificación y observaciones |
| :--- | :--- | :--- |
| **Motor y shell** | **Electron 45 (Chromium moderno)** + `WebContentsView` | `WebContentsView` reemplaza oficialmente a `BrowserView` (obsoleto) y evita las limitaciones de seguridad y composición de `<webview>`. Cada pestaña corre en su propio proceso de renderizado aislado de Chromium. |
| **Ventana principal** | `BrowserWindow` + `titleBarStyle: 'hidden'` + `titleBarOverlay` | En Windows 10/11 conserva Aero Snap, Snap Layouts, sombras nativas y controles de ventana integrados con el tema (claro/oscuro) sin perder rendimiento. |
| **Compilación** | `electron-vite` (Vite 8) | Unifica la compilación de `main`, `preload` y `renderer` con HMR en desarrollo y bundles limpios para producción y empaquetado futuro (`electron-builder`). |
| **Interfaz** | React 19 + TypeScript + Tailwind CSS 4 + Zustand | Separación clara entre estado reactivo de la interfaz y el estado autoritativo de navegación en el proceso principal. |
| **Validación IPC** | `zod` | Validación en tiempo de ejecución de cada mensaje IPC antes de ejecutar acciones privilegiadas, además de verificación de origen (`event.sender`). |
| **Persistencia (Fase 2+)** | JSON atómico para preferencias ligeras + **SQLite por perfil** | Para Fase 2–4 se recomienda `better-sqlite3` (o `node:sqlite` cuando alcance estabilidad plena en Electron) con una base de datos independiente por perfil (`profiles/<id>/data.sqlite`) para historial, favoritos y sesiones. En Fase 1 se prepara el puerto `StoragePort` sin introducir todavía compilación nativa C++ innecesaria. |

---

## 2. Limitaciones importantes de Electron para un navegador completo

Conviene asumir estas restricciones desde el diseño para no bloquear fases futuras:

1. **Superposición de capas nativas (`WebContentsView` sobre DOM React)**:
   - Un `WebContentsView` se compone a nivel de sistema operativo *por encima* del DOM del navegador (chrome UI).
   - **Impacto**: Cualquier menú desplegable, paleta de comandos o lista de sugerencias de la barra de direcciones que invada el área del viewport quedará tapada por la página web activa.
   - **Estrategia de diseño**: En Fase 1 los controles se mantienen dentro de la barra superior y lateral. Para fases futuras con menús flotantes sobre el viewport, la arquitectura contempla menús nativos de Electron o un `WebContentsView` dedicado de overlay con mayor orden Z.
2. **Captura de atajos de teclado cuando la página web tiene foco**:
   - Cuando el usuario hace clic dentro de una web, los eventos `keydown` de React no se disparan.
   - **Mitigación desde Fase 1**: Se interceptan atajos críticos del navegador (`Ctrl+T`, `Ctrl+W`, `Ctrl+L`, `Ctrl+B`, `Ctrl+R`, `Alt+←/→`, `Ctrl+Tab`) mediante `webContents.on('before-input-event')` en el proceso principal.
3. **Soporte parcial de extensiones de Chrome (Manifest V3)**:
   - Electron soporta solo un subconjunto de las APIs `chrome.*` (no implementa el ecosistema completo de la Chrome Web Store ni todas las APIs de UI de extensiones como `chrome.action` o `sidePanel` de forma nativa sin adaptación).
   - **Mitigación**: Evaluado para Fase 6 con expectativas realistas (subconjunto compatible + automatización/extensibilidad propia).
4. **DRM / Widevine (Netflix, Spotify Web, etc.)**:
   - El binario oficial de Electron no incluye licencias de Widevine CDM ni códecs propietarios (H.264/AAC) por defecto; para reproducir contenido DRM comercial en distribución futura se requeriría un fork firmado con Widevine (p. ej. Castlabs ECS).
5. **Consumo de memoria con decenas de pestañas**:
   - Cada `WebContentsView` activo mantiene procesos de renderizado de Chromium.
   - **Mitigación futura (Fase 6)**: Suspensión/descarte de pestañas inactivas conservando título, URL y posición en el estado del navegador.
6. **Sin sincronización en la nube ni gestores nativos de Chrome**:
   - Funciones como autofill de contraseñas, sincronización entre dispositivos y Safe Browsing de Google no vienen listas y requieren diseño explícito si se desean en el futuro.

---

## 3. Estructura de carpetas del proyecto

```text
proyectoNavegador/
├── docs/
│   └── ARCHITECTURE.md              # Documentación arquitectónica y decisiones técnicas
├── src/
│   ├── shared/                      # Contratos compartidos, canales IPC, validación URL y Zod
│   ├── main/                        # Proceso principal de Electron
│   │   ├── index.ts                 # Arranque, ciclo de vida y endurecimiento global
│   │   ├── window/                  # MainWindowManager (ventana + sincronización de bounds)
│   │   ├── tabs/                    # TabManager (ciclo de vida WebContentsView y navegación)
│   │   ├── profiles/                # ProfileSessionService (particiones persistentes + permisos)
│   │   ├── workspaces/              # WorkspaceService (base para Fase 3)
│   │   ├── navigation/              # NavigationPolicy (guardias de protocolo y window.open)
│   │   ├── persistence/             # StoragePort (abstracción preparada para SQLite/JSON)
│   │   ├── config/                  # AppConfigService (tema, motor de búsqueda, ajustes)
│   │   └── ipc/                     # registerIpcHandlers (validación sender + Zod)
│   ├── preload/                     # Puente contextBridge exclusivo para la UI (sandboxed)
│   └── renderer/                    # UI React + Tailwind + Zustand (barra lateral vertical)
└── tests/
    ├── unit/                        # Pruebas unitarias (Vitest)
    └── integration/                 # Pruebas reales E2E con Electron en Windows
```

---

## 4. Modelo de seguridad aplicado desde Fase 1

- **UI del navegador (`BrowserWindow`)**: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`, `webSecurity: true`, CSP estricta y puente `window.nexoAPI` congelado (`Object.freeze`).
- **Contenido web remoto (`WebContentsView`)**: `contextIsolation: true`, `nodeIntegration: false`, `nodeIntegrationInSubFrames: false`, `sandbox: true`, `webSecurity: true`, `webviewTag: false` y **sin ningún script preload** (cero APIs privilegiadas expuestas a sitios externos).
- **Aislamiento de sesión**: Partición persistente `persist:profile-default` desde el inicio, lista para múltiples perfiles en Fase 2.
- **Permisos**: Política *deny-by-default* mediante `setPermissionRequestHandler` y `setPermissionCheckHandler` (permite únicamente pantalla completa de forma controlada).
- **Validación IPC**: Solo el `webContents` de la ventana principal puede invocar los canales IPC; todos los parámetros se validan con Zod.
- **Validación de URLs y protocolos**: Solo `http:` y `https:` para contenido remoto y `nexo://newtab` interno. Protocolos como `javascript:`, `file:`, `data:` o `vbscript:` se bloquean en omnibox, `will-navigate` y `setWindowOpenHandler`.

---

## 5. Alcance verificable de la Fase 1

1. **Inicialización y compilación**: Proyecto TypeScript + Electron + Vite + React + Tailwind + Zustand compilando sin errores (`typecheck` + `build`).
2. **Ventana principal Windows**: Marco integrado con `titleBarOverlay`, tema claro por defecto y cambio dinámico a tema oscuro.
3. **Interfaz inspirada en la organización vertical de Tabbit**:
   - Barra lateral izquierda vertical con lista de pestañas, indicador de perfil activo, botón de nueva pestaña, cierre individual (y clic central), redimensionable y ocultable (`Ctrl+B`).
   - Barra superior minimalista con controles Atrás, Adelante, Recargar/Detener y barra de direcciones/búsqueda con Google.
   - Página de nueva pestaña (`nexo://newtab`) integrada y estado de error legible cuando una URL no carga.
4. **Navegación real con `WebContentsView`**: Apertura de sitios web reales (`https://`), historial atrás/adelante, recarga, apertura de enlaces `target="_blank"` en nuevas pestañas y mantenimiento de sesión en partición persistente.
5. **Pruebas automatizadas**:
   - Pruebas unitarias (Vitest) de validación de URLs, esquemas IPC y cálculo de bounds.
   - Prueba de integración real ejecutando el binario compilado de Electron en Windows.

---

## 6. Diseño y alcance verificable de la Fase 2 — Perfiles independientes

### Almacenamiento aislado por perfil
```text
<userData>/nexo-data/
├── app-state.json              # Perfil activo, estado y ancho de la barra lateral
├── profiles.json               # Índice de perfiles (id, nombre, partición, color, fecha)
└── profiles/
    ├── default/
    │   └── config.json         # Configuración propia del perfil (tema, motor de búsqueda)
    └── <profileId>/
        └── config.json         # Preparado para alojar SQLite por perfil en Fase 4
```

### Principios de aislamiento y seguridad en Fase 2
- Cada perfil utiliza una partición persistente exclusiva de Electron (`persist:profile-<id>`), garantizando que cookies, `localStorage`, IndexedDB, caché y sesiones de autenticación nunca se compartan entre perfiles.
- Cada identificador de perfil se valida contra `profileIdSchema` (`/^[a-z0-9][a-z0-9_-]{0,63}$/`) para impedir *path traversal* en el sistema de archivos y nombres de partición inválidos.
- Al eliminar un perfil, se destruyen todas sus pestañas (`WebContentsView`), se purgan los datos de su sesión Electron (`clearStorageData` y `clearCache`) y se elimina su carpeta local. Nunca se permite eliminar el último perfil existente.
- Todas las escrituras en disco son **atómicas** (archivo temporal + `rename`) y las lecturas validan esquemas con Zod con recuperación segura ante corrupción.
- El modal de gestión de perfiles notifica a Main (`setOverlayVisible`) para ocultar temporalmente el `WebContentsView` activo y evitar conflictos de orden Z sobre páginas web.

### Criterios de verificación de la Fase 2
1. Creación, edición, cambio y eliminación de perfiles con persistencia real en disco.
2. Pestañas y configuración (tema y buscador) independientes por perfil.
3. Prueba real en Electron verificando que una cookie fijada en el perfil **Personal** NO es visible desde el perfil **Trabajo**, y viceversa.
4. Pruebas unitarias de `FileStorageAdapter` y validación de esquemas de perfiles con Vitest.

---

## 7. Diseño y alcance verificable de la Fase 3 — Organización y recuperación de sesiones

### Modelo organizativo por perfil (inspirado en Tabbit)
- **Espacios de trabajo por perfil**: cada perfil administra sus propios espacios de trabajo (`General` por defecto + espacios personalizados con nombre, color e icono). Al cambiar de espacio, las pestañas de los otros espacios siguen vivas en segundo plano.
- **Pestañas fijadas y pestañas normales**: sección dedicada de pestañas fijadas en la parte superior del espacio, separada de los grupos y pestañas normales, con reordenamiento mediante arrastrar y soltar (`moveTab`).
- **Grupos de pestañas expandibles y contraíbles**: cada grupo pertenece a un espacio de trabajo (`name`, `color`, `isCollapsed`, `order`), acepta pestañas por botón o arrastrar y soltar, y puede renombrarse, contraerse o eliminarse (desagrupando o cerrando sus pestañas).
- **Recuperación de sesiones con carga perezosa (Lazy Restoration)**:
  - Persistida por perfil en `profiles/<profileId>/session.json` mediante escritura atómica y validación Zod.
  - Al reiniciar Nexo, se restaura al instante toda la estructura (espacios, grupos expandidos/contraídos, pestañas fijadas y normales con su URL, título y favicon), pero los procesos `WebContentsView` de pestañas inactivas solo se instancian al activarlas (arranque rápido y bajo consumo de memoria).
  - Las URLs restauradas desde disco pasan obligatoriamente por `isSafeNavigationTarget` (defensa en profundidad).

### Criterios de verificación de la Fase 3
1. Creación, edición, cambio y eliminación de espacios de trabajo por perfil (impidiendo eliminar el último espacio).
2. Fijar, desfijar y reordenar pestañas mediante arrastrar y soltar.
3. Creación, edición, contracción/expansión y eliminación de grupos de pestañas.
4. Prueba real en Electron con **reinicio de proceso** verificando que espacios, grupos (incluido `isCollapsed`), pestañas fijadas y pestañas agrupadas se recuperan desde `session.json` y cargan su contenido real bajo demanda.

---

## 8. Módulo de Extensiones por perfil e importador desde Google Chrome

### Aislamiento y almacenamiento
- Cada perfil almacena sus propias copias locales de extensiones en `profiles/<profileId>/extensions/<folderName>/` y su índice en `profiles/<profileId>/extensions.json`.
- Las extensiones se cargan exclusivamente en la sesión aislada del perfil propietario mediante `session.extensions.loadExtension(path, { allowFileAccess: false })` y se descargan con `session.extensions.removeExtension(runtimeId)`.

### Importador local desde Google Chrome (Windows)
- Google restringe Chrome Sync únicamente al navegador Google Chrome oficial; como alternativa real y segura en Windows, `ChromeExtensionImporter` lee en modo **solo lectura** `%LOCALAPPDATA%\Google\Chrome\User Data\` (`Local State` + subcarpetas `Extensions/`), identifica cada perfil local de Chrome (nombre y correo si existe), resuelve nombres localizados (`__MSG_...__`) e iconos reales y permite importar extensiones seleccionadas en 1 clic al perfil activo de Nexo.
- Además incluye análisis transparente de compatibilidad en Electron (`compatibilityWarnings`) para avisar cuando una extensión declara APIs con soporte limitado (`identity`, `sidePanel`, `nativeMessaging`, Manifest V2, etc.) y permite carga manual desde carpeta local.

### Barra de iconos, APIs `chrome.*` completas y popups reales
- `ChromeExtensionsRuntime` integra `electron-chrome-extensions` por perfil antes de `loadExtension(...)`, habilitando `chrome.tabs`, `chrome.windows`, `chrome.action` (incluyendo `onClicked`), `chrome.contextMenus` (integrado en el menú contextual nativo de cada pestaña), `chrome.cookies`, `chrome.notifications`, `chrome.storage` y `chrome.webNavigation` para extensiones MV3 como **Bitwarden** y **Notion Web Clipper**.
- `TopBar` muestra los iconos fijados de las extensiones habilitadas del perfil activo junto al botón de pieza de puzzle (Gestor de Extensiones).
- `ExtensionPopupManager` abre el popup real (`chrome-extension://<runtimeId>/<popupPath>`) en un `BrowserWindow` hijo sin marco (`385x600`, acotado a la pantalla) usando la partición del perfil activo y medidas estrictas de seguridad (`contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, sin preload privilegiado), flotando por encima del `WebContentsView` sin ocultar la página web activa.

---

## 9. Diseño y alcance verificable de la Fase 4 — Funcionalidades del navegador

### Persistencia por perfil (decisión técnica)
- Se amplía `ProfileStoragePort` / `FileStorageAdapter` con archivos JSON atómicos independientes por perfil (`history.json`, `bookmarks.json`, `permissions.json`, `downloads.json`), manteniendo cero dependencias C++ nativas (`node-gyp`) y total portabilidad en Windows. El puerto `ProfileStoragePort` permite sustituir el adaptador por SQLite en el futuro sin modificar servicios ni interfaz.

### Capacidades implementadas en Fase 4
1. **Historial por perfil (`HistoryService`)**: registro automático al navegar a URLs `http:`/`https:`, deduplicación inteligente, búsqueda por título/URL, eliminación individual y borrado total por perfil.
2. **Favoritos por perfil (`BookmarkService`)**: estrella de 1 clic en `AddressBar` (`Ctrl+D`), carpetas configurables, edición, búsqueda y eliminación totalmente aisladas por perfil.
3. **Descargas reales (`DownloadService`)**: escucha `session.on('will-download')` por partición de perfil, sanitiza nombres de archivo, evita sobrescrituras, reporta progreso en tiempo real, soporta pausar/reanudar/cancelar y abrir archivo o carpeta en Windows de forma validada.
4. **Permisos controlados (`PermissionService`)**: gestiona `media`, `geolocation`, `notifications`, `clipboard-read` y `fullscreen` con solicitudes interactivas en `PermissionPromptBar` (que desplaza automáticamente el `WebContentsView` mediante `ResizeObserver` sin conflicto Z), reglas recordadas por origen/perfil y política *denegar por defecto* para el resto.
5. **Atajos de teclado completos**: `Ctrl+H` (Historial), `Ctrl+D` (Favorito), `Ctrl+Shift+O` (Favoritos), `Ctrl+J` (Descargas), `Ctrl+Shift+T` (Reabrir última pestaña cerrada) y `Ctrl+1..9` (ir a pestaña por índice), además de los atajos de fases anteriores.
