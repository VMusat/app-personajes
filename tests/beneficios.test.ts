import { describe, it, expect } from 'vitest'
import {
  aplicarBeneficio, plantillaConjuro, plantillaInspiracion, plantillaNota, plantillaProtector, quitarBonoPgMax, type Beneficio,
} from '../src/almacen/beneficios'
import { personajeVacio } from '../src/motor/personaje'
import { resolverTirada } from '../src/dados/tiradas'

const ben = (b: Partial<Beneficio>): Beneficio => ({
  id: 'b1', para: 'p', paraNombre: 'Vatu', de: 'l', deNombre: 'Ludo', nombre: 'Aid', tipo: 'pgMaximos', fecha: 0, ...b,
})

describe('beneficios entre PJs', () => {
  it('Aid sube el máximo y los PG actuales, y no se aplica dos veces', () => {
    const p = personajeVacio()
    p.estado.pgActuales = 20
    expect(aplicarBeneficio(p, ben({ cantidad: 5 }), 30)).toBe(true)
    expect(p.estado.pgActuales).toBe(25)
    expect(p.estado.bonosPgMax).toEqual([{ id: 'b1', nombre: 'Aid', cantidad: 5, de: 'Ludo' }])
    expect(aplicarBeneficio(p, ben({ cantidad: 5 }), 35)).toBe(false)
    expect(p.estado.pgActuales).toBe(25)
    // Otro Aid más fuerte sustituye al anterior: solo suma la diferencia
    aplicarBeneficio(p, ben({ id: 'b2', cantidad: 10 }), 35)
    expect(p.estado.pgActuales).toBe(30)
    expect(p.estado.bonosPgMax?.length).toBe(1)
    quitarBonoPgMax(p, 'b2', 30)
    expect(p.estado.bonosPgMax).toEqual([])
    expect(p.estado.pgActuales).toBe(30)
  })
  it('PG temporales: se queda el mayor; la curación no pasa del máximo', () => {
    const p = personajeVacio()
    p.estado.pgTemporales = 6
    aplicarBeneficio(p, ben({ id: 't', tipo: 'pgTemporales', cantidad: 4 }), 30)
    expect(p.estado.pgTemporales).toBe(6)
    p.estado.pgActuales = 0
    p.estado.salvacionesMuerte = { exitos: 1, fallos: 2 }
    aplicarBeneficio(p, ben({ id: 'c', tipo: 'curacion', cantidad: 50 }), 30)
    expect(p.estado.pgActuales).toBe(30)
    expect(p.estado.salvacionesMuerte).toEqual({ exitos: 0, fallos: 0 })
  })
  it('los dados y los efectos no se aplican solos', () => {
    const p = personajeVacio()
    expect(aplicarBeneficio(p, ben({ tipo: 'dado', dado: '1d8' }), 30)).toBe(false)
  })
  it('plantillas de conjuros, rasgos y el cañón', () => {
    expect(plantillaConjuro('Aid', 3, 3)).toMatchObject({ tipo: 'pgMaximos', cantidad: 10, objetivos: 3 })
    expect(plantillaConjuro('Bless', 2, 3)).toMatchObject({ tipo: 'dado', dado: '1d4', objetivos: 4 })
    expect(plantillaConjuro('Healing Word', 2, 3)).toMatchObject({ tipo: 'curacion', tirada: '4d4+3' })
    expect(plantillaConjuro('Mass Healing Word', 4, 4)).toMatchObject({ tirada: '3d4+4', objetivos: 6 })
    expect(plantillaConjuro('Heroism', 1, 4)).toMatchObject({ tipo: 'efecto', cantidad: 4 })
    expect(plantillaConjuro('Fireball', 3, 3)).toBeUndefined()
    expect(plantillaInspiracion('d8')).toMatchObject({ dado: '1d8', unaVez: true, propio: false })
    expect(plantillaNota('Inspiring Leader: al acabar un descanso corto o largo, hasta 6 aliados a 30 ft (tú incluido) ganan 7 HP temporales.')).toMatchObject({ cantidad: 7, objetivos: 6 })
    expect(plantillaNota('Life-Giving Force: al empezar cada uno de tus turnos en Furia, otra criatura a 10 ft gana 2d6 HP temporales.')).toMatchObject({ tirada: '2d6' })
    expect(plantillaProtector('El cañón y las criaturas que elijas a 10 ft ganan 1d8+3 HP temporales.')).toMatchObject({ tirada: '1d8+3' })
  })
  it('sumar un dado a una tirada hecha conserva el d20 y el daño', () => {
    const base = resolverTirada({ etiqueta: 'Ataque', formula: '1d20+5', d20: true, dano: { formula: '1d8+3', tipo: 'slashing' } }, [[12]])
    const r = resolverTirada({ etiqueta: 'Ataque + Bardic Inspiration', formula: '1d8', sobre: base, beneficio: 'b1' }, [[6]])
    expect(r.total).toBe(23)
    expect(r.natural).toBe(12)
    expect(r.dano?.formula).toBe('1d8+3')
    expect(r.añadidos).toEqual(['b1'])
  })
})
