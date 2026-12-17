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

- 2026-11-30 DEPLOY: migracion prod OK (6 columnas, 2 invitaciones sobrantes borradas). Commit bbfd27c en juah3h32/AUDIO-VISUAL (incluye df8af9c). Vercel OK, smoke test OK. Pendiente: push a pablocorona111-crypto/AV (403 sin permiso); rotar token GitHub (pegado en chat); S3/S4.

## 2026-12-01 (Mar) — auditoria UI/secciones con agentes + sprint 1 cortes movil

Que hice:
- Auditoria con 3 sub-agentes: cortes UI (52 puntos), arquitectura de secciones, salud de codigo + setup de agentes Claude. Plan de 6 sprints: S1 cortes movil, S2 slides/PDF, S3 agentes/reglas `.claude/`, S4 nuevo menu (fusionar Metricas, Archivos; mover Configuracion; bottom nav por rol), S5 bandeja "Mis pendientes" + cola "Por aprobar", S6 polling con pestaña oculta, demo fuera de prod, dividir Dashboard.
- S1 hecho: `vh`/`h-screen` -> `dvh` en 16 archivos (Safari movil tapaba final de pagina y botones de dialogos). `SelectContent` y `DropdownMenuContent` con `max-h` = alto disponible + scroll. Tarjeta de entregable: nombre a 2 lineas, badges en fila aparte. Lista por estado sin scroll anidado en movil. Graficas del Dashboard con alto fijo en movil. Dona en %.

Evidencia: `npm run lint` OK, `vite build` OK, clases nuevas presentes en CSS final. Sin prueba visual en dispositivo real.

Pendiente: probar en iPhone. Revisar tokens en texto plano en `.claude/settings.local.json` raiz (reportado por agente, no verificado).

% MVP: sin cambio.

Bloqueo: ninguno.

Semaforo: Verde.

## 2026-12-02 (Mie) — sprint 2: slides y PDF sin recortes

Que hice:
- `SlideEstructura`: tarjetas flexibles (caben 5; con 6+ muestra 4 + tarjeta "+N personas"). Con 3+ metas se compactan a una linea, max 3 + "+N" en el titulo. Puesto largo en 1 linea (antes empujaba y cortaba "A cargo").
- `SlideRendimiento`: nombre y puesto con tope de ancho (antes empujaban el % fuera), leyenda y etiquetas KPI pueden envolver.
- `pdf.ts`: `contarRecortes` detecta contenido que no cabe antes de generar el PDF; Estructura, Reportes y Guia muestran aviso.
- `RevisarEntregableDialog`: en movil video/imagen max 55-60dvh (antes 65-70), observaciones max-h-56, checklist y nombres a 2 lineas.

Evidencia: `npm run lint` OK, `vite build` OK. Arnes temporal con Chrome headless: SlideEstructura con 1/3/4/5/7 personas = 0 recortes (antes 2-3 tarjetas cortadas). Arnes borrado.

Pendiente: probar en iPhone. SlideRendimiento y Guia sin prueba visual.

% MVP: sin cambio.

Bloqueo: ninguno.

Semaforo: Verde.

## 2026-12-02 (Mie) — Biblioteca de material por division

Que hice:
- Nueva seccion `/biblioteca` (sidebar + bottom nav, visible todos los roles). 10 divisiones (01 Arpilla ... 10 Acolchado) > Videos / Fotos / Diseños / Documentos.
- `api/biblioteca.ts`: divisiones (crea carpetas faltantes), listar carpeta con breadcrumb, buscar por nombre en toda la biblioteca, carpeta destino para subir, borrar a papelera (solo superadmin/lider). Toda carpeta validada contra raiz `BIBLIOTECA_DRIVE_FOLDER_ID`.
- `api/_shared/driveOwner.ts` (token cuenta central). `supportsAllDrives` en video/thumbnail/upload-session. Upload acepta docx/xlsx/pptx/mp3/wav.
- UI: grid divisiones, carpetas, tarjetas con miniatura, ver video/foto en app, bajar, abrir en Drive, subir multiple (cola global, sin hacer publico el archivo).

Evidencia: `npm run lint` OK, tsc api OK, `vite build` OK. Sin prueba contra Drive real (falta carpeta raiz).

- DEPLOY: commits 4d774ec (sprints 1-2) + a62e525 (biblioteca) en juah3h32/AUDIO-VISUAL. Push NO dispara deploy: se hizo `vercel deploy --prod`. Carpeta + variable + shares hechos por usuario. `/api/biblioteca` responde 401 sin sesion (vivo).

Pendiente: prueba con sesion real (abrir /biblioteca). Material viejo NO se migra (decision usuario).

% MVP: sin cambio.

Bloqueo: ninguno.

Semaforo: Verde.

- Ajuste: entregables ahora suben a `<BIBLIOTECA>/AV Control/<proyecto>` (commit 54b86ca, sin deploy). Biblioteca muestra tarjeta "Proyectos AV"; busqueda cubre todo. Hallazgo: variable apuntaba a `05 PRODUCCIÓN` (no a `Biblioteca GO`), 10 divisiones vacias quedaron ahi. Pendiente usuario: cambiar variable a id de `Biblioteca GO`, borrar 10 carpetas vacias en `05 PRODUCCIÓN`, deploy.
- Decision usuario: raiz Biblioteca = `05 PRODUCCIÓN` (usa divisiones donde ya subio a mano). Busqueda acotada a divisiones + AV Control. Seccion "Otras carpetas del equipo" para navegar el resto. `Biblioteca GO` queda sin uso.
- Cambio de decision: raiz se queda en `Biblioteca GO`; usuario mueve sus carpetas adentro. Fix: con nombres repetidos gana la carpeta mas antigua (orderBy createdTime).
- Fix "no me salen": app buscaba carpetas por nombre fijo (01 ARPILLA...) pero material del equipo esta en sus carpetas (02 ARPILLAS, 05 ESQUINEROS...). Ahora tarjetas = todas las carpetas de primer nivel de la raiz, sin nombres fijos; subir a cualquiera; busqueda en todo (BFS paralelo, tope 3000 carpetas, maxDuration 30s).
- Estructura estandar por division: Videos/RAW (S-Log)|Editados/Maquinaria|Personal|Producto|Planta, Fotos/RAW|Editadas/(mismos temas), Diseños, Documentos. Boton "Crear estructura" (superadmin/lider) crea solo lo que falte, una carpeta por llamada. Subir pide estado (RAW/Editado) + tema opcional. Extensiones RAW permitidas (arw, cr2, cr3, nef, dng, mxf, mts, tif...).
- Orden por fecha: al subir, cada archivo va a .../<año>/<MM MES> segun su fecha de grabacion (lastModified), o mes manual para todos. Drive guarda esa fecha como modifiedTime. Tarjetas con etiqueta Nuevo (<=60 dias) / N+ años (>=365).
- Ordenar material viejo: boton "Ordenar esta carpeta" (dentro de una division, superadmin/lider). Servidor recorre la division (salta Videos/Fotos/Diseños/Documentos), propone destino por extension + nombre de camara (C0001, DSC...) + pistas en ruta (EDITADO, RAW, MAQUINARIA, PERSONAL...) + año/mes (EXIF foto o fecha mas vieja creado/modificado). Usuario revisa, desmarca, mueve en lotes de 15. No borra; carpetas viejas quedan vacias. Conector Drive de Claude no puede mover (canMoveItemWithinDrive=false) -> por eso via app con cuenta central. maxDuration biblioteca 60s.
- Subcarpetas dentro de la Biblioteca ahora como tarjetas grandes (igual que inicio): numero grande si lo tiene (ej. 08 AGOSTO), icono por tipo (Videos, Fotos, Diseños, Documentos).

## 2026-12-03 (Jue) — Fotos: observaciones amarradas a la foto + galeria limpia

Que hice:
- Bug: observacion guardaba solo "Foto N". Borrar/mover foto = numero corrido, observacion apuntaba a otra foto. Correccion subida iba al final, sin relacion con la vieja; ademas marcaba TODAS las observaciones como corregidas.
- Fix: columna `entregables_comentarios.fotos_ref` (URL de la foto). Numero calculado en vivo. Foto quitada = badge "Foto quitada". Observaciones viejas se amarran a su foto antes de borrar/mover/reemplazar (`action=anclar-fotos`).
- Nuevo "Subir correccion" (vista grande o modo Editar): reemplaza la foto en su mismo lugar, observaciones pasan a la nueva y quedan Corregido (solo las de esa foto). Vieja a papelera Drive.
- Agregar fotos nuevas ya solo marca corregidas observaciones generales (`soloSinFoto=1`).
- UI galeria: barra unica (n fotos, "N por corregir", Drive, Copiar link, Editar fotos). Miniatura: numero + contador (ambar pendiente / verde corregido) + boton comentar. Flechas/correccion/borrar solo en modo "Editar fotos". Tocar foto = vista grande con comentarios. Badge de observacion abre la foto.
- Migracion corrida en Turso prod: `scripts/migrar-agregar-fotos-ref.mjs` (ADD COLUMN, no destructivo).

Evidencia: commit 40f8121 (local). `npm run lint` OK, `lint:api` OK, `vite build` OK. Sin prueba con sesion real.

Pendiente: push a vercel-repo + `vercel deploy --prod` (push denegado por permisos en sesion). Probar en prod: borrar foto con observacion, subir correccion.

% MVP: sin cambio.

Bloqueo: deploy pendiente de autorizacion.

Semaforo: Verde.

## 2026-12-05 (Sab) — Fotos (deploy fix) + videos por mes/fecha de correccion

Que hice:
- Reporte usuario: observacion de foto se corria al borrar otra. Causa: fix 40f8121 nunca desplegado (prod seguia en 5c8ddd2). Se despliega ahora.
- Endurecido: servidor compara foto por fileId (no string exacto) al pasar observaciones a la correccion.
- Bug nuevo: vista ampliada seguia por indice; si galeria cambiaba (polling) la observacion caia en otra foto. Ahora sigue la URL; si la foto se borro, cierra.
- Bug videos: Kanban filtraba por `fechaEntregado ?? fechaAprobado ?? fechaCompromiso`. Video corregido y re-subido conservaba fecha vieja -> no salia en semana de correccion. Ahora fecha = la mas reciente (ultimaActividad/envio/aprobado/entregado). Helper `fechaActividadEntregable` en `src/lib/periodo.ts`, usado tambien en Archivos.
- Trabajo activo (pendiente/proceso/revision/correcciones) ya no se oculta en periodo actual.
- Default "Este mes" (antes "Esta semana"). Agrupado por mes, no por semana.

Evidencia: `npm run lint` OK, `lint:api` OK, `vite build` OK.

Deploy: dpl_9FZpmBc9DKePG6Uh8D6njty9sH73 (READY, control-go.vercel.app) — incluye 40f8121 + ae53f7b.

Pendiente: probar en prod con sesion real.

Semaforo: Verde.
- Zona arrastrar y soltar (`src/components/ZonaArrastre.tsx`) al subir material: video/diseño/captura, fotos (multiple) y carga historica. Filtra por tipo, avisa descartados. Biblioteca ya la tenia.

## 2026-12-08 (Mar) — Entregables: lo modificado primero + filtro por mes

Que hice:
- Reporte usuario: no salen todos, confuso; video subido debe verse para revision.
- Orden: ultima modificacion primero (antes prioridad). Empate = prioridad. Sin actividad = fecha creacion (no compromiso futuro).
- Vista "Todos" (default) en submenu: todas las etapas juntas, badge de estado por tarjeta.
- Badge "Nuevo" + borde si modificado <24h.
- Filtro periodo: Todo / Esta semana / Semana pasada / cada mes con entregables "Mes AAAA (n)". Default mes actual. Mes concreto = lista plana.
- Fecha en tarjeta = ultima modificacion.
- Selector Orden: Mas recientes / Nombre (natural: cap-1, cap-2, cap-10) / Por proyecto (grupos A-Z).
- Filtro proyecto: solo proyectos con entregables, con conteo. Elegir proyecto -> periodo Todo + orden Nombre.

Evidencia: `src/pages/EntregablesPage.tsx`. `npm run lint` OK, `vite build` OK. Sin commit, sin deploy, sin prueba con sesion real.

Semaforo: Verde.
- Inicio superadmin/lider y community: tarjeta "En revision (n)" compartida. Ultimo cambio arriba, badge tipo (Nuevo/Correccion subida/Actualizacion), quien y hace cuanto, borde si <24h, click abre el entregable. Antes community veia 6 sin orden; superadmin no la tenia.
- Actividad reciente (superadmin) incluye subidas/correcciones (ultimaActividad).
- Bug: reemplazar diseño final, subir version alterna o fotos sin fondo no regresaba a revision ni registraba fecha/autor. Ahora si. Lider no puede cambiar estado (regla servidor) -> se omite para el. Superadmin completando historico (aprobado/entregado) sigue sin reabrir (por diseño).
- Commit/push de esta parte: pendiente (permiso denegado).
- Fotos: toda la burbuja de una observacion abre esa foto en grande (antes solo el chip "Foto N"). Miniatura de la foto en la observacion. Sigue la foto corregida (fotosRef).
- Proyectos: eliminar = solo el proyecto. Servidor en un batch pone proyecto_id = NULL en entregables y guiones y borra el proyecto (antes quedaban apuntando a id inexistente -> "Proyecto eliminado" y subidas nuevas a carpeta con ese nombre). Quitada casilla que borraba entregables + material. Boton basurero en cada tarjeta (superadmin/lider). Material en Drive no se toca.
- Descargas (entregables, material de apoyo, marcas, biblioteca): bug = archivo completo por una funcion Vercel de 60s -> videos grandes se cortaban; nombre sin extension (no abria); caracteres fuera de latin1 en nombre -> 500. Fix: descarga por tramos de 16MB desde el navegador con reintentos y % (`src/lib/descargarArchivo.ts`, `BotonDescargar`), servidor agrega extension real de Drive y Content-Disposition UTF-8.

## 2026-12-09 (Mie) — Revisores por proyecto (community acotada)

Que hice:
- Pedido usuario: community solo ve contenido si yo la asigno como revisor del proyecto.
- Columna `proyectos.revisores_ids` (JSON uids). Script `scripts/migrar-agregar-revisores.mjs` (ADD COLUMN, idempotente). Schema actualizado.
- Servidor (`api/_shared/authz.ts` `esRevisorAcotado` + `SQL_PROYECTOS_DEL_REVISOR`): community/gestor (no superadmin/lider) solo lista y abre proyectos, entregables y guiones de proyectos donde esta en revisores. Guion tambien si es `gestor_responsable_id`. Comentar, aprobar, marcar corregido: 403 si no asignado.
- Sin revisor marcado = ninguna community lo ve (estricto). Entregables sin proyecto tampoco.
- UI: selector "Revisores (responsables de correcciones)" en Nuevo proyecto y en detalle de proyecto (`SelectorRevisores.tsx`). Badge "Sin revisor" en tarjeta.
- Notificaciones de revision solo a revisores asignados del proyecto.

Evidencia: commit a215d91 (push vercel-repo). Migracion corrida en Turso prod. Deploy prod READY control-go.vercel.app. Endpoints responden 401 sin sesion (OK). Sin prueba con sesion real.

Pendiente: superadmin asigna revisores a proyectos existentes. Probar con cuenta community.

Semaforo: Verde.
- Revisores por entregable: columna `entregables.revisores_ids` (migracion corrida en prod). Sirve para entregables sin proyecto o para sumar revisor extra. Se asigna al crear (Nuevo entregable) y en el dialogo del entregable (superadmin/lider). Community ve: revisores del proyecto + del entregable. Community no puede cambiar revisores (403).
- Badge "Sin revisor" en tarjetas de Entregables (superadmin/lider).
- Varios revisores por proyecto ya soportado (chips multiples).
- Captura usuario (Entregables con "Esta semana" y texto viejo) = version vieja en cache del service worker. Fix: `main.tsx` busca version nueva cada 15 min y al volver a la pestaña; al activarse recarga sola (no si hay subida en curso o alguien escribe). Default ya es mes actual.
- Galeria de fotos cortada abajo: tope propio `calc(85dvh-11rem)` y galeria flex-1 min-h-0 (antes 68dvh solo para fotos + encabezado > dialogo). Observaciones mismo tope.
- Fotos sin vista previa ("Procesando..."): `api/drive-thumbnail.ts` reintenta 403/429/5xx de Drive (limite de tasa con 30+ fotos a la vez); si Drive no genero miniatura y es imagen <=25MB manda el original. Cache del redirect 10 min (link de Drive caduca). Cliente reintenta 6 veces. maxDuration 60s.
- Toolbar Entregables: boton de mes/proyecto/orden en una linea (sin "(n)" que brincaba), conteo en el menu y = a lo que se ve (antes "(1)" y salian 2). Texto de ayuda corto.
- Aprobador departamental: ve TODOS los entregables (servidor, antes solo los suyos = ninguno) y paginas Entregables/Proyectos. Solo lectura: no aprueba, no comenta, no edita. No queda acotado por revisores.
- Dialogo entregable (superadmin): aprobado/entregado oculta botones vacios de preparacion (indicaciones, guion, PDF, material, tareas) tras boton "Agregar indicaciones, guion, material o tareas"; lo existente se ve siempre. Botones material en filas (logo de marca en su propia fila, una linea), tarea input+Agregar sin corte, padding derecho al panel, "vv1" -> "v1".
- Aprobador departamental: comenta y autoriza (Aprobar / Solicitar cambios / Reabrir / Marcar entregado). Servidor: solo campos de estado (estado, aprobadorId, urlFinal(Alt), fechaAprobado/Entregado). Notificaciones de revision tambien a aprobadores. Sin boton Demo.
- Dialogo entregable: sin lineas de scroll (clase .sin-barra) y sin scroll horizontal (overflow-x-hidden).
- Reemplazo de video/diseño en Drive: (1) PATCH de reemplazo sin supportsAllDrives -> en Drive empresa daba 404 y creaba archivo NUEVO; agregado (tambien en borrar y compartir). (2) Si aun asi queda como archivo nuevo (archivo de otro dueño), el viejo se manda a la papelera. (3) mimeType del archivo nuevo al reemplazar (.mov<->.mp4). (4) Reproductor y miniatura con `&v=ultimaActividad`: antes mostraban el video viejo por cache 1h aunque ya estuviera reemplazado.
- Entregables (superadmin): boton basurero en cada tarjeta (confirma; borra registro y observaciones, Drive se conserva). Boton "Retrasados (n)" (superadmin/lider): compromiso vencido y sin aprobar/entregar, cualquier mes, mas atrasado primero. Badge "Retrasado N d" en tarjetas.
- Resumen "Por semana" (superadmin/lider, visible por default) en Entregables: semana de compromiso con flechas, Pendientes (estado o Retrasado N d) y Cumplidas (aprobado/entregado, A tiempo/Tarde), % cumplido. Respeta filtro proyecto/responsable. Click abre el entregable. `ResumenSemanal.tsx`.
- Marcas: tipografia no se aplicaba (font-display: optional + proxy lento = nunca usaba la fuente, caia en serif). Ahora FontFace API (`src/lib/fuentesMarca.ts`): baja una vez, cache en memoria, precarga de todas las marcas al abrir la pagina, respaldo sans-serif, sin negrita falsa sobre el archivo.
- Texto rojo al cargar pagina: tras deploy, pestaña vieja pedia JS con hash viejo -> ErrorBoundary pintaba el error en rojo y luego recargaba. Ahora (`src/lib/recargaChunk.ts`) lazy/ErrorBoundary/vite:preloadError recargan directo sin mostrar error (max 1 vez cada 15s, sin bucle).
- Retrasado = compromiso vencido y NUNCA entregado. Si ya se subio/envio una vez (aunque este en correcciones) ya no cuenta. Resumen semanal: cumplida = ya entregada (A tiempo/Tarde por primera entrega), muestra si esta en revision/correcciones. Helper `yaSeEntrego` en periodo.ts.
- Carga de trabajo (Inicio, Equipo, Header): en vez de "N atrasadas" muestra "pendientes/activas" (ej. 1/3 pendientes). `yaEntregoMaterial` (metricas.ts) alineado: fotos, diseño, enviado, revision o correcciones = ya entregado -> no atrasado (Inicio: Entregas atrasadas / Tareas atrasadas).
- Entregables UI: tarjetas mismo alto (132px, etiquetas en una linea, nombre en 1 linea, prioridad solo si no es Media). Cargar historico / Nuevo entregable a la derecha de las pestañas (filtros en una sola linea).

## 2026-12-09 — Manuales de identidad cargados (Marcas)
- Fuente: /Users/usuario/Documents/MANUALES. Script idempotente `scripts/cargar-manuales-marca.mjs` (Drive cuenta central AV Control/<marca>/Logos|Manual|Otros, compartido por link, filas en marcas/assets_marca).
- GRUPO ORTIZ actualizada (colores manual V3, Morganite/Helony, PDF manual). Nuevas: HOTEL PUNTA GALERÍA, ICHIGO, PLAZA MADERO, TODO PAL CAMPO. 25 archivos subidos OK. Colores/tipografias leidos de los PDF; TPC colores muestreados del logo (sin manual).
- Marcas: seccion "Otros archivos" (ej. .ai) — antes tipo otro no se mostraba.
- Sin archivos de fuente para Hotel/Ichigo/Plaza Madero/TPC: solo nombre.
- Logos Marcas: PNG con transparencia salia con cuadro negro (miniatura Drive). drive-thumbnail sirve original para PNG/WebP/GIF <=4MB (CSP sandbox), fondo cuadriculado; nombre tipografia libre -> nombre CSS valido; vista previa PDF rota se oculta.
- Descartar entregable (superadmin/lider): columnas descartado_en/motivo_descarte (migracion corrida en prod, scripts/migrar-agregar-descarte.mjs). API lista excluye descartados (no cuentan en pendientes/retrasados/metricas/calendario); ?descartados=1 solo superadmin/lider. UI: boton Ban en tarjeta con motivo opcional, toggle Descartados (n) con Reactivar. No borra material.
- Marcas: boton 'Sacar colores del logo' en Editar marca (src/lib/coloresLogo.ts: canvas via drive-thumbnail, ignora transparencia, fusiona tonos, quita mezclas de borde). Probado algoritmo con logos TPC/Ichigo/Plaza/Hotel.
- Paletas ICHIGO y HOTEL PUNTA GALERÍA cambiadas a colores sacados de sus logos (pedido usuario).

## 2026-12-14 — Reporte PDF pendientes (superadmin)
- Configuracion: tarjeta "Reporte de pendientes y fechas de entrega", solo superadmin (`src/components/configuracion/ReportePendientesPdf.tsx`).
- PDF jsPDF texto real, UNA diapositiva 16:9 (`src/lib/pdfPendientes.ts`): letra se ajusta sola; muchas filas -> 2 o 3 tablas lado a lado con columnas esenciales. Probado 6/40/80/150/300 filas, siempre 1 pagina. Pendiente = pendiente/en_proceso/correcciones/en_revision; excluye descartados y demos. Orden por fechaCompromiso; vencidos en rojo con dias de retraso.
- Filtros: responsable, incluir/excluir "En revision". tsc OK. Sin deploy.
- Rediseño PDF (estilo app: lima/negro, tarjetas KPI, pastillas de estado/situacion, pie). Periodo: esta semana / proxima semana / este mes / proximo mes / todos + 'incluir atrasados de antes' + 'incluir En revision'. Vista previa en la tarjeta (iframe) antes de descargar.
- Fix PDF: lo ya entregado (yaSeEntrego: en revision/correcciones/material subido) ya NO sale como atrasado: pastilla 'Entregado', al final de la lista, KPI aparte 'En revision'. 'Atrasados de antes' solo trae lo no entregado. Toggle 'Incluir ya entregados'.
- PDF: bloque 'Salidas a grabar' (salidas de hoy en adelante dentro del periodo, sin rechazadas; filtro por responsable = responsable produccion o personal asignado). Alto repartido con la tabla para letra pareja. KPI Salidas. Toggle 'Incluir salidas a grabar'.
- Reporte PDF: periodos nuevos 'Esta y la proxima' (2 semanas), 'Proximas 3 semanas' y 'Elegir fechas' (desde/hasta con DatePicker, ej. hoy al 1 ene). Texto 'Del 14 dic 2026 al 1 ene 2027'.
Evidencia: commit 7102899 (push vercel-repo). Build OK. Deploy prod READY control-go.vercel.app, verificado que sirve la tarjeta nueva. Sin prueba con sesion real en prod.

## 2026-12-14 — Borrar comentarios de entregable
- Icono basura en cada comentario (lista y visor de foto): solo autor o superadmin. API DELETE ?sub=comentarios&comentarioId= valida autor_id vs sesion (403 si no). POST ahora guarda autor_id = usuario de la sesion (antes confiaba en el body). tsc + lint:api OK. Sin deploy.

### 2026-12-15 — Reporte PDF: correcciones como trabajo pendiente
- Entregables en estado `correcciones` ahora SIEMPRE salen en el reporte (antes se ocultaban como "ya entregados"): es actividad pendiente del responsable.
- Situacion nueva "Corrección" (pastilla rosa); no cuenta como atrasado (la entrega original ya se hizo). Se ordenan junto con lo pendiente, no al final.
- KPI nueva "Correcciones"; "En revisión" cuenta solo lo que espera aprobacion. Checkbox renombrado: "Incluir en revisión (ya subidos, esperan aprobación)".
- Archivos: `src/lib/pdfPendientes.ts`, `src/components/configuracion/ReportePendientesPdf.tsx`.
- Evidencia: `tsc --noEmit` OK; PDFs de prueba 0/8/12/60/150 filas en 1 pagina, revisados visualmente. Sin deploy.

### 2026-12-15 — Cambiar fecha de entrega de un entregable
- En el dialogo del entregable (junto a la prioridad) superadmin/lider ven "Entrega: [fecha]" con calendario para recorrerla; pide confirmacion. Los demas roles solo la ven.
- API (`puedeActualizar`): `fechaCompromiso` solo superadmin/lider y formato YYYY-MM-DD; antes el responsable podia mandarla en un PATCH.
- Al cambiarla se invalida `["entregables"]`: calendario, atrasos, resumen semanal y reporte PDF leen ese mismo campo.
- Archivos: `api/db/entregables.ts`, `src/services/entregablesService.ts`, `src/hooks/useEntregables.ts`, `src/components/entregables/RevisarEntregableDialog.tsx`.
- Evidencia: `tsc --noEmit` y `lint:api` OK. No probado en navegador con sesion. Sin deploy.
- Ajuste: `dev:full` ahora usa `npx --yes vercel dev` (terminal sin vercel en PATH fallaba).

### 2026-12-15 — Reporte PDF: correcciones por la semana en que se pidieron
- API: lecturas de entregables traen `fechaCorrecciones` (MAX(creado_en) de sus comentarios, solo si estado = correcciones). Calculado en el SELECT (`SELECT_ENTREGABLES`), sin migracion ni columna nueva.
- Reporte: una correccion entra al periodo segun el dia en que se pidio, no su fecha de entrega; las de periodos anteriores no se arrastran con "incluir atrasados". Orden por esa fecha. Pastilla "Corr. 15 dic".
- Evidencia: `tsc` y `lint:api` OK; SELECT probado solo lectura contra Turso (7 correcciones, entrega nov -> pedidas 23 nov a 15 dic; consulta de revisor acotado OK); PDFs de prueba 1 pagina. Sin deploy.

### 2026-12-15 — Deploy + modal para borrar comentario
- Deploy commit `1abb702` (borrar comentarios, cambiar fecha de entrega, correcciones en reporte, dev:full): Vercel prod Ready.
- Borrar comentario ahora abre `ConfirmDialog` centrado (rojo, muestra el texto del comentario, error dentro del modal) en vez de `window.confirm`. Archivo: `RevisarEntregableDialog.tsx`. `tsc` + build OK.

### 2026-12-15 — Observaciones rapidas en video
- Composer de observaciones de video: chips "Quitar toma", "Recortar toma", "Cambiar toma", "Corte brusco", "Quitar texto". Con minuto puesto (o lleno solo por el reproductor) se manda de un clic; sin minuto se escribe en el campo para agregar el minuto. No aplica a fotos ni pagina web.
- `onComentar(textoRapido?)` reutiliza el mismo flujo (pasa a correcciones si estaba en revision + notifica).
- Archivo: `RevisarEntregableDialog.tsx`. `tsc` OK. No probado en navegador. Sin deploy.

### 2026-12-15 — Clic en observacion de video: salta y queda pausado
- `DriveVideoPlayer.seekTo` ahora pausa y posiciona en el segundo (antes hacia play). Unico uso: chip "min X" de las observaciones en `RevisarEntregableDialog.tsx`.
- `tsc` OK. No probado en navegador. Sin deploy.

### 2026-12-15 — Barra de cortes sobre el video + avatar logo GO
- Chips rapidos (Quitar toma, etc.) movidos del formulario a una barra negra ARRIBA del reproductor: muestra "Marcar en min X" y manda de un clic; deshabilitados sin minuto. No borran borrador ni minuto (se pueden marcar varias en el mismo cuadro). Solo reproductor propio, quien puede comentar, no resuelto.
- Avatar de observaciones (lista y visor de fotos): cuentas @grupo-ortiz.com muestran logo `go` blanco en circulo naranja (#F26C0F, `/logo-go-blanco.png`); otras siguen con iniciales. BD: 5 usuarios grupo-ortiz, 2 otros.
- `tsc` OK. No probado en navegador. Sin deploy.
- Botones Aprobar / Solicitar cambios (y Reabrir / Marcar entregado en aprobado) movidos ARRIBA de "Observaciones" en `bloqueObservaciones` (antes al final, tras el formulario). Aviso de diseño incompleto va con ellos. `tsc` OK. Sin deploy.
- "Solicitar cambios" era redundante: `onComentar` ya pasa en_revision -> correcciones y notifica. Ahora solo sale en en_revision con observaciones sin corregir, como "Regresar con N pendientes". En correcciones se oculta (texto: cada observacion nueva le llega al responsable). Sin observaciones pendientes: texto "Agregar una observacion pide los cambios automaticamente". `tsc` OK. Sin deploy.
- Aprobar: hover verde (`hover:bg-green-600`). Enter ya enviaba; arreglado: no envia mientras se compone un acento (`isComposing`) ni duplica con Enter doble (guard `isPending` en onComentar y lightbox). Placeholders dicen "(Enter para enviar)". `tsc` OK. Sin deploy.
- Botones rapidos: "Quitar toma" unido a "Cambiar toma" (las dos piden otra toma). Quedan: Cambiar toma, Recortar toma, Corte brusco, Quitar texto. Sin deploy.

### 2026-12-15 — Biblioteca: ordenar en cualquier carpeta + subir detecta carpeta
- Bug: "Subir material" solo detectaba la division si estabas en su raiz; en subcarpetas pedia todo de nuevo. Ahora `interpretarRuta` llena division/tipo/estado/tema/mes desde la carpeta abierta. Carpeta fuera de la estructura (propia, AV Control): sube directo ahi (accion nueva `carpetaAqui`, valida en servidor que sea carpeta de la Biblioteca).
- Bug: `planOrden` se saltaba Videos/Fotos/Diseños/Documentos completos: lo suelto adentro nunca se ordenaba. Ahora recorre todo y solo omite archivos ya en su lugar final (`yaEstaEnSuLugar`: Tipo[/Estado[/Tema]]/AAAA/MM MES y tipo correcto).
- "Ordenar esta carpeta" ahora en cualquier subcarpeta de una division (param `desde`, validado que pertenezca a la division).
- Vista: selector de orden de archivos (nombre, mas nuevos, mas viejos, mas pesados) — ordena lo ya cargado (con "Cargar mas" pendiente, no todo).
- Evidencia: `tsc` app + api/biblioteca.ts OK, build OK, prueba unitaria de rutas (7 casos interpretarRuta, 7 casos yaEstaEnSuLugar) OK. No probado contra Drive real ni en navegador. Sin deploy.
- Pendiente conocido: `drive-upload-session` acepta cualquier `carpetaIdDestino` sin validar que sea de la Biblioteca (previo, no tocado).

### 2026-12-15 — Subida de fotos rapida + cancelar subidas
- Causa de lentitud: fotos del entregable subian 1 por 1 y cada una volvia a resolver la carpeta en Drive (3 busquedas) y a compartir la carpeta. Ahora: la 1a resuelve carpeta, el resto sube de 6 en 6 (`enParalelo`, `FOTOS_EN_PARALELO`) directo a esa carpeta; carpeta se comparte 1 vez por sesion (`carpetasCompartidas`). Orden de la galeria = orden elegido.
- Biblioteca: una sola tarjeta por lote (antes 1 por archivo), progreso por bytes; <=50 MB de 6 en 6, mas pesados de 1 en 1.
- Cancelar: `UploadQueueContext` con AbortController por tarea (`senalDe`, `cancelarTarea`, estado "cancelada"); boton "Cancelar" en la tarjeta flotante; `subirArchivoCentralizado({ signal })` aborta XHR del chunk y fetch de sesion. Conectado en fotos, fotos sin fondo, video, version alterna, diseño, correccion de foto y Biblioteca. "Detener" de fotos tambien corta lo que va a medias. Lo ya subido se queda.
- Evidencia: `tsc` + build OK; prueba de `enParalelo` (200 items: max 6 concurrentes, orden ok; cancelacion detiene nuevas). No probado subiendo a Drive real. Sin deploy.
- No cubierto: material de apoyo y guion PDF (1 archivo chico, sin tarjeta en la cola) no se pueden cancelar.

### 2026-12-16 - Modal cambio de fecha y miniaturas de Biblioteca
- Cambiar fecha de entrega: `window.confirm` reemplazado por `ConfirmDialog` centrado (Antes tachada -> Nueva, error dentro del modal). `RevisarEntregableDialog.tsx`.
- Biblioteca: miniatura en caja fija 4:3 con `overflow-hidden`; foto completa con `object-contain` y fondo de la misma foto desenfocada. Antes las verticales estiraban la tarjeta y descuadraban la cuadricula. Icono de respaldo detras si la miniatura falla. `BibliotecaPage.tsx`.
- tsc y build OK. No probado en navegador.

### 2026-12-16 - Bug subida de fotos a Drive + barra "X de N"
- Causa probable del error: sin reintentos; un pedazo (3 MB) que fallaba (red, 503, 429 por 6 fotos a la vez) tiraba la foto, y `enParalelo` detenia TODO el lote con la primera falla.
- `driveService.ts`: `subirBytesPorChunks` reintenta hasta 5 veces con espera creciente y consulta a Drive cuantos bytes tiene (`bytes */total`) para reanudar sin duplicar. Sesion de subida con reintento (`pedirConReintento`). `enParalelo(..., { continuarSiFalla })` sigue con las demas; cancelar si detiene todo; devuelve `fallidas`.
- `api/drive-upload-chunk.ts`: acepta la consulta de estado sin cuerpo.
- Fotos de entregable: si la 1a foto falla al resolver carpeta, prueba con la siguiente (antes se caia el lote).
- Biblioteca: al final "Subieron X de N. Fallaron M: motivo".
- Tarjeta flotante: "10 de 100" + porcentaje + barra; un solo boton "Cancelar todo" por lote.
- Evidencia: tsc, lint:api, build OK. Simulacion con Drive falso (40 archivos de 7 MB, 1 de cada 3 pedidos falla, incluido respuesta perdida con bytes ya recibidos): 40/40 ok; cancelacion detiene todo. No probado con Drive real; no vi el mensaje de error exacto del usuario (logs de Vercel vacios). Sin deploy.

### 2026-12-16 - Ordenar toda la biblioteca
- Boton "Ordenar toda la biblioteca" en la raiz (superadmin/lider): `OrdenarDialog` con prop `todas` revisa cada division en serie, junta la propuesta (con [Division] en cada archivo), se desmarca lo que no se quiera y mueve en lotes de una sola division (moverOrden valida contra esa division). Divisiones que fallen al revisar se avisan sin tumbar las demas.
- Miniaturas 4:3 (entrada anterior) siguen pendientes de deploy.
- tsc + build OK. No probado en navegador ni contra Drive real. No ejecute el orden: mover archivos en Drive lo hace el usuario con el boton tras revisar la propuesta. Sin deploy.

### 2026-12-16 - Portadas de video
- Nuevo campo `portadas` (array de URLs) en entregables: columna `portadas TEXT` (schema + `scripts/migrar-agregar-portadas.mjs`), `COLUMNAS_JSON`, `guardarPortadas`/`useGuardarPortadas`.
- Revisar entregable (solo video; no foto/diseño/pagina web): bloque "Portadas del video" con miniatura, Descargar (BotonDescargar) y quitar. Suben/quitan superadmin, lider o quien edita; todos los que abren el entregable las ven y descargan (Community). Se guardan en Drive en subcarpeta "Portadas" del proyecto. No cambia estado.
- tsc, lint:api, build OK. Migracion corrida en Turso produccion (columna portadas agregada). No probado en navegador.

### 2026-12-16 - Portadas: vista previa y lugar
- Bug: la miniatura salia rota porque `<img>` usaba el link de vista de Drive (no es imagen). Ahora `/api/drive-thumbnail?id=...&size=640`.
- Bloque movido arriba de "Observaciones" (antes al fondo del panel): tira horizontal de miniaturas 16:9 con "Descargar" y quitar encima de la imagen; boton "Subir portada"/"Agregar" en el encabezado.
- tsc + build OK. No probado en navegador. Sin deploy.

### 2026-12-16 - Portadas compactas y opciones
- Bloque de portadas mas compacto (miniaturas w-32, menos padding) y lista de Observaciones con tope menor (lg 34dvh) para bajar menos.
- Varias portadas = "Opción 1/2..." sobre cada miniatura; con 1 portada aparece hueco punteado "Opción 2" para subir la otra. Boton "Subir portadas"/"Agregar opción" (ya aceptaba varias a la vez).
- tsc + build OK. No probado en navegador. Sin deploy.

### 2026-12-16 - Revision de video vertical mas ancha + barra de cortes clara
- Video vertical (player): panel derecho se parte en 2 columnas en pantallas xl (preparacion: indicaciones/guion/material/tareas | revision: aprobar/portadas/observaciones/subir), ancho hasta 880px (`dividirPanel`). Columna vacia se oculta (`empty:hidden`), asi Community ve solo la de revision a todo el ancho.
- Barra de botones rapidos: ya no negra; tarjeta clara con borde, chips grises que se ponen rojos al pasar, minuto marcado en pildora.
- tsc + build OK. No probado en navegador (layout depende del ancho de pantalla). Sin deploy.
- Fix: en navegador las 2 columnas salian aplastadas (dialogo w-fit + flex-1 = ancho minimo). Ahora ancho fijo `xl:w-[min(820px,calc(95vw-32rem))]` y `xl:flex-none`: ~400px por columna.
- Fix 2: con el panel de 820px el video vertical quedaba como tira (el flex lo encogia). Columna del video con ancho propio `xl:w-[340px] shrink-0`; panel `min(820px, 95vw-27rem)`.
- Video vertical un poco mas ancho: 400px (panel `min(800px, 95vw-31rem)`).
- Barra de cortes (`barraCortes`) con video vertical se mueve a la columna derecha bajo Portadas; el video queda arriba. Ancho del video `min(400px, (85dvh-10rem)*9/16)` para que entre completo a lo alto sin scroll. Miniatura de portada que aun no genera Drive ya no muestra texto alt roto.
- Video vertical: boton "Vista redes" arriba a la derecha del video (`DriveVideoPlayer`, prendida por defecto en cada carga; se puede ocultar). Pone encima iconos genericos tipo reels (me gusta, comentar, compartir, guardar), cuenta con logo GO, texto y "Audio original" para revisar zonas seguras. Capa sin clics (los controles del video siguen funcionando). Sin logos de Instagram.
- Video vertical: boton grande play/pausa al centro; en pausa siempre visible, reproduciendo solo aparece al pasar el mouse. Nombre en vista redes: grupoortiz_mexico.

### 2026-12-16 - Mapa de donde se guarda el material
- Configuracion (solo superadmin): tarjeta "Dónde se guarda el material" (`MapaAlmacenamiento.tsx`). Esquema App -> Drive central -> Base de datos; 3 cajas: Biblioteca (division/tipo/RAW-editado/tema/año/mes, boton Abrir), AV Control (proyecto: Videos, Fotografias, sin fondo, Portadas, Diseños, Guion, Material de apoyo; marca: Logos/Manual/Tipografia; Sistema; Sin proyecto, boton Abrir), Base de datos (que datos guarda). Tabla "Qué va a dónde".
- Rutas copiadas del codigo (drive-upload-session + biblioteca); si cambian subcarpetas hay que actualizar el mapa. tsc + build OK. No probado en navegador. Sin deploy.
- Entregables: resumen "Esta semana" (pendientes/cumplidas) ya no sale por defecto; solo con el boton "Por semana".
- Entregables: barra de filtros en una sola linea en pantallas xl (selects flexibles, botones sin salto de texto).
- Filtro responsable: sin filtro dice "Responsable"; opcion de la lista "Todos".

### 2026-12-16 - Biblioteca: subcarpeta por producto
- Decision usuario: fotos/videos de producto clasificados por producto dentro de cada division.
- Ruta nueva: Division/Fotos|Videos/RAW|Editado/Producto/<PRODUCTO>/AAAA/MM MES. Nombre limpio (sin / \, MAYUSCULAS, max 60) en servidor (`limpiarProducto`).
- Subir material: con tema Producto aparece campo "Producto" + chips de productos ya creados en esa division (GET `accion=productos`) para no duplicar. Vacio = queda en Producto sin subcarpeta. Abriendo una carpeta Producto/<X> se prellena.
- Ordenar: lo que ya esta en Producto/<X> conserva su producto; `yaEstaEnSuLugar` acepta el nivel de producto. Mapa de Configuracion actualizado.
- Evidencia: tsc, lint:api, build OK; 10 pruebas de funciones del servidor OK. No probado en navegador ni contra Drive real. Sin deploy.
- Nuevo entregable: quitado el selector "Uno / Capsula (varios videos)" y el modo capsula. Ahora "Tipo de trabajo" va primero, luego Nombre, Proyecto, Revisores, Responsable. tsc + build OK. No probado en navegador.

### 2026-12-16 - Catálogo (fotos de producto de todas las divisiones)
- Carpeta de primer nivel "Catálogo" en la raiz de la Biblioteca: Catálogo/<DIVISION>/<PRODUCTO>, sin año/mes. Se crea sola con la primera subida. No cuenta como division (`esCarpetaEspecial`: no sale en divisiones, ordenar, crear estructura).
- Subir material: selector "Biblioteca (tipo / año / mes)" | "Catálogo (división / producto)". En Catálogo solo pide division + producto (chips con productos ya usados en esa division, incluidos los del catalogo). Estando dentro de una carpeta del Catálogo sube directo ahi.
- Biblioteca: tarjeta "Catálogo" junto a "Proyectos AV". Mapa de Configuracion actualizado.
- tsc, lint:api, build OK. No probado en navegador ni contra Drive real. Sin deploy.

### 2026-12-16 - Fotografia de producto -> Catálogo automatico
- Nuevo entregable tipo "Fotografía de producto": campo opcional "Guardar fotos en Catálogo" (division + producto con chips de productos existentes). Se guarda en columna nueva `destino_catalogo` ({division, producto}), limpiada en servidor; solo superadmin/lider la cambian.
- Al subir fotos de ese entregable, la carpeta se resuelve una vez a Catálogo/<DIVISION>/<PRODUCTO> y queda en carpetaFotosUrl (correcciones van ahi tambien). Sin destino: carpeta del proyecto como siempre.
- Migracion `scripts/migrar-agregar-destino-catalogo.mjs` corrida en Turso produccion antes del deploy (el INSERT incluye la columna).
- tsc, lint:api, build OK. No probado en navegador. Sin deploy.

### 2026-12-16 - Vincular fotos ya subidas a Drive (superadmin)
- Entregable de fotografia: boton "Vincular fotos que ya están en Drive" (solo superadmin) -> `VincularCarpetaDialog`: navegar la Biblioteca (divisiones, Catálogo, AV Control) o pegar link de carpeta; muestra cuantas fotos hay + 6 miniaturas; agregar o reemplazar galeria. Guarda como una subida normal (galeria, carpetaFotosUrl, ultimaActividad, pasa a revision, avisa revisores) sin volver a subir nada.
- API `GET /api/biblioteca?accion=imagenes&carpeta=ID`: solo superadmin, carpeta validada dentro de la Biblioteca (rutaDentroDeRaiz) y que sea carpeta; imagenes + RAW, orden por nombre, tope 2000. No se hace publico nada (la cuenta de servicio ya lee la Biblioteca).
- Limite: carpetas fuera de la Biblioteca se rechazan (miniaturas/descargas no funcionarian).
- tsc, lint:api, build OK. No probado en navegador ni contra Drive real. Sin deploy.
- Fix: error React #310 al abrir entregable (useState de "vincular" quedo despues del return temprano). Movido arriba. Deploy inmediato.
- Vincular fotos: ahora busca tambien en subcarpetas (hasta 300 carpetas / 2000 fotos), orden por ruta+nombre. tsc/lint/build OK. No probado contra Drive real.

### 2026-12-17 - Quitar fotos vinculadas sin borrarlas de Drive
- Bug: quitar fotos de la galeria las mandaba a la papelera de Drive, incluso las vinculadas desde una carpeta propia de la Biblioteca.
- Galeria (Editar fotos): "Marcar todas"/"Desmarcar"; "Eliminar N marcadas" abre modal centrado: "Solo quitar" (no toca Drive) o "Quitar y borrar en Drive".
- `api/drive-delete.ts`: sube por los padres; si el archivo esta en la Biblioteca fuera de "AV Control" responde 409 y no lo borra. Subidas de la app (AV Control) y viejas fuera de la Biblioteca se borran como antes.
- tsc, lint:api, build OK. No probado en navegador ni contra Drive real.
- Galeria fotos: dejar presionada una foto (0.5 s) la marca para quitar y entra a Editar fotos; con marcadas, tocar otra la suma/quita. tsc/build OK. No probado en navegador/celular.
- Galeria fotos (superadmin): chip con la ruta de la carpeta ligada (carpetaFotosUrl) + X para desvincular (modal centrado, no borra nada en Drive). Al quitar todas las fotos se desvincula sola. tsc/build OK. No probado en navegador.
- Galeria: en Editar fotos tocar cualquier parte de la foto marca/desmarca; marcas se pintan al instante (estado local, sin esperar servidor ni parpadeo con varias rapidas). tsc/build OK. No probado en navegador.
- Bug "Este archivo no tiene carpeta (o no se pudo leer)" en Link de la carpeta: la cuenta de servicio no ve `parents` de fotos subidas a mano a la Biblioteca. `api/drive-folder.ts` reintenta con el token del dueño. Ademas al quitar fotos o desvincular, la carpeta ligada se recalcula con la primera foto que queda. lint/tsc/build OK. No probado contra Drive real.
