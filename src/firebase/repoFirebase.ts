// Implementación del almacén con Firebase: login con Google y Firestore con caché offline.
// Estructura: campanas/{id} (nombre, dms, miembros) con subcolecciones personajes, objetos y tiradas,
// «dm» (solo el DM): el documento «pantalla», las notas de sesión («sesion-<id>») y el Bestiario («criatura-<id>»),
// «publico/mesa»: la mesa que ven los jugadores (iniciativa y relojes), que solo publica el DM;
// «fichas»: nombre e id de cada personaje, para elegirlo como aliado; y «beneficios»: lo que unos PJs dan a otros.
// Los personajes se guardan serializados en el campo «datos» (sus claves internas contienen «/» y «|»).
import { initializeApp } from 'firebase/app'
import { GoogleAuthProvider, getAuth, onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth'
import {
  addDoc, collection, deleteDoc, doc, getDoc, initializeFirestore, limit, onSnapshot, orderBy, persistentLocalCache,
  persistentMultipleTabManager, query, setDoc, where,
} from 'firebase/firestore'
import { CAMPAÑA_ID, firebaseConfig } from './config'
import type { InfoCampaña, Repo, SolicitudAcceso, TiradaCompartida, Usuario } from '../almacen/repo'
import type { Personaje } from '../motor/personaje'
import type { ObjetoCampaña } from '../almacen/objetosCampaña'
import type { ImagenSesion, NotaSesion, PantallaDM } from '../almacen/pantalla'
import type { Criatura } from '../almacen/criaturas'
import type { MesaPublica } from '../almacen/mesa'
import type { Beneficio, PjCampaña } from '../almacen/beneficios'

export function repoFirebase(): Repo {
  const app = initializeApp(firebaseConfig)
  const auth = getAuth(app)
  const db = initializeFirestore(app, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) })
  const campRef = doc(db, 'campanas', CAMPAÑA_ID)
  let usuario: User | null = null
  let info: InfoCampaña | null = null

  const esDM = () => !!usuario && !!info?.dms.includes(usuario.uid)

  return {
    modo: 'firebase',
    alCambiarUsuario(cb) {
      return onAuthStateChanged(auth, async (u) => {
        usuario = u
        info = null
        if (u) {
          try {
            const s = await getDoc(campRef)
            info = s.exists() ? (s.data() as InfoCampaña) : null
          } catch {
            info = null
          }
        }
        cb(u ? ({ uid: u.uid, nombre: u.displayName ?? u.email ?? 'Jugador', email: (u.email ?? '').toLowerCase() } as Usuario) : null)
      })
    },
    async entrar() {
      await signInWithPopup(auth, new GoogleAuthProvider())
    },
    async salir() {
      await signOut(auth)
    },
    async campaña() {
      try {
        const s = await getDoc(campRef)
        info = s.exists() ? (s.data() as InfoCampaña) : null
      } catch {
        info = null
      }
      return info
    },
    async crearCampaña(nombre) {
      if (!usuario) return
      info = { nombre, dms: [usuario.uid], miembros: [(usuario.email ?? '').toLowerCase()] }
      await setDoc(campRef, info)
    },
    async guardarCampaña(c) {
      info = c
      await setDoc(campRef, c)
    },
    esDM,
    personajes(cb) {
      if (!usuario) return () => {}
      const col = collection(campRef, 'personajes')
      const q = esDM() ? query(col) : query(col, where('propietario', '==', usuario.uid))
      return onSnapshot(q, (snap) => cb(snap.docs.map((d) => JSON.parse(d.data().datos) as Personaje)))
    },
    async guardarPersonaje(p) {
      if (!usuario) return
      const propietario = p.propietario ?? usuario.uid
      const datos: Personaje = { ...p, propietario, actualizado: new Date().toISOString() }
      await setDoc(doc(campRef, 'personajes', p.id), {
        propietario,
        nombre: p.nombre,
        actualizado: datos.actualizado,
        datos: JSON.stringify(datos),
      })
      // La ficha pública (nombre e id) para que los demás puedan elegirlo como aliado
      await setDoc(doc(campRef, 'fichas', p.id), { propietario, nombre: p.nombre }).catch(() => {})
    },
    async borrarPersonaje(id) {
      await deleteDoc(doc(campRef, 'personajes', id))
    },
    objetos(cb) {
      if (!usuario) return () => {}
      return onSnapshot(collection(campRef, 'objetos'), (snap) => cb(snap.docs.map((d) => JSON.parse(d.data().datos) as ObjetoCampaña)))
    },
    async guardarObjeto(o) {
      const datos = { ...o, actualizado: new Date().toISOString() }
      await setDoc(doc(campRef, 'objetos', o.id), { nombre: o.nombre, datos: JSON.stringify(datos) })
    },
    async borrarObjeto(id) {
      await deleteDoc(doc(campRef, 'objetos', id))
    },
    tiradas(cb) {
      if (!usuario) return () => {}
      const q = query(collection(campRef, 'tiradas'), orderBy('fecha', 'desc'), limit(40))
      return onSnapshot(q, (snap) => cb(snap.docs.map((d) => ({ ...(d.data() as TiradaCompartida), id: d.id }))))
    },
    async compartirTirada(t) {
      if (!usuario) return
      await addDoc(collection(campRef, 'tiradas'), { ...t, uid: usuario.uid, fecha: Date.now() })
    },
    async solicitarAcceso() {
      if (!usuario) return
      const s: SolicitudAcceso = { uid: usuario.uid, email: (usuario.email ?? '').toLowerCase(), nombre: usuario.displayName ?? usuario.email ?? '', fecha: Date.now() }
      await setDoc(doc(campRef, 'solicitudes', usuario.uid), s)
    },
    solicitudes(cb) {
      if (!usuario || !esDM()) {
        cb([])
        return () => {}
      }
      return onSnapshot(collection(campRef, 'solicitudes'), (snap) => cb(snap.docs.map((d) => d.data() as SolicitudAcceso).sort((a, b) => a.fecha - b.fecha)))
    },
    async resolverSolicitud(s, aceptar) {
      if (aceptar && info && !info.miembros.includes(s.email)) {
        info = { ...info, miembros: [...info.miembros, s.email] }
        await setDoc(campRef, info)
      }
      await deleteDoc(doc(campRef, 'solicitudes', s.uid))
    },
    pantalla(cb, alError) {
      if (!usuario || !esDM()) {
        cb(null)
        return () => {}
      }
      return onSnapshot(
        doc(campRef, 'dm', 'pantalla'),
        (s) => cb(s.exists() ? (JSON.parse(s.data().datos) as PantallaDM) : null),
        (e) => alError?.(e),
      )
    },
    async guardarPantalla(p) {
      await setDoc(doc(campRef, 'dm', 'pantalla'), { tipo: 'pantalla', datos: JSON.stringify(p) })
    },
    sesiones(cb, alError) {
      if (!usuario || !esDM()) {
        cb([])
        return () => {}
      }
      return onSnapshot(
        query(collection(campRef, 'dm'), where('tipo', '==', 'sesion')),
        (snap) => cb(snap.docs.map((d) => JSON.parse(d.data().datos) as NotaSesion)),
        (e) => alError?.(e),
      )
    },
    async guardarSesion(n) {
      await setDoc(doc(campRef, 'dm', `sesion-${n.id}`), { tipo: 'sesion', titulo: n.titulo, datos: JSON.stringify(n) })
    },
    async borrarSesion(id) {
      await deleteDoc(doc(campRef, 'dm', `sesion-${id}`))
    },
    imagenes(cb, alError) {
      if (!usuario || !esDM()) {
        cb([])
        return () => {}
      }
      return onSnapshot(
        query(collection(campRef, 'dm'), where('tipo', '==', 'imagen')),
        (snap) => cb(snap.docs.map((d) => JSON.parse(d.data().datos) as ImagenSesion)),
        (e) => alError?.(e),
      )
    },
    async guardarImagen(i) {
      await setDoc(doc(campRef, 'dm', `imagen-${i.id}`), { tipo: 'imagen', nombre: i.nombre, datos: JSON.stringify(i) })
    },
    criaturas(cb, alError) {
      if (!usuario || !esDM()) {
        cb([])
        return () => {}
      }
      return onSnapshot(
        query(collection(campRef, 'dm'), where('tipo', '==', 'criatura')),
        (snap) => cb(snap.docs.map((d) => JSON.parse(d.data().datos) as Criatura)),
        (e) => alError?.(e),
      )
    },
    async guardarCriatura(c) {
      const datos = { ...c, actualizado: new Date().toISOString() }
      await setDoc(doc(campRef, 'dm', `criatura-${c.id}`), { tipo: 'criatura', nombre: c.nombre, datos: JSON.stringify(datos) })
    },
    async borrarCriatura(id) {
      await deleteDoc(doc(campRef, 'dm', `criatura-${id}`))
    },
    mesa(cb) {
      if (!usuario) return () => {}
      return onSnapshot(
        doc(campRef, 'publico', 'mesa'),
        (s) => cb(s.exists() ? (JSON.parse(s.data().datos) as MesaPublica) : null),
        () => cb(null),
      )
    },
    async publicarMesa(m) {
      await setDoc(doc(campRef, 'publico', 'mesa'), { datos: JSON.stringify(m) })
    },
    pjsCampaña(cb, alError) {
      if (!usuario) return () => {}
      return onSnapshot(
        collection(campRef, 'fichas'),
        (snap) => cb(snap.docs.map((d) => ({ id: d.id, nombre: String(d.data().nombre ?? ''), propietario: d.data().propietario as string | undefined }))),
        (e) => alError?.(e),
      )
    },
    async publicarPj(p) {
      if (!usuario) return
      await setDoc(doc(campRef, 'fichas', p.id), { propietario: p.propietario ?? usuario.uid, nombre: p.nombre })
    },
    beneficios(cb, alError) {
      if (!usuario) return () => {}
      return onSnapshot(
        collection(campRef, 'beneficios'),
        (snap) => cb(snap.docs.map((d) => JSON.parse(d.data().datos) as Beneficio)),
        (e) => alError?.(e),
      )
    },
    async darBeneficio(b) {
      if (!usuario) return
      await setDoc(doc(campRef, 'beneficios', b.id), { para: b.para, uid: usuario.uid, fecha: b.fecha, datos: JSON.stringify(b) })
    },
    async borrarBeneficio(id) {
      await deleteDoc(doc(campRef, 'beneficios', id))
    },
  }
}
