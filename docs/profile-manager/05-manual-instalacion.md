# Manual de instalación — Gestor unificado de perfiles de Nexo

## 1. Requisitos previos

- **Sistema operativo:** Windows 10 o Windows 11 (x64).
- **Navegador:** Google Chrome (también compatible con Microsoft Edge y Brave en sus registros `HKCU`).
- **Runtime .NET:** .NET 8 Desktop Runtime (`Microsoft.WindowsDesktop.App 8.x`) o .NET 8 SDK (para compilar desde el código fuente o generar paquete autocontenido con `-SelfContained`).
- **Permisos:** **NO requiere permisos de administrador**. Toda la instalación ocurre en `%LOCALAPPDATA%\NexoProfileManager` y en el registro del usuario actual (`HKCU`).

---

## 2. Paso 1 — Compilar y cargar la extensión Chrome

1. Desde la raíz del repositorio, compila la extensión:
   ```powershell
   npm run ext:build
   ```
2. En **cada perfil de Google Chrome** que desees incluir en el gestor:
   - Abre `chrome://extensions/`.
   - Activa **Modo de desarrollador** (esquina superior derecha).
   - Haz clic en **Cargar descomprimida** y selecciona la carpeta `extension/dist`.
3. Abre la barra lateral Nexo (`Alt+B`), ve al menú `⋯` → **Gestor de perfiles** (`Alt+P`) y haz clic en **Copiar ID** para obtener el identificador de 32 caracteres de la extensión.

> **Nota:** Si cargas la extensión desde la misma ruta local `extension/dist` en todos tus perfiles de Chrome, el ID de extensión será idéntico en todos ellos. Si alguno tuviera un ID distinto (por ejemplo, una instalación separada), puedes ejecutar nuevamente el instalador con ese segundo ID y se añadirá automáticamente a la lista blanca (`allowed_origins`).

---

## 3. Paso 2 — Instalar Profile Manager Host (por usuario)

### Opción rápida (doble clic)
1. Abre la carpeta `installer/profile-manager/`.
2. Ejecuta **`Instalar-Gestor-Perfiles.cmd`**.
3. Pega el ID de extensión de 32 caracteres cuando se solicite.

### Opción por línea de comandos (PowerShell)
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File installer/profile-manager/install.ps1 `
  -ExtensionId "<TU_ID_DE_32_CARACTERES>" `
  -IncludeEdgeAndBrave `
  -EnableAutostart
```

### ¿Qué realiza automáticamente el instalador?
1. Compila y empaqueta `Nexo.ProfileHost.Bridge.exe` y `Nexo.ProfileHost.Coordinator.exe` en modo `Release`.
2. Si existe una versión previa en ejecución, ejecuta `--recover` para restaurar cualquier ventana oculta antes de actualizar.
3. Copia los binarios a `%LOCALAPPDATA%\NexoProfileManager\bin`.
4. Restringe los permisos NTFS de `%LOCALAPPDATA%\NexoProfileManager` al usuario actual de Windows.
5. Genera el manifiesto oficial `%LOCALAPPDATA%\NexoProfileManager\com.nexo.profile_manager.json` y `authorized-extensions.json`.
6. Registra `HKCU\Software\Google\Chrome\NativeMessagingHosts\com.nexo.profile_manager` (y opcionalmente Edge y Brave).
7. Opcionalmente registra el inicio automático del Coordinador en `HKCU\Software\Microsoft\Windows\CurrentVersion\Run`.
8. Inicia el Coordinador en la Bandeja del Sistema y ejecuta `verify.ps1` (`--healthcheck`) para confirmar que el Named Pipe responde `PONG`.

---

## 4. Paso 3 — Verificar conexión y registrar perfiles

1. En cada perfil de Chrome con la extensión Nexo abierta, entra a `⋯` → **Gestor de perfiles** (`Alt+P`) y pulsa **Reconectar** (o recarga la extensión en `chrome://extensions`).
2. Confirma que aparece el indicador verde **Componente nativo conectado · Named Pipe ACL usuario**.
3. Registra explícitamente el perfil asignándole **Nombre**, **Color** e **Icono**.
4. Repite el registro en los demás perfiles que quieras administrar.

También puedes verificar la salud de la instalación en cualquier momento ejecutando `installer/profile-manager/Verificar-Instalacion.cmd`.

---

## 5. Actualización y desinstalación segura

- **Actualizar:** vuelve a ejecutar `Instalar-Gestor-Perfiles.cmd` (o `install.ps1`). Tus perfiles y configuración en `config.json` se conservan intactos.
- **Desinstalar:** ejecuta **`Desinstalar-Gestor-Perfiles.cmd`** (o `uninstall.ps1`).
  - Antes de detener el servicio o eliminar archivos, el desinstalador ejecuta automáticamente `Nexo.ProfileHost.Coordinator.exe --recover` para asegurar que **ninguna ventana quede oculta**.
  - Usa `-PurgeConfig` si también deseas eliminar `config.json` y los registros técnicos locales.
