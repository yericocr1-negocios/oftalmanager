'use client'
import { useState, useEffect } from 'react'
import Sidebar from '../../components/Sidebar'
import { supabase, getEmpresaId } from '../../lib/supabase'
import EtiquetaCodigo from '../../components/EtiquetaCodigo'
import { margenSoles, margenPct, soles } from '../../lib/productos'

const PRODUCTO_VACIO = {
  codigo: '', nombre: '', linea_marca: '', material: '', color: '', talla: '',
  categoria: '', unidad: 'unidad', stock: 0, minimo: 5, costo: 0, precio: 0,
  referencia_interna: '', codigo_osce: '', codigo_barras: '', detraccion: false,
  imagen_url: '',
  es_lente: false, tipo_lente: '', indice_refraccion: '' as any, grosor: '', tratamiento: ''
}

const TIPOS_LENTE = ['Monofocal', 'Bifocal', 'Progresivo', 'Ocupacional', 'Contacto']
const INDICES = ['1.50', '1.53', '1.56', '1.59', '1.60', '1.61', '1.67', '1.74']
const GROSORES = ['Estándar', 'Delgado', 'Extra delgado', 'Ultra delgado']
const TRATAMIENTOS = ['Antirreflejo', 'Blue cut / filtro luz azul', 'Fotocromático', 'Polarizado', 'Endurecido', 'UV400', 'Hidrofóbico']

export default function Inventario() {
  const [productos, setProductos] = useState<any[]>([])
  const [categorias, setCategorias] = useState<any[]>([])
  const [busqueda, setBusqueda] = useState('')
  const [filtro, setFiltro] = useState('todos')
  const [tab, setTab] = useState('productos')
  const [productoSeleccionado, setProductoSeleccionado] = useState<any>(null)
  const [mostrarNuevo, setMostrarNuevo] = useState(false)
  const [mostrarNuevaCategoria, setMostrarNuevaCategoria] = useState(false)
  const [nuevaCategoria, setNuevaCategoria] = useState('')
  const [editandoCategoria, setEditandoCategoria] = useState<any>(null)
  const [menuAbierto, setMenuAbierto] = useState(false)
  const [empresaId, setEmpresaId] = useState<string|null>(null)
  const [cargando, setCargando] = useState(true)
  const [guardandoProducto, setGuardandoProducto] = useState(false)
  const [imagenPreview, setImagenPreview] = useState<string|null>(null)
  const [nuevoProducto, setNuevoProducto] = useState({ ...PRODUCTO_VACIO })
  const [editandoId, setEditandoId] = useState<string|null>(null)
  const [filtroLente, setFiltroLente] = useState({ marca: '', tipo: '', indice: '', tratamiento: '' })

  useEffect(() => { iniciar() }, [])

  const iniciar = async () => {
    const eid = await getEmpresaId()
    setEmpresaId(eid)
    cargarDatos(eid)
  }

  const cargarDatos = async (eid: string|null) => {
    setCargando(true)
    const prodQuery = supabase.from('productos').select('*').order('nombre')
    if (eid) prodQuery.eq('empresa_id', eid)
    const { data: prodData } = await prodQuery
    setProductos(prodData || [])

    const catQuery = supabase.from('categorias_productos').select('*').order('nombre')
    if (eid) catQuery.eq('empresa_id', eid)
    const { data: catData } = await catQuery
    setCategorias(catData || [])
    setCargando(false)
  }

  const filtrados = productos.filter(p => {
    const b = busqueda.toLowerCase().trim()
    const coincideBusqueda = (p.nombre || '').toLowerCase().includes(b) || (p.codigo || '').toLowerCase().includes(b) || (p.codigo_barras || '').toLowerCase().includes(b)
    const coincideFiltro = filtro === 'todos' || (filtro === 'bajo' && (p.stock || 0) <= (p.minimo || 0)) || p.categoria === filtro
    return coincideBusqueda && coincideFiltro
  })

  const handleImagen = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const reader = new FileReader()
    reader.onload = (ev) => setImagenPreview(ev.target?.result as string)
    reader.readAsDataURL(file)
  }

  const abrirNuevo = () => {
    setEditandoId(null)
    setNuevoProducto({ ...PRODUCTO_VACIO })
    setImagenPreview(null)
    setMostrarNuevo(true)
  }

  const abrirEditar = (p: any) => {
    const datos: any = { ...PRODUCTO_VACIO }
    for (const k of Object.keys(PRODUCTO_VACIO)) if (p[k] !== null && p[k] !== undefined) datos[k] = p[k]
    setEditandoId(p.id)
    setNuevoProducto(datos)
    setImagenPreview(p.imagen_url || null)
    setMostrarNuevo(true)
  }

  const cerrarFormulario = () => { setMostrarNuevo(false); setEditandoId(null); setImagenPreview(null) }

  const guardarProducto = async () => {
    if (!nuevoProducto.nombre) { alert('El nombre es obligatorio'); return }
    if (!empresaId) { alert('Error: no se encontro la empresa'); return }
    setGuardandoProducto(true)
    const payload = {
      ...nuevoProducto,
      codigo: (nuevoProducto.codigo || '').trim(), // vacío = el sistema asigna uno (P00001...)
      codigo_barras: (nuevoProducto.codigo_barras || '').trim(),
      empresa_id: empresaId,
      margen: margenPct(nuevoProducto.precio, nuevoProducto.costo),
      indice_refraccion: nuevoProducto.indice_refraccion === '' || nuevoProducto.indice_refraccion === null ? null : Number(nuevoProducto.indice_refraccion),
      imagen_url: imagenPreview || ''
    }
    const query = editandoId
      ? supabase.from('productos').update(payload).eq('id', editandoId).eq('empresa_id', empresaId)
      : supabase.from('productos').insert([payload])
    const { data, error } = await query.select().single()
    setGuardandoProducto(false)
    if (error) {
      alert(error.code === '23505' ? 'Ese código ya está usado por otro producto. Usa otro o déjalo vacío para que se genere solo.' : 'Error: ' + error.message)
      return
    }
    if (editandoId) {
      setProductos(productos.map(x => x.id === editandoId ? data : x))
      if (productoSeleccionado?.id === editandoId) setProductoSeleccionado(data)
    } else {
      setProductos([...productos, data])
    }
    cerrarFormulario()
  }

  const eliminarProducto = async (id: string) => {
    if (!confirm('¿Eliminar este producto?')) return
    const { error } = await supabase.from('productos').delete().eq('id', id).eq('empresa_id', empresaId)
    if (error) { alert('Error: ' + error.message); return }
    setProductos(productos.filter(p => p.id !== id))
    setProductoSeleccionado(null)
  }

  const guardarCategoria = async () => {
    if (!nuevaCategoria.trim()) { alert('Escribe el nombre de la categoria'); return }
    const { data, error } = await supabase.from('categorias_productos').insert([{ nombre: nuevaCategoria.trim(), empresa_id: empresaId }]).select().single()
    if (error) { alert('Error: ' + error.message); return }
    setCategorias([...categorias, data])
    setNuevaCategoria('')
    setMostrarNuevaCategoria(false)
  }

  const actualizarCategoria = async (id: string, nombre: string) => {
    if (!nombre.trim()) return
    await supabase.from('categorias_productos').update({ nombre: nombre.trim() }).eq('id', id)
    setCategorias(categorias.map(c => c.id === id ? { ...c, nombre: nombre.trim() } : c))
    setEditandoCategoria(null)
  }

  const eliminarCategoria = async (id: string) => {
    if (!confirm('¿Eliminar esta categoria?')) return
    await supabase.from('categorias_productos').delete().eq('id', id)
    setCategorias(categorias.filter(c => c.id !== id))
  }

  const escapeCSV = (val: any) => {
    const str = String(val === null || val === undefined ? '' : val)
    if (str.includes(';') || str.includes('"') || str.includes('\n')) return '"' + str.replace(/"/g, '""') + '"'
    return str
  }

  const descargar = () => {
    const headers = ['Codigo','Codigo barras','Nombre','Categoria','Stock','Costo','Precio','Margen S/','Margen %']
    const rows = filtrados.map(p => [p.codigo || '', p.codigo_barras || '', p.nombre, p.categoria || '', p.stock || 0, p.costo || 0, p.precio || 0, margenSoles(p).toFixed(2), margenPct(p.precio || 0, p.costo || 0) + '%'])
    const csv = '\uFEFF' + [headers, ...rows].map(r => r.map(escapeCSV).join(';')).join('\n')
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = 'inventario.csv'
    a.click()
  }

  const formulario = (
    <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50 p-4">
      <div className="bg-gray-900 border border-gray-700 rounded-xl p-6 w-full max-w-2xl max-h-screen overflow-y-auto">
        <div className="flex justify-between items-center mb-6">
          <h3 className="text-lg font-semibold">{editandoId ? 'Editar producto' : 'Nuevo producto'}</h3>
          <button onClick={cerrarFormulario} className="text-gray-400 hover:text-white text-xl">X</button>
        </div>
        <div className="space-y-4">
          <div className="flex justify-center mb-4">
            <div className="relative">
              {imagenPreview ? (
                <img src={imagenPreview} alt="Preview" className="w-24 h-24 object-cover rounded-xl border border-gray-600" />
              ) : (
                <div className="w-24 h-24 rounded-xl border-2 border-dashed border-gray-600 flex flex-col items-center justify-center bg-gray-800 cursor-pointer hover:border-blue-500 transition-colors">
                  <span className="text-2xl">📷</span>
                  <span className="text-xs text-gray-400 mt-1">Subir imagen</span>
                </div>
              )}
              <input type="file" accept="image/*" onChange={handleImagen} className="absolute inset-0 opacity-0 cursor-pointer" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-gray-400 mb-1 block">Codigo corto (único)</label>
              <input type="text" placeholder="Vacío = automático (P00001...)" value={nuevoProducto.codigo} onChange={(e) => setNuevoProducto({...nuevoProducto, codigo: e.target.value})} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="text-xs text-gray-400 mb-1 block">Nombre *</label>
              <input type="text" value={nuevoProducto.nombre} onChange={(e) => setNuevoProducto({...nuevoProducto, nombre: e.target.value})} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-gray-400 mb-1 block">Linea / Marca</label>
              <input type="text" value={nuevoProducto.linea_marca} onChange={(e) => setNuevoProducto({...nuevoProducto, linea_marca: e.target.value})} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="text-xs text-gray-400 mb-1 block">Material</label>
              <input type="text" value={nuevoProducto.material} onChange={(e) => setNuevoProducto({...nuevoProducto, material: e.target.value})} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-gray-400 mb-1 block">Color</label>
              <input type="text" value={nuevoProducto.color} onChange={(e) => setNuevoProducto({...nuevoProducto, color: e.target.value})} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="text-xs text-gray-400 mb-1 block">Talla</label>
              <input type="text" value={nuevoProducto.talla} onChange={(e) => setNuevoProducto({...nuevoProducto, talla: e.target.value})} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-gray-400 mb-1 block">Categoria</label>
              <select value={nuevoProducto.categoria} onChange={(e) => setNuevoProducto({...nuevoProducto, categoria: e.target.value})} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500">
                <option value="">Seleccionar...</option>
                {categorias.map(c => <option key={c.id} value={c.nombre}>{c.nombre}</option>)}
              </select>
            </div>
            <div>
              <label className="text-xs text-gray-400 mb-1 block">Unidad</label>
              <select value={nuevoProducto.unidad} onChange={(e) => setNuevoProducto({...nuevoProducto, unidad: e.target.value})} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500">
                <option value="unidad">Unidad</option>
                <option value="par">Par</option>
                <option value="frasco">Frasco</option>
                <option value="caja">Caja</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-gray-400 mb-1 block">Stock inicial</label>
              <input type="number" value={nuevoProducto.stock} onChange={(e) => setNuevoProducto({...nuevoProducto, stock: Number(e.target.value)})} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="text-xs text-gray-400 mb-1 block">Stock minimo alerta</label>
              <input type="number" value={nuevoProducto.minimo} onChange={(e) => setNuevoProducto({...nuevoProducto, minimo: Number(e.target.value)})} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-gray-400 mb-1 block">Precio costo S/</label>
              <input type="number" value={nuevoProducto.costo} onChange={(e) => setNuevoProducto({...nuevoProducto, costo: Number(e.target.value)})} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="text-xs text-gray-400 mb-1 block">Precio venta S/</label>
              <input type="number" value={nuevoProducto.precio} onChange={(e) => setNuevoProducto({...nuevoProducto, precio: Number(e.target.value)})} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500" />
            </div>
          </div>
          <div className={'rounded-lg px-3 py-2 text-sm ' + (nuevoProducto.precio - nuevoProducto.costo < 0 ? 'bg-red-950 text-red-300' : 'bg-emerald-950 text-emerald-300')}>
            Margen por unidad: <b>{soles(nuevoProducto.precio - nuevoProducto.costo)}</b> ({margenPct(nuevoProducto.precio, nuevoProducto.costo)}% sobre el costo)
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-gray-400 mb-1 block">Referencia interna</label>
              <input type="text" value={nuevoProducto.referencia_interna} onChange={(e) => setNuevoProducto({...nuevoProducto, referencia_interna: e.target.value})} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="text-xs text-gray-400 mb-1 block">Codigo OSCE</label>
              <input type="text" value={nuevoProducto.codigo_osce} onChange={(e) => setNuevoProducto({...nuevoProducto, codigo_osce: e.target.value})} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500" />
            </div>
          </div>
          <div>
            <label className="text-xs text-gray-400 mb-1 block">Codigo de barras de fábrica (opcional)</label>
            <input type="text" placeholder="Si lo dejas vacío, el código de barras se genera con el código corto" value={nuevoProducto.codigo_barras} onChange={(e) => setNuevoProducto({...nuevoProducto, codigo_barras: e.target.value})} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500" />
          </div>
          <div className="border border-gray-700 rounded-lg p-3 space-y-3">
            <label className="flex items-center gap-3 text-sm text-gray-300">
              <input type="checkbox" checked={!!nuevoProducto.es_lente} onChange={(e) => setNuevoProducto({...nuevoProducto, es_lente: e.target.checked})} className="w-4 h-4" />
              Es un lente / luna (agregar datos técnicos)
            </label>
            {nuevoProducto.es_lente && (
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">Tipo de lente</label>
                  <input list="dl-tipos" value={nuevoProducto.tipo_lente || ''} onChange={(e) => setNuevoProducto({...nuevoProducto, tipo_lente: e.target.value})} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500" />
                </div>
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">Índice de refracción</label>
                  <input list="dl-indices" type="number" step="0.01" min="1.4" max="2" value={nuevoProducto.indice_refraccion ?? ''} onChange={(e) => setNuevoProducto({...nuevoProducto, indice_refraccion: e.target.value})} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500" />
                </div>
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">Grosor</label>
                  <input list="dl-grosores" value={nuevoProducto.grosor || ''} onChange={(e) => setNuevoProducto({...nuevoProducto, grosor: e.target.value})} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500" />
                </div>
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">Tratamiento</label>
                  <input list="dl-tratamientos" placeholder="ej: Antirreflejo + Blue cut" value={nuevoProducto.tratamiento || ''} onChange={(e) => setNuevoProducto({...nuevoProducto, tratamiento: e.target.value})} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500" />
                </div>
                <p className="col-span-2 text-[11px] text-gray-500">La marca va en "Linea / Marca" y el material en "Material".</p>
                <datalist id="dl-tipos">{TIPOS_LENTE.map(x => <option key={x} value={x} />)}</datalist>
                <datalist id="dl-indices">{INDICES.map(x => <option key={x} value={x} />)}</datalist>
                <datalist id="dl-grosores">{GROSORES.map(x => <option key={x} value={x} />)}</datalist>
                <datalist id="dl-tratamientos">{TRATAMIENTOS.map(x => <option key={x} value={x} />)}</datalist>
              </div>
            )}
          </div>
          <div className="flex items-center gap-3">
            <input type="checkbox" id="detraccion" checked={nuevoProducto.detraccion} onChange={(e) => setNuevoProducto({...nuevoProducto, detraccion: e.target.checked})} className="w-4 h-4" />
            <label htmlFor="detraccion" className="text-sm text-gray-300">Aplica detraccion</label>
          </div>
        </div>
        <div className="flex gap-3 mt-6">
          <button onClick={cerrarFormulario} className="flex-1 bg-gray-800 hover:bg-gray-700 text-white py-2 rounded-lg text-sm">Cancelar</button>
          <button onClick={guardarProducto} disabled={guardandoProducto} className={'flex-1 text-white py-2 rounded-lg text-sm font-medium ' + (guardandoProducto ? 'bg-gray-600' : 'bg-blue-600 hover:bg-blue-700')}>
            {guardandoProducto ? 'Guardando...' : (editandoId ? 'Guardar cambios' : 'Guardar producto')}
          </button>
        </div>
      </div>
    </div>
  )

  if (productoSeleccionado) {
    const p = productoSeleccionado
    return (
      <div className="flex h-screen bg-gray-950 text-white">
        <Sidebar menuAbierto={menuAbierto} setMenuAbierto={setMenuAbierto} />
        <div className="flex-1 overflow-auto p-4 md:p-8">
          <div className="flex justify-between items-center mb-6">
            <button onClick={() => setProductoSeleccionado(null)} className="text-gray-400 hover:text-white text-sm">← Volver</button>
            <div className="flex gap-4">
              <button onClick={() => abrirEditar(p)} className="text-blue-400 hover:text-blue-300 text-sm">✏ Editar</button>
              <button onClick={() => eliminarProducto(p.id)} className="text-red-400 hover:text-red-300 text-sm">🗑 Eliminar</button>
            </div>
          </div>
          <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 md:p-8">
            <div className="flex gap-6 mb-6">
              {p.imagen_url ? (
                <img src={p.imagen_url} alt={p.nombre} className="w-24 h-24 object-cover rounded-xl border border-gray-700" />
              ) : (
                <div className="w-24 h-24 rounded-xl border border-gray-700 bg-gray-800 flex items-center justify-center text-4xl">📦</div>
              )}
              <div>
                <h2 className="text-xl md:text-3xl font-bold mb-1">{p.nombre}</h2>
                <p className="text-gray-400 text-sm">Codigo: {p.codigo || '-'}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3 md:gap-4">
              {[
                { label: 'Categoria', value: p.categoria || '-' },
                { label: 'Linea / Marca', value: p.linea_marca || '-' },
                { label: 'Material', value: p.material || '-' },
                { label: 'Color', value: p.color || '-' },
                { label: 'Talla', value: p.talla || '-' },
                { label: 'Unidad', value: p.unidad || 'unidad' },
                { label: 'Stock actual', value: (p.stock || 0) + ' ' + (p.unidad || 'unidad') },
                { label: 'Stock minimo', value: (p.minimo || 0) + ' ' + (p.unidad || 'unidad') },
                { label: 'Precio costo', value: 'S/ ' + (p.costo || 0) },
                { label: 'Precio venta', value: 'S/ ' + (p.precio || 0) },
                { label: 'Margen por unidad', value: soles(margenSoles(p)) + ' (' + margenPct(p.precio || 0, p.costo || 0) + '%)' },
                { label: 'Referencia interna', value: p.referencia_interna || '-' },
                { label: 'Codigo OSCE', value: p.codigo_osce || '-' },
                { label: 'Codigo de barras', value: p.codigo_barras || '-' },
                { label: 'Detraccion', value: p.detraccion ? 'Si' : 'No' },
                ...(p.es_lente ? [
                  { label: 'Tipo de lente', value: p.tipo_lente || '-' },
                  { label: 'Índice de refracción', value: p.indice_refraccion || '-' },
                  { label: 'Grosor', value: p.grosor || '-' },
                  { label: 'Tratamiento', value: p.tratamiento || '-' },
                ] : []),
              ].map((item) => (
                <div key={item.label} className="bg-gray-800 rounded-lg p-3">
                  <p className="text-xs text-gray-400 mb-1">{item.label}</p>
                  <p className="text-sm font-medium">{item.value}</p>
                </div>
              ))}
            </div>
            <h3 className="text-sm font-semibold mt-6 mb-2">Código de barras y QR</h3>
            <EtiquetaCodigo producto={p} />
          </div>
        </div>
        {mostrarNuevo && formulario}
      </div>
    )
  }

  return (
    <div className="flex h-screen bg-gray-950 text-white">
      <Sidebar menuAbierto={menuAbierto} setMenuAbierto={setMenuAbierto} />
      <div className="flex-1 overflow-auto">
        <div className="border-b border-gray-800 px-4 md:px-8 py-4 flex justify-between items-center">
          <div className="flex items-center gap-3">
            <button onClick={() => setMenuAbierto(!menuAbierto)} className="md:hidden text-gray-400 hover:text-white text-xl">☰</button>
            <div>
              <h2 className="text-base md:text-lg font-semibold">Inventario</h2>
              <p className="text-xs md:text-sm text-gray-400">{productos.length} productos</p>
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={descargar} className="bg-gray-700 hover:bg-gray-600 text-white px-3 py-2 rounded-lg text-xs hidden md:block">⬇ Descargar</button>
            <button onClick={abrirNuevo} className="bg-blue-600 hover:bg-blue-700 text-white px-3 md:px-4 py-2 rounded-lg text-xs md:text-sm">+ Nuevo</button>
          </div>
        </div>

        <div className="p-4 md:p-8">
          <div className="flex gap-2 md:gap-3 mb-4 md:mb-6">
            {['productos', 'lentes', 'categorias'].map((t) => (
              <button key={t} onClick={() => setTab(t)} className={'px-3 md:px-4 py-2 rounded-lg text-xs md:text-sm transition-all ' + (tab === t ? 'bg-blue-600 text-white' : 'bg-gray-900 text-gray-400 hover:bg-gray-800')}>
                {t === 'productos' ? 'Productos' : t === 'lentes' ? '👓 Catálogo lentes' : 'Categorias'}
              </button>
            ))}
          </div>

          {tab === 'productos' && (
            <div>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-4 md:mb-6">
                <div className="bg-gray-900 border border-gray-800 rounded-xl p-3 md:p-4">
                  <p className="text-xs text-gray-400 mb-1">Total</p>
                  <p className="text-xl md:text-2xl font-bold">{productos.length}</p>
                </div>
                <div className="bg-gray-900 border border-gray-800 rounded-xl p-3 md:p-4">
                  <p className="text-xs text-gray-400 mb-1">Stock bajo</p>
                  <p className="text-xl md:text-2xl font-bold text-red-400">{productos.filter(p => (p.stock||0) <= (p.minimo||0)).length}</p>
                </div>
                <div className="bg-gray-900 border border-gray-800 rounded-xl p-3 md:p-4">
                  <p className="text-xs text-gray-400 mb-1">Valor total</p>
                  <p className="text-xl md:text-2xl font-bold text-green-400">S/ {productos.reduce((sum, p) => sum + (p.stock||0)*(p.costo||0), 0).toLocaleString()}</p>
                </div>
                <div className="bg-gray-900 border border-gray-800 rounded-xl p-3 md:p-4">
                  <p className="text-xs text-gray-400 mb-1">Categorias</p>
                  <p className="text-xl md:text-2xl font-bold text-blue-400">{categorias.length}</p>
                </div>
              </div>

              <div className="flex gap-2 mb-3">
                <input type="text" placeholder="Buscar por nombre o código (también puedes escanear)..." value={busqueda} onChange={(e) => setBusqueda(e.target.value)} className="flex-1 bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500" />
              </div>
              <div className="flex gap-2 mb-4 overflow-x-auto pb-1">
                {['todos', 'bajo', ...categorias.map(c => c.nombre)].map((f) => (
                  <button key={f} onClick={() => setFiltro(f)} className={'px-3 py-1 rounded-lg text-xs whitespace-nowrap transition-all ' + (filtro === f ? 'bg-blue-600 text-white' : 'bg-gray-900 text-gray-400 hover:bg-gray-800')}>
                    {f === 'todos' ? 'Todos' : f === 'bajo' ? '⚠ Stock bajo' : f}
                  </button>
                ))}
              </div>

              {cargando ? (
                <div className="text-center text-gray-400 py-12">Cargando inventario...</div>
              ) : filtrados.length === 0 ? (
                <div className="text-center text-gray-400 py-12">
                  <p className="text-4xl mb-4">📦</p>
                  <p className="text-sm mb-4">No hay productos registrados</p>
                  <button onClick={abrirNuevo} className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm">+ Agregar primer producto</button>
                </div>
              ) : (
                <>
                  <div className="md:hidden space-y-2">
                    {filtrados.map((p) => (
                      <div key={p.id} className="bg-gray-900 border border-gray-800 rounded-xl p-4 flex justify-between items-center">
                        <div className="flex items-center gap-3 flex-1 min-w-0">
                          {p.imagen_url ? (
                            <img src={p.imagen_url} alt={p.nombre} className="w-10 h-10 object-cover rounded-lg flex-shrink-0" />
                          ) : (
                            <div className="w-10 h-10 rounded-lg bg-gray-800 flex items-center justify-center text-xl flex-shrink-0">📦</div>
                          )}
                          <div className="flex-1 min-w-0">
                            <p className="font-medium text-sm truncate">{p.nombre}</p>
                            <p className="text-xs text-gray-400">{p.codigo || '-'} · {p.categoria || '-'}</p>
                            <p className="text-xs mt-1">S/ {p.precio || 0} • <span className="text-emerald-400">Margen {soles(margenSoles(p))}</span> • <span className={(p.stock||0) <= (p.minimo||0) ? 'text-red-400' : 'text-green-400'}>Stock: {p.stock || 0}</span></p>
                          </div>
                        </div>
                        <div className="flex gap-2 ml-3">
                          <button onClick={() => setProductoSeleccionado(p)} className="text-blue-400 text-xs">Ver</button>
                          <button onClick={() => eliminarProducto(p.id)} className="text-red-400 text-xs">🗑</button>
                        </div>
                      </div>
                    ))}
                  </div>

                  <div className="hidden md:block bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
                    <table className="w-full">
                      <thead>
                        <tr className="border-b border-gray-800">
                          <th className="text-left px-4 py-3 text-xs text-gray-400 uppercase">Producto</th>
                          <th className="text-left px-4 py-3 text-xs text-gray-400 uppercase">Categoria</th>
                          <th className="text-left px-4 py-3 text-xs text-gray-400 uppercase">Stock</th>
                          <th className="text-left px-4 py-3 text-xs text-gray-400 uppercase">Costo</th>
                          <th className="text-left px-4 py-3 text-xs text-gray-400 uppercase">Precio</th>
                          <th className="text-left px-4 py-3 text-xs text-gray-400 uppercase">Margen</th>
                          <th className="text-left px-4 py-3 text-xs text-gray-400 uppercase">Estado</th>
                          <th className="text-left px-4 py-3 text-xs text-gray-400 uppercase"></th>
                        </tr>
                      </thead>
                      <tbody>
                        {filtrados.map((p) => (
                          <tr key={p.id} className="border-b border-gray-800 hover:bg-gray-800">
                            <td className="px-4 py-3">
                              <div className="flex items-center gap-3">
                                {p.imagen_url ? (
                                  <img src={p.imagen_url} alt={p.nombre} className="w-8 h-8 object-cover rounded" />
                                ) : (
                                  <div className="w-8 h-8 rounded bg-gray-800 flex items-center justify-center text-sm">📦</div>
                                )}
                                <div>
                                  <p className="text-sm font-medium">{p.nombre}</p>
                                  <p className="text-xs text-gray-400">{p.codigo || '-'}</p>
                                </div>
                              </div>
                            </td>
                            <td className="px-4 py-3 text-sm text-gray-300">{p.categoria || '-'}</td>
                            <td className="px-4 py-3">
                              <span className={'text-sm font-bold ' + ((p.stock||0) <= (p.minimo||0) ? 'text-red-400' : 'text-green-400')}>{p.stock || 0}</span>
                              <span className="text-xs text-gray-500"> {p.unidad || 'unidad'}</span>
                            </td>
                            <td className="px-4 py-3 text-sm text-gray-300">S/ {p.costo || 0}</td>
                            <td className="px-4 py-3 text-sm font-medium">S/ {p.precio || 0}</td>
                            <td className="px-4 py-3">
                              <span className={'text-sm font-medium ' + (margenSoles(p) < 0 ? 'text-red-400' : 'text-emerald-400')}>{soles(margenSoles(p))}</span>
                              <span className="text-xs text-gray-500"> {margenPct(p.precio || 0, p.costo || 0)}%</span>
                            </td>
                            <td className="px-4 py-3">
                              {(p.stock||0) <= (p.minimo||0) ? (
                                <span className="bg-red-900 text-red-400 text-xs px-2 py-1 rounded-full">Stock bajo</span>
                              ) : (
                                <span className="bg-green-900 text-green-400 text-xs px-2 py-1 rounded-full">OK</span>
                              )}
                            </td>
                            <td className="px-4 py-3 flex gap-2">
                              <button onClick={() => setProductoSeleccionado(p)} className="text-blue-400 hover:text-blue-300 text-xs">Ver</button>
                              <button onClick={() => abrirEditar(p)} className="text-gray-300 hover:text-white text-xs">✏</button>
                              <button onClick={() => eliminarProducto(p.id)} className="text-red-400 hover:text-red-300 text-xs">🗑</button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          )}

          {tab === 'lentes' && (() => {
            const lentes = productos.filter(p => p.es_lente)
            const unicos = (k: string) => [...new Set(lentes.map(p => p[k]).filter((v: any) => v !== null && v !== undefined && v !== ''))].map(String).sort()
            const visibles = lentes.filter(p =>
              (!filtroLente.marca || p.linea_marca === filtroLente.marca) &&
              (!filtroLente.tipo || p.tipo_lente === filtroLente.tipo) &&
              (!filtroLente.indice || String(p.indice_refraccion) === filtroLente.indice) &&
              (!filtroLente.tratamiento || (p.tratamiento || '').toLowerCase().includes(filtroLente.tratamiento.toLowerCase())))
            const sel = 'bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm'
            return (
              <div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-4">
                  <select value={filtroLente.marca} onChange={e => setFiltroLente({...filtroLente, marca: e.target.value})} className={sel}><option value="">Todas las marcas</option>{unicos('linea_marca').map(x => <option key={x}>{x}</option>)}</select>
                  <select value={filtroLente.tipo} onChange={e => setFiltroLente({...filtroLente, tipo: e.target.value})} className={sel}><option value="">Todos los tipos</option>{unicos('tipo_lente').map(x => <option key={x}>{x}</option>)}</select>
                  <select value={filtroLente.indice} onChange={e => setFiltroLente({...filtroLente, indice: e.target.value})} className={sel}><option value="">Todos los índices</option>{unicos('indice_refraccion').map(x => <option key={x}>{x}</option>)}</select>
                  <input placeholder="Tratamiento..." value={filtroLente.tratamiento} onChange={e => setFiltroLente({...filtroLente, tratamiento: e.target.value})} className={sel} />
                </div>
                {visibles.length === 0 ? (
                  <p className="text-center text-gray-400 py-12 text-sm">{lentes.length === 0 ? 'Aún no hay lentes. Al crear o editar un producto marca "Es un lente / luna".' : 'Ningún lente coincide con los filtros.'}</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {visibles.map(p => (
                      <button key={p.id} onClick={() => setProductoSeleccionado(p)} className="text-left bg-gray-900 border border-gray-800 hover:border-blue-500 rounded-xl p-4">
                        <p className="font-medium text-sm">{p.nombre}</p>
                        <p className="text-xs text-gray-400 mb-2">{p.linea_marca || 'Sin marca'} · {p.codigo}</p>
                        <div className="flex flex-wrap gap-1 mb-2">
                          {[p.tipo_lente, p.indice_refraccion && 'Índice ' + p.indice_refraccion, p.grosor, p.material, p.tratamiento].filter(Boolean).map((t: any, i: number) => (
                            <span key={i} className="text-[11px] bg-gray-800 text-gray-300 px-2 py-0.5 rounded-full">{t}</span>
                          ))}
                        </div>
                        <p className="text-sm"><span className="text-blue-400 font-bold">{soles(p.precio || 0)}</span> <span className="text-xs text-gray-500">· stock {p.stock || 0}</span></p>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )
          })()}

          {tab === 'categorias' && (
            <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 md:p-6">
              <div className="flex justify-between items-center mb-6">
                <h3 className="font-semibold">Categorias</h3>
                <button onClick={() => setMostrarNuevaCategoria(true)} className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm">+ Nueva categoria</button>
              </div>
              {categorias.length === 0 ? (
                <div className="text-center text-gray-400 py-8">
                  <p className="text-4xl mb-4">🏷</p>
                  <p className="text-sm mb-4">No hay categorias</p>
                  <button onClick={() => setMostrarNuevaCategoria(true)} className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm">+ Agregar categoria</button>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {categorias.map((cat) => (
                    <div key={cat.id} className="bg-gray-800 border border-gray-700 rounded-xl p-3 md:p-4 flex justify-between items-center">
                      {editandoCategoria?.id === cat.id ? (
                        <input type="text" value={editandoCategoria.nombre} onChange={(e) => setEditandoCategoria({...editandoCategoria, nombre: e.target.value})} onKeyDown={(e) => e.key === 'Enter' && actualizarCategoria(cat.id, editandoCategoria.nombre)} className="flex-1 bg-gray-700 border border-gray-600 rounded px-2 py-1 text-sm text-white focus:outline-none focus:border-blue-500 mr-2" autoFocus />
                      ) : (
                        <div>
                          <p className="font-medium text-sm">{cat.nombre}</p>
                          <p className="text-xs text-gray-400">{productos.filter(p => p.categoria === cat.nombre).length} productos</p>
                        </div>
                      )}
                      <div className="flex gap-2 flex-shrink-0">
                        {editandoCategoria?.id === cat.id ? (
                          <>
                            <button onClick={() => actualizarCategoria(cat.id, editandoCategoria.nombre)} className="text-green-400 hover:text-green-300 text-xs">✓</button>
                            <button onClick={() => setEditandoCategoria(null)} className="text-gray-400 hover:text-gray-300 text-xs">✕</button>
                          </>
                        ) : (
                          <>
                            <button onClick={() => setEditandoCategoria({id: cat.id, nombre: cat.nombre})} className="text-blue-400 hover:text-blue-300 text-xs">✏</button>
                            <button onClick={() => eliminarCategoria(cat.id)} className="text-red-400 hover:text-red-300 text-xs">🗑</button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {mostrarNuevaCategoria && (
        <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-700 rounded-xl p-6 w-full max-w-md">
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-lg font-semibold">Nueva categoria</h3>
              <button onClick={() => setMostrarNuevaCategoria(false)} className="text-gray-400 hover:text-white text-xl">X</button>
            </div>
            <div>
              <label className="text-xs text-gray-400 mb-1 block">Nombre de la categoria</label>
              <input type="text" value={nuevaCategoria} onChange={(e) => setNuevaCategoria(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && guardarCategoria()} placeholder="ej: Monturas, Lunas, Servicios..." className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500" autoFocus />
            </div>
            <div className="flex gap-3 mt-6">
              <button onClick={() => setMostrarNuevaCategoria(false)} className="flex-1 bg-gray-800 hover:bg-gray-700 text-white py-2 rounded-lg text-sm">Cancelar</button>
              <button onClick={guardarCategoria} className="flex-1 bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-lg text-sm font-medium">Guardar</button>
            </div>
          </div>
        </div>
      )}

      {mostrarNuevo && formulario}
    </div>
  )
}