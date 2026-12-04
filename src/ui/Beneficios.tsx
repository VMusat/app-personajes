// Lo que unos PJs les dan a otros: elegir aliados al darlo, la lista de lo recibido en la hoja
// y la sincronización (fichas públicas propias y aplicar solos los PG que llegan).
import { useEffect, useRef, useState } from 'react'
import { useEstado } from '../estado/store'
import { aplicarBeneficio, quitarBonoPgMax, SE_APLICA_SOLO, type Beneficio, type Plantilla } from '../almacen/beneficios'
import { derivar, type Hoja } from '../motor/derivar'
import { nuevoId, type Personaje } from '../motor/personaje'
import { Modal } from './comun'
import type { Act } from './hoja/HojaPersonaje'

/** Suscripciones y tareas globales de los beneficios. Se usa una vez, en App. */
export function useSincronizarBeneficios() {
  const repo = useEstado((s) => s.repo)
  const usuario = useEstado((s) => s.usuario)
  const campaña = useEstado((s) => s.campaña)
  const personajes = useEstado((s) => s.personajes)
  const beneficios = useEstado((s) => s.beneficios)
  const datos = useEstado((s) => s.datos)
  const objetos = useEstado((s) => s.objetos)
  const hojaAbierta = useEstado((s) => s.hojaAbierta)
  const set = useEstado((s) => s.set)

  useEffect(() => {
    if (!repo || !usuario || !campaña) return
    const c1 = repo.pjsCampaña(
      (ps) => set({ pjsCampaña: ps.filter((p) => p.nombre).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es')) }),
      () => set({ pjsCampaña: [] }),
    )
    const c2 = repo.beneficios(
      (bs) => set({ beneficios: bs, errorBeneficios: undefined }),
      (e) => set({ errorBeneficios: e.message }),
    )
    return () => {
      c1()
      c2()
    }
  }, [repo, usuario, campaña, set])

  // La ficha pública (nombre e id) de los personajes propios, para que los demás puedan elegirlos
  const publicadas = useRef(new Map<string, string>())
  useEffect(() => {
    if (!repo || !usuario || repo.modo === 'local') return
    for (const p of personajes) {
      const mio = p.propietario === usuario.uid || repo.esDM()
      if (!mio || !p.nombre || publicadas.current.get(p.id) === p.nombre) continue
      publicadas.current.set(p.id, p.nombre)
      void repo.publicarPj({ id: p.id, nombre: p.nombre, propietario: p.propietario ?? usuario.uid }).catch(() => {})
    }
  }, [repo, usuario, personajes])

  // Los PG que llegan (temporales, máximos, curación) se aplican solos en la hoja de quien los recibe.
  // El beneficio se borra cuando la hoja guardada ya lo tiene apuntado; si no llega a guardarse, se reintenta.
  const enCurso = useRef(new Map<string, number>())
  useEffect(() => {
    if (!repo || !usuario || !datos) return
    for (const b of beneficios) {
      // Si su hoja está abierta aquí, la aplica la hoja (así no la pisa un guardado pendiente)
      if (!SE_APLICA_SOLO.includes(b.tipo) || b.para === hojaAbierta) continue
      const p = personajes.find((x) => x.id === b.para)
      if (!p) continue
      if (!(repo.modo === 'local' || p.propietario === usuario.uid || repo.esDM())) continue
      if (p.estado.beneficiosAplicados?.includes(b.id)) {
        void repo.borrarBeneficio(b.id).catch(() => {})
        continue
      }
      const desde = enCurso.current.get(b.id)
      if (desde && Date.now() - desde < 10000) continue
      enCurso.current.set(b.id, Date.now())
      const x = structuredClone(p)
      let pgMax = 1
      try {
        pgMax = derivar(x, datos, objetos).pgMax
      } catch {
        // sin hoja calculable: la curación no pasa del máximo que haya
      }
      if (aplicarBeneficio(x, b, pgMax)) void repo.guardarPersonaje({ ...x, actualizado: new Date().toISOString() }).catch(() => enCurso.current.delete(b.id))
    }
  }, [repo, usuario, datos, objetos, personajes, beneficios, hojaAbierta])
}

/** En la hoja abierta: aplica los PG que llegan con su propio «actualizar» y avisa de que esta hoja se encarga. */
export function useBeneficiosEnHoja(p: Personaje | undefined, h: Hoja | undefined, actualizar: Act) {
  const beneficios = useEstado((s) => s.beneficios)
  const repo = useEstado((s) => s.repo)
  const set = useEstado((s) => s.set)
  const id = p?.id
  useEffect(() => {
    if (!id) return
    set({ hojaAbierta: id })
    return () => {
      if (useEstado.getState().hojaAbierta === id) set({ hojaAbierta: undefined })
    }
  }, [id, set])
  useEffect(() => {
    if (!p || !h || !repo) return
    for (const b of beneficios) {
      if (b.para !== p.id || !SE_APLICA_SOLO.includes(b.tipo)) continue
      if (!p.estado.beneficiosAplicados?.includes(b.id)) actualizar((x) => void aplicarBeneficio(x, b, h.pgMax))
      void repo.borrarBeneficio(b.id).catch(() => {})
    }
  }, [p, h, repo, beneficios, actualizar])
}

/** Elegir a quién se le da algo, y darlo. Si la plantilla lleva tirada, se tira primero y todos reciben el resultado. */
export function ModalDar({ plantilla, de, alCerrar, alDar }: { plantilla: Plantilla; de: Personaje; alCerrar: () => void; alDar?: () => void }) {
  const { pjsCampaña, repo, tirar, errorBeneficios, mesa } = useEstado()
  const [elegidos, setElegidos] = useState<string[]>([])
  // El propio personaje siempre está en la lista si puede elegirse a sí mismo; los demás, de las fichas públicas
  // Solo los PJs activos de la mesa (los que el DM tiene en su Pantalla); si el DM aún no ha elegido, todos
  const activos = mesa?.pjs?.length ? new Set(mesa.pjs) : undefined
  const lista = [
    ...(plantilla.propio && !pjsCampaña.some((x) => x.id === de.id) ? [{ id: de.id, nombre: de.nombre }] : []),
    ...pjsCampaña.filter((x) => (x.id === de.id ? plantilla.propio : !activos || activos.has(x.id))),
  ]
  const uno = plantilla.objetivos === 1
  const alternar = (id: string) =>
    setElegidos((v) => (v.includes(id) ? v.filter((x) => x !== id) : uno ? [id] : v.length < plantilla.objetivos ? [...v, id] : v))

  const crear = (cantidad?: number) => {
    const fecha = Date.now()
    for (const id of elegidos) {
      const para = lista.find((x) => x.id === id)
      if (!para) continue
      const b: Beneficio = {
        id: nuevoId(), para: id, paraNombre: para.nombre, de: de.id, deNombre: de.nombre, nombre: plantilla.nombre, tipo: plantilla.tipo,
        dado: plantilla.dado, unaVez: plantilla.unaVez, cantidad: cantidad ?? plantilla.cantidad, texto: plantilla.texto, fecha,
      }
      void repo?.darBeneficio(b).catch((e: Error) => alert(`No se pudo dar ${plantilla.nombre}: ${e.message}`))
    }
  }
  const dar = () => {
    const nombres = elegidos.map((id) => lista.find((x) => x.id === id)?.nombre).filter(Boolean).join(', ')
    if (plantilla.tirada) tirar({ etiqueta: `${plantilla.nombre} → ${nombres}`, formula: plantilla.tirada, personaje: de.nombre, alTerminar: (r) => crear(Math.max(0, r.total)) })
    else crear()
    alDar?.()
    alCerrar()
  }

  return (
    <Modal titulo={`Dar ${plantilla.nombre}`} alCerrar={alCerrar}>
      <p>{plantilla.texto}</p>
      <p className="sutil">
        {uno ? 'Elige a quién.' : `Elige hasta ${plantilla.objetivos}.`} Las condiciones (alcance, que lo vea, que la tirada haya fallado...) se comprueban en la mesa.
        {plantilla.tirada && <> Se tira {plantilla.tirada} y todos reciben el resultado.</>}
      </p>
      {errorBeneficios && /permission/i.test(errorBeneficios) && (
        <p className="aviso-texto">Firebase aún no deja compartir beneficios: hay que publicar las reglas nuevas de <code>firestore.rules</code> en la consola de Firebase.</p>
      )}
      {lista.length === 0 && <p className="sutil">Aún no hay más personajes en la lista. Aparecen cuando cada jugador abre la app.</p>}
      <div className="lista-aliados-dar">
        {lista.map((x) => (
          <label key={x.id} className={`interruptor ${elegidos.includes(x.id) ? 'activo' : ''}`}>
            <input type={uno ? 'radio' : 'checkbox'} name="dar-aliado" checked={elegidos.includes(x.id)} onChange={() => alternar(x.id)} />
            {x.nombre}{x.id === de.id ? ' (tú)' : ''}
          </label>
        ))}
      </div>
      <div className="fila-botones">
        <button className="boton" disabled={!elegidos.length} onClick={dar}>{plantilla.tirada ? `Tirar ${plantilla.tirada} y dar` : 'Dar'}</button>
        <button className="boton secundario" onClick={alCerrar}>Cancelar</button>
      </div>
    </Modal>
  )
}

/** Lo que este personaje ha recibido de otros y sigue activo: dados para sus tiradas, efectos y PG máximos. */
export function BeneficiosRecibidos({ p, h, actualizar }: { p: Personaje; h: Hoja; actualizar: Act }) {
  const { beneficios, repo } = useEstado()
  const mios = beneficios.filter((b) => b.para === p.id && !SE_APLICA_SOLO.includes(b.tipo)).sort((a, b) => a.fecha - b.fecha)
  const bonos = p.estado.bonosPgMax ?? []
  if (!mios.length && !bonos.length) return null
  const quitar = (b: Beneficio) => void repo?.borrarBeneficio(b.id).catch(() => {})
  return (
    <section className="beneficios-recibidos">
      <h3>De tus aliados</h3>
      <ul>
        {mios.map((b) => (
          <li key={b.id}>
            <span>
              <b>{b.nombre}</b>
              {b.dado && <span className="insignia">{b.dado}</span>}
              <small className="sutil"> · de {b.deNombre}</small>
              {b.texto && <small className="beneficio-texto">{b.texto}{b.tipo === 'dado' ? ' Te sale el botón al tirar cualquier d20.' : ''}</small>}
            </span>
            {b.tipo === 'efecto' && b.cantidad ? (
              <button className="boton-mini" title="PG temporales de este turno (no se suman: se queda el mayor)" onClick={() => actualizar((x) => void (x.estado.pgTemporales = Math.max(x.estado.pgTemporales, b.cantidad!)))}>
                +{b.cantidad} temp
              </button>
            ) : null}
            <button className="boton-mini" aria-label={`Quitar ${b.nombre}`} title={b.tipo === 'dado' && b.unaVez ? 'Descartar sin usarlo' : 'Se acabó'} onClick={() => quitar(b)}>✕</button>
          </li>
        ))}
        {bonos.map((b) => (
          <li key={b.id}>
            <span>
              <b>{b.nombre}</b> <span className="insignia">+{b.cantidad} PG máx.</span>
              {b.de && <small className="sutil"> · de {b.de}</small>}
            </span>
            <button className="boton-mini" aria-label={`Quitar ${b.nombre}`} title="Se acabó" onClick={() => actualizar((x) => quitarBonoPgMax(x, b.id, h.pgMax - b.cantidad))}>✕</button>
          </li>
        ))}
      </ul>
    </section>
  )
}
