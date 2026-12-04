// Beneficios entre personajes: lo que un PJ le da a otro (Bardic Inspiration, Aid, Bless, curación, PG temporales...).
// Quien da elige a los aliados; el beneficio viaja por la colección compartida «beneficios» y lo recoge la hoja
// de quien lo recibe. Las condiciones de cada uno (alcance, si la tirada ha fallado...) se comprueban en la mesa.
import type { Personaje } from '../motor/personaje'

/** Lo mínimo de cada personaje de la campaña que ven todos los jugadores, para poder elegirlo como aliado. */
export interface PjCampaña {
  id: string
  nombre: string
  propietario?: string
}

export type TipoBeneficio = 'dado' | 'pgTemporales' | 'pgMaximos' | 'curacion' | 'efecto'

export interface Beneficio {
  id: string
  /** Personaje que lo recibe. */
  para: string
  paraNombre: string
  /** Personaje que lo da. */
  de: string
  deNombre: string
  /** Rasgo o conjuro: «Bardic Inspiration», «Aid»... */
  nombre: string
  tipo: TipoBeneficio
  /** dado: lo que se suma a una tirada d20 («1d8»). */
  dado?: string
  /** dado: se gasta al usarlo (Bardic Inspiration); si no, dura hasta que se quite (Bless). */
  unaVez?: boolean
  /** PG temporales, PG máximos o curación. En un efecto, PG temporales que se pueden aplicar cada turno (Heroism). */
  cantidad?: number
  texto?: string
  fecha: number
}

/** Los que se aplican solos en la hoja de quien los recibe; después desaparecen de la lista. */
export const SE_APLICA_SOLO: TipoBeneficio[] = ['pgTemporales', 'pgMaximos', 'curacion']

/** Bono de PG máximos que ha recibido un personaje (Aid). */
export interface BonoPgMax {
  id: string
  nombre: string
  cantidad: number
  de?: string
}

/**
 * Aplica un beneficio de PG al personaje (en su estado de juego). pgMax es su máximo actual, con los bonos.
 * No aplica dos veces el mismo beneficio: guarda los ids aplicados.
 */
export function aplicarBeneficio(x: Personaje, b: Beneficio, pgMax: number): boolean {
  const e = x.estado
  const hechos = e.beneficiosAplicados ?? []
  if (hechos.includes(b.id) || !SE_APLICA_SOLO.includes(b.tipo)) return false
  const n = Math.max(0, Math.floor(b.cantidad ?? 0))
  if (b.tipo === 'pgTemporales') e.pgTemporales = Math.max(e.pgTemporales, n)
  else if (b.tipo === 'pgMaximos') {
    // El mismo conjuro no se acumula: Aid de nuevo sustituye al anterior
    const previo = (e.bonosPgMax ?? []).find((x) => x.nombre === b.nombre)
    const extra = n - (previo?.cantidad ?? 0)
    e.bonosPgMax = [...(e.bonosPgMax ?? []).filter((x) => x.nombre !== b.nombre), { id: b.id, nombre: b.nombre, cantidad: n, de: b.deNombre }]
    if (e.pgActuales !== null) e.pgActuales = Math.max(0, e.pgActuales + extra)
  } else if (b.tipo === 'curacion') {
    e.pgActuales = Math.min(pgMax, (e.pgActuales ?? pgMax) + n)
    if (e.pgActuales > 0) e.salvacionesMuerte = { exitos: 0, fallos: 0 }
  }
  e.beneficiosAplicados = [...hechos, b.id].slice(-40)
  return true
}

/** Quita un bono de PG máximos (al acabar Aid): los PG actuales no pueden pasar del nuevo máximo. */
export function quitarBonoPgMax(x: Personaje, id: string, pgMaxSinEse: number) {
  x.estado.bonosPgMax = (x.estado.bonosPgMax ?? []).filter((b) => b.id !== id)
  if (x.estado.pgActuales !== null) x.estado.pgActuales = Math.min(x.estado.pgActuales, pgMaxSinEse)
}

// ── Qué se puede dar

/** Lo que se le da a cada aliado elegido. */
export interface Plantilla {
  nombre: string
  tipo: TipoBeneficio
  dado?: string
  unaVez?: boolean
  cantidad?: number
  /** Se tira al darlo (curación, PG temporales con dados): la cantidad es el resultado, igual para todos. */
  tirada?: string
  texto: string
  /** Cuántos aliados como mucho. */
  objetivos: number
  /** Quien lo da puede elegirse a sí mismo. */
  propio: boolean
}

const conSigno = (n: number) => (n >= 0 ? `+${n}` : `${n}`)
/** Extra por espacio por encima del nivel del conjuro. */
const encima = (slot: number, nivel: number) => Math.max(0, slot - nivel)

/** Conjuros que se lanzan sobre aliados. slot: nivel al que se lanza; mod: modificador de lanzamiento. */
export function plantillaConjuro(nombre: string, slot: number, mod: number): Plantilla | undefined {
  const e = (texto: string, objetivos = 1): Plantilla => ({ nombre, tipo: 'efecto', texto, objetivos, propio: true })
  const curar = (tirada: string, objetivos = 1): Plantilla => ({
    nombre, tipo: 'curacion', tirada: `${tirada}${mod ? conSigno(mod) : ''}`, texto: 'Recupera PG.', objetivos, propio: true,
  })
  switch (nombre) {
    case 'Aid':
      return { nombre, tipo: 'pgMaximos', cantidad: 5 * (slot - 1), texto: `+${5 * (slot - 1)} PG máximos y actuales durante 8 horas.`, objetivos: 3, propio: true }
    case 'Bless':
      return { nombre, tipo: 'dado', dado: '1d4', texto: 'Suma 1d4 a sus tiradas de ataque y de salvación (concentración, 1 minuto).', objetivos: 3 + encima(slot, 1), propio: true }
    case 'Guidance':
      return { nombre, tipo: 'dado', dado: '1d4', texto: 'Suma 1d4 a las pruebas de característica con la habilidad elegida (concentración, 1 minuto).', objetivos: 1, propio: true }
    case 'Heroism':
      return { ...e(`Inmune a Frightened, y gana ${Math.max(0, mod)} PG temporales al empezar cada uno de sus turnos (concentración, 1 minuto).`, 1 + encima(slot, 1)), cantidad: Math.max(0, mod) }
    case 'Resistance':
      return e('Elige un tipo de daño: una vez por turno, reduce en 1d4 el daño de ese tipo (concentración, 1 minuto).')
    case 'Shield of Faith':
      return e('+2 AC (concentración, 10 minutos).')
    case 'Longstrider':
      return e('+10 ft de Speed (1 hora).', 1 + encima(slot, 1))
    case 'Jump':
      return e('Puede saltar hasta 30 ft gastando 10 ft de movimiento (1 minuto).', 1 + encima(slot, 1))
    case 'Mage Armor':
      return e('AC base 13 + DEX sin armadura (8 horas).')
    case 'Protection from Evil and Good':
      return e('Aberraciones, celestiales, elementales, feéricos, infernales y muertos vivientes atacan con desventaja; no pueden hechizarlo, asustarlo ni poseerlo (concentración, 10 minutos).')
    case 'Sanctuary':
      return e('Quien quiera atacarle o lanzarle un conjuro dañino hace una salvación de WIS o elige otro objetivo (1 minuto).')
    case 'Enhance Ability':
      return e('Ventaja en las pruebas de la característica elegida (concentración, 1 hora).', 1 + encima(slot, 2))
    case 'Warding Bond':
      return e('+1 AC y a las salvaciones, y resistencia a todo el daño; quien lo lanza recibe el mismo daño (1 hora).')
    case 'Invisibility':
      return e('Invisible hasta que ataque, haga daño o lance un conjuro (concentración, 1 hora).', 1 + encima(slot, 2))
    case 'Fly':
      return e('Speed de vuelo de 60 ft (concentración, 10 minutos).', 1 + encima(slot, 3))
    case 'Haste':
      return e('Speed doble, +2 AC, ventaja en las salvaciones de DEX y una acción extra limitada (concentración, 1 minuto). Al acabar, un turno sin moverse ni actuar.')
    case 'Death Ward':
      return e('La primera vez que fuera a caer a 0 PG, se queda en 1 (8 horas).')
    case 'Freedom of Movement':
      return e('El terreno difícil no le frena, y la magia no lo paraliza ni lo inmoviliza (1 hora).', 1 + encima(slot, 4))
    case 'Greater Invisibility':
      return e('Invisible aunque ataque o lance conjuros (concentración, 1 minuto).')
    case 'Cure Wounds':
      return curar(`${2 * slot}d8`)
    case 'Healing Word':
      return curar(`${2 * slot}d4`)
    case 'Mass Healing Word':
      return curar(`${2 + encima(slot, 3)}d4`, 6)
    case 'Prayer of Healing':
      return curar(`${2 + encima(slot, 2)}d8`, 5)
    case 'Mass Cure Wounds':
      return curar(`${5 + encima(slot, 5)}d8`, 6)
    case 'Heal':
      return { nombre, tipo: 'curacion', cantidad: 70 + 10 * encima(slot, 6), texto: 'Recupera PG y se cura de Blinded, Deafened y Poisoned.', objetivos: 1, propio: true }
    default:
      return undefined
  }
}

/** Bardic Inspiration: un dado que se suma una vez a una tirada d20. */
export function plantillaInspiracion(dado: string): Plantilla {
  const d = /^\d/.test(dado) ? dado : `1${dado}`
  return {
    nombre: 'Bardic Inspiration', tipo: 'dado', dado: d, unaVez: true, objetivos: 1, propio: false,
    texto: `Una vez, después de ver el resultado de una tirada d20, puede sumarle ${d}.`,
  }
}

/** Rasgos que se apuntan como nota en la hoja y dan algo a otros (Inspiring Leader, Life-Giving Force). */
export function plantillaNota(texto: string): Plantilla | undefined {
  if (/^Inspiring Leader:/.test(texto)) {
    const n = Number(/ganan (\d+) HP/.exec(texto)?.[1] ?? 0)
    return { nombre: 'Inspiring Leader', tipo: 'pgTemporales', cantidad: n, texto: `${n} PG temporales.`, objetivos: 6, propio: true }
  }
  if (/^Life-Giving Force:/.test(texto)) {
    const d = /(\d+d6)/.exec(texto)?.[1]
    if (d) return { nombre: 'Life-Giving Force', tipo: 'pgTemporales', tirada: d, texto: 'PG temporales hasta que acabe la Furia.', objetivos: 1, propio: false }
  }
  return undefined
}

/** El Protector del Eldritch Cannon: PG temporales para las criaturas que elijas a 10 ft. */
export function plantillaProtector(texto: string): Plantilla | undefined {
  const f = /(\d*d\d+(?:[+-]\d+)?(?:\+\d*d\d+)?)\s*HP temporales/.exec(texto)?.[1]
  return f ? { nombre: 'Eldritch Cannon: Protector', tipo: 'pgTemporales', tirada: f, texto: 'PG temporales del cañón.', objetivos: 6, propio: true } : undefined
}
