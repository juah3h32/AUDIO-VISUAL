# AV CONTROL — Avances diarios

## 2026-10-14 (Mie) — sesion 1

Que hice: Recibi brief completo de AV CONTROL (13 secciones + mockup dashboard). Cree archivos minimos de proyecto (context, status, backlog, risks, MVP breakdown).

Evidencia: carpeta VISUAL/ inicializada.

% MVP: 0%

Bloqueo: ninguno. Pendiente definir orden de construccion con usuario.

Semaforo: Amarillo (proyecto nuevo, sin codigo).

## 2026-10-14 (Mie) — sesion 2

Que hice: Generada la plataforma completa (scaffold + 11 modulos) en modo demo. Vite+React+TS+Tailwind+Firebase SDK, Auth con modo demo/real, roles y permisos de UI, reglas Firestore borrador, Dashboard con graficas reales (Recharts), Requisiciones con CRUD completo (tabla/kanban/aprobar/rechazar), Proyectos/Salidas/Equipo/Entregables/Calendario/Metricas/Archivos/Reportes/Configuracion con datos demo claramente marcados. Probado con Playwright headless en las 11 rutas: 0 errores de consola. Encontre y corregi 2 bugs reales (fechas con desfase de timezone, panel de permisos que no renderizaba por estado inicializado antes de cargar datos async).

Evidencia: `npm run build` exitoso, `npx tsc -b` sin errores, capturas de pantalla de las 11 rutas verificadas.

% MVP: ~53% ponderado (ver MVP_BREAKDOWN.md)

Bloqueo: ninguno tecnico. Falta decision del usuario sobre proyecto Firebase real y siguiente sprint.

Semaforo: Verde.

## 2026-11-30 (Lun) — almacenamiento Drive + seguridad de cuentas + desactivar colaborador

Que hice:
- Subidas de Drive movidas a cuenta nueva (solo cambio `GOOGLE_DRIVE_OWNER_REFRESH_TOKEN` en Vercel + redeploy, mismo cliente OAuth WEBDRIVE). Archivos viejos siguen en `pablocorona111`.
- Auditoria completa (seguridad/correctitud/usuarios/perf). Pendientes S3/S4 abajo.
- S1 seguridad de cuentas: codigo de activacion de un solo uso (invitar / reiniciar contraseña), invitacion se consume al activar, revocacion de sesiones (`sesion_version`), cuenta desactivada ya no usa la API (antes 30 dias), lider no puede invitar/reiniciar/desactivar superadmin ni lider, nadie se cambia su propio rol/activo/gestor, ultimo superadmin protegido.
- S2 "eliminar colaborador" = desactivar + reasignar trabajo abierto (entregables, proyectos, guiones, salidas futuras, equipo AV, requisiciones) en una transaccion. Historial se queda. Reactivable. Botones en Configuracion y Equipo. Usuarios desactivados fuera de los selectores de asignacion.

Evidencia: `npm run build` OK, `tsc` api+src OK, 53/53 pruebas de endpoints contra SQLite local (scratch, no prod). Migracion `scripts/migrar-seguridad-cuentas.mjs` probada local + idempotente.

Pendiente deploy: 1) correr migracion contra Turso prod, 2) deploy. Orden obligatorio.

Pendiente S3: drive-delete/drive-share/drive-upload-session aceptan cualquier fileId/carpetaId del cliente; equipo.ts POST/PATCH sin rol. S4: "hoy" en UTC (SalidasPage/DashboardPage), polling con pestaña oculta, N+1 en marcas.

% MVP: sin cambio.

Bloqueo: ninguno. Requiere OK del usuario para migrar prod.

Semaforo: Verde.
