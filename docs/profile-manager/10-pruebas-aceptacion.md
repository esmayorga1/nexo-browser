# Informe de pruebas y matriz de aceptación

**Fecha de verificación:** 2026-11-27  
**Rama verificada:** `feat/unified-profile-manager`  
**Compromiso de veracidad:** este informe distingue estrictamente entre **(A) pruebas reales ejecutadas y aprobadas** en este entorno (automatizadas y en vivo contra Google Chrome) y **(B) verificaciones manuales pendientes** que requieren interacción física del usuario en su sesión real (como múltiples monitores físicos, 8 perfiles reales cargados con la extensión o reinicio completo de Windows).

---

## 1. Resumen de pruebas reales ejecutadas

| Suite / Prueba ejecutada | Comando / Artefacto | Resultado real |
| --- | --- | --- |
| Prueba de concepto en vivo en Windows (Chrome real + Named Pipe ACL + `--recover`) | `Nexo.ProfileHost.Poc.exe` | **APROBADA** (7/7 criterios: comunicación 2 perfiles + rechazo no autorizado, identificación sin títulos bajo mismo PID `2408`, ocultamiento `SW_HIDE`, reducción barra de tareas `2 -> 1`, restauración `1 -> 2`, conservación de proceso/HWNDs, recuperación externa `--recover`) |
| Compilación solución .NET 8 LTS (6 proyectos) | `dotnet build native/profile-manager/Nexo.ProfileManager.sln -c Release -m:1` | **APROBADA** (0 errores, 0 advertencias) |
| Suite automatizada C# / .NET 8 (`Profile Manager Host`) | `Nexo.ProfileHost.Tests.exe` | **APROBADA** (10/10 baterías) |
| Verificación de tipos TypeScript (App Electron + Extensión MV3) | `npm run typecheck` y `npm run ext:typecheck` | **APROBADA** (0 errores) |
| Compilación de producción Extensión Chrome MV3 | `npm run ext:build` | **APROBADA** (`extension/dist` generada limpiamente) |
| Suite automatizada Vitest (regresión completa + gestor de perfiles) | `npm test` | **APROBADA** (13/13 archivos, 171/171 pruebas) |
| Validación sintáctica AST + empaquetado Release instalador Windows | `installer/profile-manager/build-package.ps1` | **APROBADA** (4/4 `.ps1` válidos en PowerShell 5.1; binarios `Bridge.exe` y `Coordinator.exe` empaquetados) |

---

## 2. Matriz de criterios de aceptación (Sección 17)

| Criterio de aceptación | Estado real | Evidencia ejecutada / Procedimiento manual pendiente |
| --- | --- | --- |
| Funcionamiento con **2 perfiles** | **Verificado (en vivo + automatizado)** | PoC real con 2 perfiles aislados de Chrome (`ProfilePocA`, `ProfilePocB`) + `TestMultiProfileSwitching2_4_8` (grupo 2). |
| Funcionamiento con **4 y 8 perfiles** | **Verificado en lógica automatizada / Pendiente prueba manual en Chrome real** | Verificado en `Nexo.ProfileHost.Tests` (`TestMultiProfileSwitching2_4_8` con 4 y 8 perfiles + ventana externa no registrada). **Pendiente:** cargar la extensión manualmente en 4 y 8 perfiles reales de Chrome del usuario y alternar entre ellos. |
| Cambio manual entre perfiles | **Verificado (automatizado + PoC)** | Probado en `ProfileCoordinatorEngine` y `Nexo.ProfileHost.Poc`. |
| Conservación de sesiones y pestañas | **Verificado (PoC + pruebas unitarias)** | En PoC ambos HWNDs y el proceso Chrome `PID 2408` permanecieron intactos durante ocultar/restaurar; pruebas de respaldo/sesión (`171/171`) sin regresiones. **Pendiente:** validar sesiones autenticadas reales (correo/SSO) en perfiles del usuario tras múltiples cambios. |
| Independencia de pestañas fijadas y favoritas | **Verificado (arquitectura + pruebas unitarias)** | Almacenamiento aislado por perfil de Chrome + llave dedicada `nexo_profile_manager_v1` separada de `nexo_favorites_v1` y `nexo_extension_state_v1` (`tests/unit/profile-manager.test.ts` y `favorites-and-sessions.test.ts`). |
| Ausencia de cambios automáticos de perfil | **Verificado (automatizado)** | `TestNoAutomaticSwitchOnBackgroundEvents` confirma que `sync_state` en segundo plano jamás cambia `activeProfileId` ni la visibilidad de ventanas. |
| Ocultamiento y restauración de ventanas | **Verificado en vivo en Windows** | PoC real sobre `Chrome_WidgetWin_1`: `SW_HIDE` → `IsWindowVisible=false` → `RestoreAndActivateWindow` → `IsWindowVisible=true`. |
| Reducción efectiva del desorden en la barra de tareas | **Verificado en vivo en Windows** | PoC real sobre PID `2408`: conteo `IsTaskbarVisible` pasó de **2 → 1** al ocultar y volvió a **2** al restaurar. |
| Funcionamiento con ventanas maximizadas | **Verificado en lógica automatizada / Pendiente prueba visual manual** | `TestMaximizedAndMultiMonitorPreservation` valida guardado de `SavedWindowPlacement.WasMaximized` y restauración con `SW_SHOWMAXIMIZED`. **Pendiente:** verificar visualmente en escritorio real con 2 perfiles maximizados. |
| Funcionamiento con múltiples monitores | **Verificado en lógica automatizada / Pendiente prueba física manual** | `Win32WindowController` registra `MonitorFromWindow` y `WINDOWPLACEMENT`, validado en `TestMaximizedAndMultiMonitorPreservation`. **Pendiente:** prueba manual en estación con 2+ monitores físicos y diferentes escalas DPI (100 % / 125 % / 150 %). |
| Recuperación después de fallos | **Verificado en vivo + automatizado** | PoC real con proceso externo `--recover` restauró `HWND=0x40C30` tras fallo simulado; `TestDisconnectAndCrashRecovery` validó recuperación en arranque y desconexión de perfil activo. |
| Desactivación del componente | **Verificado (automatizado)** | `TestWindowModesAndDisable` confirma que desactivar el gestor restaura de inmediato todas las ventanas ocultas. |
| Reinicio / cierre de sesión de Windows | **Implementado / Pendiente prueba manual de reinicio real** | Implementado manejador `SystemEvents.SessionEnding` en `TrayApplicationContext` y recuperación automática en arranque desde `managed-windows.json`. **Pendiente:** probar un cierre de sesión/reinicio real de Windows con ventanas ocultas. |
| Compatibilidad con funcionalidades existentes | **Verificado (automatizado)** | Las 166 pruebas existentes (Favoritos 3×3, Espacios, Colecciones, Herramientas, MRU, Respaldo JSON, Validación, Seguridad) + 5 nuevas pruebas (`171/171`) pasan sin regresiones. |

---

## 3. Lista rápida de validación manual recomendada para el usuario

Una vez ejecutado `installer/profile-manager/Instalar-Gestor-Perfiles.cmd`:
1. Cargar `extension/dist` en 2, 4 y 8 perfiles reales de Chrome y registrar cada perfil desde `Alt+P`.
2. Abrir sesiones autenticadas, favoritos y pestañas fijadas distintas en cada perfil y alternar en **Modo unificado** confirmando que solo aparece 1 icono en la barra de tareas y que el contenido de cada perfil queda aislado.
3. Probar maximizando ventanas en un segundo monitor físico con distinta escala DPI.
4. Probar recuperación desde la Bandeja del Sistema (doble clic en el icono **N** → *Restaurar todas las ventanas*) y tras cerrar sesión o reiniciar Windows.
