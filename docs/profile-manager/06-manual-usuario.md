# Manual de usuario — Gestor unificado de perfiles de Nexo

## 1. ¿Cómo funciona?

El **Gestor unificado de perfiles** te permite trabajar con múltiples perfiles reales de Google Chrome (por ejemplo *Trabajo*, *Personal*, *QA*, *Clientes*) manteniendo **una sola ventana visible a la vez** en la barra de tareas de Windows, sin mezclar sesiones, cookies, favoritos ni pestañas.

Cada perfil sigue siendo un perfil real e independiente de Chrome: al cambiar de perfil, el gestor simplemente **muestra y activa** la ventana del perfil elegido y **oculta** (sin cerrar) las ventanas de los otros perfiles registrados.

---

## 2. Selector compacto de perfiles

En la parte inferior del panel lateral Nexo (justo encima de la barra de Espacios) verás una franja compacta de una sola fila con los perfiles registrados:

- **Icono/avatar y color:** identifica visualmente cada perfil.
- **Nombre del perfil:** personalizable desde configuración.
- **Contador de pestañas:** opcional (activable o desactivable en configuración).
- **Indicador de estado:**
  - Punto **verde**: perfil activo actualmente.
  - Punto **ámbar**: perfil conectado e inactivo (listo para cambiar en 1 clic).
  - Punto **gris**: perfil desconectado (su ventana de Chrome está cerrada).

### Cambiar de perfil manualmente
Haz clic en cualquier perfil conectado en la franja compacta o búscala con `Ctrl+K` (*Perfil: ...*).

- El cambio ocurre **únicamente cuando tú lo solicitas**.
- Las notificaciones, nuevas pestañas o cargas en segundo plano de otros perfiles **nunca te cambiarán de perfil automáticamente**.
- Al regresar a un perfil, todas sus pestañas, pestañas fijadas, Favoritos 3×3, espacios de trabajo, colecciones, herramientas y la última pestaña seleccionada siguen exactamente donde las dejaste.

---

## 3. Modos de administración de ventanas

Accesibles desde `⋯` → **Gestor de perfiles** (`Alt+P`), la paleta `Ctrl+K` o el icono de Nexo en la **Bandeja del Sistema de Windows**:

1. **Modo unificado:** al cambiar de perfil, muestra la ventana elegida y oculta las demás ventanas registradas, reduciendo los iconos en la barra de tareas de Windows. Las ventanas de perfiles **no registrados** nunca se ocultan.
2. **Modo tradicional:** Chrome funciona normalmente con todas las ventanas visibles a la vez.
3. **Modo recuperación:** restaura de inmediato todas las ventanas administradas.

Además dispones de la acción rápida **Mostrar todas** (icono de ojo en la barra compacta o `Ctrl+K`) para visualizar temporalmente todas las ventanas sin abandonar tu configuración de Modo Unificado.

---

## 4. Configuración disponible (`Alt+P`)

Desde el modal **Gestor unificado de perfiles** puedes:
- **Activar o desactivar** el gestor (al desactivarlo se restauran todas las ventanas).
- **Registrar explícitamente** el perfil actual o quitar cualquier perfil registrado.
- **Editar** nombre, color e icono de cada perfil y **reordenar** su posición (flechas subir/bajar).
- **Mostrar u ocultar contadores** de pestañas en la barra compacta.
- **Restaurar todas las ventanas** con un botón directo.
- **Consultar el estado** del componente nativo (`Profile Manager Host`), copiar el ID de extensión y reconectar.
- **Configurar el inicio automático con Windows** (bajo tu usuario, sin administrador).
- **Elegir el comportamiento al iniciar Chrome** (*Mantener todas visibles*, *Preparar modo unificado* o *Iniciar en modo tradicional*).
- **Configurar atajos de teclado globales** abriendo `chrome://extensions/shortcuts` (incluye los comandos `Restaurar todas las ventanas de perfiles` y `Abrir configuración del Gestor unificado de perfiles`).

---

## 5. Recuperación independiente desde la Bandeja del Sistema

El icono azul **N** de Nexo en la **Bandeja del Sistema de Windows** (junto al reloj) funciona independientemente de Chrome:

- **Doble clic** sobre el icono: restaura inmediatamente todas las ventanas ocultas.
- **Clic derecho**:
  - Cambiar manualmente a cualquier perfil conectado.
  - **Restaurar todas las ventanas (Recuperación)**.
  - Alternar entre Modo Unificado y Modo Tradicional.
  - **Salir (restaurando todas las ventanas)**.

En caso de cierre de sesión/reinicio de Windows, caída inesperada o desinstalación, el sistema restaura automáticamente todas las ventanas administradas para que ninguna quede oculta permanentemente.
