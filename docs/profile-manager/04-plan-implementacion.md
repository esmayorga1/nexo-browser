# Plan de implementación incremental — Gestor unificado de perfiles

**Rama de trabajo:** `feat/unified-profile-manager`  
**Principio rector:** entregas incrementales verificadas con compilación y pruebas al cierre de cada fase, sin modificar de forma destructiva la rama `main` ni las funcionalidades actuales de la extensión.

---

## Fase 1 — Auditoría inicial y aislamiento de rama (Completada)
- Inspección completa de `extension/`, `manifest.json`, llaves de almacenamiento, permisos, componentes UI y entorno Windows/.NET.
- Creación de la rama `feat/unified-profile-manager` conservando `main` intacta.
- Entregable: `docs/profile-manager/01-auditoria-inicial.md`.

## Fase 2 — Prueba de concepto obligatoria en Windows (Completada)
- Construcción de `Nexo.ProfileHost.Win32` y `Nexo.ProfileHost.Poc` en `.NET 8 LTS`.
- Ejecución real contra dos perfiles aislados de Google Chrome y Named Pipes con ACL por usuario.
- Documentación de resultados reales y limitaciones técnicas descubiertas (`02-resultados-poc.md`).

## Fase 3 — Documentación de arquitectura y plan (Completada)
- Definición formal de la arquitectura `Bridge + Coordinador + Bandeja del Sistema`, protocolo JSON, correlación sin títulos y controles de seguridad.
- Entregables: `03-arquitectura.md` y `04-plan-implementacion.md`.

## Fase 4 — Componente nativo Windows (`native/profile-manager/`)
- Implementar `Nexo.ProfileHost.Core`: modelos de protocolo, validación estricta de comandos y lista blanca de `extensionId`, máquina de estados de modos (`unified`, `traditional`, `recovery`), correlador de ventanas sin títulos, persistencia atómica (`config.json`, `managed-windows.json`), registro de inicio automático en `HKCU\...\Run` y logger sanitizado sin datos sensibles.
- Implementar `Nexo.ProfileHost.Bridge`: host de Native Messaging (framing 4 bytes LE), detección de PID ancestro `chrome.exe`, auto-arranque del Coordinador y cliente Named Pipe.
- Implementar `Nexo.ProfileHost.Coordinator`: aplicación `WinExe` de instancia única (`Mutex` por SID), servidor Named Pipe multi-cliente asíncrono, icono en Bandeja del Sistema (`NotifyIcon`) con menú completo de recuperación y cambio manual, manejo de `SessionEnding`/`ProcessExit` y modo CLI `--recover`.
- Implementar `Nexo.ProfileHost.Tests`: suite automatizada de pruebas unitarias e integración local en C# / .NET 8 (validación de protocolo, allowlist, correlación sin títulos, máquina de estados de modos, recuperación ante caídas y comunicación real por Named Pipe).
- Verificación: `dotnet build` (`0` errores/advertencias) y ejecución de `Nexo.ProfileHost.Tests`.

## Fase 5 — Integración en la extensión Chrome Manifest V3 (`extension/`)
- Actualizar `extension/public/manifest.json` añadiendo únicamente el permiso `"nativeMessaging"` y comandos adicionales sin `suggested_key` (respetando el límite de 4 atajos sugeridos de Chrome MV3).
- Ampliar `extension/src/types/chrome.d.ts` con tipado para `connectNative` y eventos de `chrome.windows`.
- Crear `extension/src/services/profileManagerProtocol.ts` con esquemas Zod, gestión de `installationId` persistente en `nexo_profile_manager_v1` y utilidades puras.
- Actualizar `extension/src/background/service-worker.ts` para gestionar la conexión Native Messaging basada en eventos con reconexión por retroceso exponencial y comunicación limpia con el Side Panel.
- Ampliar `extension/src/store/useNexoExtensionStore.ts` con acciones del Gestor de Perfiles sin afectar favoritos, pestañas, espacios, herramientas, MRU ni respaldo `.json`.
- Crear `ProfileSelectorBar.tsx` (selector compacto integrado) y `ProfileSettingsModal.tsx` (configuración completa de la Sección 12).
- Integrar accesos en `App.tsx` (menú `⋯`) y `CommandPalette.tsx` (`Ctrl+K`).
- Añadir pruebas unitarias en `tests/unit/profile-manager.test.ts`.
- Verificación: `npm run typecheck`, `npm run ext:typecheck`, `npm run ext:build` y `npm test`.

## Fase 6 — Instalador y desinstalador por usuario para Windows (`installer/profile-manager/`)
- Script de compilación/empaquetado autocontenido (`build-release.ps1`).
- Instalador interactivo/automatizable por usuario (`install.ps1` + lanzador `Instalar-Gestor-Perfiles.cmd`) sin permisos de administrador: copia binarios a `%LOCALAPPDATA%\NexoProfileManager`, genera manifiesto `com.nexo.profile_manager.json` con el ID de extensión validado, registra `HKCU\Software\Google\Chrome\NativeMessagingHosts\com.nexo.profile_manager` (y opcionalmente Edge/Brave), configura inicio automático opcional y ejecuta verificación de salud contra el Coordinador.
- Desinstalador seguro (`uninstall.ps1` + `Desinstalar-Gestor-Perfiles.cmd`): ejecuta primero `--recover` para restaurar todas las ventanas ocultas antes de detener el Coordinador y limpiar el registro `HKCU` y los binarios.
- Verificación: prueba automatizada de empaquetado, validación de manifiesto y comprobación de ciclo de verificación.

## Fase 7 — Documentación operativa, seguridad y matriz de pruebas de aceptación
- Redactar manual de instalación (`05-manual-instalacion.md`), manual de usuario (`06-manual-usuario.md`), documentación de seguridad (`07-seguridad.md`), registro de limitaciones técnicas (`08-limitaciones-tecnicas.md`), guía de compilación y mantenimiento (`09-compilacion-y-mantenimiento.md`) y reporte honesto de pruebas de aceptación (`10-pruebas-aceptacion.md`).
- Ejecutar validación completa de todas las suites (.NET + Vitest + TypeScript + Vite builds) y confirmar árbol limpio en `feat/unified-profile-manager`.
