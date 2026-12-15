'use client'
import { useState, useEffect } from 'react'
import Sidebar from '../../components/Sidebar'
import LectorDocumentoIA from '../../components/LectorDocumentoIA'
import { supabase, getEmpresaId } from '../../lib/supabase'
import { useSedes, nombreSede, fechaCorta, hoyISO } from '../../lib/negocio'

const FORM_VACIO = {
  ciudad: '', fecha: '', codigo_envio: '', numero_envio: '', tema: '',
  empresa_envio: '', cantidad_paquetes: '', monto: '', comentario: '', sede_id: '', cliente_texto: '',
}

const normal = (s: any) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim()

export default function Envios() {
  const [menuAbierto, setMenuAbierto] = useState(false)
  const [empresaId, setEmpresaId] = useState<string | null>(null)
  const [envios, setEnvios] = useState<any[]>([])
  const [clientes, setClientes] = useState<any[]>([])
  const [cargando, setCargando] = useState(true)
  const [mostrar, setMostrar] = useState(false)
  const [editandoId, setEditandoId] = useState<string | null>(null)
  const [guardando, setGuardando] = useState(false)
  const [mostrarFiltros, setMostrarFiltros] = useState(false)
  const [busquedaCliente, setBusquedaCliente] = useState('')
  const [clienteSeleccionado, setClienteSeleccionado] = useState<any>(null)
  const [mostrarClientes, setMostrarClientes] = useState(false)
  const [camposIA, setCamposIA] = useState<string[]>([])
  const [filtros, setFiltros] = useState({ cliente: '', ciudad: '', fecha: '', codigo: '', numero: '', tema: '', empresa_envio: '', monto: '', sede: '' })
  const [nuevo, setNuevo] = useState({ ...FORM_VACIO })
  const sedes = useSedes()

  useEffect(() => { iniciar() }, [])

  const iniciar = async () => {
    const eid = await getEmpresaId()
    setEmpresaId(eid)
    setCargando(true)
    const [env, cli] = await Promise.all([
      supabase.from('envios').select('*').eq('empresa_id', eid).order('fecha', { ascending: false }),
      supabase.from('pacientes').select('id, nombres, apellidos, ciudad, dni, ruc, nombre_optica').eq('empresa_id', eid).order('nombres'),
    ])
    if (env.error) alert('Error cargando envíos: ' + env.error.message)
    setEnvios(env.data || [])
    setClientes(cli.data || [])
    setCargando(false)
  }

  const nombreCli = (c: any) => `${c.nombres || ''} ${c.apellidos || ''}`.trim()

  const clientesFiltrados = clientes.filter(c => {
    const t = normal(busquedaCliente)
    return normal(nombreCli(c)).includes(t) || normal(c.nombre_optica).includes(t) || (c.dni || '').includes(busquedaCliente) || (c.ruc || '').includes(busquedaCliente)
  })

  const abrirNuevo = () => {
    setEditandoId(null)
    setNuevo({ ...FORM_VACIO, fecha: hoyISO(), sede_id: sedes.length === 1 ? sedes[0].id : '' })
    setClienteSeleccionado(null); setBusquedaCliente(''); setCamposIA([])
    setMostrar(true)
  }

  const abrirEditar = (e: any) => {
    setEditandoId(e.id)
    setNuevo({
      ciudad: e.ciudad || '', fecha: e.fecha || '', codigo_envio: e.codigo_envio || '', numero_envio: e.numero_envio || '',
      tema: e.tema || '', empresa_envio: e.empresa_envio || '', cantidad_paquetes: String(e.cantidad_paquetes ?? ''),
      monto: String(e.monto ?? ''), comentario: e.comentario || '', sede_id: e.sede_id || '',
      cliente_texto: e.paciente_id ? '' : (e.cliente_nombre || ''),
    })
    setClienteSeleccionado(e.paciente_id ? (clientes.find(c => c.id === e.paciente_id) || null) : null)
    setBusquedaCliente(''); setCamposIA([])
    setMostrar(true)
  }

  // La IA devolvió datos: se rellenan los campos y se intenta reconocer al cliente registrado
  const aplicarIA = (d: any) => {
    const llenos: string[] = []
    const val = (k: string, v: any) => { if (v !== null && v !== undefined && v !== '') { llenos.push(k); return String(v) } return (nuevo as any)[k] }
    const doc = String(d.ruc_dni || '').replace(/\D/g, '')
    const encontrado = clientes.find(c => doc && (c.ruc === doc || c.dni === doc))
      || clientes.find(c => d.cliente_nombre && (normal(nombreCli(c)) === normal(d.cliente_nombre) || normal(c.nombre_optica) === normal(d.cliente_nombre)))
    if (encontrado) { setClienteSeleccionado(encontrado); llenos.push('cliente') }
    else if (d.cliente_nombre) { setClienteSeleccionado(null); llenos.push('cliente') }
    setNuevo(prev => ({
      ...prev,
      cliente_texto: encontrado ? '' : (d.cliente_nombre || prev.cliente_texto),
      ciudad: val('ciudad', d.ciudad || encontrado?.ciudad),
      fecha: val('fecha', d.fecha),
      codigo_envio: val('codigo_envio', d.codigo_envio),
      numero_envio: val('numero_envio', d.numero_envio),
      tema: val('tema', d.tema),
      empresa_envio: val('empresa_envio', d.empresa_envio),
      cantidad_paquetes: val('cantidad_paquetes', d.cantidad_paquetes),
      monto: val('monto', d.monto),
      comentario: val('comentario', d.comentario),
    }))
    setCamposIA(llenos)
  }

  const guardar = async () => {
    if (!nuevo.fecha) { alert('La fecha es obligatoria'); return }
    if (!empresaId) { alert('No se encontró la empresa'); return }
    setGuardando(true)
    const payload = {
      empresa_id: empresaId,
      paciente_id: clienteSeleccionado ? clienteSeleccionado.id : null,
      cliente_nombre: clienteSeleccionado ? nombreCli(clienteSeleccionado) : nuevo.cliente_texto.trim(),
      ciudad: nuevo.ciudad || (clienteSeleccionado?.ciudad || ''),
      fecha: nuevo.fecha,
      codigo_envio: nuevo.codigo_envio,
      numero_envio: nuevo.numero_envio,
      tema: nuevo.tema,
      empresa_envio: nuevo.empresa_envio,
      cantidad_paquetes: parseInt(nuevo.cantidad_paquetes) || 1,
      monto: parseFloat(nuevo.monto) || 0,
      comentario: nuevo.comentario,
      sede_id: nuevo.sede_id || null,
    }
    const { data, error } = editandoId
      ? await supabase.from('envios').update(payload).eq('id', editandoId).select().single()
      : await supabase.from('envios').insert([payload]).select().single()
    setGuardando(false)
    if (error) { alert('No se guardó: ' + error.message); return }
    setEnvios(prev => editandoId ? prev.map(e => e.id === editandoId ? data : e) : [data, ...prev])
    setMostrar(false)
  }

  const eliminar = async (id: string) => {
    if (!confirm('¿Eliminar este envío?')) return
    const { error } = await supabase.from('envios').delete().eq('id', id)
    if (error) { alert('No se pudo eliminar: ' + error.message); return }
    setEnvios(envios.filter(e => e.id !== id))
  }

  const filtrados = envios.filter(e =>
    (filtros.cliente === '' || normal(e.cliente_nombre).includes(normal(filtros.cliente))) &&
    (filtros.ciudad === '' || normal(e.ciudad).includes(normal(filtros.ciudad))) &&
    (filtros.fecha === '' || (e.fecha || '').includes(filtros.fecha)) &&
    (filtros.codigo === '' || normal(e.codigo_envio).includes(normal(filtros.codigo))) &&
    (filtros.numero === '' || normal(e.numero_envio).includes(normal(filtros.numero))) &&
    (filtros.tema === '' || normal(e.tema).includes(normal(filtros.tema))) &&
    (filtros.empresa_envio === '' || normal(e.empresa_envio).includes(normal(filtros.empresa_envio))) &&
    (filtros.monto === '' || String(e.monto || '').includes(filtros.monto)) &&
    (filtros.sede === '' || e.sede_id === filtros.sede)
  )

  const totalMonto = filtrados.reduce((s, e) => s + (Number(e.monto) || 0), 0)
  const totalPaquetes = filtrados.reduce((s, e) => s + (Number(e.cantidad_paquetes) || 0), 0)

  const thClass = 'text-left px-3 py-3 text-xs text-gray-400 uppercase whitespace-nowrap border-b border-gray-700'
  const tdClass = 'px-3 py-3 text-sm text-gray-200 whitespace-nowrap'
  const inputBase = 'w-full bg-gray-800 border rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500 '
  const ic = (campo: string) => inputBase + (camposIA.includes(campo) ? 'border-indigo-500 ring-1 ring-indigo-500/40' : 'border-gray-700')
  const filterClass = 'bg-gray-800 border border-gray-700 rounded-lg px-2 py-2 text-xs text-white focus:outline-none focus:border-blue-500 w-full'

  return (
    <div className="flex h-screen bg-gray-950 text-white">
      <Sidebar menuAbierto={menuAbierto} setMenuAbierto={setMenuAbierto} />
      <div className="flex-1 overflow-auto">
        <div className="border-b border-gray-800 px-4 md:px-8 py-4 flex justify-between items-center">
          <div className="flex items-center gap-3">
            <button onClick={() => setMenuAbierto(!menuAbierto)} className="md:hidden text-gray-400 hover:text-white text-xl">☰</button>
            <div>
              <h2 className="text-lg font-semibold">Envíos</h2>
              <p className="text-sm text-gray-400">{filtrados.length} registros — {totalPaquetes} paquetes — S/ {totalMonto.toFixed(2)}</p>
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={() => setMostrarFiltros(!mostrarFiltros)} className={'px-3 py-2 rounded-lg text-sm ' + (mostrarFiltros ? 'bg-blue-600 text-white' : 'bg-gray-700 hover:bg-gray-600 text-white')}>🔍 Filtrar</button>
            <button onClick={abrirNuevo} className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm">+ Agregar envío</button>
          </div>
        </div>

        {mostrarFiltros && (
          <div className="border-b border-gray-800 px-4 py-3 bg-gray-900 grid grid-cols-2 md:grid-cols-5 gap-2">
            <input placeholder="Cliente..." value={filtros.cliente} onChange={e => setFiltros({ ...filtros, cliente: e.target.value })} className={filterClass} />
            <input placeholder="Ciudad..." value={filtros.ciudad} onChange={e => setFiltros({ ...filtros, ciudad: e.target.value })} className={filterClass} />
            <input placeholder="Fecha (AAAA-MM)..." value={filtros.fecha} onChange={e => setFiltros({ ...filtros, fecha: e.target.value })} className={filterClass} />
            <input placeholder="Código envío..." value={filtros.codigo} onChange={e => setFiltros({ ...filtros, codigo: e.target.value })} className={filterClass} />
            <input placeholder="Número envío..." value={filtros.numero} onChange={e => setFiltros({ ...filtros, numero: e.target.value })} className={filterClass} />
            <input placeholder="Tema..." value={filtros.tema} onChange={e => setFiltros({ ...filtros, tema: e.target.value })} className={filterClass} />
            <input placeholder="Empresa envío..." value={filtros.empresa_envio} onChange={e => setFiltros({ ...filtros, empresa_envio: e.target.value })} className={filterClass} />
            <input placeholder="Monto..." value={filtros.monto} onChange={e => setFiltros({ ...filtros, monto: e.target.value })} className={filterClass} />
            <select value={filtros.sede} onChange={e => setFiltros({ ...filtros, sede: e.target.value })} className={filterClass}>
              <option value="">Todas las sucursales</option>
              {sedes.map(s => <option key={s.id} value={s.id}>{s.nombre}</option>)}
            </select>
            <button onClick={() => setFiltros({ cliente: '', ciudad: '', fecha: '', codigo: '', numero: '', tema: '', empresa_envio: '', monto: '', sede: '' })} className="bg-gray-700 hover:bg-gray-600 rounded-lg text-xs">Limpiar</button>
          </div>
        )}

        <div className="p-4 md:p-6">
          <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead className="bg-gray-800">
                  <tr>
                    {['Cliente','Ciudad','Fecha','Sucursal','Código envío','N° envío','Tema','Empresa envío','Paquetes','Monto','Comentario',''].map(h => <th key={h} className={thClass}>{h}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {cargando ? (
                    <tr><td colSpan={12} className="text-center text-gray-400 py-12">Cargando...</td></tr>
                  ) : filtrados.length === 0 ? (
                    <tr><td colSpan={12} className="text-center text-gray-400 py-12">No hay envíos registrados</td></tr>
                  ) : filtrados.map(e => (
                    <tr key={e.id} className="border-t border-gray-800 hover:bg-gray-800">
                      <td className={tdClass + ' font-medium'}>
                        {e.paciente_id ? <a href={'/pacientes/' + e.paciente_id} className="hover:text-blue-300">{e.cliente_nombre || '-'}</a> : (e.cliente_nombre || '-')}
                      </td>
                      <td className={tdClass}>{e.ciudad || '-'}</td>
                      <td className={tdClass}>{fechaCorta(e.fecha)}</td>
                      <td className={tdClass}>{nombreSede(sedes, e.sede_id)}</td>
                      <td className={tdClass}>{e.codigo_envio || '-'}</td>
                      <td className={tdClass}>{e.numero_envio || '-'}</td>
                      <td className={tdClass}>{e.tema || '-'}</td>
                      <td className={tdClass}>{e.empresa_envio || '-'}</td>
                      <td className={tdClass + ' text-blue-400 font-bold text-center'}>{e.cantidad_paquetes}</td>
                      <td className={tdClass + ' text-green-400 font-bold'}>S/ {Number(e.monto || 0).toFixed(2)}</td>
                      <td className={tdClass + ' max-w-56 truncate'} title={e.comentario || ''}>{e.comentario || '-'}</td>
                      <td className={tdClass}>
                        <button onClick={() => abrirEditar(e)} title="Editar" className="text-blue-400 hover:text-blue-300 mr-3">✏️</button>
                        <button onClick={() => eliminar(e.id)} title="Eliminar" className="text-red-400 hover:text-red-300">🗑</button>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr className="bg-gray-800 border-t border-gray-700">
                    <td colSpan={8} className="px-3 py-3 text-xs text-gray-400 font-bold uppercase">Totales</td>
                    <td className="px-3 py-3 text-sm font-bold text-blue-400 text-center">{totalPaquetes}</td>
                    <td className="px-3 py-3 text-sm font-bold text-green-400">S/ {totalMonto.toFixed(2)}</td>
                    <td colSpan={2}></td>
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>
        </div>
      </div>

      {mostrar && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-700 rounded-xl p-6 w-full max-w-xl max-h-[95vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-semibold">{editandoId ? 'Editar envío' : 'Agregar envío'}</h3>
              <button onClick={() => setMostrar(false)} className="text-gray-400 hover:text-white text-xl">✕</button>
            </div>

            <div className="mb-4">
              <LectorDocumentoIA tipo="envio" onDatos={aplicarIA} titulo="Rellenar con IA desde el comprobante de envío" />
            </div>

            <div className="space-y-4">
              <div>
                <label className="text-xs text-gray-400 mb-1 block">Cliente</label>
                {clienteSeleccionado ? (
                  <div className={'bg-blue-900/50 border rounded-lg px-3 py-2 flex justify-between items-center ' + (camposIA.includes('cliente') ? 'border-indigo-500' : 'border-blue-800')}>
                    <p className="text-sm text-blue-200">✓ {nombreCli(clienteSeleccionado)} <span className="text-xs text-blue-300/70">(cliente registrado)</span></p>
                    <button onClick={() => setClienteSeleccionado(null)} className="text-blue-300 text-xs">Cambiar</button>
                  </div>
                ) : (
                  <div className="relative">
                    <input type="text" placeholder="Buscar cliente registrado o escribir el nombre..."
                      value={busquedaCliente || nuevo.cliente_texto}
                      onChange={e => { setBusquedaCliente(e.target.value); setNuevo({ ...nuevo, cliente_texto: e.target.value }); setMostrarClientes(true) }}
                      onFocus={() => setMostrarClientes(true)}
                      className={ic('cliente')} />
                    {mostrarClientes && busquedaCliente && (
                      <div className="absolute top-full left-0 right-0 bg-gray-800 border border-gray-700 rounded-lg mt-1 z-10 max-h-48 overflow-auto">
                        {clientesFiltrados.slice(0, 8).map(c => (
                          <button key={c.id} onClick={() => { setClienteSeleccionado(c); setBusquedaCliente(''); setMostrarClientes(false); setNuevo({ ...nuevo, cliente_texto: '', ciudad: nuevo.ciudad || c.ciudad || '' }) }} className="w-full text-left px-3 py-2 hover:bg-gray-700 text-sm">
                            {nombreCli(c)} <span className="text-xs text-gray-400">{c.nombre_optica || ''} · {c.ciudad || ''}</span>
                          </button>
                        ))}
                        <button onClick={() => setMostrarClientes(false)} className="w-full text-left px-3 py-2 hover:bg-gray-700 text-xs text-blue-400 border-t border-gray-700">Usar “{busquedaCliente}” sin registrar</button>
                      </div>
                    )}
                    {nuevo.cliente_texto && !busquedaCliente && <p className="text-[11px] text-orange-300 mt-1">No está en Clientes: se guardará solo el nombre. Búscalo para enlazarlo a su ficha.</p>}
                  </div>
                )}
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div><label className="text-xs text-gray-400 mb-1 block">Ciudad</label><input type="text" value={nuevo.ciudad} onChange={e => setNuevo({ ...nuevo, ciudad: e.target.value })} className={ic('ciudad')} /></div>
                <div><label className="text-xs text-gray-400 mb-1 block">Fecha *</label><input type="date" value={nuevo.fecha} onChange={e => setNuevo({ ...nuevo, fecha: e.target.value })} className={ic('fecha')} /></div>
              </div>
              <div>
                <label className="text-xs text-gray-400 mb-1 block">Sucursal que envía</label>
                <select value={nuevo.sede_id} onChange={e => setNuevo({ ...nuevo, sede_id: e.target.value })} className={ic('sede_id')}>
                  <option value="">Sin sucursal</option>
                  {sedes.map(s => <option key={s.id} value={s.id}>{s.nombre}</option>)}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div><label className="text-xs text-gray-400 mb-1 block">Código de envío</label><input type="text" value={nuevo.codigo_envio} onChange={e => setNuevo({ ...nuevo, codigo_envio: e.target.value })} className={ic('codigo_envio')} /></div>
                <div><label className="text-xs text-gray-400 mb-1 block">Número de envío</label><input type="text" value={nuevo.numero_envio} onChange={e => setNuevo({ ...nuevo, numero_envio: e.target.value })} className={ic('numero_envio')} /></div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div><label className="text-xs text-gray-400 mb-1 block">Tema</label><input type="text" value={nuevo.tema} onChange={e => setNuevo({ ...nuevo, tema: e.target.value })} className={ic('tema')} /></div>
                <div><label className="text-xs text-gray-400 mb-1 block">Empresa de envío</label><input type="text" list="empresas-envio" value={nuevo.empresa_envio} onChange={e => setNuevo({ ...nuevo, empresa_envio: e.target.value })} className={ic('empresa_envio')} /></div>
                <datalist id="empresas-envio">
                  {['Shalom', 'Olva Courier', 'Marvisur', 'Cruz del Sur Cargo', 'Flores', 'Serpost', 'Movil Bus', 'Civa'].map(x => <option key={x} value={x} />)}
                </datalist>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div><label className="text-xs text-gray-400 mb-1 block">Cantidad de paquetes</label><input type="number" min={1} value={nuevo.cantidad_paquetes} onChange={e => setNuevo({ ...nuevo, cantidad_paquetes: e.target.value })} className={ic('cantidad_paquetes')} /></div>
                <div><label className="text-xs text-gray-400 mb-1 block">Monto S/</label><input type="number" step="0.01" value={nuevo.monto} onChange={e => setNuevo({ ...nuevo, monto: e.target.value })} className={ic('monto')} /></div>
              </div>
              <div>
                <label className="text-xs text-gray-400 mb-1 block">Comentario</label>
                <textarea value={nuevo.comentario} onChange={e => setNuevo({ ...nuevo, comentario: e.target.value })} className={ic('comentario') + ' h-16'} />
              </div>
              {camposIA.length > 0 && <p className="text-[11px] text-indigo-300">Los campos con borde morado los llenó la IA: verifícalos antes de guardar.</p>}
            </div>
            <div className="flex gap-3 mt-6">
              <button onClick={() => setMostrar(false)} className="flex-1 bg-gray-800 hover:bg-gray-700 text-white py-2 rounded-lg text-sm">Cancelar</button>
              <button onClick={guardar} disabled={guardando} className="flex-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white py-2 rounded-lg text-sm font-medium">{guardando ? 'Guardando...' : editandoId ? 'Guardar cambios' : 'Guardar envío'}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
