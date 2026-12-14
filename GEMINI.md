# Reglas del proyecto Nexo

- Toda la comunicación, respuestas, explicaciones, preguntas, comentarios de documentación y textos de la interfaz de usuario deben escribirse siempre en **español**.
- No escribir mensajes ni preguntas en inglés para el usuario.
- Mantener la arquitectura modular y las medidas de seguridad de Electron y Chromium (contextIsolation, sandbox, sin nodeIntegration en contenido remoto, validación estricta de IPC y URLs).
- **Flujo obligatorio de ramas Git (`dev` → `main`):**
  - Todo desarrollo nuevo, corrección o prueba debe realizarse siempre en la rama **`dev`** (o en ramas `feat/*` / `fix/*` que se integren primero en `dev`).
  - La rama **`main`** representa únicamente la versión estable y verificada. Nunca desarrollar ni hacer commits directos de trabajo en progreso sobre `main`.
  - Promover de `dev` a `main` únicamente cuando los cambios hayan pasado todas las pruebas (`npm run git:promote` o Pull Request `dev → main`).
