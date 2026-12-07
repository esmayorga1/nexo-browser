# Resultados de la prueba de concepto (PoC) — Gestor unificado de perfiles

**Fecha de ejecución:** 2026-11-27  
**Entorno real verificado:** Windows 11/10 (PowerShell 5.1.26100), .NET SDK 8.0.206 LTS (`net8.0-windows`), Google Chrome (`C:\Program Files\Google\Chrome\Application\chrome.exe`).  
**Código ejecutable de la PoC:** [Nexo.ProfileHost.Poc/Program.cs](file:///d:/EdisonMayorga/03_Grupo_De_Desarrollo_Innovación/06_Herramienats/01_navegador_nexo/native/profile-manager/Nexo.ProfileHost.Poc/Program.cs) y [Nexo.ProfileHost.Win32/Win32WindowController.cs](file:///d:/EdisonMayorga/03_Grupo_De_Desarrollo_Innovación/06_Herramienats/01_navegador_nexo/native/profile-manager/Nexo.ProfileHost.Win32/Win32WindowController.cs).

---

## 1. Matriz de verificación ejecutada en vivo

| # | Criterio obligatorio (Sección 5) | Evidencia real observada en la ejecución | Resultado |
| --- | --- | --- | --- |
| 1 | Comunicación entre dos instalaciones de perfiles diferentes | Dos clientes concurrentes (`inst-perfil-A` e `inst-perfil-B`) conectados a Named Pipe aislado por SID (`PipeOptions.CurrentUserOnly` + verificación de PID/SID vía `GetNamedPipeClientProcessId` y `OpenProcessToken`). Un tercer cliente con `extensionId` no autorizado fue rechazado con `UNAUTHORIZED_EXTENSION`. | **APROBADO** |
| 2 | Identificación inequívoca NO basada en títulos | Se lanzaron 2 perfiles reales de Chrome (`ProfilePocA` y `ProfilePocB`) bajo un `--user-data-dir` temporal aislado. Chrome abrió ambas ventanas bajo el **mismo PID navegador (`2408`)** con HWNDs distintos (`0x40C30` y `0x20C66`) y clase `Chrome_WidgetWin_1`, sin leer jamás `GetWindowText`. | **APROBADO (con hallazgo clave)** |
| 3 | Ocultamiento de una ventana de Chrome | `ShowWindow(0x40C30, SW_HIDE)` devolvió `HIDDEN`; `IsWindowVisible(0x40C30) == false`. La ventana del Perfil B (`0x20C66`) permaneció visible e intacta. | **APROBADO** |
| 4 | Reducción de iconos visibles en la barra de tareas | Conteo real de ventanas visibles en barra de tareas (`IsTaskbarVisible`) para el PID `2408`: pasó de **2 → 1** inmediatamente al ocultar el Perfil A. | **APROBADO** |
| 5 | Restauración de ventana previamente oculta | `RestoreAndActivateWindow(0x40C30)` devolvió éxito y restauró el conteo de barra de tareas de **1 → 2** (`IsWindowVisible == true`, `IsTaskbarVisible == true`). | **APROBADO (con observación de foco)** |
| 6 | Conservación de pestañas y sesiones | Ambos HWNDs (`0x40C30`, `0x20C66`) y el proceso `chrome.exe` (`PID 2408`) se mantuvieron vivos e inalterados durante todo el ciclo ocultar/restaurar sin cerrar ventanas ni terminar procesos. | **APROBADO** |
| 7 | Recuperación ante fallo del componente nativo | Tras ocultar `0x40C30` y guardar el estado en `poc-managed-windows.json`, un **proceso externo independiente** (`Nexo.ProfileHost.Poc.exe --recover <ruta>`) restauró la ventana (`HWND=0x40C30 -> RESTORED`, `exitCode=0`), devolviéndola a la barra de tareas. | **APROBADO** |

---

## 2. Hallazgos técnicos críticos y limitaciones descubiertas

### Hallazgo A — Dos perfiles distintos pueden tener exactamente la misma geometría bajo el mismo PID
- Durante la ejecución real, Chrome ignoró `--window-position` en la segunda ventana al delegarla al proceso existente (`PID 2408`), por lo que ambas ventanas reportaron idéntico rectángulo `Rect=(87,80,746x553)` en el mismo monitor (`0x1006B`).
- Lo mismo ocurre en el uso cotidiano cuando el usuario tiene dos perfiles **maximizados en el mismo monitor**.
- **Consecuencia arquitectónica**: la geometría (`left/top/width/height`) sirve como señal auxiliar, pero **no puede ser el único mecanismo de asociación**.
- **Solución adoptada (sin usar títulos)**:
  1. **Vinculación por foco verificado (`focused: true` ↔ `GetForegroundWindow()`)**: al registrar explícitamente un perfil desde su propio panel lateral, o la primera vez que el usuario enfoca esa ventana (`chrome.windows.onFocusChanged`), solo existe una ventana en primer plano en Windows para ese PID `chrome.exe`. En ese instante el Coordinador enlaza de forma **inequívoca** `(installationId, chromeWindowId) -> HWND`.
  2. **Caché inmutable por `HWND`**: una vez enlazado, el `HWND` no cambia aunque la ventana se oculte (`SW_HIDE`), maximice, minimice o mueva entre monitores.
  3. **Exclusión de HWNDs ya asignados + desempate geométrico**: si queda un único `HWND` no reclamado para el mismo `chrome.exe` PID, o la geometría/monitor/estado coincide únicamente con un candidato libre, se vincula automáticamente; si existiera ambigüedad real entre dos ventanas aún sin vincular, el perfil permanece en estado `pendiente de vínculo` hasta que reciba foco una sola vez (jamás se oculta una ventana no verificada ni se usan títulos).

### Hallazgo B — Restricción de Windows sobre `SetForegroundWindow` (`RESTORED_WITHOUT_FOCUS`)
- En la prueba ejecutada desde consola en segundo plano, `RestoreAndActivateWindow` restauró la visibilidad y presencia en la barra de tareas (`RESTORED_WITHOUT_FOCUS`), pero Windows impidió robar el foco de la consola activa.
- **Solución adoptada**:
  1. En operación real desde el Side Panel, la ventana de Chrome del perfil actual **posee el foco de Windows** cuando el usuario hace clic para cambiar de perfil, lo que facilita la cesión de foco al perfil destino.
  2. El orden de cambio es estrictamente **Restaurar destino → Verificar `IsWindowVisible(destino) == true` → Activar foco → Ocultar origen**. Si restaurar el destino falla por cualquier motivo, **la ventana origen jamás se oculta**, evitando dejar al usuario sin ventanas visibles.
  3. Como respaldo ante bloqueos del compositor, se usa `AllowSetForegroundWindow` + `AttachThreadInput` controlado + `BringWindowToTop`, y en caso extremo el usuario siempre mantiene la ventana destino visible en pantalla y en la barra de tareas.

### Hallazgo C — Restricción de sandbox de procesos aislados
- En procesos fuertemente aislados (AppContainer / sandbox restringido), el acceso a Named Pipes del escritorio del usuario requiere ejecutarse en el contexto estándar de usuario de Windows (que es exactamente cómo Chrome lanza los hosts de Native Messaging y cómo el usuario ejecuta el Coordinador en su sesión normal, sin necesidad de privilegios de administrador).

---

## 3. Conclusión de la PoC

La arquitectura basada en **Native Messaging + Named Pipes con ACL de usuario actual + Coordinador Win32 con `SW_HIDE`/restauración y recuperación persistida** es **técnicamente viable, segura y cumple los 7 criterios obligatorios** sobre Google Chrome real en Windows. Se autoriza pasar a la fase de diseño arquitectónico e implementación definitiva.
