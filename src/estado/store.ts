// Estado global de la app.
import { create } from 'zustand'
import type { Datos } from '../datos/tipos'
import type { Personaje } from '../motor/personaje'
import type { ObjetoCampaña } from '../almacen/objetosCampaña'
import type { InfoCampaña, Repo, SolicitudAcceso, TiradaCompartida, Usuario } from '../almacen/repo'
import type { PeticionTirada, ResultadoTirada } from '../dados/tiradas'
import type { MesaPublica } from '../almacen/mesa'
import type { Beneficio, PjCampaña } from '../almacen/beneficios'

export type Vista =
  | { tipo: 'inicio' }
  | { tipo: 'crear'; id: string }
  | { tipo: 'hoja'; id: string; pestaña?: string }
  | { tipo: 'nivel'; id: string }
  | { tipo: 'almacen' }
  | { tipo: 'campaña' }
  | { tipo: 'guia' }
  | { tipo: 'pantalla' }
  | { tipo: 'bestiario' }
  | { tipo: 'mesa' }

interface Estado {
  datos?: Datos
  progresoDatos: [number, number]
  errorDatos?: string
  repo?: Repo
  usuario?: Usuario | null
  campaña?: InfoCampaña | null
  personajes: Personaje[]
  objetos: ObjetoCampaña[]
  tiradasCompartidas: TiradaCompartida[]
  solicitudes: SolicitudAcceso[]
  /** La mesa que publica el DM (combate y relojes). */
  mesa: MesaPublica | null
  /** Los personajes de la campaña (nombre e id), para elegir aliados. */
  pjsCampaña: PjCampaña[]
  /** Lo que unos PJs les dan a otros. */
  beneficios: Beneficio[]
  /** Si Firebase no deja leer los beneficios (reglas sin publicar). */
  errorBeneficios?: string
  /** Hoja de personaje abierta en esta pestaña: sus beneficios los aplica la propia hoja. */
  hojaAbierta?: string
  vista: Vista
  /** Historial local de tiradas. */
  tiradas: ResultadoTirada[]
  colaTiradas: PeticionTirada[]
  compartirTiradas: boolean
  set: (p: Partial<Estado>) => void
  tirar: (p: PeticionTirada) => void
}

export const useEstado = create<Estado>((set) => ({
  progresoDatos: [0, 1],
  personajes: [],
  objetos: [],
  tiradasCompartidas: [],
  solicitudes: [],
  mesa: null,
  pjsCampaña: [],
  beneficios: [],
  vista: { tipo: 'inicio' },
  tiradas: [],
  colaTiradas: [],
  compartirTiradas: leerPreferencia('compartirTiradas', true),
  set: (p) => set(p),
  // Como mucho 6 tiradas en espera: pulsar muchas veces seguidas no satura la página
  tirar: (p) => set((s) => (s.colaTiradas.length >= 6 ? {} : { colaTiradas: [...s.colaTiradas, p] })),
}))

export function leerPreferencia<T>(k: string, def: T): T {
  try {
    const v = localStorage.getItem(`pref:${k}`)
    return v === null ? def : (JSON.parse(v) as T)
  } catch {
    return def
  }
}

export function guardarPreferencia(k: string, v: unknown) {
  try {
    localStorage.setItem(`pref:${k}`, JSON.stringify(v))
  } catch {
    // sin almacenamiento
  }
}

// ── Enrutado por hash: #/hoja/<id>, #/crear/<id>, #/nivel/<id>, #/almacen, #/campaña, #/guia, #/pantalla, #/bestiario, #/mesa

export function vistaDeHash(h: string): Vista {
  const [, tipo, id, pestaña] = h.replace(/^#/, '').split('/')
  if (tipo === 'hoja' && id) return { tipo: 'hoja', id, pestaña }
  if (tipo === 'crear' && id) return { tipo: 'crear', id }
  if (tipo === 'nivel' && id) return { tipo: 'nivel', id }
  if (tipo === 'almacen') return { tipo: 'almacen' }
  if (tipo === 'campana') return { tipo: 'campaña' }
  if (tipo === 'guia') return { tipo: 'guia' }
  if (tipo === 'pantalla') return { tipo: 'pantalla' }
  if (tipo === 'bestiario') return { tipo: 'bestiario' }
  if (tipo === 'mesa') return { tipo: 'mesa' }
  return { tipo: 'inicio' }
}

const CLAVE_ANTES_MESA = 'vista-antes-de-mesa'

/** Al salir de la vista de mesa se vuelve a donde se estaba (la hoja o la Pantalla del DM), no al inicio. */
export function volverDeMesa() {
  let v: Vista = { tipo: 'inicio' }
  try {
    const g = sessionStorage.getItem(CLAVE_ANTES_MESA)
    if (g) v = JSON.parse(g) as Vista
  } catch {
    // sin almacenamiento: al inicio
  }
  ir(v.tipo === 'mesa' ? { tipo: 'inicio' } : v)
}

/** Al entrar en la vista de mesa (por botón o por la dirección), apunta de dónde se viene. */
export function recordarAntesDeMesa(nueva: Vista) {
  const actual = useEstado.getState().vista
  if (nueva.tipo !== 'mesa' || actual.tipo === 'mesa') return
  try {
    sessionStorage.setItem(CLAVE_ANTES_MESA, JSON.stringify(actual))
  } catch {
    // sin almacenamiento
  }
}

export function ir(v: Vista) {
  recordarAntesDeMesa(v)
  const h =
    v.tipo === 'inicio' ? '#/' :
    v.tipo === 'almacen' ? '#/almacen' :
    v.tipo === 'campaña' ? '#/campana' :
    v.tipo === 'guia' ? '#/guia' :
    v.tipo === 'pantalla' ? '#/pantalla' :
    v.tipo === 'bestiario' ? '#/bestiario' :
    v.tipo === 'mesa' ? '#/mesa' :
    v.tipo === 'hoja' ? `#/hoja/${v.id}${v.pestaña ? `/${v.pestaña}` : ''}` :
    `#/${v.tipo}/${v.id}`
  if (location.hash !== h) location.hash = h
  useEstado.getState().set({ vista: v })
}
