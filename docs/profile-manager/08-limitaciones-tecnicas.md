# Registro de limitaciones técnicas y alternativas aplicadas

De acuerdo con la metodología de ingeniería del proyecto, se documentan con transparencia todas las restricciones reales impuestas por Google Chrome Manifest V3 y Microsoft Windows, junto con la alternativa técnica viable adoptada en cada caso.

---

## 1. Chrome no permite insertar controles en su barra nativa de título o pestañas
- **Limitación:** Las APIs oficiales de Chrome Manifest V3 no permiten inyectar botones ni selectores de perfil en la interfaz cromada superior de Chrome.
- **Alternativa adoptada:** Integración del selector compacto `ProfileSelectorBar` (~34 px, una sola fila) dentro del Side Panel existente de Nexo, más acceso por paleta `Ctrl+K`, atajo `Alt+P` y menú de Bandeja del Sistema de Windows.

## 2. Límite máximo de 4 atajos sugeridos (`suggested_key`) en Chrome Manifest V3
- **Limitación:** Chrome rechaza cargar una extensión que declare más de 4 comandos con `suggested_key` en `manifest.json`. La extensión Nexo ya utilizaba los 4 cupos (`Alt+B`, `Ctrl+Shift+K`, `Alt+Q`, `Alt+Shift+Q`).
- **Alternativa adoptada:** Los comandos globales nuevos (`restore-all-profile-windows` y `open-profile-settings`) se declararon en `manifest.json` **sin `suggested_key`** para que el usuario pueda asignarles cualquier combinación en `chrome://extensions/shortcuts`, y dentro del panel lateral se añadió `Alt+P` junto con todos los comandos en `Ctrl+K`.

## 3. Arquitectura compartida de un solo proceso `chrome.exe` para múltiples perfiles
- **Limitación:** Verificado en la PoC real: varios perfiles bajo el mismo directorio `User Data` comparten el mismo PID `chrome.exe` y pueden presentar exactamente el mismo rectángulo `Rect` (por ejemplo, si ambos están maximizados en el mismo monitor).
- **Alternativa adoptada (sin usar títulos):** Vinculación primaria inequívoca por foco exclusivo (`focused: true` ↔ `GetForegroundWindow()`), caché inmutable por `HWND`, exclusión de `HWND` ya asignados y desempate geométrico ajustado por DPI. Si dos ventanas aún sin vincular tienen geometría idéntica, el gestor no adivina: espera a que el usuario enfoque esa ventana una vez para vincularla con certeza.

## 4. Restricciones de Windows sobre `SetForegroundWindow`
- **Limitación:** Por seguridad del escritorio de Windows, un proceso en segundo plano puede tener restringido robar el foco de otra aplicación activa (observado en la PoC como `RESTORED_WITHOUT_FOCUS` al lanzarse desde consola).
- **Alternativa adoptada:** El cambio siempre restaura y verifica `IsWindowVisible(targetHwnd) == true` **antes** de ocultar la ventana anterior. Si Windows restringe la activación del foco, la ventana destino igual queda visible y en la barra de tareas, nunca dejando al usuario sin ventanas visibles; además se aplica `AllowSetForegroundWindow` + `AttachThreadInput` controlado.

## 5. Alcance de instalación y registro explícito por perfil
- **Limitación:** Chrome aísla cada perfil por diseño; una extensión instalada en el Perfil A no puede instalarse automáticamente ni descubrir ventanas del Perfil B si este no tiene la extensión instalada.
- **Alternativa adoptada:** La extensión debe cargarse en cada perfil que el usuario desee gestionar y registrarse explícitamente desde `Gestor de perfiles`. Los perfiles que no tengan la extensión o no estén registrados nunca se ocultan.

## 6. Suspensión de pestañas inactivas y formularios web sin guardar
- **Limitación:** La API `chrome.tabs.discard` no expone desde el Service Worker si un formulario HTML interno de una página remota tiene texto sin guardar sin inyectar content scripts en todas las páginas.
- **Alternativa adoptada:** La suspensión automática es estrictamente opcional (`autoSuspendMinutes`, configurable en `MemorySaverBar`) y excluye por defecto pestañas activas, fijadas, con reproducción de audio (`audible`), URLs internas y videollamadas conocidas (`meet.google.com`, `teams.microsoft.com`, `zoom.us`), sin inyectar scripts invasivos en sitios web.

## 7. Dependencia de .NET 8 Desktop Runtime en Windows
- **Limitación:** El empaquetado ligero por defecto (`build-package.ps1`) produce binarios compactos (~140 KB cada uno) que requieren `.NET 8 Desktop Runtime` en la máquina destino.
- **Alternativa adoptada:** `build-package.ps1 -SelfContained` permite generar una distribución autocontenida `win-x64` que no requiere preinstalar .NET en equipos destino.

## 8. Ventanas cerradas manualmente mientras estaban ocultas o perfiles cerrados
- **Limitación:** Si el usuario cierra todo Chrome desde el Administrador de tareas o desde otro perfil, el `HWND` previo deja de existir al reabrir Chrome.
- **Alternativa adoptada:** `PruneInvalidBindingsLocked` valida `IsValidBrowserWindow(hwnd)` en cada operación y limpia automáticamente HWNDs obsoletos; al reabrirse el perfil, la extensión se reconecta por Native Messaging y reenlaza sus nuevas ventanas automáticamente.
