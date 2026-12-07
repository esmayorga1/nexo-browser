# Flujo de trabajo con ramas `dev` y `main`

Este repositorio utiliza un modelo simple y seguro de **dos ramas permanentes**:

| Rama | Propósito | Regla de uso |
| --- | --- | --- |
| **`dev`** | **Desarrollo activo** | Rama diaria de trabajo. Todo desarrollo nuevo, prueba o mejora se hace y se confirma aquí. |
| **`main`** | **Versión estable** | Solo recibe cambios ya terminados y verificados provenientes de `dev`. |

---

## 1. Trabajo diario (siempre en `dev`)

```powershell
# Sincronizar ramas locales con GitHub y posicionarte en dev
npm run git:sync

# Trabajar, probar y confirmar tus cambios en dev
git add -A
git commit -m "feat: descripción clara del cambio"
git push origin dev
```

---

## 2. Pasar cambios terminados y probados a `main` (estable)

### Opción A — Comando automático seguro (recomendado)
Ejecuta desde la rama `dev`:

```powershell
npm run git:promote
```

Este comando hace automáticamente:
1. Verifica que estés en `dev` sin cambios pendientes.
2. Ejecuta **todas las pruebas y compilaciones** (`typecheck`, `ext:typecheck`, `ext:build`, `Vitest` y `.NET 8`). Si algo falla, **no toca `main`**.
3. Fusiona `dev` en `main` (`--no-ff`) dejando registro claro de la liberación.
4. Publica `main` en GitHub (`origin`).
5. Regresa automáticamente tu entorno a la rama `dev` para evitar commits accidentales en `main`.

### Opción B — Pull Request en GitHub
1. Sube tus cambios a `dev` (`git push origin dev`).
2. Abre un Pull Request en GitHub con base `main` ← comparar `dev`.
3. Espera a que el workflow **CI — Verificación de ramas dev y main** (`.github/workflows/ci.yml`) esté en verde y haz merge.
4. Ejecuta `npm run git:sync` localmente para actualizar ambas ramas y seguir trabajando en `dev`.

---

## 3. Recomendación en GitHub (protección de `main`)

En **GitHub → Settings → Branches → Add branch protection rule** para `main`:
- Activa **Require status checks to pass before merging** seleccionando los checks de CI (`TypeScript, Extensión MV3 y Vitest` y `Profile Manager Host (.NET 8 Windows)`).
- Opcionalmente activa **Require a pull request before merging** si quieres impedir cualquier `push` directo a `main`.
