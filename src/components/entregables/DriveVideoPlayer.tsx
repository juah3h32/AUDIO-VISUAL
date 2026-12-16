import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { Bookmark, Clock, Heart, Loader2, MessageCircle, MoreHorizontal, Music2, Pause, Play, Send, Smartphone } from "lucide-react";
import { cn } from "@/lib/utils";

export type MotivoErrorDrive = "sin_acceso" | "no_encontrado" | "desconocido";

/** Lo que el padre puede pedirle al reproductor desde afuera — ej. saltar al minuto exacto de
 * una observacion al tocarla (ver RevisarEntregableDialog.tsx). */
export interface DriveVideoPlayerHandle {
  seekTo: (segundos: number) => void;
}

/**
 * El <video> del navegador solo avisa "fallo" sin decir por que (403 sin acceso, 404 borrado,
 * credenciales invalidas...) — antes de rendirse se le pregunta al propio proxy (`/api/drive-video`,
 * ver ese archivo) el motivo real, leyendo el JSON de error que si expone el status HTTP.
 */
async function diagnosticarProxyDrive(fileId: string): Promise<MotivoErrorDrive> {
  try {
    const res = await fetch(`/api/drive-video?id=${encodeURIComponent(fileId)}`, {
      method: "HEAD",
      credentials: "include",
    });
    if (res.status === 401 || res.status === 403) return "sin_acceso";
    if (res.status === 404) return "no_encontrado";
    return "desconocido";
  } catch {
    return "desconocido";
  }
}

export function formatoTiempo(segundos: number): string {
  const m = Math.floor(segundos / 60);
  const s = Math.floor(segundos % 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

/**
 * Como se dimensiona el escenario del video (aqui estuvieron varios bugs: "se ve chueco",
 * "no se ve nada", "se desajusta en otra pantalla").
 *
 * Version anterior: calculaba el ancho de la columna con una formula de `vh` que ADIVINABA
 * cuanto alto ocupaban el titulo/subtitulo/barras del reproductor (un numero fijo restado).
 * En una pantalla distinta (mas angosta, con el titulo envolviendo a 2 lineas, con otra fuente
 * del sistema) ese numero quedaba mal y el video se desbordaba o se encogia de mas.
 *
 * Version actual: ya no se adivina nada.
 * - En pantallas grandes (`lg:` — la fila de video+observaciones queda lado a lado con
 *   `items-stretch` en RevisarEntregableDialog.tsx), el ESCENARIO mide su alto al 100% de esa
 *   fila (una medida real, resuelta por el navegador con el espacio que de verdad sobra) y de
 *   ahi deriva su ancho con `aspect-ratio`. `max-width:100%` es solo un techo de seguridad.
 * - En pantallas angostas (video y observaciones apilados), no hay una fila con alto definido
 *   para heredar — ahi se mide al reves: ancho 100% (de columna apilada) con alto derivado,
 *   topado a `60vh` para no tapar toda la pantalla.
 * - `min-height` evita que la caja colapse a 0 en cualquier caso raro.
 * - El <video> usa `h-full w-full object-cover` mas `scale-[1.03]` (3% de "overscan"): Chrome
 *   puede renderizar una linea de 1px en un borde cuando un <video> esta en un contenedor con
 *   `overflow-hidden` + esquinas redondeadas (bug de compositing conocido). El 3% extra empuja
 *   ese borde fuera del area visible recortada, sin notarse como zoom.
 * - `origin-bottom`: sin esto, el escalado crece parejo hacia los 4 lados desde el centro — el
 *   borde DE ABAJO (donde el navegador dibuja los controles nativos: play, tiempo, volumen,
 *   pantalla completa) se empuja hacia afuera igual que los demas y el `overflow-hidden` del
 *   contenedor recorta un pedazo de esa barra ("se ve cortado debajo"). Con el origen del escalado
 *   anclado abajo, el borde inferior NO se mueve — los controles quedan completos — y el 3% de
 *   overscan se va todo hacia arriba/lados, donde no hay nada que se note cortado.
 *
 *   (Se probo reservar una franja de `padding-bottom` para los controles nativos, pero encogia
 *   el video y empeoraba el recorte de subtitulos quemados cerca del borde — revertido.)
 */
const ESCENARIO_BASE =
  "relative flex items-center justify-center overflow-hidden bg-black " +
  "w-full max-h-[60dvh] min-h-[180px] " +
  "lg:h-full lg:w-auto lg:max-w-full lg:max-h-none lg:min-h-[160px]";
export const DriveVideoPlayer = forwardRef<
  DriveVideoPlayerHandle,
  {
    fileId: string;
    /** Cambia cuando se reemplaza el video en el MISMO archivo de Drive: sin esto el navegador
     * seguia mostrando el video viejo (misma URL, cache 1h). */
    version?: string;
    orientacion?: "vertical" | "horizontal" | null;
    onMomentoPausa?: (tiempo: string) => void;
    onError?: (motivo: MotivoErrorDrive) => void;
    onOrientacion?: (orientacion: "vertical" | "horizontal") => void;
    onRatio?: (ratio: number) => void;
  }
>(function DriveVideoPlayer({ fileId, version, orientacion, onMomentoPausa, onError, onOrientacion, onRatio }, ref) {
  const [cargando, setCargando] = useState(true);
  // Vista previa "como se vera en redes" (reels): iconos de me gusta/comentar/compartir, cuenta y
  // texto encima del video para checar que nada importante quede tapado. Siempre arranca
  // prendida; se puede ocultar, pero al abrir otro video vuelve a salir.
  const [vistaRedes, setVistaRedes] = useState(true);
  const alternarVistaRedes = () => setVistaRedes((v) => !v);
  // Boton grande de play/pausa al centro (se ve al pasar el mouse o en pausa).
  const [reproduciendo, setReproduciendo] = useState(false);
  const alternarReproduccion = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused || v.ended) void v.play().catch(() => {});
    else v.pause();
  };
  const [bufereando, setBufereando] = useState(false);
  const [ratio, setRatio] = useState<number | null>(null);
  const [intento, setIntento] = useState(0);
  // El <video> real (vertical u horizontal, solo uno montado a la vez) — expone `seekTo` al
  // padre para saltar (pausado) al minuto exacto de una observacion con un clic (ver
  // RevisarEntregableDialog.tsx).
  const videoRef = useRef<HTMLVideoElement>(null);
  useImperativeHandle(ref, () => ({
    seekTo: (segundos: number) => {
      const v = videoRef.current;
      if (!v) return;
      // Se queda PAUSADO en ese cuadro (no reproduce): sirve para ver bien la toma que se pide
      // cambiar; el usuario le da play si quiere.
      v.pause();
      v.currentTime = segundos;
    },
  }));
  // Solo para no llamar a `onMomentoPausa` en cada frame (timeupdate dispara varias veces por
  // segundo) — se avisa al padre nada mas cuando el segundo ENTERO realmente cambio.
  const ultimoSegundoRef = useRef<number | null>(null);
  const alActualizarTiempo = (e: React.SyntheticEvent<HTMLVideoElement>) => {
    const v = e.currentTarget;
    const segundo = Math.floor(v.currentTime);
    if (segundo !== ultimoSegundoRef.current) {
      ultimoSegundoRef.current = segundo;
      onMomentoPausa?.(formatoTiempo(v.currentTime));
    }
  };
  // El video ya no sale directo de Drive con el token OAuth del usuario (se vencia cada ~1h y
  // fallaba si el archivo no estaba compartido con esa cuenta) — sale del propio dominio,
  // vía `/api/drive-video`, que lo pide con una cuenta de servicio fija (ver ese archivo).
  // Ese proxy exige sesion de AV Control: la cookie httpOnly de sesion viaja sola en la peticion
  // del <video>, sin que haga falta pegarla a la URL.
  const src = `/api/drive-video?id=${encodeURIComponent(fileId)}${version ? `&v=${encodeURIComponent(version)}` : ""}`;

  // Sin esto, el contador de reintentos de un video anterior se arrastraba al siguiente —
  // un video nuevo con mala suerte se quedaba sin su propio reintento. Y `ratio` TAMBIEN tenia
  // que resetearse aqui: al agregar la pestaña horizontal/vertical (misma instancia de
  // DriveVideoPlayer, solo cambia el `fileId` prop), el `ratio` detectado del video ANTERIOR se
  // quedaba pegado mientras el nuevo cargaba — `esVertical` lo usaba para decidir que rama de
  // JSX dibujar, asi que un video vertical se renderizaba un instante con la forma del horizontal
  // anterior (o viceversa), aplastando/recortando el video de mas hasta que llegara la metadata
  // real. Volver a `null` hace que mientras tanto se use el fallback por `orientacion` (la
  // etiqueta ya guardada de ESTE video), no la medida del otro.
  useEffect(() => {
    setIntento(0);
    setRatio(null);
    setCargando(true);
  }, [fileId]);

  // Un primer error (ej. un hipo de red pidiendole el video al proxy) no tira la toalla de una:
  // se reintenta una vez solita (remontando el <video> con una key distinta) antes de avisarle
  // al padre que use el visor de respaldo. Asi un hipo pasajero no te saca del reproductor propio.
  const manejarError = async () => {
    if (intento < 1) {
      setIntento((n) => n + 1);
      setCargando(true);
      return;
    }
    onError?.(await diagnosticarProxyDrive(fileId));
  };

  // Mientras no se conoce la proporcion real se usa una de referencia segun la orientacion ya
  // etiquetada — asi la caja no da un salto grande cuando el video carga. Si no hay ninguna
  // etiqueta guardada todavia (`orientacion` null — primera vez que se abre este video, o dato
  // historico sin ese campo), se asume vertical en vez de horizontal: la rama horizontal usa una
  // caja mas chica/distinta, y un video vertical sin etiqueta arrancaba ahi para luego saltar de
  // golpe a la caja grande de vertical en cuanto cargaba la metadata real. Solo se trata como
  // horizontal con confirmacion real (ratio ya leido, o la etiqueta guardada dice "horizontal").
  const esVertical = ratio != null ? ratio < 1 : orientacion !== "horizontal";
  const ratioDetectado = ratio ?? (esVertical ? 9 / 16 : 16 / 9);
  // Antes se ensanchaba la caja vertical mas alla de su proporcion real (9:16) para que se viera
  // mas grande — a costa de que `object-cover` recortara los lados del video de verdad. Se usa la
  // proporcion real tal cual: la caja sale mas angosta, pero nada del video queda fuera de cuadro.
  const ratioCaja = ratioDetectado;

  // En vertical, header y pie eran barras solidas separadas del video — en una columna angosta
  // se leian como si fueran bandas negras (letterbox) encima del propio video. Aqui en cambio
  // van flotando SOBRE el video (degradado, sin fondo solido), como en cualquier app de reels:
  // no le quitan alto al video y no se confunden con un margen.
  if (esVertical) {
    return (
      <div
        className={cn(ESCENARIO_BASE, "group/player mx-auto rounded-lg shadow-card ring-1 ring-black/10")}
        style={{ aspectRatio: String(ratioCaja) }}
      >
        {(cargando || bufereando) && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
            <Loader2 className="h-5 w-5 animate-spin text-white/50" />
            <span className="text-[11px] text-white/40">
              {cargando ? "Cargando video..." : "Recuperando buffer..."}
            </span>
          </div>
        )}
        {src && (
          <video
            ref={videoRef}
            key={`${fileId}-${version ?? ""}-${intento}`}
            src={src}
            controls
            playsInline
            preload="metadata"
            className={cn(
              "h-full w-full scale-[1.03] origin-bottom object-cover [accent-color:#FB670B]",
              "[&:fullscreen]:scale-100 [&:fullscreen]:object-contain [&:fullscreen]:bg-black",
              "[&:-webkit-full-screen]:scale-100 [&:-webkit-full-screen]:object-contain [&:-webkit-full-screen]:bg-black",
              cargando && "invisible"
            )}
            onError={manejarError}
            onCanPlay={() => setCargando(false)}
            onWaiting={() => setBufereando(true)}
            onPlaying={() => setBufereando(false)}
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              setCargando(false);
              const r = v.videoWidth / v.videoHeight;
              if (!Number.isFinite(r) || r <= 0) return;
              setRatio(r);
              onOrientacion?.(r < 1 ? "vertical" : "horizontal");
              onRatio?.(r);
            }}
            onTimeUpdate={alActualizarTiempo}
            onPlay={() => setReproduciendo(true)}
            onPause={(e) => {
              setReproduciendo(false);
              const v = e.currentTarget;
              if (onMomentoPausa && !v.ended) onMomentoPausa(formatoTiempo(v.currentTime));
            }}
          />
        )}

        {vistaRedes && !cargando && <CapaRedes />}

        {!cargando && (
          <button
            type="button"
            onClick={alternarReproduccion}
            aria-label={reproduciendo ? "Pausar" : "Reproducir"}
            className={cn(
              "absolute left-1/2 top-1/2 z-20 flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-sm transition-all duration-200 hover:scale-105 hover:bg-black/60",
              reproduciendo ? "opacity-0 group-hover/player:opacity-100" : "opacity-100"
            )}
          >
            {reproduciendo ? <Pause className="h-7 w-7 fill-white" /> : <Play className="ml-1 h-7 w-7 fill-white" />}
          </button>
        )}

        <div className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center gap-2 bg-gradient-to-b from-black/70 to-transparent px-2.5 pb-5 pt-2">
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent-dato" />
          <button
            type="button"
            onClick={alternarVistaRedes}
            className={cn(
              "pointer-events-auto ml-auto flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-semibold backdrop-blur-sm transition-colors",
              vistaRedes ? "bg-white text-black" : "bg-black/50 text-white hover:bg-black/70"
            )}
            title="Ver con los iconos de redes encima (me gusta, comentar, compartir) para revisar que no tapen nada"
          >
            <Smartphone className="h-3 w-3" />
            {vistaRedes ? "Quitar vista redes" : "Vista redes"}
          </button>
        </div>

        {!vistaRedes && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center gap-1.5 bg-gradient-to-t from-black/70 to-transparent px-2.5 pb-2 pt-5">
            <Clock className="h-3 w-3 shrink-0 text-white/50" />
            <span className="truncate text-[10.5px] leading-tight text-white/60">
              El minuto se sigue solo mientras reproduces.
            </span>
          </div>
        )}
      </div>
    );
  }

  return (
    // Sin `lg:h-full`: ese forzaba esta columna a estirarse a la altura de observaciones (ver el
    // comentario en RevisarEntregableDialog.tsx sobre `lg:self-start`) y dejaba espacio en blanco
    // debajo del footer, porque header+video(aspect-ratio)+footer no llenan una altura ajena a
    // su propio contenido. Sin esa altura forzada, la columna solo ocupa lo que necesita.
    <div className="flex w-full flex-col overflow-hidden rounded-lg bg-[#0B0B0C] shadow-card ring-1 ring-black/10 lg:w-auto">
      <div className="flex shrink-0 items-center gap-2 border-b border-white/10 bg-[#141416] px-2.5 py-2">
        <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent-dato" />
      </div>

      {/* A diferencia de ESCENARIO_BASE (usado en la rama vertical), esta caja NO usa
          `lg:h-full`/`flex-1`: el wrapper de arriba ya no se estira a la altura de observaciones
          (ver comentario del wrapper), asi que no hay una altura externa de la cual derivar el
          ancho via aspect-ratio — colgarse de flex-grow sin esa altura externa colapsaba la caja
          a su min-height (video minusculo). En vez de eso, esta caja se acota con un ANCHO maximo
          fijo y aspect-ratio deriva el ALTO a partir de ese ancho — tamaño predecible, sin pelear
          con el flexbox de la columna. Tope mas generoso que antes (el dialogo ya tiene sobra de
          ancho via `max-w-[95vw]`/`lg:w-fit`, nunca fue el dialogo el que limitaba el tamaño). */}
      <div
        className="relative flex w-full min-h-[180px] max-h-[65dvh] items-center justify-center overflow-hidden bg-black lg:max-h-[70dvh] lg:max-w-4xl"
        style={{ aspectRatio: String(ratioCaja) }}
      >
        {(cargando || bufereando) && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
            <Loader2 className="h-5 w-5 animate-spin text-white/50" />
            <span className="text-[11px] text-white/40">
              {cargando ? "Cargando video..." : "Recuperando buffer..."}
            </span>
          </div>
        )}
        {src && (
          <video
            ref={videoRef}
            key={`${fileId}-${version ?? ""}-${intento}`}
            src={src}
            controls
            playsInline
            preload="metadata"
            className={cn(
              "h-full w-full scale-[1.03] origin-bottom object-cover [accent-color:#FB670B]",
              "[&:fullscreen]:scale-100 [&:fullscreen]:object-contain [&:fullscreen]:bg-black",
              "[&:-webkit-full-screen]:scale-100 [&:-webkit-full-screen]:object-contain [&:-webkit-full-screen]:bg-black",
              cargando && "invisible"
            )}
            onError={manejarError}
            // Red de seguridad: si por lo que sea no llego `loadedmetadata`, el video no se queda invisible.
            onCanPlay={() => setCargando(false)}
            onWaiting={() => setBufereando(true)}
            onPlaying={() => setBufereando(false)}
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              setCargando(false);
              const r = v.videoWidth / v.videoHeight;
              // Un ratio no finito (metadata incompleta) romperia `aspect-ratio` y dejaria la caja sin forma.
              if (!Number.isFinite(r) || r <= 0) return;
              setRatio(r);
              onOrientacion?.(r < 1 ? "vertical" : "horizontal");
              onRatio?.(r);
            }}
            onTimeUpdate={alActualizarTiempo}
            onPause={(e) => {
              const v = e.currentTarget;
              if (onMomentoPausa && !v.ended) onMomentoPausa(formatoTiempo(v.currentTime));
            }}
          />
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1.5 border-t border-white/10 bg-[#141416] px-2.5 py-1.5">
        <Clock className="h-3 w-3 shrink-0 text-white/35" />
        <span className="truncate text-[10.5px] leading-tight text-white/45">
          El minuto se sigue solo mientras reproduces, segundo a segundo.
        </span>
      </div>
    </div>
  );
});

/** Iconos genericos estilo reels sobre el video (no interactivos, no tapan los controles):
 * columna derecha de acciones, cuenta + texto + audio abajo. Sirve para checar zonas seguras. */
function CapaRedes() {
  const accion = (Icono: typeof Heart, texto: string) => (
    <div className="flex flex-col items-center gap-0.5">
      <Icono className="h-[22px] w-[22px] text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]" strokeWidth={2} />
      <span className="text-[10px] font-semibold text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]">{texto}</span>
    </div>
  );
  return (
    <div className="pointer-events-none absolute inset-0 z-10">
      <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/60 to-transparent" />
      <div className="absolute bottom-[13%] right-2.5 flex flex-col items-center gap-3.5">
        {accion(Heart, "12.4 mil")}
        {accion(MessageCircle, "318")}
        {accion(Send, "1,204")}
        {accion(Bookmark, "")}
        <MoreHorizontal className="h-5 w-5 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.6)]" />
        <div className="h-6 w-6 rounded-md border-2 border-white bg-[#F26C0F]" />
      </div>
      <div className="absolute bottom-[5%] left-3 right-14 space-y-1.5 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.7)]">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-full bg-[#F26C0F] ring-1 ring-white">
            <img src="/logo-go-blanco.png" alt="" className="h-4 w-4 object-contain" />
          </div>
          <span className="text-[12px] font-semibold">grupoortiz_mexico</span>
          <span className="rounded-md border border-white/80 px-2 py-px text-[10.5px] font-semibold">Seguir</span>
        </div>
        <p className="line-clamp-2 text-[11.5px] leading-snug">Así se verá el texto de la publicación sobre el video... más</p>
        <div className="flex items-center gap-1.5 text-[10.5px]">
          <Music2 className="h-3 w-3" />
          <span className="truncate">Audio original</span>
        </div>
      </div>
    </div>
  );
}
