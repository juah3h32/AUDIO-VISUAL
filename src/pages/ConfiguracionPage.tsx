import { useEffect, useRef, useState } from "react";
import { AlertTriangle, BookOpen, FileDown, KeyRound, Loader2, RotateCcw, Trash2, UserX } from "lucide-react";
import {
  useActualizarGestorRequisiciones,
  useActualizarRolUsuario,
  useReactivarUsuario,
  useReiniciarPasswordUsuario,
  useUsuarios,
} from "@/hooks/useCatalogos";
import { useAuth } from "@/context/AuthContext";
import { ROLE_LABELS, puedeGestionarUsuarios } from "@/lib/roles";
import { vaciarTodaLaInfo } from "@/services/resetService";
import { Card, CardContent, CardFooter, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DemoBadge } from "@/components/DemoBadge";
import { PageHeader } from "@/components/layout/PageHeader";
import { InvitarUsuarioDialog } from "@/components/configuracion/InvitarUsuarioDialog";
import { DesactivarUsuarioDialog } from "@/components/configuracion/DesactivarUsuarioDialog";
import { CodigoActivacionDialog, type DatosCodigo } from "@/components/configuracion/CodigoActivacionDialog";
import { PASOS_GUIA, SLIDE_GUIA_H, SLIDE_GUIA_W, SlideCapsula, SlidePortada } from "@/components/configuracion/GuiaProduccionDoc";
import { avisoRecortes, descargarNodoComoPdf } from "@/lib/pdf";
import { ReportePendientesPdf } from "@/components/configuracion/ReportePendientesPdf";
import { MapaAlmacenamiento } from "@/components/configuracion/MapaAlmacenamiento";
import type { GestorRequisicionesPermisos, Usuario } from "@/types";

/** Vista previa a escala de UNA diapositiva (tamaño fijo) dentro de la tarjeta — mismo truco que
 * VistaPreviaEscalada.tsx (reportes), pero generico en ancho/alto para reusarlo con miniaturas
 * chicas (varias diapositivas en fila) en vez de una sola vista previa grande. */
function VistaPreviaDoc({ ancho, alto, children }: { ancho: number; alto: number; children: React.ReactNode }) {
  const contenedor = useRef<HTMLDivElement>(null);
  const [escala, setEscala] = useState(1);

  useEffect(() => {
    const el = contenedor.current;
    if (!el) return;
    const obs = new ResizeObserver(([entrada]) => setEscala(Math.min(1, entrada.contentRect.width / ancho)));
    obs.observe(el);
    return () => obs.disconnect();
  }, [ancho]);

  return (
    <div ref={contenedor} className="w-full overflow-hidden rounded-lg border border-border" style={{ height: alto * escala }}>
      <div style={{ transform: `scale(${escala})`, transformOrigin: "top left", width: ancho }}>{children}</div>
    </div>
  );
}

const PERMISO_LABELS: Record<keyof Omit<GestorRequisicionesPermisos, "activo">, string> = {
  crearEnNombreDeTerceros: "Crear requisiciones en nombre de terceros",
  editarDespuesDeEnviar: "Editar requisiciones despues de enviarlas",
  adjuntarArchivos: "Adjuntar archivos",
  verRequisicionesDeOtros: "Ver requisiciones creadas por otros usuarios",
  verInfoSolicitante: "Ver informacion del solicitante",
  verInfoProyectoVinculado: "Ver informacion del proyecto vinculado",
  verFechasYEstadosProduccion: "Ver fechas y estados de produccion",
  notificacionesCorreo: "Recibir notificaciones por correo",
  notificacionesSistema: "Recibir notificaciones dentro del sistema",
};

/**
 * Honestidad en la configuracion: estos dos permisos se guardan, pero todavia no hay nada en
 * la app que los aplique porque la funcionalidad que gobiernan no existe. Sin esta nota, el
 * lider cree que esta apagando algo y no pasa nada.
 */
const PERMISO_SIN_FUNCIONALIDAD: Partial<Record<keyof typeof PERMISO_LABELS, string>> = {
  adjuntarArchivos: "Aun no hay forma de adjuntar archivos a una requisicion en la app.",
  notificacionesCorreo: "Aun no hay envio de correo (requiere Cloud Functions, ver SECURITY.md).",
};

/** Mismo candado que el servidor (api/db/usuarios.ts `puedeAdministrarRol`): el lider no
 * reinicia ni desactiva a otro lider ni a un superadmin. */
function puedeAdministrar(actual: Usuario | null, objetivo: Usuario): boolean {
  if (!actual || actual.id === objetivo.id) return false;
  if (actual.rol === "superadmin") return true;
  if (actual.rol === "lider_audiovisual") return objetivo.rol !== "superadmin" && objetivo.rol !== "lider_audiovisual";
  return false;
}

export function ConfiguracionPage() {
  const { usuario: usuarioActual } = useAuth();
  const { data: todosLosUsuarios = [] } = useUsuarios();
  const usuarios = todosLosUsuarios.filter((u) => u.activo);
  const desactivados = todosLosUsuarios.filter((u) => !u.activo);
  const gestor = usuarios.find((u) => u.gestorRequisiciones?.activo);
  const [permisos, setPermisos] = useState<GestorRequisicionesPermisos | undefined>();
  const actualizarGestor = useActualizarGestorRequisiciones();
  const actualizarRol = useActualizarRolUsuario();
  const reiniciarPassword = useReiniciarPasswordUsuario();
  const reactivarUsuario = useReactivarUsuario();
  const [usuarioAReiniciar, setUsuarioAReiniciar] = useState<Usuario | null>(null);
  const [errorReinicio, setErrorReinicio] = useState<string | null>(null);
  const [codigoReinicio, setCodigoReinicio] = useState<DatosCodigo | null>(null);
  const [usuarioADesactivar, setUsuarioADesactivar] = useState<Usuario | null>(null);
  const [errorReactivar, setErrorReactivar] = useState<string | null>(null);
  const [confirmarReset, setConfirmarReset] = useState(false);
  const [reseteando, setReseteando] = useState(false);
  const [errorReset, setErrorReset] = useState<string | null>(null);
  // Un ref por diapositiva (portada + un paso por cada capsula) — se llenan con callback refs
  // en el render (cantidad fija, no hace falta un hook por cada una).
  const slidesRefs = useRef<(HTMLDivElement | null)[]>([]);
  // Descarga INDIVIDUAL por diapositiva (no una sola combinada) — estado propio por indice.
  const [descargandoIdx, setDescargandoIdx] = useState<number | null>(null);
  const [errorGuiaIdx, setErrorGuiaIdx] = useState<{ idx: number; mensaje: string } | null>(null);
  // Carpeta de Drive con el prompt maestro de tono — la persona puede abrirla directo, no solo
  // leer el nombre del archivo.
  const urlMd = "https://drive.google.com/drive/folders/1ci_PuRjcsSbQE78mI0d4kkmOx2NR7rk7";

  const nombresSlides = ["portada", ...PASOS_GUIA.map((p) => `paso-${p.numero}`)];

  const onDescargarSlide = async (idx: number) => {
    const nodo = slidesRefs.current[idx];
    if (!nodo) return;
    setDescargandoIdx(idx);
    setErrorGuiaIdx(null);
    try {
      const { recortes } = await descargarNodoComoPdf(
        nodo,
        `guia-produccion-${nombresSlides[idx]}.pdf`,
        "#FFFFFF",
        SLIDE_GUIA_W,
        SLIDE_GUIA_H,
        "landscape",
        3 // maxima calidad pedida — pixelRatio 3 en vez del 2 normal de Reportes
      );
      const aviso = avisoRecortes(recortes);
      if (aviso) setErrorGuiaIdx({ idx, mensaje: aviso });
    } catch (e) {
      setErrorGuiaIdx({ idx, mensaje: e instanceof Error ? e.message : "No se pudo generar el PDF." });
    } finally {
      setDescargandoIdx(null);
    }
  };

  const onVaciarTodo = async () => {
    setReseteando(true);
    setErrorReset(null);
    try {
      await vaciarTodaLaInfo();
      setConfirmarReset(false);
      window.location.reload();
    } catch (e) {
      setErrorReset(e instanceof Error ? e.message : "No se pudo vaciar la informacion.");
    } finally {
      setReseteando(false);
    }
  };

  // usuarios llega de forma asincrona (Firestore/demo) — sincronizar cuando este disponible.
  useEffect(() => {
    if (gestor?.gestorRequisiciones) setPermisos(gestor.gestorRequisiciones);
  }, [gestor]);

  const guardarPermisos = () => {
    if (!gestor || !permisos) return;
    actualizarGestor.mutate({ id: gestor.id, gestorRequisiciones: permisos });
  };

  return (
    <div className="space-y-6">
      <PageHeader title="Configuracion" description="Usuarios, roles y permisos del sistema.">
        <DemoBadge />
        <InvitarUsuarioDialog />
      </PageHeader>

      <Card className="border-dashed">
        <CardContent className="p-4 text-xs text-muted-foreground">
          La autorizacion real vive en el servidor (api/_shared/authz.ts) — ver SECURITY.md. Esta vista
          administra invitaciones y el permiso de gestor de requisiciones.
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Usuarios</CardTitle>
          <CardDescription>Roles asignados dentro del departamento.</CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Nombre</TableHead>
                <TableHead>Correo</TableHead>
                <TableHead>Rol</TableHead>
                <TableHead>Puesto</TableHead>
                <TableHead>Gestor de requisiciones</TableHead>
                {puedeGestionarUsuarios(usuarioActual) && <TableHead className="text-right">Acceso</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {usuarios.map((u) => (
                <TableRow key={u.id}>
                  <TableCell className="font-medium">{u.nombre}</TableCell>
                  <TableCell className="text-muted-foreground">{u.correo}</TableCell>
                  <TableCell>
                    {u.id === usuarioActual?.id || usuarioActual?.rol !== "superadmin" ? (
                      <Badge variant="outline">{ROLE_LABELS[u.rol]}</Badge>
                    ) : (
                      <Select
                        value={u.rol}
                        onValueChange={(value) =>
                          actualizarRol.mutate({ id: u.id, rol: value as typeof u.rol })
                        }
                      >
                        <SelectTrigger className="h-8 w-48 text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {Object.entries(ROLE_LABELS).map(([value, label]) => (
                            <SelectItem key={value} value={value}>
                              {label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </TableCell>
                  <TableCell className="text-muted-foreground">{u.puesto ?? "—"}</TableCell>
                  <TableCell>
                    {u.gestorRequisiciones?.activo ? (
                      <Badge variant="accent">Activo</Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">No</span>
                    )}
                  </TableCell>
                  {puedeGestionarUsuarios(usuarioActual) && (
                    <TableCell className="text-right">
                      {puedeAdministrar(usuarioActual, u) ? (
                      <div className="flex justify-end gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-9 gap-1 px-2.5 text-xs"
                          title="Reiniciar contraseña — la persona crea una nueva al entrar"
                          onClick={() => setUsuarioAReiniciar(u)}
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                          Reiniciar contraseña
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-9 gap-1 px-2.5 text-xs text-destructive hover:bg-destructive/10"
                          title="Desactivar — pierde acceso y su trabajo abierto pasa a otra persona"
                          onClick={() => setUsuarioADesactivar(u)}
                        >
                          <UserX className="h-3.5 w-3.5" />
                          Desactivar
                        </Button>
                      </div>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      {desactivados.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Usuarios desactivados</CardTitle>
            <CardDescription>
              Sin acceso al sistema. Su historial se conserva. Al reactivar entran con su misma contraseña.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nombre</TableHead>
                  <TableHead>Correo</TableHead>
                  <TableHead>Rol</TableHead>
                  <TableHead>Desactivado</TableHead>
                  {puedeGestionarUsuarios(usuarioActual) && <TableHead className="text-right">Acceso</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {desactivados.map((u) => (
                  <TableRow key={u.id} className="text-muted-foreground">
                    <TableCell className="font-medium">{u.nombre}</TableCell>
                    <TableCell>{u.correo}</TableCell>
                    <TableCell>
                      <Badge variant="outline">{ROLE_LABELS[u.rol]}</Badge>
                    </TableCell>
                    <TableCell className="text-xs">
                      {u.desactivadoEn ? new Date(u.desactivadoEn).toLocaleDateString("es-MX", { timeZone: "America/Mexico_City" }) : "—"}
                    </TableCell>
                    {puedeGestionarUsuarios(usuarioActual) && (
                      <TableCell className="text-right">
                        {puedeAdministrar(usuarioActual, u) && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-9 gap-1 px-2.5 text-xs"
                            disabled={reactivarUsuario.isPending}
                            onClick={async () => {
                              setErrorReactivar(null);
                              try {
                                await reactivarUsuario.mutateAsync(u.id);
                              } catch (e) {
                                setErrorReactivar(e instanceof Error ? e.message : "No se pudo reactivar.");
                              }
                            }}
                          >
                            <RotateCcw className="h-3.5 w-3.5" />
                            Reactivar
                          </Button>
                        )}
                      </TableCell>
                    )}
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {errorReactivar && <p className="p-3 text-xs text-destructive">{errorReactivar}</p>}
          </CardContent>
        </Card>
      )}

      {gestor && permisos && (
        <Card>
          <CardHeader>
            <CardTitle>Permisos de {gestor.nombre} (gestor de requisiciones)</CardTitle>
            <CardDescription>
              Configurable solo por el Lider Audiovisual. Ver reglas de negocio en SECURITY.md.
            </CardDescription>
          </CardHeader>
          <CardContent className="grid grid-cols-1 gap-2 md:grid-cols-2">
            {(Object.keys(PERMISO_LABELS) as Array<keyof typeof PERMISO_LABELS>).map((key) => (
              <label key={key} className="flex items-start gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={permisos[key]}
                  onChange={(e) => setPermisos({ ...permisos, [key]: e.target.checked })}
                  className="mt-0.5 h-4 w-4 rounded border-border"
                />
                <span>
                  {PERMISO_LABELS[key]}
                  {PERMISO_SIN_FUNCIONALIDAD[key] && (
                    <span className="block text-xs text-muted-foreground">
                      {PERMISO_SIN_FUNCIONALIDAD[key]}
                    </span>
                  )}
                </span>
              </label>
            ))}
          </CardContent>
          <CardFooter>
            <Button onClick={guardarPermisos} disabled={actualizarGestor.isPending}>
              {actualizarGestor.isPending ? "Guardando..." : "Guardar cambios"}
            </Button>
          </CardFooter>
        </Card>
      )}

      {usuarioActual?.rol === "superadmin" && <ReportePendientesPdf />}

      {usuarioActual?.rol === "superadmin" && <MapaAlmacenamiento />}

      {usuarioActual?.rol === "superadmin" && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BookOpen className="h-5 w-5" /> Guía del proceso de producción (cápsulas)
            </CardTitle>
            <CardDescription>
              Presentación de referencia para quien se incorpora al equipo: una diapositiva por paso
              (guion y tono, aprobación, voz y música, montaje/subtítulos, cierre/entrega). Exportable
              en PDF horizontal, máxima calidad.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex gap-3 overflow-x-auto pb-1">
              <div className="shrink-0 space-y-2" style={{ width: 220 }}>
                <VistaPreviaDoc ancho={SLIDE_GUIA_W} alto={SLIDE_GUIA_H}>
                  <SlidePortada
                    ref={(el) => {
                      slidesRefs.current[0] = el;
                    }}
                  />
                </VistaPreviaDoc>
                <p className="truncate text-xs font-medium">Portada</p>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full gap-1.5 text-xs"
                  onClick={() => onDescargarSlide(0)}
                  disabled={descargandoIdx !== null}
                >
                  {descargandoIdx === 0 ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />}
                  {descargandoIdx === 0 ? "Generando..." : "Descargar PDF"}
                </Button>
                {errorGuiaIdx?.idx === 0 && <p className="text-[11px] text-destructive">{errorGuiaIdx.mensaje}</p>}
              </div>
              {PASOS_GUIA.map((paso, i) => (
                <div key={paso.numero} className="shrink-0 space-y-2" style={{ width: 220 }}>
                  <VistaPreviaDoc ancho={SLIDE_GUIA_W} alto={SLIDE_GUIA_H}>
                    <SlideCapsula
                      ref={(el) => {
                        slidesRefs.current[i + 1] = el;
                      }}
                      paso={paso}
                      urlMd={urlMd}
                    />
                  </VistaPreviaDoc>
                  <p className="truncate text-xs font-medium">
                    Paso {paso.numero} — {paso.titulo}
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="w-full gap-1.5 text-xs"
                    onClick={() => onDescargarSlide(i + 1)}
                    disabled={descargandoIdx !== null}
                  >
                    {descargandoIdx === i + 1 ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileDown className="h-3.5 w-3.5" />}
                    {descargandoIdx === i + 1 ? "Generando..." : "Descargar PDF"}
                  </Button>
                  {errorGuiaIdx?.idx === i + 1 && <p className="text-[11px] text-destructive">{errorGuiaIdx.mensaje}</p>}
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {usuarioActual?.rol === "superadmin" && (
        <Card className="border-destructive/40">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" /> Zona de peligro
            </CardTitle>
            <CardDescription>
              Borra requisiciones, proyectos, entregables, guiones, salidas, notificaciones, equipo
              AV, colaboradores e invitaciones — deja la app como recien instalada. No toca la
              lista de usuarios/cuentas (para que nadie, incluido tu, se quede sin acceso).
            </CardDescription>
          </CardHeader>
          <CardFooter>
            <Button variant="outline" className="text-destructive hover:bg-red-50 dark:hover:bg-red-400/10" onClick={() => setConfirmarReset(true)}>
              Vaciar toda la info de la app
            </Button>
          </CardFooter>
        </Card>
      )}

      <ConfirmDialog
        open={confirmarReset}
        onOpenChange={(v) => {
          setConfirmarReset(v);
          if (!v) setErrorReset(null);
        }}
        title="¿Vaciar toda la informacion de la app?"
        description={
          <>
            <p>
              Esto borra para siempre requisiciones, proyectos, entregables, guiones, salidas,
              notificaciones, equipo AV, colaboradores e invitaciones. No se puede deshacer.
            </p>
            {errorReset && <p className="mt-2 font-medium text-destructive">{errorReset}</p>}
          </>
        }
        confirmLabel={reseteando ? "Borrando..." : "Borrar todo"}
        destructive
        confirmarTexto="BORRAR TODO"
        onConfirm={onVaciarTodo}
      />

      <ConfirmDialog
        open={Boolean(usuarioAReiniciar)}
        onOpenChange={(v) => {
          if (!v) {
            setUsuarioAReiniciar(null);
            setErrorReinicio(null);
          }
        }}
        title={`¿Reiniciar la contraseña de ${usuarioAReiniciar?.nombre}?`}
        description={
          <>
            <p>
              Se cierran sus sesiones abiertas y veras un codigo de activacion para pasarle. Con su correo
              + ese codigo crea una contraseña nueva. No pierde su rol ni su historial.
            </p>
            {errorReinicio && <p className="mt-2 font-medium text-destructive">{errorReinicio}</p>}
          </>
        }
        confirmLabel={reiniciarPassword.isPending ? "Reiniciando..." : "Reiniciar contraseña"}
        onConfirm={async () => {
          if (!usuarioAReiniciar || reiniciarPassword.isPending) return;
          setErrorReinicio(null);
          try {
            const r = await reiniciarPassword.mutateAsync(usuarioAReiniciar.id);
            setCodigoReinicio({ nombre: usuarioAReiniciar.nombre, correo: usuarioAReiniciar.correo, ...r });
            setUsuarioAReiniciar(null);
          } catch (e) {
            setErrorReinicio(e instanceof Error ? e.message : "No se pudo reiniciar.");
          }
        }}
      />

      <CodigoActivacionDialog datos={codigoReinicio} onClose={() => setCodigoReinicio(null)} />

      <DesactivarUsuarioDialog usuario={usuarioADesactivar} onClose={() => setUsuarioADesactivar(null)} />
    </div>
  );
}
