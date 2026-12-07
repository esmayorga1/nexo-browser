# Arquitectura del Gestor Unificado de Perfiles y Espacios de Trabajo

## 1. Visión general

La solución amplía la extensión Chrome Manifest V3 existente (`extension/`) mediante un componente local nativo de Windows (**Profile Manager Host**) escrito en **C# / .NET 8 LTS** que coordina las ventanas reales de múltiples perfiles de Chrome sin fusionar sesiones, sin modificar binarios de Chrome y sin acceder a archivos de credenciales, cookies o contraseñas.

```mermaid
flowchart LR
    subgraph Chrome["Google Chrome (1 proceso chrome.exe, N perfiles aislados)"]
        P1["Perfil 1<br/>Extensión Nexo MV3<br/>(installationId A)"]
        P2["Perfil 2<br/>Extensión Nexo MV3<br/>(installationId B)"]
        PN["Perfil N<br/>Extensión Nexo MV3<br/>(installationId N)"]
    end

    subgraph Bridges["Native Messaging Bridges (1 por conexión)"]
        B1["Nexo.ProfileHost.Bridge.exe<br/>(stdin/stdout 4B-LE)"]
        B2["Nexo.ProfileHost.Bridge.exe"]
        BN["Nexo.ProfileHost.Bridge.exe"]
    end

    subgraph Coord["Coordinador Local Único (1 instancia por usuario)"]
        PIPE["Named Pipe Server<br/>CurrentUserOnly + SID Check"]
        CORE["Nexo.ProfileHost.Core<br/>Registro · Modos · Seguridad"]
        WIN32["Nexo.ProfileHost.Win32<br/>EnumWindows · SW_HIDE · Restore"]
        TRAY["Bandeja del Sistema (NotifyIcon)<br/>Recuperación independiente"]
        STORE["%LOCALAPPDATA%\\NexoProfileManager<br/>config.json · managed-windows.json · logs"]
    end

    P1 <-->|Native Messaging| B1
    P2 <-->|Native Messaging| B2
    PN <-->|Native Messaging| BN

    B1 <-->|Named Pipe ACL| PIPE
    B2 <-->|Named Pipe ACL| PIPE
    BN <-->|Named Pipe ACL| PIPE

    PIPE <--> CORE
    CORE <--> WIN32
    CORE <--> STORE
    TRAY <--> CORE
```

---

## 2. Evaluación y elección de arquitectura nativa: Bridge + Coordinador único

Chrome lanza un proceso de Native Messaging independiente **por cada perfil** que invoca `chrome.runtime.connectNative(...)`. Si toda la lógica residiera en ese proceso, existirían *N* instancias desconectadas compitiendo por controlar las mismas ventanas.

Por ello se implementa la arquitectura **Bridge por conexión + Coordinador local único por usuario**:

1. **`Nexo.ProfileHost.Bridge.exe` (Host de Native Messaging)**:
   - Ejecutable ligero de consola lanzado directamente por Chrome para cada perfil.
   - Lee el protocolo oficial de Chrome Native Messaging (cabecera de 4 bytes *little-endian* + JSON UTF-8, con límite máximo de 1 MiB).
   - Obtiene el PID real de su proceso ancestro `chrome.exe` (`Win32WindowController.FindAncestorBrowserProcess`) y el origen de extensión recibido como argumento de Chrome (`chrome-extension://<ID>/`).
   - Verifica si el Coordinador está en ejecución; si no lo está, lo inicia automáticamente en segundo plano sin ventana de consola.
   - Reenvía mensajes bidireccionalmente por Named Pipe local con reconexión ordenada.
   - Termina limpiamente en cuanto Chrome cierra `stdin`.

2. **`Nexo.ProfileHost.Coordinator.exe` (Coordinador local compartido + Bandeja del Sistema)**:
   - Garantiza **instancia única por usuario** mediante `Mutex` con nombre acotado al SID del usuario (`Local\NexoProfileManagerCoordinator_<SID>`), evitando procesos duplicados.
   - Ejecuta un servidor `NamedPipeServerStream` asíncrono con `PipeOptions.CurrentUserOnly` y validación explícita del SID del cliente (`GetNamedPipeClientProcessId` + `OpenProcessToken`).
   - Mantiene en memoria y en `%LOCALAPPDATA%\NexoProfileManager\config.json` el registro de perfiles explícitamente registrados, orden, nombres, colores, iconos, estado de conexión y modo de ventanas (`unified`, `traditional`, `recovery`).
   - Persiste de forma atómica cada ventana oculta en `%LOCALAPPDATA%\NexoProfileManager\managed-windows.json`.
   - Expone un **icono persistente en la Bandeja del Sistema de Windows (`NotifyIcon`)** que permite, incluso si Chrome o la extensión fallan:
     - Ver perfiles conectados y modo actual.
     - Cambiar manualmente a cualquier perfil conectado.
     - Ejecutar **Restaurar todas las ventanas (Recuperación)** con un clic.
     - Alternar entre Modo Unificado y Modo Tradicional.
     - Salir limpiamente (restaurando automáticamente todas las ventanas ocultas antes de cerrar).
   - Intercepta eventos de apagado/cierre de sesión de Windows (`SystemEvents.SessionEnding` / `WM_QUERYENDSESSION`) y excepciones no controladas para restaurar todas las ventanas administradas.
   - Soporta invocación por línea de comandos `--recover` para recuperación de emergencia independiente (usada también por el desinstalador).

3. **`Nexo.ProfileHost.Core` (Dominio, protocolo y seguridad)**:
   - Biblioteca pura desacoplada de WinForms y fácil de probar unitariamente.
   - Validación estricta de mensajes, lista blanca de `extensionId` autorizados, correlación verificable de ventanas sin títulos, máquina de estados de modos (`unified`, `traditional`, `recovery`), persistencia atómica y registro técnico sanitizado (cero URLs, cero títulos de páginas, cero credenciales).

4. **`Nexo.ProfileHost.Win32` (Capa Win32 API)**:
   - Encapsula exclusivamente llamadas P/Invoke necesarias (`user32.dll`, `dwmapi.dll`, `kernel32.dll`, `advapi32.dll`).
   - Ninguna inyección DLL, ningún hook global de teclado invasivo, ninguna modificación de ejecutables de Chrome.

---

## 3. Correlación verificable de ventanas sin títulos

Para asociar `(installationId, chromeWindowId)` con un `HWND` de Windows sin leer títulos de ventanas:

1. **Verificación de proceso**: solo se consideran ventanas `Chrome_WidgetWin_1` cuyo propietario sea un ejecutable Chromium permitido (`chrome.exe`, `msedge.exe`, `brave.exe`) coincidente con el PID del navegador padre reportado por el Bridge.
2. **Enlace primario por foco exclusivo**: cuando la extensión envía un reporte con `focused: true` (especialmente durante el registro explícito desde el panel lateral o al recibir `chrome.windows.onFocusChanged`), el Coordinador consulta `GetForegroundWindow()`. Si ese `HWND` pertenece al PID del navegador, queda enlazado de manera inequívoca al par `(installationId, chromeWindowId)`.
3. **Persistencia por `HWND` inmutable**: una vez asociado, el `HWND` se conserva mientras `IsValidBrowserWindow(hwnd)` sea verdadero, independientemente de si la ventana está oculta, maximizada o en otro monitor.
4. **Enlace secundario sin ambigüedad**: para ventanas aún no enfocadas, se excluyen todos los `HWND` ya asignados a otros perfiles y se evalúa coincidencia geométrica ajustada por DPI (`DwmGetWindowAttribute(DWMWA_EXTENDED_FRAME_BOUNDS)` vs `chrome.windows.getAll`) más estado (`maximized`/`normal`/`minimized`). Si existe más de un candidato indistinguible, no se adivina: se espera a la primera señal de foco.
5. **Protección de ventanas no registradas**: cualquier `HWND` que no pertenezca a un perfil explícitamente registrado y enlazado **nunca es ocultado** por el Coordinador.

---

## 4. Protocolo de comunicación (Extensión ↔ Bridge ↔ Coordinador)

Mensajes JSON validados por Zod en TypeScript y validadores estrictos en C#:

### Extensión → Coordinador
- `hello`: autenticación de conexión (`installationId`, `extensionId`, `browserPid`, `extensionVersion`).
- `register_profile`: registro explícito iniciado por el usuario (`installationId`, `name`, `color`, `avatar`, `windows`, `tabCount`, `activeTabId`).
- `unregister_profile`: baja explícita de un perfil (restaura primero sus ventanas si estaban ocultas).
- `sync_state`: actualización basada en eventos (`installationId`, `windows` [id, focused, state, bounds], `tabCount`, `activeTabId`, `isFocused`).
- `switch_profile`: cambio manual explícito (`sourceInstallationId`, `targetInstallationId`). **Nunca** se emite automáticamente por notificaciones o eventos en segundo plano.
- `set_mode`: cambiar entre `unified`, `traditional` o `recovery`.
- `show_all_temporarily`: muestra todas las ventanas sin perder la configuración de modo (hasta el próximo cambio manual o acción del usuario).
- `restore_all_windows`: fuerza recuperación inmediata de todas las ventanas administradas.
- `update_profile_meta`: actualiza nombre, color o avatar de un perfil registrado.
- `reorder_profiles`: actualiza el orden visual de los perfiles.
- `set_preferences`: actualiza preferencias compartidas del gestor (`enabled`, `startupBehavior`, `windowsAutostart`).
- `get_status`: solicita fotografía actual completa del Coordinador.

### Coordinador → Extensión (broadcast / respuesta)
- `state_snapshot`: estado completo del Coordinador (`hostVersion`, `pipeSecured`, `enabled`, `mode`, `temporaryShowAll`, `activeProfileId`, `windowsAutostart`, `startupBehavior`, `profiles[]`, `lastRecoveryAt`).
- `command_result`: resultado tipado de una operación (`requestId`, `ok`, `code`, `message`).
- `error`: error estructurado sin detalles internos sensibles.

---

## 5. Integración en la extensión Chrome Manifest V3

- **Permiso nuevo único**: `"nativeMessaging"` en `extension/public/manifest.json`.
- **Almacenamiento aislado**: nueva llave `nexo_profile_manager_v1` en `chrome.storage.local` (totalmente separada de `nexo_extension_state_v1`, `nexo_favorites_v1` y `nexo_session_backup_v1`).
- **Independencia total de espacios**: como cada perfil de Chrome posee su propia sandbox de `chrome.storage.local`, sus pestañas, pestañas fijadas, cuadrícula 3×3 de Favoritos, espacios de trabajo, colecciones, herramientas e historial MRU permanecen 100 % independientes y desaparecen automáticamente de la vista activa al cambiar a otro perfil.
- **Interfaz compacta**:
  - `ProfileSelectorBar.tsx`: franja compacta de una sola línea integrada discretamente sobre la barra de espacios / pie (o bajo el encabezado cuando hay perfiles registrados), mostrando avatar/icono, nombre, color, contador opcional de pestañas y estado (`activo`, `inactivo`, `desconectado`), más botón rápido de recuperación/mostrar todas.
  - `ProfileSettingsModal.tsx`: panel completo de configuración accesible desde el menú `⋯` y `Ctrl+K`, cubriendo las 10 opciones exigidas en la Sección 12.
- **Sin cambios automáticos de perfil**: el Service Worker escucha eventos de Chrome (`windows.onFocusChanged`, `windows.onBoundsChanged`, `windows.onCreated`, `windows.onRemoved`, `tabs.onCreated`, `tabs.onRemoved`, `tabs.onActivated`) únicamente para enviar `sync_state` (metadatos de ventana y conteo de pestañas), jamás para cambiar el perfil activo.

---

## 6. Mecanismos de seguridad y privacidad

1. **Local-only**: cero puertos TCP/UDP abiertos, cero peticiones HTTP externas, cero telemetría.
2. **Lista blanca de extensiones (`allowed_origins` + `authorizedExtensionIds`)**: doble validación en el manifiesto de Native Messaging de Chrome y dentro del Coordinador.
3. **ACL estricta en Named Pipes**: `PipeOptions.CurrentUserOnly` + verificación del SID del cliente en cada conexión.
4. **Mínimos privilegios**: instalación 100 % en `%LOCALAPPDATA%\NexoProfileManager` y `HKCU\Software\Google\Chrome\NativeMessagingHosts\com.nexo.profile_manager` sin permisos permanentes de administrador.
5. **Privacidad estricta**: no se envían ni registran URLs, títulos de pestañas, cookies, contraseñas ni tokens. Los registros técnicos solo almacenan códigos de evento, timestamps, IDs anónimos de instalación y contadores numéricos.
