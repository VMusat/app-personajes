// Almacén de personajes, objetos de campaña y tiradas compartidas.
// Dos implementaciones con la misma interfaz: Firebase (compartido) y local (este navegador).
import type { Personaje } from '../motor/personaje'
import type { ObjetoCampaña } from './objetosCampaña'
import type { ImagenSesion, NotaSesion, PantallaDM } from './pantalla'
import type { Criatura } from './criaturas'
import type { MesaPublica } from './mesa'
import type { Beneficio, PjCampaña } from './beneficios'

export interface Usuario {
  uid: string
  nombre: string
  email: string
}

export interface TiradaCompartida {
  id: string
  uid: string
  personaje: string
  texto: string
  total: number
  detalle: string
  fecha: number
}

/** Alguien que ha entrado con su cuenta pero aún no está en la lista de jugadores. */
export interface SolicitudAcceso {
  uid: string
  email: string
  nombre: string
  fecha: number
}

export interface InfoCampaña {
  nombre: string
  dms: string[]
  miembros: string[]
}

export type Cancelar = () => void

export interface Repo {
  modo: 'firebase' | 'local'
  alCambiarUsuario(cb: (u: Usuario | null) => void): Cancelar
  entrar(): Promise<void>
  salir(): Promise<void>
  /** Información de la campaña (null si no existe o no eres miembro). */
  campaña(): Promise<InfoCampaña | null>
  crearCampaña(nombre: string): Promise<void>
  guardarCampaña(c: InfoCampaña): Promise<void>
  esDM(): boolean
  /** Personajes visibles: los propios (o todos si eres DM). */
  personajes(cb: (ps: Personaje[]) => void): Cancelar
  guardarPersonaje(p: Personaje): Promise<void>
  borrarPersonaje(id: string): Promise<void>
  objetos(cb: (os: ObjetoCampaña[]) => void): Cancelar
  guardarObjeto(o: ObjetoCampaña): Promise<void>
  borrarObjeto(id: string): Promise<void>
  tiradas(cb: (ts: TiradaCompartida[]) => void): Cancelar
  compartirTirada(t: Omit<TiradaCompartida, 'id' | 'uid' | 'fecha'>): Promise<void>
  /** Quien no tiene acceso deja su solicitud para que el DM la valide. */
  solicitarAcceso(): Promise<void>
  /** Solicitudes pendientes (solo DM). */
  solicitudes(cb: (s: SolicitudAcceso[]) => void): Cancelar
  /** El DM acepta (añade el email a la lista) o rechaza una solicitud. */
  resolverSolicitud(s: SolicitudAcceso, aceptar: boolean): Promise<void>
  /** Pantalla del DM: el escenario de la sesión (solo DM). */
  pantalla(cb: (p: PantallaDM | null) => void, alError?: (e: Error) => void): Cancelar
  guardarPantalla(p: PantallaDM): Promise<void>
  /** Notas de sesión importadas de la bóveda (solo DM). */
  sesiones(cb: (ns: NotaSesion[]) => void, alError?: (e: Error) => void): Cancelar
  guardarSesion(n: NotaSesion): Promise<void>
  borrarSesion(id: string): Promise<void>
  /** Imágenes de las notas de sesión, como los mapas (solo DM). */
  imagenes(cb: (is: ImagenSesion[]) => void, alError?: (e: Error) => void): Cancelar
  guardarImagen(i: ImagenSesion): Promise<void>
  /** Bestiario: el catálogo de criaturas (solo DM). */
  criaturas(cb: (cs: Criatura[]) => void, alError?: (e: Error) => void): Cancelar
  guardarCriatura(c: Criatura): Promise<void>
  borrarCriatura(id: string): Promise<void>
  /** La mesa que ven los jugadores (todos la leen; solo el DM la publica). */
  mesa(cb: (m: MesaPublica | null) => void): Cancelar
  publicarMesa(m: MesaPublica): Promise<void>
  /** Los personajes de la campaña que todos ven, para elegirlos como aliados (solo nombre e id). */
  pjsCampaña(cb: (ps: PjCampaña[]) => void, alError?: (e: Error) => void): Cancelar
  publicarPj(p: PjCampaña): Promise<void>
  /** Lo que unos PJs les dan a otros (Bardic Inspiration, Aid...). Todos los leen; cualquiera los da o los gasta. */
  beneficios(cb: (bs: Beneficio[]) => void, alError?: (e: Error) => void): Cancelar
  darBeneficio(b: Beneficio): Promise<void>
  borrarBeneficio(id: string): Promise<void>
}

// ── Modo local

const CLAVE = 'app-personajes:'
const leer = <T,>(k: string, def: T): T => {
  try {
    const v = localStorage.getItem(CLAVE + k)
    return v ? (JSON.parse(v) as T) : def
  } catch {
    return def
  }
}
const escribir = (k: string, v: unknown) => {
  try {
    localStorage.setItem(CLAVE + k, JSON.stringify(v))
  } catch {
    // almacenamiento lleno o bloqueado
  }
}

export function repoLocal(): Repo {
  const oyentes = {
    personajes: new Set<(ps: Personaje[]) => void>(),
    objetos: new Set<(os: ObjetoCampaña[]) => void>(),
    tiradas: new Set<(t: TiradaCompartida[]) => void>(),
    pantalla: new Set<(p: PantallaDM | null) => void>(),
    sesiones: new Set<(ns: NotaSesion[]) => void>(),
    imagenes: new Set<(is: ImagenSesion[]) => void>(),
    criaturas: new Set<(cs: Criatura[]) => void>(),
    mesa: new Set<(m: MesaPublica | null) => void>(),
    beneficios: new Set<(bs: Beneficio[]) => void>(),
  }
  const usuario: Usuario = { uid: 'local', nombre: 'Este navegador', email: '' }
  const avisar = () => {
    const ps = leer<Personaje[]>('personajes', [])
    oyentes.personajes.forEach((cb) => cb(ps))
    const os = leer<ObjetoCampaña[]>('objetos', [])
    oyentes.objetos.forEach((cb) => cb(os))
    const ts = leer<TiradaCompartida[]>('tiradas', [])
    oyentes.tiradas.forEach((cb) => cb(ts))
    const pd = leer<PantallaDM | null>('pantalla', null)
    oyentes.pantalla.forEach((cb) => cb(pd))
    const ns = leer<NotaSesion[]>('sesiones', [])
    oyentes.sesiones.forEach((cb) => cb(ns))
    const is = leer<ImagenSesion[]>('imagenes', [])
    oyentes.imagenes.forEach((cb) => cb(is))
    const cs = leer<Criatura[]>('criaturas', [])
    oyentes.criaturas.forEach((cb) => cb(cs))
    const m = leer<MesaPublica | null>('mesa', null)
    oyentes.mesa.forEach((cb) => cb(m))
    const bs = leer<Beneficio[]>('beneficios', [])
    oyentes.beneficios.forEach((cb) => cb(bs))
  }
  window.addEventListener('storage', (e) => {
    if (e.key?.startsWith(CLAVE)) avisar()
  })
  return {
    modo: 'local',
    alCambiarUsuario(cb) {
      cb(usuario)
      return () => {}
    },
    async entrar() {},
    async salir() {},
    async campaña() {
      return leer<InfoCampaña>('campaña', { nombre: 'Herederos de la Miasma', dms: ['local'], miembros: [] })
    },
    async crearCampaña(nombre) {
      escribir('campaña', { nombre, dms: ['local'], miembros: [] })
    },
    async guardarCampaña(c) {
      escribir('campaña', c)
    },
    esDM: () => true,
    personajes(cb) {
      oyentes.personajes.add(cb)
      cb(leer('personajes', []))
      return () => oyentes.personajes.delete(cb)
    },
    async guardarPersonaje(p) {
      const ps = leer<Personaje[]>('personajes', []).filter((x) => x.id !== p.id)
      escribir('personajes', [...ps, { ...p, propietario: 'local', actualizado: new Date().toISOString() }])
      avisar()
    },
    async borrarPersonaje(id) {
      escribir('personajes', leer<Personaje[]>('personajes', []).filter((x) => x.id !== id))
      avisar()
    },
    objetos(cb) {
      oyentes.objetos.add(cb)
      cb(leer('objetos', []))
      return () => oyentes.objetos.delete(cb)
    },
    async guardarObjeto(o) {
      const os = leer<ObjetoCampaña[]>('objetos', []).filter((x) => x.id !== o.id)
      escribir('objetos', [...os, { ...o, actualizado: new Date().toISOString() }])
      avisar()
    },
    async borrarObjeto(id) {
      escribir('objetos', leer<ObjetoCampaña[]>('objetos', []).filter((x) => x.id !== id))
      avisar()
    },
    tiradas(cb) {
      oyentes.tiradas.add(cb)
      cb(leer('tiradas', []))
      return () => oyentes.tiradas.delete(cb)
    },
    async compartirTirada(t) {
      const ts = leer<TiradaCompartida[]>('tiradas', [])
      escribir('tiradas', [{ ...t, id: String(Date.now()), uid: 'local', fecha: Date.now() }, ...ts].slice(0, 50))
      avisar()
    },
    // En modo local no hay más usuarios que validar
    async solicitarAcceso() {},
    solicitudes(cb) {
      cb([])
      return () => {}
    },
    async resolverSolicitud() {},
    pantalla(cb) {
      oyentes.pantalla.add(cb)
      cb(leer<PantallaDM | null>('pantalla', null))
      return () => oyentes.pantalla.delete(cb)
    },
    async guardarPantalla(p) {
      escribir('pantalla', p)
      avisar()
    },
    sesiones(cb) {
      oyentes.sesiones.add(cb)
      cb(leer('sesiones', []))
      return () => oyentes.sesiones.delete(cb)
    },
    async guardarSesion(n) {
      escribir('sesiones', [...leer<NotaSesion[]>('sesiones', []).filter((x) => x.id !== n.id), n])
      avisar()
    },
    async borrarSesion(id) {
      escribir('sesiones', leer<NotaSesion[]>('sesiones', []).filter((x) => x.id !== id))
      avisar()
    },
    imagenes(cb) {
      oyentes.imagenes.add(cb)
      cb(leer('imagenes', []))
      return () => oyentes.imagenes.delete(cb)
    },
    async guardarImagen(i) {
      escribir('imagenes', [...leer<ImagenSesion[]>('imagenes', []).filter((x) => x.id !== i.id), i])
      avisar()
    },
    criaturas(cb) {
      oyentes.criaturas.add(cb)
      cb(leer('criaturas', []))
      return () => oyentes.criaturas.delete(cb)
    },
    async guardarCriatura(c) {
      escribir('criaturas', [...leer<Criatura[]>('criaturas', []).filter((x) => x.id !== c.id), { ...c, actualizado: new Date().toISOString() }])
      avisar()
    },
    async borrarCriatura(id) {
      escribir('criaturas', leer<Criatura[]>('criaturas', []).filter((x) => x.id !== id))
      avisar()
    },
    mesa(cb) {
      oyentes.mesa.add(cb)
      cb(leer<MesaPublica | null>('mesa', null))
      return () => oyentes.mesa.delete(cb)
    },
    async publicarMesa(m) {
      escribir('mesa', m)
      avisar()
    },
    // En local todos los personajes están en este navegador
    pjsCampaña(cb) {
      const enviar = (ps: Personaje[]) => cb(ps.map((p) => ({ id: p.id, nombre: p.nombre, propietario: p.propietario })))
      oyentes.personajes.add(enviar)
      enviar(leer('personajes', []))
      return () => oyentes.personajes.delete(enviar)
    },
    async publicarPj() {},
    beneficios(cb) {
      oyentes.beneficios.add(cb)
      cb(leer('beneficios', []))
      return () => oyentes.beneficios.delete(cb)
    },
    async darBeneficio(b) {
      escribir('beneficios', [...leer<Beneficio[]>('beneficios', []).filter((x) => x.id !== b.id), b])
      avisar()
    },
    async borrarBeneficio(id) {
      escribir('beneficios', leer<Beneficio[]>('beneficios', []).filter((x) => x.id !== id))
      avisar()
    },
  }
}
