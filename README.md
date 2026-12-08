# Culturas Vivas

Aplicación web inmersiva (A-Frame + TypeScript + Vite + Vercel Serverless + Turso/libSQL + Cloudflare R2) para explorar la exposición cultural de los pueblos originarios de Nayarit (**Wixárika, Naayeri, O'dam y Mexicanero**) de la Biblioteca Pública Central Estatal Solón Argüello, en visor VR mecánico (Cardboard / Homido Grab) o en modo táctil 2D, junto con un panel administrativo `/admin` para gestión de multimedia, listas musicales, usuarios y telemetría anónima.

## Requisitos

- **Node.js `>= 22.12.0`** (requerido por Vite 8 y Vitest 5)
- **Git**
- Cuenta de **Turso** (base de datos SQLite/libSQL)
- Bucket de **Cloudflare R2** (almacenamiento de fotos, videos MP4, portadas de portales y pistas MP3)

## Instalación

```bash
git clone https://github.com/josa018/culturas-vivas.git
cd culturas-vivas
npm install
```

Copia `.env.example` a `.env.local` (no se sube a Git) y configura las variables requeridas:

| Variable                | Obligatoria | Descripción                                                            |
| ----------------------- | ----------- | ---------------------------------------------------------------------- |
| `TURSO_DATABASE_URL`    | Sí          | URL libSQL de Turso (`libsql://...`)                                   |
| `TURSO_AUTH_TOKEN`      | Sí (remoto) | Token de autenticación de Turso                                        |
| `ADMIN_JWT_SECRET`      | Sí          | Clave secreta HS256 para JWT del panel `/admin` (mínimo 32 caracteres) |
| `MEDIA_STORAGE_DRIVER`  | Sí          | Driver de almacenamiento (`r2`)                                        |
| `MEDIA_PUBLIC_BASE_URL` | Sí          | URL pública del bucket R2 (`https://pub-...r2.dev` o dominio propio)   |
| `R2_ACCOUNT_ID`         | Sí          | ID de cuenta de Cloudflare                                             |
| `R2_ACCESS_KEY_ID`      | Sí          | Access Key ID de R2                                                    |
| `R2_SECRET_ACCESS_KEY`  | Sí          | Secret Access Key de R2                                                |
| `R2_BUCKET_NAME`        | Sí          | Nombre del bucket R2 (ej. `culturas-vivas-media`)                      |
| `ADMIN_SEED_USER`       | Opcional    | Usuario inicial para `scripts/seed-admin.mjs`                          |
| `ADMIN_SEED_PASS`       | Opcional    | Contraseña inicial (mínimo 8 caracteres)                               |
| `ADMIN_SEED_ROLE`       | Opcional    | Rol inicial (`admin` o `librarian`, por defecto `admin`)               |

## Comandos principales

```bash
npm run dev                         # Servidor de desarrollo Vite + middleware local /api/*
npm run build                       # Verificación TypeScript (tsc -b) + bundle de producción + SW
npm run preview                     # Vista previa del build de producción
npm run typecheck                   # Verificación de tipos cliente + API sin emitir archivos
npm test                            # Suite completa de pruebas automatizadas (Vitest)
npm run db:migrate                  # Aplica migraciones SQL pendientes en db/migrations/
npm run db:migrate -- --dry-run     # Muestra tablas y migraciones pendientes sin modificar la BD
npm run db:seed                     # Crea o actualiza el usuario administrador inicial
```

## Estructura del proyecto

- `src/`: Aplicación frontend SPA y experiencia 3D/WebXR
  - `src/experience/`: Escenas A-Frame, stands interactivos, audio espacial/ambiental/música, óptica Cardboard/Homido, HUD holográfico VR y precarga
  - `src/screens/`: Pantallas de visitante (`Splash`, `Welcome`, `Tutorial`, `Experience`, `Exit`, `Survey`)
  - `src/admin/`: Panel curatorial `/admin` (telemetría, encuestas, gestor multimedia, playlists, usuarios y auditoría)
  - `src/pwa/`: Service Worker (`sw.ts`), caché offline y sincronización manual para teléfonos de biblioteca
  - `src/shared/`: Catálogo de salas y matriz de permisos compartidos entre frontend y backend
- `api/`: Vercel Serverless Functions (`/api/media`, `/api/audio`, `/api/session/*`, `/api/survey/submit`, `/api/admin/*`)
- `db/migrations/`: Migraciones SQL numeradas (`000` a `010`)
- `scripts/`: Utilidades operativas (`db-migrate.mjs`, `seed-admin.mjs`, `show-surveys.mjs`, `generate-qr.mjs`)
- `public/`: Activos estáticos de producción (audio CC0, branding, íconos PWA, fuentes `.woff2`, modelo 3D `.glb`, `manifest.webmanifest`)
- `docs/`: Documentación operativa y señalética imprimible (`docs/audio-assets.md`, `docs/signage/qr-culturas-vivas.svg`)
- `tests/`: Pruebas automatizadas en Vitest (`tests/unit/` y `tests/e2e/`)

## Base de datos (Turso / libSQL)

El esquema vive en `db/migrations/` como archivos SQL numerados (`000` a `010`). `npm run db:migrate` aplica únicamente las migraciones pendientes y las registra en `_migrations`.

### Tablas activas

| Tabla                    | Propósito                                                             | Campos principales                                                                                                                            |
| ------------------------ | --------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `visitor_sessions`       | Sesiones anónimas de visitantes y actividad en vivo                   | `id` (UUID), `created_at`, `last_ping`, `ping_count`                                                                                          |
| `access_logs`            | Bitácora anónima de modo de acceso                                    | `id`, `session_uuid`, `device_type`, `mode` (`vr` \| `2d`), `created_at`                                                                      |
| `surveys`                | Encuestas anónimas de satisfacción (1 pregunta + comentario opcional) | `id`, `session_uuid` (único), `rating` (1–5), `feedback`, `created_at`                                                                        |
| `users_admin`            | Cuentas del panel `/admin` con permisos granulares                    | `id`, `username`, `password_hash`, `role`, `is_active`, `permissions_json`, `created_at`, `updated_at`                                        |
| `admin_audit_logs`       | Auditoría de accesos y acciones administrativas                       | `id`, `actor_user_id`, `actor_username`, `action`, `target_type`, `target_id`, `details_json`, `created_at`                                   |
| `room_media_items`       | Fotos y videos (2D y Half-SBS) asignados a stands                     | `id`, `room_id`, `stand_id`, `media_type`, `title`, `creator_name`, `description`, `media_key`, `poster_key`, `file_size_bytes`, `sort_order` |
| `room_portal_covers`     | Portadas personalizadas de portales entre salas                       | `room_id`, `image_key`, `mime_type`, `file_size_bytes`, `updated_at`                                                                          |
| `room_audio_tracks`      | Pistas MP3 por sala cultural y vestíbulo                              | `id`, `room_id`, `title`, `artist`, `media_key`, `mime_type`, `file_size_bytes`, `sort_order`                                                 |
| `room_playlist_settings` | Modo de reproducción (`sequential` / `shuffle`) por sala              | `room_id`, `playback_mode`, `updated_at`                                                                                                      |

> **Privacidad:** No se almacena nombre, correo ni ubicación de los visitantes. Las contraseñas de `users_admin` se guardan únicamente como hashes `bcrypt`.
> **Nota:** Nunca edites una migración ya aplicada en producción; agrega siempre un nuevo archivo numerado (`011_*.sql`, etc.).

### Crear el primer usuario administrador

```bash
node scripts/seed-admin.mjs --username admin --password "TuPasswordSegura123" --role admin
```

También puede ejecutarse leyendo `ADMIN_SEED_USER`, `ADMIN_SEED_PASS` y `ADMIN_SEED_ROLE` desde `.env.local` con `npm run db:seed`.

## Configuración de Cloudflare R2

1. Crea un bucket R2 y habilita acceso público de lectura (dominio `r2.dev` o dominio personalizado) y colócalo en `MEDIA_PUBLIC_BASE_URL`.
2. Configura una regla **CORS** en el bucket que permita los orígenes de producción y desarrollo (`GET`, `PUT`, `HEAD`) con headers `Content-Type` y `Range`, para permitir tanto subidas firmadas desde `/admin` como reproducción de video MP4 con `Range 206` en iOS Safari.
3. Genera un API Token de R2 con permisos de lectura/escritura sobre el bucket y configura `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` y `R2_BUCKET_NAME`.

## Despliegue en Vercel y modo PWA Offline

- El proyecto se despliega directamente en **Vercel** usando `vercel.json` (rewrites para `/api/*` y fallback SPA a `/index.html`).
- Configura todas las variables obligatorias de `.env.example` en _Project Settings → Environment Variables_.
- En producción (`npm run build`), Vite compila `src/pwa/sw.ts` a `dist/sw.js` y genera `dist/precache-manifest.json` únicamente con activos de ejecución.
- Para preparar teléfonos dedicados de la biblioteca para uso sin internet, abre la app, entra al menú **Ajustes** en modo 2D y ejecuta la descarga explícita del paquete offline (no se descarga automáticamente en teléfonos de visitantes casuales).
