# Nexo — Extensión de Panel Lateral (Chrome / Edge / Brave)

Extensión Manifest V3 que lleva el flujo de productividad de **Nexo** directamente al panel lateral (`chrome.sidePanel`) de **Google Chrome**, **Microsoft Edge** o **Brave**, manteniendo 100 % de compatibilidad con Google Sign-In, Gmail, ChatGPT, Notion, Passkeys y todas tus extensiones.

## Funcionalidades incluidas

- **Espacios de trabajo**: cambia de contexto entre espacios (guardando y restaurando pestañas y colecciones sin perder nada).
- **Pestañas verticales y colecciones ocultables**: trabaja sobre los grupos nativos de Chrome (`chrome.tabGroups`), oculta colecciones completas para liberar RAM (bandeja **Ocultas**), activa **Mostrar solo esta colección** y restáuralas en 1 clic.
- **Biblioteca personal de Herramientas**: guarda la pestaña actual en 1 clic, organiza por categorías personalizables con colores y **exporta/importa JSON** 100 % compatible con Nexo Desktop (`format: "nexo-tools-library"`).
- **Paleta de comandos rápida (`Ctrl+K` / `Ctrl+Shift+K`)**: busca al instante entre pestañas abiertas, colecciones ocultas, espacios, herramientas y acciones rápidas.
- **Ahorro de memoria (`chrome.tabs.discard`)**: suspende pestañas inactivas manualmente o con auto-suspensión configurable (protegiendo activas, fijadas y con audio).

## Cómo compilar

Desde la raíz del repositorio:

```bash
npm run ext:build
```

Esto genera la carpeta lista para cargar en `extension/dist/`.

## Cómo instalar en Chrome, Edge o Brave (Modo desarrollador)

1. Abre `chrome://extensions` (en Edge: `edge://extensions`, en Brave: `brave://extensions`).
2. Activa **Modo de desarrollador** (esquina superior derecha).
3. Haz clic en **Cargar descomprimida** (*Load unpacked*) y selecciona la carpeta:
   `extension/dist`
4. Fija el ícono de **Nexo** en la barra superior del navegador y haz clic en él (o pulsa `Alt+Shift+N`) para abrir el panel lateral.
