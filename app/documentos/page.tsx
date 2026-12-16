'use client'
// DOCUMENTOS: explorador de carpetas y archivos, igual que "Mis documentos" de la PC.
// Crear carpetas (y subcarpetas), renombrar, mover, eliminar y subir SOLO PDF o imágenes.
// Los archivos van al bucket privado "documentos" de Supabase Storage en {empresa_id}/...
// y sus datos (nombre, carpeta, tamaño) en documentos_archivos. Ver SQL 24.
import { useEffect, useMemo, useRef, useState, useCallback } from 'react'
import Sidebar from '../../components/Sidebar'
import { supabase, getEmpresaId } from '../../lib/supabase'

type Carpeta = { id: string, parent_id: string | null, nombre: string, created_at: string, updated_at?: string }
type Archivo = { id: string, carpeta_id: string | null, nombre: string, ruta: string, tipo: string, tamano: number, created_at: string, updated_at?: string }
type Item = { clase: 'carpeta', d: Carpeta } | { clase: 'archivo', d: Archivo }

const BUCKET = 'documentos'
const MAX_MB = 20
const TIPOS_OK = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/heic', 'image/heif', 'image/bmp']
const EXT_TIPO: Record<string, string> = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', heic: 'image/heic', heif: 'image/heif', bmp: 'image/bmp' }

const extension = (n: string) => (n.split('.').pop() || '').toLowerCase()
const tipoDe = (f: File) => (TIPOS_OK.includes(f.type) ? f.type : EXT_TIPO[extension(f.name)] || '')
const esImagen = (t?: string) => !!t && t.startsWith('image/')
const esPdf = (t?: string) => t === 'application/pdf'
const normal = (s: any) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const tamanoTexto = (b: number) => !b ? '-' : b < 1024 ? b + ' B' : b < 1048576 ? (b / 1024).toFixed(0) + ' KB' : (b / 1048576).toFixed(1) + ' MB'
const fechaHora = (iso?: string) => {
  if (!iso) return '-'
  const d = new Date(iso)
  return d.toLocaleDateString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric' }) + ' ' + d.toLocaleTimeString('es-PE', { hour: '2-digit', minute: '2-digit' })
}
// "Nueva carpeta" -> "Nueva carpeta (2)" si ya existe, como en Windows
const nombreLibre = (base: string, usados: string[]) => {
  const set = new Set(usados.map(normal))
  if (!set.has(normal(base))) return base
  const punto = base.lastIndexOf('.')
  const [raiz, ext] = punto > 0 ? [base.slice(0, punto), base.slice(punto)] : [base, '']
  for (let i = 2; i < 1000; i++) { const n = `${raiz} (${i})${ext}`; if (!set.has(normal(n))) return n }
  return base
}

export default function Documentos() {
  const [menuAbierto, setMenuAbierto] = useState(false)
  const [empresaId, setEmpresaId] = useState<string | null>(null)
  const [cargando, setCargando] = useState(true)
  const [carpetas, setCarpetas] = useState<Carpeta[]>([])
  const [archivos, setArchivos] = useState<Archivo[]>([])
  const [actual, setActual] = useState<string | null>(null)       // carpeta abierta (null = raíz)
  const [historial, setHistorial] = useState<(string | null)[]>([])
  const [seleccion, setSeleccion] = useState<string | null>(null)  // id del item seleccionado
  const [renombrando, setRenombrando] = useState<string | null>(null)
  const [nombreTemp, setNombreTemp] = useState('')
  const [busqueda, setBusqueda] = useState('')
  const [vista, setVista] = useState<'iconos' | 'lista'>('iconos')
  const [orden, setOrden] = useState<{ campo: 'nombre' | 'fecha' | 'tamano' | 'tipo', asc: boolean }>({ campo: 'nombre', asc: true })
  const [menuCtx, setMenuCtx] = useState<{ x: number, y: number, item: Item | null } | null>(null)
  const [subiendo, setSubiendo] = useState<{ hecho: number, total: number, nombre: string } | null>(null)
  const [arrastrando, setArrastrando] = useState(false)
  const [moviendo, setMoviendo] = useState<Item | null>(null)
  const [vistaPrevia, setVistaPrevia] = useState<Archivo | null>(null)
  const [urlPrevia, setUrlPrevia] = useState('')
  const [miniaturas, setMiniaturas] = useState<Record<string, string>>({})
  const [aviso, setAviso] = useState<{ t: string, error?: boolean } | null>(null)
  const [arbolAbierto, setArbolAbierto] = useState<Record<string, boolean>>({})
  const inputArchivos = useRef<HTMLInputElement>(null)
  const contadorDrag = useRef(0)
  const guardandoNombre = useRef(false)

  useEffect(() => {
    const v = typeof window !== 'undefined' ? localStorage.getItem('documentos_vista') : null
    if (v === 'lista' || v === 'iconos') setVista(v)
    iniciar()
  }, [])
  useEffect(() => { localStorage.setItem('documentos_vista', vista) }, [vista])

  const avisar = (t: string, error = false) => { setAviso({ t, error }); setTimeout(() => setAviso(null), error ? 6000 : 3000) }

  const iniciar = async () => {
    const eid = await getEmpresaId()
    setEmpresaId(eid)
    if (!eid) { setCargando(false); return }
    const [c, a] = await Promise.all([
      supabase.from('documentos_carpetas').select('*').eq('empresa_id', eid),
      supabase.from('documentos_archivos').select('*').eq('empresa_id', eid),
    ])
    if (c.error || a.error) avisar('Error cargando documentos: ' + (c.error || a.error)!.message, true)
    setCarpetas(c.data || [])
    setArchivos(a.data || [])
    setCargando(false)
  }

  // ---------- Navegación ----------
  const ruta = useMemo(() => {
    const r: Carpeta[] = []
    let id = actual
    let guard = 0
    while (id && guard++ < 50) { const c = carpetas.find(x => x.id === id); if (!c) break; r.unshift(c); id = c.parent_id }
    return r
  }, [actual, carpetas])

  const abrirCarpeta = (id: string | null) => {
    if (id === actual) return
    setHistorial(h => [...h, actual])
    setActual(id); setSeleccion(null); setBusqueda(''); setRenombrando(null)
  }
  const atras = () => {
    if (!historial.length) return
    setActual(historial[historial.length - 1]); setHistorial(h => h.slice(0, -1)); setSeleccion(null)
  }
  const subir = () => { if (actual) abrirCarpeta(carpetas.find(c => c.id === actual)?.parent_id || null) }

  const hijosCarpeta = (id: string | null) => carpetas.filter(c => (c.parent_id || null) === id)
  const archivosDe = (id: string | null) => archivos.filter(a => (a.carpeta_id || null) === id)
  const cantidadDentro = (id: string) => hijosCarpeta(id).length + archivosDe(id).length
  const rutaTexto = (id: string | null) => {
    const partes: string[] = []
    let x = id; let g = 0
    while (x && g++ < 50) { const c = carpetas.find(k => k.id === x); if (!c) break; partes.unshift(c.nombre); x = c.parent_id }
    return ['Documentos', ...partes].join(' › ')
  }
  // Todas las subcarpetas (para no mover una carpeta dentro de sí misma y para borrar en cascada)
  const descendientes = useCallback((id: string): string[] => {
    const hijos = carpetas.filter(c => c.parent_id === id).map(c => c.id)
    return [...hijos, ...hijos.flatMap(h => descendientes(h))]
  }, [carpetas])

  // ---------- Items visibles ----------
  const items: Item[] = useMemo(() => {
    const t = normal(busqueda)
    const cs = (t ? carpetas.filter(c => normal(c.nombre).includes(t)) : hijosCarpeta(actual))
    const as = (t ? archivos.filter(a => normal(a.nombre).includes(t)) : archivosDe(actual))
    const dir = orden.asc ? 1 : -1
    const cmp = (a: any, b: any, clase: 'carpeta' | 'archivo') => {
      if (orden.campo === 'fecha') return dir * String(a.updated_at || a.created_at).localeCompare(String(b.updated_at || b.created_at))
      if (orden.campo === 'tamano' && clase === 'archivo') return dir * ((a.tamano || 0) - (b.tamano || 0))
      if (orden.campo === 'tipo' && clase === 'archivo') return dir * String(a.tipo).localeCompare(String(b.tipo)) || a.nombre.localeCompare(b.nombre, 'es', { numeric: true })
      return dir * a.nombre.localeCompare(b.nombre, 'es', { numeric: true, sensitivity: 'base' })
    }
    // Como en Windows: primero las carpetas, luego los archivos
    return [
      ...[...cs].sort((a, b) => cmp(a, b, 'carpeta')).map(d => ({ clase: 'carpeta' as const, d })),
      ...[...as].sort((a, b) => cmp(a, b, 'archivo')).map(d => ({ clase: 'archivo' as const, d })),
    ]
  }, [carpetas, archivos, actual, busqueda, orden])

  // Miniaturas de las imágenes visibles (URLs firmadas por 1 hora)
  useEffect(() => {
    const faltan = items.filter(i => i.clase === 'archivo' && esImagen(i.d.tipo) && !miniaturas[i.d.id]).map(i => i.d as Archivo)
    if (!faltan.length) return
    supabase.storage.from(BUCKET).createSignedUrls(faltan.map(f => f.ruta), 3600).then(({ data }) => {
      if (!data) return
      const m: Record<string, string> = {}
      data.forEach((d, i) => { if (d.signedUrl) m[faltan[i].id] = d.signedUrl })
      setMiniaturas(prev => ({ ...prev, ...m }))
    })
  }, [items])

  // ---------- Carpetas ----------
  const nuevaCarpeta = async () => {
    if (!empresaId) return
    const nombre = nombreLibre('Nueva carpeta', hijosCarpeta(actual).map(c => c.nombre))
    const { data, error } = await supabase.from('documentos_carpetas').insert([{ empresa_id: empresaId, parent_id: actual, nombre }]).select().single()
    if (error) { avisar('No se pudo crear la carpeta: ' + error.message, true); return }
    setCarpetas(prev => [...prev, data])
    setBusqueda('')
    setSeleccion(data.id); setRenombrando(data.id); setNombreTemp(nombre)
  }

  const empezarRenombrar = (it: Item) => { setRenombrando(it.d.id); setNombreTemp(it.d.nombre); setSeleccion(it.d.id); setMenuCtx(null) }

  const guardarNombre = async () => {
    const id = renombrando
    if (!id || guardandoNombre.current) return
    guardandoNombre.current = true
    setTimeout(() => { guardandoNombre.current = false }, 300)
    setRenombrando(null)
    const nombre = nombreTemp.trim().replace(/[\\/]/g, '-')
    const carpeta = carpetas.find(c => c.id === id)
    const archivo = archivos.find(a => a.id === id)
    const anterior = carpeta?.nombre || archivo?.nombre
    if (!nombre || nombre === anterior) return
    const hermanos = carpeta
      ? hijosCarpeta(carpeta.parent_id).filter(c => c.id !== id).map(c => c.nombre)
      : archivosDe(archivo!.carpeta_id).filter(a => a.id !== id).map(a => a.nombre)
    if (hermanos.some(h => normal(h) === normal(nombre))) { avisar(`Ya existe "${nombre}" en esta carpeta`, true); return }
    const tabla = carpeta ? 'documentos_carpetas' : 'documentos_archivos'
    const updated_at = new Date().toISOString()
    const { error } = await supabase.from(tabla).update({ nombre, updated_at }).eq('id', id)
    if (error) { avisar('No se pudo renombrar: ' + error.message, true); return }
    if (carpeta) setCarpetas(prev => prev.map(c => c.id === id ? { ...c, nombre, updated_at } : c))
    else setArchivos(prev => prev.map(a => a.id === id ? { ...a, nombre, updated_at } : a))
  }

  const eliminar = async (it: Item) => {
    setMenuCtx(null)
    if (it.clase === 'archivo') {
      if (!confirm(`¿Eliminar "${it.d.nombre}"?\nNo se puede deshacer.`)) return
      const { error } = await supabase.from('documentos_archivos').delete().eq('id', it.d.id)
      if (error) { avisar('No se pudo eliminar: ' + error.message, true); return }
      await supabase.storage.from(BUCKET).remove([it.d.ruta])
      setArchivos(prev => prev.filter(a => a.id !== it.d.id))
    } else {
      const ids = [it.d.id, ...descendientes(it.d.id)]
      const dentro = archivos.filter(a => a.carpeta_id && ids.includes(a.carpeta_id))
      const msg = dentro.length || ids.length > 1
        ? `¿Eliminar la carpeta "${it.d.nombre}" con todo su contenido?\n(${ids.length - 1} subcarpeta(s) y ${dentro.length} archivo(s))\nNo se puede deshacer.`
        : `¿Eliminar la carpeta vacía "${it.d.nombre}"?`
      if (!confirm(msg)) return
      const { error } = await supabase.from('documentos_carpetas').delete().eq('id', it.d.id)
      if (error) { avisar('No se pudo eliminar: ' + error.message, true); return }
      for (let i = 0; i < dentro.length; i += 100) await supabase.storage.from(BUCKET).remove(dentro.slice(i, i + 100).map(a => a.ruta))
      setCarpetas(prev => prev.filter(c => !ids.includes(c.id)))
      setArchivos(prev => prev.filter(a => !(a.carpeta_id && ids.includes(a.carpeta_id))))
    }
    setSeleccion(null)
    avisar('Eliminado')
  }

  const mover = async (it: Item, destino: string | null) => {
    setMoviendo(null)
    if (it.clase === 'carpeta') {
      if (destino === it.d.id || (destino && descendientes(it.d.id).includes(destino))) { avisar('No puedes mover una carpeta dentro de sí misma', true); return }
      if ((it.d.parent_id || null) === destino) return
    } else if ((it.d.carpeta_id || null) === destino) return
    const usados = it.clase === 'carpeta' ? hijosCarpeta(destino).map(c => c.nombre) : archivosDe(destino).map(a => a.nombre)
    const nombre = nombreLibre(it.d.nombre, usados)
    const updated_at = new Date().toISOString()
    const r = it.clase === 'carpeta'
      ? await supabase.from('documentos_carpetas').update({ parent_id: destino, nombre, updated_at }).eq('id', it.d.id)
      : await supabase.from('documentos_archivos').update({ carpeta_id: destino, nombre, updated_at }).eq('id', it.d.id)
    if (r.error) { avisar('No se pudo mover: ' + r.error.message, true); return }
    if (it.clase === 'carpeta') setCarpetas(prev => prev.map(c => c.id === it.d.id ? { ...c, parent_id: destino, nombre, updated_at } : c))
    else setArchivos(prev => prev.map(a => a.id === it.d.id ? { ...a, carpeta_id: destino, nombre, updated_at } : a))
    avisar(`Movido a ${rutaTexto(destino)}`)
  }

  // ---------- Subir archivos ----------
  const subirArchivos = async (lista: FileList | File[]) => {
    if (!empresaId) return
    const files = Array.from(lista)
    const validos = files.filter(f => tipoDe(f) && f.size <= MAX_MB * 1048576)
    const rechazados = files.filter(f => !validos.includes(f))
    if (rechazados.length) avisar(`Solo se permiten PDF o imágenes de hasta ${MAX_MB} MB. No se subió: ${rechazados.map(f => f.name).join(', ')}`, true)
    if (!validos.length) return
    const destino = busqueda ? null : actual
    const usados = archivosDe(destino).map(a => a.nombre)
    const nuevos: Archivo[] = []
    for (let i = 0; i < validos.length; i++) {
      const f = validos[i]
      setSubiendo({ hecho: i, total: validos.length, nombre: f.name })
      const tipo = tipoDe(f)
      const ruta = `${empresaId}/${crypto.randomUUID()}.${extension(f.name) || (esPdf(tipo) ? 'pdf' : 'jpg')}`
      const up = await supabase.storage.from(BUCKET).upload(ruta, f, { contentType: tipo, upsert: false })
      if (up.error) { avisar(`No se pudo subir ${f.name}: ${up.error.message}`, true); continue }
      const nombre = nombreLibre(f.name, [...usados, ...nuevos.map(n => n.nombre)])
      const { data, error } = await supabase.from('documentos_archivos').insert([{ empresa_id: empresaId, carpeta_id: destino, nombre, ruta, tipo, tamano: f.size }]).select().single()
      if (error) { await supabase.storage.from(BUCKET).remove([ruta]); avisar(`No se guardó ${f.name}: ${error.message}`, true); continue }
      nuevos.push(data)
    }
    setSubiendo(null)
    if (nuevos.length) {
      setArchivos(prev => [...prev, ...nuevos])
      avisar(`${nuevos.length} archivo(s) subido(s) ✓`)
    }
  }

  // Arrastrar archivos desde la PC
  const esDragExterno = (e: React.DragEvent) => Array.from(e.dataTransfer.types || []).includes('Files')
  const onDragEnter = (e: React.DragEvent) => { if (!esDragExterno(e)) return; e.preventDefault(); contadorDrag.current++; setArrastrando(true) }
  const onDragLeave = (e: React.DragEvent) => { if (!esDragExterno(e)) return; contadorDrag.current = Math.max(0, contadorDrag.current - 1); if (!contadorDrag.current) setArrastrando(false) }
  const onDragOver = (e: React.DragEvent) => { if (esDragExterno(e)) e.preventDefault() }
  const onDrop = (e: React.DragEvent) => {
    if (!esDragExterno(e)) return
    e.preventDefault(); contadorDrag.current = 0; setArrastrando(false)
    if (e.dataTransfer.files?.length) subirArchivos(e.dataTransfer.files)
  }

  // Arrastrar un item a una carpeta (mover)
  const arrastrarItem = (e: React.DragEvent, it: Item) => { e.dataTransfer.setData('text/oftal-item', it.clase + ':' + it.d.id); e.dataTransfer.effectAllowed = 'move' }
  const soltarEnCarpeta = (e: React.DragEvent, destino: string | null) => {
    const raw = e.dataTransfer.getData('text/oftal-item')
    if (!raw) return
    e.preventDefault(); e.stopPropagation()
    const [clase, id] = raw.split(':')
    const it: Item | null = clase === 'carpeta' ? (carpetas.find(c => c.id === id) ? { clase: 'carpeta', d: carpetas.find(c => c.id === id)! } : null)
      : (archivos.find(a => a.id === id) ? { clase: 'archivo', d: archivos.find(a => a.id === id)! } : null)
    if (it) mover(it, destino)
  }
  const permitirSoltar = (e: React.DragEvent) => { if (Array.from(e.dataTransfer.types).includes('text/oftal-item')) e.preventDefault() }

  // ---------- Abrir / descargar ----------
  const abrir = (it: Item) => {
    setMenuCtx(null)
    if (it.clase === 'carpeta') abrirCarpeta(it.d.id)
    else setVistaPrevia(it.d)
  }
  useEffect(() => {
    setUrlPrevia('')
    if (!vistaPrevia) return
    supabase.storage.from(BUCKET).createSignedUrl(vistaPrevia.ruta, 3600).then(({ data, error }) => {
      if (error) avisar('No se pudo abrir: ' + error.message, true)
      setUrlPrevia(data?.signedUrl || '')
    })
  }, [vistaPrevia])

  const descargar = async (a: Archivo) => {
    setMenuCtx(null)
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(a.ruta, 120, { download: a.nombre })
    if (error || !data) { avisar('No se pudo descargar: ' + error?.message, true); return }
    const link = document.createElement('a'); link.href = data.signedUrl; link.download = a.nombre; document.body.appendChild(link); link.click(); link.remove()
  }

  const archivosVisibles = items.filter(i => i.clase === 'archivo').map(i => i.d as Archivo)
  const moverPrevia = (paso: number) => {
    if (!vistaPrevia) return
    const i = archivosVisibles.findIndex(a => a.id === vistaPrevia.id)
    const sig = archivosVisibles[i + paso]
    if (sig) setVistaPrevia(sig)
  }

  // ---------- Teclado (como en el explorador) ----------
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      if (vistaPrevia) {
        if (e.key === 'Escape') setVistaPrevia(null)
        if (e.key === 'ArrowRight') moverPrevia(1)
        if (e.key === 'ArrowLeft') moverPrevia(-1)
        return
      }
      if (e.key === 'Escape') { setMenuCtx(null); setSeleccion(null) }
      if (e.key === 'Backspace' && !renombrando) { e.preventDefault(); subir() }
      const it = items.find(i => i.d.id === seleccion)
      if (!it) return
      if (e.key === 'Enter') abrir(it)
      if (e.key === 'F2') { e.preventDefault(); empezarRenombrar(it) }
      if (e.key === 'Delete') eliminar(it)
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  })

  useEffect(() => {
    if (!menuCtx) return
    const cerrar = () => setMenuCtx(null)
    window.addEventListener('click', cerrar)
    window.addEventListener('scroll', cerrar, true)
    return () => { window.removeEventListener('click', cerrar); window.removeEventListener('scroll', cerrar, true) }
  }, [menuCtx])

  const abrirMenu = (e: React.MouseEvent, item: Item | null) => {
    e.preventDefault(); e.stopPropagation()
    if (item) setSeleccion(item.d.id)
    setMenuCtx({ x: Math.min(e.clientX, window.innerWidth - 210), y: Math.min(e.clientY, window.innerHeight - 260), item })
  }

  // Click = seleccionar, doble click = abrir (en celular, un toque abre)
  const clickItem = (e: React.MouseEvent | React.PointerEvent, it: Item) => {
    e.stopPropagation()
    if (renombrando === it.d.id) return
    setSeleccion(it.d.id)
  }
  const tocarItem = (e: React.PointerEvent, it: Item) => { if (e.pointerType === 'touch' && renombrando !== it.d.id) abrir(it) }

  const totalEnCarpeta = archivosDe(actual).reduce((s, a) => s + (a.tamano || 0), 0)

  // ---------- UI ----------
  const inputRenombrar = (centrado: boolean) => (
    <input autoFocus value={nombreTemp} onChange={e => setNombreTemp(e.target.value)} onFocus={e => { const v = e.target.value; const p = v.lastIndexOf('.'); e.target.setSelectionRange(0, p > 0 ? p : v.length) }}
      onKeyDown={e => { if (e.key === 'Enter') guardarNombre(); if (e.key === 'Escape') setRenombrando(null) }} onBlur={guardarNombre}
      onClick={e => e.stopPropagation()} onDoubleClick={e => e.stopPropagation()}
      className={'w-full bg-gray-950 border border-blue-500 rounded px-1 py-0.5 text-xs text-white outline-none ' + (centrado ? 'text-center' : '')} />
  )

  const icono = (it: Item, grande: boolean) => {
    if (it.clase === 'carpeta') return <IconoCarpeta llena={cantidadDentro(it.d.id) > 0} grande={grande} />
    const a = it.d
    if (esImagen(a.tipo) && miniaturas[a.id]) return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={miniaturas[a.id]} alt="" loading="lazy" className={(grande ? 'w-20 h-16' : 'w-6 h-6') + ' object-cover rounded shadow'} onError={e => { (e.target as HTMLImageElement).style.display = 'none' }} />
    )
    return esPdf(a.tipo) ? <IconoPdf grande={grande} /> : <IconoImagen grande={grande} />
  }

  return (
    <div className="flex h-screen bg-gray-950 text-white">
      <Sidebar menuAbierto={menuAbierto} setMenuAbierto={setMenuAbierto} />
      <div className="flex-1 flex flex-col min-w-0">
        {/* Encabezado */}
        <div className="border-b border-gray-800 px-4 md:px-6 py-3 flex justify-between items-center gap-2">
          <div className="flex items-center gap-3">
            <button onClick={() => setMenuAbierto(!menuAbierto)} className="md:hidden text-gray-400 hover:text-white text-xl">☰</button>
            <div>
              <h2 className="text-lg font-semibold">Documentos</h2>
              <p className="text-xs text-gray-400 hidden sm:block">Tus carpetas y archivos (PDF e imágenes) · solo los ve tu empresa</p>
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={nuevaCarpeta} className="bg-gray-800 hover:bg-gray-700 border border-gray-700 px-3 py-2 rounded-lg text-sm whitespace-nowrap">📁 <span className="hidden sm:inline">Nueva carpeta</span></button>
            <button onClick={() => inputArchivos.current?.click()} disabled={!!subiendo} className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 px-3 py-2 rounded-lg text-sm whitespace-nowrap">⬆️ <span className="hidden sm:inline">Subir archivos</span></button>
            <input ref={inputArchivos} type="file" multiple accept="application/pdf,image/*,.pdf,.heic" className="hidden" onChange={e => { if (e.target.files) subirArchivos(e.target.files); e.target.value = '' }} />
          </div>
        </div>

        {/* Barra de dirección, como el explorador */}
        <div className="border-b border-gray-800 px-3 md:px-6 py-2 flex flex-wrap items-center gap-2 bg-gray-900/60">
          <div className="flex items-center gap-1">
            <button onClick={atras} disabled={!historial.length} title="Atrás" className="w-8 h-8 rounded hover:bg-gray-800 disabled:opacity-30 text-gray-300">←</button>
            <button onClick={subir} disabled={!actual} title="Subir un nivel" className="w-8 h-8 rounded hover:bg-gray-800 disabled:opacity-30 text-gray-300">↑</button>
          </div>
          <div className="flex-1 min-w-48 flex items-center gap-0.5 bg-gray-950 border border-gray-800 rounded-lg px-2 py-1.5 text-sm overflow-x-auto whitespace-nowrap">
            <button onClick={() => abrirCarpeta(null)} onDragOver={permitirSoltar} onDrop={e => soltarEnCarpeta(e, null)} className="px-1.5 py-0.5 rounded hover:bg-gray-800 text-gray-200">🗂️ Documentos</button>
            {ruta.map(c => (
              <span key={c.id} className="flex items-center">
                <span className="text-gray-600 px-0.5">›</span>
                <button onClick={() => abrirCarpeta(c.id)} onDragOver={permitirSoltar} onDrop={e => soltarEnCarpeta(e, c.id)} className={'px-1.5 py-0.5 rounded hover:bg-gray-800 ' + (c.id === actual ? 'text-white font-medium' : 'text-gray-300')}>{c.nombre}</button>
              </span>
            ))}
          </div>
          <input placeholder="🔍 Buscar en Documentos" value={busqueda} onChange={e => setBusqueda(e.target.value)} className="w-full sm:w-56 bg-gray-950 border border-gray-800 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:border-blue-500" />
          <div className="flex bg-gray-950 border border-gray-800 rounded-lg overflow-hidden">
            <button onClick={() => setVista('iconos')} title="Iconos grandes" className={'px-2.5 py-1.5 text-sm ' + (vista === 'iconos' ? 'bg-gray-700' : 'hover:bg-gray-800 text-gray-400')}>▦</button>
            <button onClick={() => setVista('lista')} title="Detalles" className={'px-2.5 py-1.5 text-sm ' + (vista === 'lista' ? 'bg-gray-700' : 'hover:bg-gray-800 text-gray-400')}>☰</button>
          </div>
        </div>

        <div className="flex-1 flex min-h-0">
          {/* Panel de navegación (árbol de carpetas) */}
          <div className="hidden lg:block w-60 border-r border-gray-800 overflow-y-auto p-2 text-sm">
            <button onClick={() => abrirCarpeta(null)} onDragOver={permitirSoltar} onDrop={e => soltarEnCarpeta(e, null)} className={'w-full text-left flex items-center gap-2 px-2 py-1.5 rounded ' + (actual === null && !busqueda ? 'bg-blue-600/30 text-white' : 'hover:bg-gray-800 text-gray-300')}>🗂️ Documentos</button>
            <Arbol padre={null} nivel={1} carpetas={carpetas} actual={actual} abiertos={arbolAbierto} setAbiertos={setArbolAbierto} abrir={abrirCarpeta} permitirSoltar={permitirSoltar} soltar={soltarEnCarpeta} />
          </div>

          {/* Área de archivos */}
          <div className="flex-1 overflow-auto relative"
            onClick={() => { setSeleccion(null) }} onContextMenu={e => abrirMenu(e, null)}
            onDragEnter={onDragEnter} onDragLeave={onDragLeave} onDragOver={onDragOver} onDrop={onDrop}>
            {busqueda && <p className="px-4 md:px-6 pt-3 text-xs text-gray-400">Resultados para “{busqueda}” en todas las carpetas · {items.length}</p>}

            {cargando ? <p className="text-center text-gray-400 py-16">Cargando...</p> : items.length === 0 ? (
              <div className="flex flex-col items-center justify-center text-center py-20 px-4 select-none">
                <div className="opacity-60 mb-3"><IconoCarpeta grande /></div>
                <p className="text-gray-300 text-sm">{busqueda ? 'No se encontró nada con ese nombre.' : 'Esta carpeta está vacía.'}</p>
                {!busqueda && <p className="text-gray-500 text-xs mt-1">Arrastra aquí tus PDF o imágenes, o usa <b>Subir archivos</b>. También puedes crear una <b>Nueva carpeta</b>.</p>}
              </div>
            ) : vista === 'iconos' ? (
              <div className="p-3 md:p-5 grid grid-cols-[repeat(auto-fill,minmax(112px,1fr))] gap-1">
                {items.map(it => {
                  const sel = seleccion === it.d.id
                  return (
                    <div key={it.d.id} draggable={renombrando !== it.d.id} onDragStart={e => arrastrarItem(e, it)}
                      onDragOver={it.clase === 'carpeta' ? permitirSoltar : undefined} onDrop={it.clase === 'carpeta' ? e => soltarEnCarpeta(e, it.d.id) : undefined}
                      onClick={e => clickItem(e, it)} onDoubleClick={() => abrir(it)} onPointerUp={e => tocarItem(e, it)} onContextMenu={e => abrirMenu(e, it)}
                      title={it.d.nombre + (busqueda ? '\n' + rutaTexto(it.clase === 'carpeta' ? it.d.parent_id : it.d.carpeta_id) : '')}
                      className={'group relative flex flex-col items-center gap-1.5 p-2 rounded-lg cursor-default select-none border ' + (sel ? 'bg-blue-600/25 border-blue-500/60' : 'border-transparent hover:bg-gray-800/70')}>
                      <button onClick={e => abrirMenu(e, it)} className="absolute top-1 right-1 w-6 h-6 rounded text-gray-400 hover:bg-gray-700 opacity-0 group-hover:opacity-100 sm:flex hidden items-center justify-center">⋯</button>
                      <div className="h-16 flex items-end justify-center">{icono(it, true)}</div>
                      {renombrando === it.d.id ? inputRenombrar(true) : (
                        <p className={'text-xs text-center leading-tight break-words w-full ' + (sel ? 'text-white' : 'text-gray-200') + ' line-clamp-2'}>{it.d.nombre}</p>
                      )}
                      {it.clase === 'carpeta' && <p className="text-[10px] text-gray-500 -mt-1">{cantidadDentro(it.d.id)} elemento(s)</p>}
                    </div>
                  )
                })}
              </div>
            ) : (
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-gray-950 border-b border-gray-800 text-xs text-gray-400">
                  <tr>
                    {([['nombre', 'Nombre'], ['fecha', 'Fecha de modificación'], ['tipo', 'Tipo'], ['tamano', 'Tamaño']] as const).map(([k, l], i) => (
                      <th key={k} onClick={e => { e.stopPropagation(); setOrden(o => ({ campo: k, asc: o.campo === k ? !o.asc : true })) }}
                        className={'text-left font-normal px-3 py-2 cursor-pointer hover:bg-gray-900 ' + (i === 0 ? 'pl-4 md:pl-6' : i === 1 ? 'hidden md:table-cell' : i === 2 ? 'hidden sm:table-cell' : '')}>
                        {l} {orden.campo === k ? (orden.asc ? '▲' : '▼') : ''}
                      </th>
                    ))}
                    <th className="w-10" />
                  </tr>
                </thead>
                <tbody>
                  {items.map(it => {
                    const sel = seleccion === it.d.id
                    return (
                      <tr key={it.d.id} draggable={renombrando !== it.d.id} onDragStart={e => arrastrarItem(e, it)}
                        onDragOver={it.clase === 'carpeta' ? permitirSoltar : undefined} onDrop={it.clase === 'carpeta' ? e => soltarEnCarpeta(e, it.d.id) : undefined}
                        onClick={e => clickItem(e, it)} onDoubleClick={() => abrir(it)} onPointerUp={e => tocarItem(e, it)} onContextMenu={e => abrirMenu(e, it)}
                        className={'group select-none cursor-default ' + (sel ? 'bg-blue-600/25' : 'hover:bg-gray-900')}>
                        <td className="px-3 pl-4 md:pl-6 py-1.5">
                          <div className="flex items-center gap-2.5 min-w-0">
                            <span className="flex-shrink-0 w-6 flex justify-center">{icono(it, false)}</span>
                            {renombrando === it.d.id ? inputRenombrar(false) : (
                              <div className="min-w-0">
                                <p className="truncate">{it.d.nombre}</p>
                                {busqueda && <p className="text-[10px] text-gray-500 truncate">{rutaTexto(it.clase === 'carpeta' ? it.d.parent_id : it.d.carpeta_id)}</p>}
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="px-3 py-1.5 text-gray-400 text-xs hidden md:table-cell whitespace-nowrap">{fechaHora(it.d.updated_at || it.d.created_at)}</td>
                        <td className="px-3 py-1.5 text-gray-400 text-xs hidden sm:table-cell">{it.clase === 'carpeta' ? 'Carpeta de archivos' : esPdf(it.d.tipo) ? 'Documento PDF' : 'Imagen ' + (extension(it.d.nombre) || '').toUpperCase()}</td>
                        <td className="px-3 py-1.5 text-gray-400 text-xs whitespace-nowrap">{it.clase === 'carpeta' ? `${cantidadDentro(it.d.id)} elem.` : tamanoTexto(it.d.tamano)}</td>
                        <td className="pr-3"><button onClick={e => abrirMenu(e, it)} className="w-7 h-7 rounded text-gray-400 hover:bg-gray-700 opacity-60 group-hover:opacity-100">⋯</button></td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}

            {arrastrando && (
              <div className="absolute inset-2 border-2 border-dashed border-blue-400 bg-blue-500/10 rounded-xl flex items-center justify-center pointer-events-none z-10">
                <div className="text-center">
                  <p className="text-4xl">⬆️</p>
                  <p className="text-blue-200 font-medium mt-2">Suelta para subir a “{ruta.length ? ruta[ruta.length - 1].nombre : 'Documentos'}”</p>
                  <p className="text-xs text-blue-300/70">Solo PDF e imágenes · hasta {MAX_MB} MB c/u</p>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Barra de estado */}
        <div className="border-t border-gray-800 px-4 md:px-6 py-1.5 text-[11px] text-gray-500 flex justify-between">
          <span>{items.length} elemento(s){seleccion ? ' · 1 seleccionado' : ''}{!busqueda && totalEnCarpeta ? ' · ' + tamanoTexto(totalEnCarpeta) : ''}</span>
          <span className="hidden sm:inline">Doble clic para abrir · clic derecho para más opciones · F2 renombrar · Supr eliminar</span>
        </div>
      </div>

      {/* Menú contextual (clic derecho) */}
      {menuCtx && (
        <div style={{ left: menuCtx.x, top: menuCtx.y }} onClick={e => e.stopPropagation()} className="fixed z-50 w-52 bg-gray-900 border border-gray-700 rounded-lg shadow-2xl py-1 text-sm">
          {menuCtx.item ? (() => {
            const it = menuCtx.item
            return (
              <>
                <OpcionMenu onClick={() => abrir(it)}>{it.clase === 'carpeta' ? '📂 Abrir' : '👁️ Ver'}</OpcionMenu>
                {it.clase === 'archivo' && <OpcionMenu onClick={() => descargar(it.d)}>⬇️ Descargar</OpcionMenu>}
                {busqueda && <OpcionMenu onClick={() => { setMenuCtx(null); abrirCarpeta(it.clase === 'carpeta' ? it.d.parent_id : it.d.carpeta_id) }}>📍 Ir a la ubicación</OpcionMenu>}
                <div className="border-t border-gray-800 my-1" />
                <OpcionMenu onClick={() => empezarRenombrar(it)}>✏️ Cambiar nombre</OpcionMenu>
                <OpcionMenu onClick={() => { setMenuCtx(null); setMoviendo(it) }}>📦 Mover a...</OpcionMenu>
                <div className="border-t border-gray-800 my-1" />
                <OpcionMenu onClick={() => eliminar(it)} peligro>🗑 Eliminar</OpcionMenu>
              </>
            )
          })() : (
            <>
              <OpcionMenu onClick={() => { setMenuCtx(null); nuevaCarpeta() }}>📁 Nueva carpeta</OpcionMenu>
              <OpcionMenu onClick={() => { setMenuCtx(null); inputArchivos.current?.click() }}>⬆️ Subir archivos</OpcionMenu>
              <div className="border-t border-gray-800 my-1" />
              <OpcionMenu onClick={() => { setMenuCtx(null); setVista(vista === 'iconos' ? 'lista' : 'iconos') }}>{vista === 'iconos' ? '☰ Ver como lista' : '▦ Ver como iconos'}</OpcionMenu>
            </>
          )}
        </div>
      )}

      {/* Mover a... */}
      {moviendo && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" onClick={() => setMoviendo(null)}>
          <div className="bg-gray-900 border border-gray-700 rounded-xl p-5 w-full max-w-md max-h-[85vh] flex flex-col" onClick={e => e.stopPropagation()}>
            <h3 className="font-semibold mb-1">Mover “{moviendo.d.nombre}”</h3>
            <p className="text-xs text-gray-400 mb-3">Elige la carpeta de destino</p>
            <div className="flex-1 overflow-y-auto border border-gray-800 rounded-lg p-1 text-sm">
              <button onClick={() => mover(moviendo, null)} className="w-full text-left px-2 py-1.5 rounded hover:bg-blue-600/30">🗂️ Documentos (inicio)</button>
              <ArbolMover padre={null} nivel={1} carpetas={carpetas} excluir={moviendo.clase === 'carpeta' ? [moviendo.d.id, ...descendientes(moviendo.d.id)] : []} elegir={id => mover(moviendo, id)} />
            </div>
            <button onClick={() => setMoviendo(null)} className="mt-3 bg-gray-800 hover:bg-gray-700 py-2 rounded-lg text-sm">Cancelar</button>
          </div>
        </div>
      )}

      {/* Vista previa */}
      {vistaPrevia && (
        <div className="fixed inset-0 bg-black/90 z-50 flex flex-col" onClick={() => setVistaPrevia(null)}>
          <div className="flex items-center justify-between gap-3 px-4 py-3 bg-gray-950/80 border-b border-gray-800" onClick={e => e.stopPropagation()}>
            <div className="flex items-center gap-2 min-w-0">
              {esPdf(vistaPrevia.tipo) ? <IconoPdf /> : <IconoImagen />}
              <div className="min-w-0">
                <p className="text-sm font-medium truncate">{vistaPrevia.nombre}</p>
                <p className="text-[11px] text-gray-500">{tamanoTexto(vistaPrevia.tamano)} · {fechaHora(vistaPrevia.created_at)}</p>
              </div>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              {urlPrevia && <a href={urlPrevia} target="_blank" rel="noreferrer" className="bg-gray-800 hover:bg-gray-700 px-3 py-1.5 rounded-lg text-xs">↗ Abrir en pestaña</a>}
              <button onClick={() => descargar(vistaPrevia)} className="bg-blue-600 hover:bg-blue-700 px-3 py-1.5 rounded-lg text-xs">⬇️ Descargar</button>
              <button onClick={() => setVistaPrevia(null)} className="text-gray-300 hover:text-white text-2xl px-2">✕</button>
            </div>
          </div>
          <div className="flex-1 relative flex items-center justify-center p-2 md:p-6 min-h-0">
            {!urlPrevia ? <p className="text-gray-400">Cargando...</p> : esPdf(vistaPrevia.tipo) ? (
              <iframe src={urlPrevia} title={vistaPrevia.nombre} className="w-full h-full max-w-5xl bg-white rounded" onClick={e => e.stopPropagation()} />
            ) : (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={urlPrevia} alt={vistaPrevia.nombre} className="max-w-full max-h-full object-contain rounded shadow-2xl" onClick={e => e.stopPropagation()} />
            )}
            {archivosVisibles.length > 1 && (
              <>
                <button onClick={e => { e.stopPropagation(); moverPrevia(-1) }} className="absolute left-2 md:left-6 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-gray-900/80 hover:bg-gray-800 text-xl">‹</button>
                <button onClick={e => { e.stopPropagation(); moverPrevia(1) }} className="absolute right-2 md:right-6 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full bg-gray-900/80 hover:bg-gray-800 text-xl">›</button>
              </>
            )}
          </div>
        </div>
      )}

      {/* Progreso de subida y avisos */}
      {subiendo && (
        <div className="fixed bottom-4 right-4 z-50 bg-gray-900 border border-gray-700 rounded-xl p-3 w-72 shadow-2xl">
          <p className="text-sm">Subiendo {subiendo.hecho + 1} de {subiendo.total}...</p>
          <p className="text-[11px] text-gray-400 truncate">{subiendo.nombre}</p>
          <div className="h-1.5 bg-gray-800 rounded-full mt-2 overflow-hidden"><div className="h-full bg-blue-500 transition-all" style={{ width: ((subiendo.hecho + 0.5) / subiendo.total * 100) + '%' }} /></div>
        </div>
      )}
      {aviso && !subiendo && (
        <div className={'fixed bottom-4 right-4 z-50 max-w-sm rounded-xl px-4 py-3 text-sm shadow-2xl border ' + (aviso.error ? 'bg-red-950 border-red-800 text-red-200' : 'bg-gray-900 border-green-800 text-green-300')}>{aviso.t}</div>
      )}
    </div>
  )
}

function OpcionMenu({ children, onClick, peligro }: { children: React.ReactNode, onClick: () => void, peligro?: boolean }) {
  return <button onClick={onClick} className={'w-full text-left px-3 py-1.5 hover:bg-gray-800 ' + (peligro ? 'text-red-400' : 'text-gray-200')}>{children}</button>
}

function Arbol({ padre, nivel, carpetas, actual, abiertos, setAbiertos, abrir, permitirSoltar, soltar }: {
  padre: string | null, nivel: number, carpetas: Carpeta[], actual: string | null, abiertos: Record<string, boolean>,
  setAbiertos: (f: (p: Record<string, boolean>) => Record<string, boolean>) => void, abrir: (id: string) => void,
  permitirSoltar: (e: React.DragEvent) => void, soltar: (e: React.DragEvent, id: string) => void,
}) {
  const hijos = carpetas.filter(c => (c.parent_id || null) === padre).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true }))
  if (!hijos.length || nivel > 12) return null
  return (
    <div>
      {hijos.map(c => {
        const tieneHijos = carpetas.some(x => x.parent_id === c.id)
        const abierto = abiertos[c.id]
        return (
          <div key={c.id}>
            <div className={'flex items-center rounded ' + (actual === c.id ? 'bg-blue-600/30 text-white' : 'hover:bg-gray-800 text-gray-300')} style={{ paddingLeft: nivel * 12 }}
              onDragOver={permitirSoltar} onDrop={e => soltar(e, c.id)}>
              <button onClick={() => setAbiertos(p => ({ ...p, [c.id]: !p[c.id] }))} className={'w-4 text-[10px] text-gray-500 ' + (tieneHijos ? '' : 'invisible')}>{abierto ? '▾' : '▸'}</button>
              <button onClick={() => { abrir(c.id); setAbiertos(p => ({ ...p, [c.id]: true })) }} className="flex-1 text-left truncate px-1 py-1">📁 {c.nombre}</button>
            </div>
            {abierto && <Arbol padre={c.id} nivel={nivel + 1} carpetas={carpetas} actual={actual} abiertos={abiertos} setAbiertos={setAbiertos} abrir={abrir} permitirSoltar={permitirSoltar} soltar={soltar} />}
          </div>
        )
      })}
    </div>
  )
}

function ArbolMover({ padre, nivel, carpetas, excluir, elegir }: { padre: string | null, nivel: number, carpetas: Carpeta[], excluir: string[], elegir: (id: string) => void }) {
  const hijos = carpetas.filter(c => (c.parent_id || null) === padre && !excluir.includes(c.id)).sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { numeric: true }))
  if (!hijos.length || nivel > 12) return null
  return (
    <>
      {hijos.map(c => (
        <div key={c.id}>
          <button onClick={() => elegir(c.id)} className="w-full text-left px-2 py-1.5 rounded hover:bg-blue-600/30 truncate" style={{ paddingLeft: 8 + nivel * 14 }}>📁 {c.nombre}</button>
          <ArbolMover padre={c.id} nivel={nivel + 1} carpetas={carpetas} excluir={excluir} elegir={elegir} />
        </div>
      ))}
    </>
  )
}

// Íconos dibujados (carpeta amarilla tipo Windows, PDF rojo, imagen)
function IconoCarpeta({ llena = false, grande = false }: { llena?: boolean, grande?: boolean }) {
  const s = grande ? 64 : 22
  return (
    <svg width={s} height={s * 0.82} viewBox="0 0 64 52" aria-hidden>
      <path d="M2 8a4 4 0 0 1 4-4h16l6 6h30a4 4 0 0 1 4 4v4H2z" fill="#d79b16" />
      {llena && <rect x="8" y="12" width="48" height="20" rx="2" fill="#f8fafc" opacity="0.9" />}
      <path d="M2 16h60v30a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4z" fill="#f5c043" />
      <path d="M2 16h60v3H2z" fill="#fbd468" />
    </svg>
  )
}
function IconoPdf({ grande = false }: { grande?: boolean }) {
  const s = grande ? 56 : 22
  return (
    <svg width={s * 0.8} height={s} viewBox="0 0 40 50" aria-hidden>
      <path d="M4 2h22l10 10v34a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z" fill="#f1f5f9" />
      <path d="M26 2v10h10z" fill="#cbd5e1" />
      <rect x="0" y="26" width="30" height="13" rx="2" fill="#dc2626" />
      <text x="15" y="36" textAnchor="middle" fontSize="9" fontWeight="700" fill="#fff" fontFamily="Arial">PDF</text>
    </svg>
  )
}
function IconoImagen({ grande = false }: { grande?: boolean }) {
  const s = grande ? 56 : 22
  return (
    <svg width={s * 0.8} height={s} viewBox="0 0 40 50" aria-hidden>
      <path d="M4 2h22l10 10v34a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z" fill="#f1f5f9" />
      <path d="M26 2v10h10z" fill="#cbd5e1" />
      <circle cx="13" cy="24" r="4" fill="#f59e0b" />
      <path d="M5 42l10-12 6 7 4-4 9 9z" fill="#3b82f6" />
    </svg>
  )
}
