# Documentación de seguridad — Gestor unificado de perfiles

## 1. Modelo de amenazas y principios aplicados

El diseño sigue estrictamente los principios de **ejecución 100 % local**, **mínimos privilegios**, **aislamiento por perfil** y **defensa en profundidad**:

- **Sin servicios en la nube ni servidores remotos.**
- **Sin puertos de red TCP/UDP expuestos** (comunicación exclusiva mediante Chrome Native Messaging sobre `stdin`/`stdout` y Named Pipes locales de Windows).
- **Sin permisos permanentes de administrador** (instalación y registro en `%LOCALAPPDATA%` y `HKCU`).
- **Sin inyección de procesos, sin hooks DLL y sin modificación de binarios de Chrome.**
- **Sin acceso a archivos de perfil de Chrome** (jamás se leen ni mueven cookies, bases SQLite de contraseñas, tokens de sesión ni historiales).

---

## 2. Controles de seguridad implementados

| Superficie | Control implementado | Ubicación en código |
| --- | --- | --- |
| Origen de extensión (capa Chrome) | `allowed_origins` explícito en `com.nexo.profile_manager.json` con el ID exacto de 32 caracteres de la extensión. | `installer/profile-manager/install.ps1` |
| Origen de extensión (capa Bridge + Core) | `Nexo.ProfileHost.Bridge` extrae `chrome-extension://<ID>/` del argumento suministrado por Chrome y sobrescribe el campo `extensionId` antes de reenviar; `ProtocolValidator` exige coincidencia contra `authorized-extensions.json`. | `Nexo.ProfileHost.Bridge/Program.cs`, `Nexo.ProfileHost.Core/ProtocolValidator.cs` |
| Control de acceso al Named Pipe | Nombre de pipe acotado al SID del usuario (`nexo-profile-manager-v1-<SID>`), `PipeOptions.CurrentUserOnly` en servidor y cliente, más verificación explícita del SID dueño del proceso cliente mediante `GetNamedPipeClientProcessId` + `OpenProcessToken(TokenUser)`. | `Nexo.ProfileHost.Win32/PipeSecurityHelper.cs`, `Nexo.ProfileHost.Coordinator/PipeServerHost.cs` |
| Validación estricta de mensajes (C#) | Whitelist cerrada de comandos, límite máximo de mensaje (`512 KiB`), regex estrictos para `installationId`, `extensionId`, colores `#RRGGBB`, sanitización de caracteres de control en nombres/avatares y límite máximo de ventanas por mensaje. | `Nexo.ProfileHost.Core/ProtocolValidator.cs` |
| Validación estricta de mensajes (TypeScript) | Validación completa con esquemas **Zod 4** (`OutgoingEnvelopeSchema`, `HostStateSnapshotSchema`, `ProfilePublicViewSchema`, `LocalProfileManagerPrefsSchema`) antes de incorporar cualquier dato al estado de la extensión. | `extension/src/services/profileManagerProtocol.ts` |
| Protección NTFS local | El instalador restringe la ACL de `%LOCALAPPDATA%\NexoProfileManager` exclusivamente al usuario actual de Windows (`FullControl`, herencia deshabilitada). | `installer/profile-manager/install.ps1` |
| Privacidad entre perfiles | Solo se comparten metadatos mínimos autorizados por el usuario: `installationId`, nombre elegido, color, icono, estado de conexión, cantidad numérica de pestañas y geometría de ventana (`left`, `top`, `width`, `height`, `state`). **Jamás** se transmiten URLs, títulos de páginas, contenido DOM ni cookies. | `extension/src/background/profileManagerBridge.ts`, `Nexo.ProfileHost.Win32/WindowModels.cs` |
| Registros técnicos sanitizados | `SanitizedLogger` elimina saltos de línea y caracteres de control (evitando *log injection*), trunca identificadores (`RedactInstallationId`), rota archivos al superar 1 MiB y no registra datos sensibles. | `Nexo.ProfileHost.Core/SanitizedLogger.cs` |
| Protección de ventanas no administradas | Solo se permite ocultar `HWND` verificados como `Chrome_WidgetWin_1` pertenecientes a un navegador soportado y **explícitamente registrados** por el usuario. | `Nexo.ProfileHost.Win32/Win32WindowController.cs`, `Nexo.ProfileHost.Core/ProfileCoordinatorEngine.cs` |

---

## 3. Verificación de permisos en la extensión MV3

El único permiso añadido a `extension/public/manifest.json` es `"nativeMessaging"`. Todos los demás permisos previos (`sidePanel`, `tabs`, `tabGroups`, `storage`, `alarms`, `contextMenus`) se mantienen sin cambios. El almacenamiento del gestor reside en su propia llave aislada `nexo_profile_manager_v1`.
