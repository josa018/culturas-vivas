# Culturas Vivas

WebApp inmersiva (A-Frame + Vite + TypeScript) para explorar la exposición
cultural de la Biblioteca Pública de la Alameda con visor mecánico o en modo 2D.

## Requisitos
- Node 18 o superior
- Git

## Instalación
```bash
git clone https://github.com/josa018/culturas-vivas.git
cd culturas-vivas
npm install
```

## Desarrollo
```bash
npm run dev
```

## Build
```bash
npm run build
```

## Visores en iPhone y Android

- Abre el sitio por **HTTPS** (en iPhone se recomienda Safari, no el navegador
  integrado de WhatsApp/Instagram). Selecciona visor y pulsa el botón de inicio.
- En iOS, acepta el permiso de movimiento y orientación. La solicitud se inicia
  desde ese toque; no requiere permisos de cámara ni micrófono.
- El cambio a vista doble espera a que cierre el diálogo de permisos. En iOS no
  se solicita pantalla completa al mismo tiempo. Las dos vistas se dibujan en
  una sola pasada de Three.js, con resolución ajustada a la densidad de pantalla.
- Los celulares sin WebXR usan dos vistas, una por ojo, con el giroscopio y las
  mismas capas de contenido estéreo. Los visores WebXR mantienen su flujo nativo.
- Desactiva el bloqueo de rotación y gira el teléfono horizontalmente. Safari
  en iPhone puede no permitir pantalla completa ni bloqueo de orientación;
  la vista doble funciona sin esas APIs.
- Si deniegas el permiso, usa **Activar movimiento** para reintentar. Si Safari
  conserva la denegación, revisa sus permisos del sitio o recarga. **Salir / modo
  táctil** abre el menú de salida, donde puedes cambiar a 2D.

### Validación manual en dispositivo real

1. En Safari iOS, con permisos del sitio restablecidos, iniciar visor y comprobar
   que aparece la solicitud nativa. Aceptar y comprobar que ambas vistas siguen
   el movimiento, incluidos los cambios de orientación vertical/horizontal.
2. Comprobar imágenes y videos SBS (una mitad por ojo), selección por mirada,
   cambio de sala, salida, regreso al visor y cambio a 2D sin vista dividida residual.
3. Repetir denegando permisos: debe aparecer una explicación, funcionar el botón
  de reintento y permitir salir hacia modo táctil sin bloquear la navegación.
   Dejar abierto el diálogo varios segundos antes de aceptar y comprobar que el
   visor inicia sin recargar. Repetir tras bloquear/desbloquear el teléfono o
   cambiar de aplicación: el visor debe volver a dibujar al recuperar la página.
4. Repetir en Chrome Android sin WebXR y en un visor WebXR compatible. La emulación
   de escritorio no valida el diálogo nativo ni los sensores físicos de iOS.

Pruebas automáticas: `npx vitest run tests/unit/mobile_viewer.test.ts`.

## Estructura
- `src/`: código de la aplicación (componentes y escenas)
- `public/assets/`: texturas 360°, íconos y audio
- `public/data/`: contrato JSON de la encuesta y ejemplos
- `api/`: endpoints (pendiente)
- `docs/`: documentos del proyecto (D1 a D4)

## Flujo de trabajo con ramas
- `main`: versión estable, solo recibe cambios desde `dev`.
- `dev`: integración del equipo.
- Cada tarea tiene su rama: `feature/<sprint>-<tarea>-<nombre>`.
- Todo cambio entra por Pull Request con la revisión de otro integrante
  antes de fusionarse, sin conflictos.

## Encuesta
Las respuestas siguen `public/data/encuesta.schema.json`.
No se recogen nombre, correo ni ubicación. Para validar los ejemplos:
`npm run validar:encuesta`

## Base de datos (Turso / SQLite)

El esquema vive en `db/migrations/` como archivos SQL numerados.
`npm run db:migrate` aplica solo los que faltan y los registra en la tabla
`_migrations`, así que se puede correr varias veces sin duplicar nada.

### Requisitos
Archivo `.env.local` en la raíz (no se sube a GitHub) con `TURSO_DATABASE_URL`
y `TURSO_AUTH_TOKEN`.

### Comandos
```bash
npm run db:migrate                # aplica las migraciones pendientes
npm run db:migrate -- --dry-run   # solo muestra tablas y pendientes, sin cambiar nada
```

### Tablas
| Tabla | Para qué sirve | Campos principales |
|---|---|---|
| `sessions` | Sesiones anónimas de visitantes | `id`, `uuid` (único), `created_at`, `last_ping`, `active` (0 o 1) |
| `users_admin` | Usuarios del dashboard `/admin` | `id`, `username` (único), `password_hash`, `role` (`admin` o `librarian`), `created_at` |
| `surveys` | Encuestas anónimas | `id`, `session_uuid`, `q1_rating`, `q2_ease`, `q3_recommend` (1 a 5), `created_at` |
| `access_logs` | Bitácora de accesos | `id`, `session_uuid`, `device_type`, `mode` (`vr` o `2d`), `created_at` |

`sessions`, `surveys` y `access_logs` tienen índices por `uuid` o `session_uuid`.
Las fechas usan `DATETIME DEFAULT CURRENT_TIMESTAMP` (UTC).

### Agregar una migración nueva
1. Crea el siguiente archivo numerado, por ejemplo `db/migrations/004_algo.sql`.
2. Usa `CREATE TABLE IF NOT EXISTS` y `CREATE INDEX IF NOT EXISTS` cuando se pueda.
3. Corre `npm run db:migrate -- --dry-run` y luego `npm run db:migrate`.

Nunca edites una migración que ya se aplicó: crea una nueva.

### Notas
- La tabla `sesiones` es una versión vieja del Sprint 2 y ya no se usa.
- No se guarda nombre, correo ni ubicación de los visitantes. Las contraseñas
  de `users_admin` se guardan solo como hash.
