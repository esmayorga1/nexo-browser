# Guía de compilación y mantenimiento

## 1. Requisitos de desarrollo

- **Node.js** 20+ y **npm** (para la extensión Chrome MV3 y pruebas Vitest).
- **.NET SDK 8.0 LTS** con `Microsoft.WindowsDesktop.App 8.x` (para `Profile Manager Host` y pruebas .NET).
- **Windows 10/11** con PowerShell 5.1+ (para el instalador y las APIs Win32).

---

## 2. Estructura de carpetas del Gestor de Perfiles

```text
extension/
  public/manifest.json                                 # Permiso nativeMessaging y comandos
  src/background/profileManagerBridge.ts               # Cliente Native Messaging basado en eventos
  src/background/service-worker.ts                     # Integración ligera con eventos tabs/windows
  src/services/profileManagerProtocol.ts               # Esquemas Zod 4 y llave nexo_profile_manager_v1
  src/store/useProfileManagerStore.ts                  # Estado Zustand desacoplado
  src/sidepanel/components/ProfileAvatarIcon.tsx       # Iconos/avatares de perfil
  src/sidepanel/components/ProfileSelectorBar.tsx      # Selector compacto integrado (~34 px)
  src/sidepanel/components/ProfileSettingsModal.tsx    # Configuración completa (Sección 12)

native/profile-manager/
  Nexo.ProfileManager.sln                              # Solución .NET 8 LTS (6 proyectos)
  NuGet.Config                                         # Build determinista sin paquetes externos
  Nexo.ProfileHost.Win32/                              # P/Invoke Win32 + PipeSecurityHelper
  Nexo.ProfileHost.Core/                               # Motor, correlador sin títulos, validación, logs
  Nexo.ProfileHost.Bridge/                             # Host Native Messaging (stdin/stdout 4B LE)
  Nexo.ProfileHost.Coordinator/                        # Coordinador único + Bandeja del Sistema
  Nexo.ProfileHost.Poc/                                # Prueba de concepto ejecutable en vivo
  Nexo.ProfileHost.Tests/                              # Suite automatizada en C# (10 baterías)

installer/profile-manager/
  build-package.ps1                                    # Compila y empaqueta binarios Release
  install.ps1 / Instalar-Gestor-Perfiles.cmd           # Instalador/actualizador por usuario (HKCU)
  verify.ps1 / Verificar-Instalacion.cmd               # Verificación de registro y Named Pipe
  uninstall.ps1 / Desinstalar-Gestor-Perfiles.cmd      # Desinstalador seguro con --recover previo

docs/profile-manager/
  01-auditoria-inicial.md ... 10-pruebas-aceptacion.md # Documentación completa del proyecto
```

---

## 3. Comandos de compilación y pruebas

### Extensión Chrome MV3 y aplicación Nexo
```powershell
npm run typecheck          # Verificación TypeScript de la app Electron
npm run ext:typecheck      # Verificación TypeScript de la extensión Chrome
npm run ext:build          # Genera extension/dist lista para Chrome
npm test                   # Ejecuta todas las pruebas Vitest (13 archivos, 171 pruebas)
```

### Componente nativo Windows (.NET 8 LTS)
```powershell
npm run profile-host:build    # Compila los 6 proyectos de Nexo.ProfileManager.sln en Release
npm run profile-host:test     # Ejecuta las 10 baterías automatizadas de Nexo.ProfileHost.Tests
npm run profile-host:package  # Empaqueta Bridge y Coordinator en installer/profile-manager/dist
```

Para generar un paquete autocontenido `win-x64` (sin depender de .NET 8 Runtime instalado):
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File installer/profile-manager/build-package.ps1 -SelfContained
```

### Prueba de concepto en vivo contra Chrome real
```powershell
dotnet run --project native/profile-manager/Nexo.ProfileHost.Poc/Nexo.ProfileHost.Poc.csproj -c Release
```
> Abre 2 perfiles temporales aislados en `%TEMP%` sin tocar los perfiles personales de Chrome y los elimina automáticamente al terminar.

---

## 4. Rutas en tiempo de ejecución (usuario actual)

- **Binarios instalados:** `%LOCALAPPDATA%\NexoProfileManager\bin\`
- **Manifiesto Native Messaging:** `%LOCALAPPDATA%\NexoProfileManager\com.nexo.profile_manager.json`
- **Lista blanca de extensiones:** `%LOCALAPPDATA%\NexoProfileManager\authorized-extensions.json`
- **Configuración de perfiles:** `%LOCALAPPDATA%\NexoProfileManager\config.json`
- **Respaldo de ventanas ocultas (recuperación):** `%LOCALAPPDATA%\NexoProfileManager\managed-windows.json`
- **Registro técnico sanitizado:** `%LOCALAPPDATA%\NexoProfileManager\logs\profile-manager-host.log`
- **Clave HKCU Chrome:** `HKCU\Software\Google\Chrome\NativeMessagingHosts\com.nexo.profile_manager`
- **Clave HKCU inicio automático:** `HKCU\Software\Microsoft\Windows\CurrentVersion\Run\NexoProfileManagerCoordinator`

---

## 5. Buenas prácticas de mantenimiento

1. **Evolución del protocolo:** cualquier comando o campo nuevo debe actualizarse de forma sincronizada en `Nexo.ProfileHost.Core/ProtocolModels.cs`, `ProtocolValidator.cs` y `extension/src/services/profileManagerProtocol.ts`, agregando pruebas en ambas suites (`Nexo.ProfileHost.Tests` y `tests/unit/profile-manager.test.ts`).
2. **Privacidad inviolable:** jamás incluir `tab.url`, `tab.title`, cookies o encabezados en los mensajes hacia `Profile Manager Host` ni en `SanitizedLogger`.
3. **Regla de oro de recuperación:** toda nueva operación que oculte una ventana debe persistir su `SavedWindowPlacement` en `managed-windows.json` y restaurarla siempre que ocurra una desconexión crítica, desactivación o cierre.
