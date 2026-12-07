# Informe de auditoría inicial — Extensión Chrome Nexo

**Fecha:** 2026-11-27  
**Repositorio:** `01_navegador_nexo` (`nexo-browser`)  
**Rama de desarrollo creada:** `feat/unified-profile-manager` (rama `main` preservada intacta)  
**Alcance:** Análisis integral de la extensión Chrome Manifest V3 existente antes de incorporar el *Gestor unificado de perfiles y espacios de trabajo*.

---

## 1. Resumen ejecutivo

El repositorio contiene un proyecto dual:
1. **Aplicación de escritorio Nexo** (Electron 45 + Chromium + React 19 + TypeScript) en `src/`.
2. **Extensión oficial de Chrome Manifest V3** en `extension/`, que replica y adapta la experiencia vertical de productividad dentro del `Side Panel` nativo de Google Chrome, Edge y Brave.

La extensión actual posee una arquitectura limpia, modular y estrictamente tipada (React 19, TypeScript 5.8, Tailwind CSS 4, Zustand 5, Zod 4, Vite 8 y Vitest 5), con **166 pruebas unitarias pasando** y sin dependencias de backend remoto. Sin embargo, opera enteramente confinada dentro del perfil de Chrome donde se encuentra instalada, por lo que no puede ver ni controlar las ventanas de otros perfiles reales de Chrome.

---

## 2. Arquitectura y tecnologías actuales de la extensión

| Capa | Tecnología | Archivos clave |
| --- | --- | --- |
| Manifiesto | Chrome Extensions Manifest V3 (`manifest_version: 3`) | `extension/public/manifest.json` |
| Compilación | Vite 8.3.8 + `@vitejs/plugin-react` + `@tailwindcss/vite` | `extension/vite.config.ts` |
| Interfaz | React 19.3.1 + Tailwind CSS 4.3.5 + `lucide-react` | `extension/src/sidepanel/` |
| Estado | Zustand 5.1.0 | `extension/src/store/useNexoExtensionStore.ts` |
| Validación | Zod 4.6.7 (dependencia compartida en `package.json`) | `src/shared/`, `extension/src/services/` |
| Segundo plano | Service Worker ES Module (`type: "module"`) | `extension/src/background/service-worker.ts` |
| Pruebas | Vitest 5.1.1 (12 archivos, 166 pruebas) | `tests/unit/` |
| Entorno nativo disponible | .NET SDK 8.0.206 LTS + `Microsoft.WindowsDesktop.App 8.0.6` | Verificado localmente en Windows |

### Estructura actual de `extension/src/`

- `background/service-worker.ts`: controla el menú contextual de alternancia, registro de puertos de panel lateral (`nexo-sidepanel:<windowId>`), historial MRU por ventana, captura de miniaturas en `chrome.storage.session`, suspensión periódica de pestañas inactivas (`chrome.alarms` + `chrome.tabs.discard`) y respaldo automático diferido de sesión.
- `services/chromeTabsBridge.ts`: puente hacia `chrome.tabs`, `chrome.tabGroups` y `chrome.windows` para la ventana actual.
- `services/storage.ts`: persistencia local versionada con aislamiento de llaves.
- `services/workspacesAndCollections.ts`: lógica pura de espacios de trabajo y colecciones ocultables (incluyendo `savedPinnedTabs` por espacio).
- `services/toolsLibrary.ts`: biblioteca personal de herramientas y categorías con ordenamiento personalizado.
- `services/fullBackup.ts`: exportación/importación `.json` bidireccional con validación estricta.
- `services/mruHistory.ts`: historial MRU de pestañas.
- `sidepanel/App.tsx`: contenedor principal minimalista orientado a comandos (`Ctrl+K`, `Alt+B`, `Alt+H`, `Alt+G`, `Alt+Q`), con `FavoritesGrid` arriba, `TabsView`/`ToolsView` al centro, `WorkspaceSwitcher` y `MemorySaverBar` en la parte inferior.

---

## 3. Revisión de `extension/public/manifest.json` y permisos

### Permisos actuales
- `sidePanel`: renderizado y apertura/cierre del panel lateral.
- `tabs`: consulta, creación, activación, fijado, descarte y cierre seguro de pestañas.
- `tabGroups`: lectura y actualización de grupos nativos de pestañas.
- `storage`: persistencia local y de sesión aislada por perfil de Chrome.
- `alarms`: barrido periódico de suspensión de pestañas inactivas.
- `contextMenus`: opción contextual para mostrar u ocultar la barra lateral.
- `host_permissions`: `["<all_urls>"]` (usado exclusivamente para miniaturas `captureVisibleTab` de pestañas activas).

### Permisos requeridos para la ampliación
- **`nativeMessaging`**: único permiso adicional necesario para establecer comunicación local con `Profile Manager Host` mediante `chrome.runtime.connectNative('com.nexo.profile_manager')`.
- No se requieren permisos invasivos adicionales (`debugger`, `cookies`, `history`, `downloads`, ni acceso a archivos de perfil).

---

## 4. Almacenamiento actual (pestañas, favoritos y elementos fijados)

Chrome aísla automáticamente `chrome.storage.local` y `chrome.storage.session` **por perfil de Chrome**. Cada instalación de la extensión en un perfil diferente posee su propio almacenamiento completamente independiente.

| Llave | Área | Contenido |
| --- | --- | --- |
| `nexo_extension_state_v1` | `chrome.storage.local` | Espacios de trabajo (`workspaces`, `activeWorkspaceId`), colecciones ocultas (`hiddenCollections`), biblioteca de herramientas (`tools`), tema y minutos de auto-suspensión (`settings`). |
| `nexo_favorites_v1` | `chrome.storage.local` | Cuadrícula 3×3 de Favoritos aislada por `workspaceId` (separada del estado general para evitar condiciones de carrera con el Service Worker). |
| `nexo_session_backup_v1` | `chrome.storage.local` | Último respaldo automático de pestañas y grupos de la sesión activa. |
| `nexo_mru_by_window_v1` | `chrome.storage.local` | Historial MRU indexado por `windowId`. |
| `nexo_tab_thumbnails_v1` | `chrome.storage.session` | Caché volátil de hasta 24 miniaturas JPEG. |
| `nexo_fav_tab_links_v1` | `chrome.storage.session` | Enlace explícito `favoriteId -> tabId` para reutilizar pestañas sin duplicados tras redirecciones SSO. |

### Decisión de almacenamiento para el Gestor de Perfiles
- Se creará una llave dedicada **`nexo_profile_manager_v1`** en `chrome.storage.local` para guardar únicamente la identidad única de la instalación (`installationId` UUID v4), preferencias locales del gestor y caché ligera de configuración del perfil, garantizando **cero interferencia** con favoritos, espacios, pestañas fijadas, herramientas ni respaldos existentes.

---

## 5. Componentes reutilizables identificados

1. **Sistema de diseño y modales del panel lateral**: `BackupSessionModal.tsx` y `MemorySaverBar.tsx` proveen el patrón visual exacto (bordes `#e2e5ec`/`#242936`, modo claro/oscuro sincronizado por clase `dark`, tipografía compacta `11px-12px`, popovers y botones).
2. **Paleta de comandos (`CommandPalette.tsx`)**: punto natural para incorporar comandos de cambio rápido de perfil, modo unificado/tradicional y recuperación de ventanas sin recargar visualmente el encabezado.
3. **Menú de opciones (`App.tsx` botón `⋯`)**: ubicación limpia para abrir la configuración del Gestor de Perfiles y acciones de recuperación.
4. **Mecanismo de auto-suspensión existente (`runAutoSuspendSweep` en `service-worker.ts`)**: ya protege pestañas activas, fijadas, descartadas y con reproducción multimedia (`audible`); se puede ampliar con protecciones adicionales documentadas.
5. **Canal de puertos y avisos (`feedbackMessage` en `useNexoExtensionStore.ts`)**: reutilizable para informar estado de conexión nativa, cambios de perfil y recuperaciones sin bloquear la UI.

---

## 6. Incompatibilidades, riesgos y restricciones técnicas detectadas

1. **Límite estricto de 4 atajos sugeridos en Manifest V3 (`commands`)**:
   - `extension/public/manifest.json` ya utiliza **4 de 4** `suggested_key` permitidos por Chrome (`_execute_action`, `open-command-palette`, `mru-quick-switch`, `open-mru-switcher`).
   - **Mitigación**: los comandos globales adicionales del gestor de perfiles en `manifest.json` se declararán **sin `suggested_key`** (configurables libremente por el usuario en `chrome://extensions/shortcuts`) y se complementarán con atajos internos dentro del panel lateral y comandos instantáneos en `Ctrl+K`.
2. **Arquitectura multiproceso compartida de Chrome en Windows (un único PID navegador para todos los perfiles)**:
   - Todos los perfiles abiertos bajo el mismo directorio `User Data` de Chrome comparten el **mismo proceso padre `chrome.exe` (mismo PID)**.
   - Por ello, `GetWindowThreadProcessId(hwnd)` por sí solo **no distingue** entre la ventana del Perfil A y la ventana del Perfil B.
   - Además, el requisito prohíbe identificar ventanas basándose exclusivamente en sus títulos.
   - **Mitigación**: correlación multicriterio verificable (PID del padre `chrome.exe` + clase `Chrome_WidgetWin_1` + caché inmutable de `HWND` una vez enlazado + correlación por ventana enfocada `focused: true ↔ GetForegroundWindow()` + verificación de geometría/estado `WINDOWPLACEMENT` y `DWMWA_EXTENDED_FRAME_BOUNDS` ajustados por DPI frente a `chrome.windows.getAll`).
3. **Imposibilidad oficial de inyectar UI en la barra nativa de pestañas/título de Chrome**:
   - Chrome MV3 no permite modificar la interfaz nativa superior del navegador.
   - **Mitigación**: integrar un selector compacto de perfiles dentro del Side Panel existente (junto al pie de espacios o cabecera compacta, ocupando una sola fila de ~34 px).
4. **Ciclo de vida efímero del Service Worker en Manifest V3**:
   - Chrome puede suspender el Service Worker tras ~30 s de inactividad, salvo que exista un puerto Native Messaging activo (en Chrome 105+, un puerto abierto por `connectNative` mantiene vivo el Service Worker mientras la conexión permanezca abierta, aunque puede cerrarse si el host termina).
   - **Mitigación**: el Service Worker gestiona la reconexión automática con retroceso exponencial (*exponential backoff*) basada en eventos (`onDisconnect`, `windows.onFocusChanged`, `windows.onCreated`, `windows.onRemoved`, `tabs.onCreated/Removed`), sin sondeos agresivos.
5. **Restricciones de foco de Windows (`SetForegroundWindow`)**:
   - Windows impide que procesos en segundo plano roben el foco arbitrariamente.
   - **Mitigación**: el Coordinador nativo aplica restauración ordenada (`ShowWindow` preservando estado maximizado/normal y monitor), verificación obligatoria `IsWindowVisible(targetHwnd)` **antes** de ocultar la ventana anterior, y activación segura (`AllowSetForegroundWindow` / `AttachThreadInput` / `BringWindowToTop` / `SetForegroundWindow`), garantizando que nunca queden cero ventanas visibles.

---

## 7. Estado previo y control de versiones

- Rama principal `main`: **intacta y sin cambios destructivos**.
- Rama independiente de desarrollo: `feat/unified-profile-manager`.
- Commit base congelado en la rama: `109fbba` (`chore(base): congelar estado verificado previo al gestor unificado de perfiles`).
- Resultado verificado de partida: `npm run typecheck`, `npm run ext:typecheck`, `npm run build`, `npm run ext:build` y `npm test` (12 archivos, 166/166 pruebas aprobadas).
