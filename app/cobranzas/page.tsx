'use client'
// COBRANZAS: todas las cuotas por cobrar en orden de fecha.
// Es la MISMA tabla (cuotas_pago) que Finanzas > Cuotas por cobrar, Control de ventas,
// Contabilidad y la ficha del cliente: lo que se cambie aquí se ve en todos lados.
import { useEffect, useMemo, useState, useCallback } from 'react'
import Sidebar from '../../components/Sidebar'
import Celebracion from '../../components/Celebracion'
import { supabase, getEmpresaId } from '../../lib/supabase'
import { useSedes, nombreSede, mapaNumeroCompra, estadoSugerido, ESTADO_CUOTA, soles, fechaCorta, hoyISO, r2, METODOS_PAGO } from '../../lib/negocio'

const FORM_VACIO = {
  id: '', paciente_id: '', cliente_nombre: '', ciudad: '', numero_cuota: 1, total_cuotas: 1, monto: 0,
  color_estado: 'naranja', monto_pagado: 0, fecha_vencimiento: '', fecha_pagado: '', sede_id: '',
  guia_factura: '', comentario: '', venta_especializada_id: '',
}

const sumarDias = (iso: string, d: number) => { const x = new Date(iso + 'T12:00:00'); x.setDate(x.getDate() + d); return x.toISOString().split('T')[0] }
const normal = (s: any) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

export default function Cobranzas() {
  const [menuAbierto, setMenuAbierto] = useState(false)
  const [empresaId, setEmpresaId] = useState<string | null>(null)
  const [cargando, setCargando] = useState(true)
  const [cuotas, setCuotas] = useState<any[]>([])
  const [ventas, setVentas] = useState<any[]>([])
  const [clientes, setClientes] = useState<any[]>([])
  const sedes = useSedes()
  const [vista, setVista] = useState<'proximas' | 'todas' | 'pagadas'>('proximas')
  const [filtros, setFiltros] = useState({ texto: '', ciudad: '', sede: '', estado: '', desde: '', hasta: '', venta: '' })
  const [mostrarFiltros, setMostrarFiltros] = useState(false)
  const [form, setForm] = useState<any>(null)
  const [busquedaCli, setBusquedaCli] = useState('')
  const [cobrando, setCobrando] = useState<any>(null)
  const [celebrar, setCelebrar] = useState<{ m: string, d?: string } | null>(null)
  const finCelebrar = useCallback(() => setCelebrar(null), [])

  useEffect(() => {
    const venta = new URLSearchParams(window.location.search).get('venta') || ''
    if (venta) { setFiltros(f => ({ ...f, venta })); setVista('todas') }
    iniciar()
  }, [])

  const iniciar = async () => {
    const eid = await getEmpresaId()
    setEmpresaId(eid)
    if (!eid) { setCargando(false); return }
    const [cu, ve, cl] = await Promise.all([
      supabase.from('cuotas_pago').select('*').eq('empresa_id', eid).order('fecha_vencimiento', { ascending: true, nullsFirst: false }),
      supabase.from('ventas_especializadas').select('id, paciente_id, cliente, ciudad, fecha_venta, created_at, guia_factura, sede_id, monto').eq('empresa_id', eid),
      supabase.from('pacientes').select('id, nombres, apellidos, ciudad, dni, ruc, nombre_optica').eq('empresa_id', eid).order('nombres'),
    ])
    if (cu.error) alert('Error cargando cuotas: ' + cu.error.message)
    setCuotas(cu.data || [])
    setVentas(ve.data || [])
    setClientes(cl.data || [])
    setCargando(false)
  }

  const numCompra = useMemo(() => mapaNumeroCompra(ventas), [ventas])
  const ventaPorId = useMemo(() => Object.fromEntries(ventas.map(v => [v.id, v])), [ventas])
  const hoy = hoyISO()

  // Estado mostrado: el elegido a mano, o el sugerido (pagada / pendiente / atrasada)
  // (una cuota con saldo pendiente no puede verse "pagada": se muestra pendiente o atrasada)
  const estadoDe = (c: any) => pagada(c) ? 'verde' : (c.color_estado && c.color_estado !== 'verde' ? c.color_estado : estadoSugerido(c))
  const saldo = (c: any) => r2((Number(c.monto) || 0) - (Number(c.monto_pagado) || 0))
  const pagada = (c: any) => saldo(c) <= 0.009 && (Number(c.monto) || 0) > 0

  const filtradas = cuotas.filter(c => {
    if (vista === 'proximas' && pagada(c)) return false
    if (vista === 'pagadas' && !pagada(c)) return false
    const t = normal(filtros.texto)
    const v = c.venta_especializada_id ? ventaPorId[c.venta_especializada_id] : null
    return (!t || normal(c.cliente_nombre).includes(t) || normal(c.guia_factura || v?.guia_factura).includes(t) || normal(c.comentario).includes(t)) &&
      (!filtros.ciudad || normal(c.ciudad).includes(normal(filtros.ciudad))) &&
      (!filtros.sede || c.sede_id === filtros.sede) &&
      (!filtros.estado || estadoDe(c) === filtros.estado) &&
      (!filtros.desde || (c.fecha_vencimiento || '') >= filtros.desde) &&
      (!filtros.hasta || (c.fecha_vencimiento || '') <= filtros.hasta) &&
      (!filtros.venta || c.venta_especializada_id === filtros.venta)
  }).sort((a, b) => vista === 'pagadas'
    ? String(b.fecha_pagado || '').localeCompare(String(a.fecha_pagado || ''))
    : String(a.fecha_vencimiento || '9999').localeCompare(String(b.fecha_vencimiento || '9999')))

  // Agrupación por cercanía de la fecha de pago
  const grupoDe = (c: any) => {
    if (pagada(c)) return 'Pagadas'
    const f = c.fecha_vencimiento
    if (!f) return 'Sin fecha'
    if (f < hoy) return 'Atrasadas'
    if (f === hoy) return 'Hoy'
    if (f <= sumarDias(hoy, 7)) return 'Próximos 7 días'
    if (f.slice(0, 7) === hoy.slice(0, 7)) return 'Este mes'
    return 'Más adelante'
  }
  const ORDEN_GRUPOS = ['Atrasadas', 'Hoy', 'Próximos 7 días', 'Este mes', 'Más adelante', 'Sin fecha', 'Pagadas']
  const COLOR_GRUPO: Record<string, string> = { 'Atrasadas': 'text-red-400', 'Hoy': 'text-yellow-300', 'Próximos 7 días': 'text-orange-300', 'Este mes': 'text-blue-300', 'Más adelante': 'text-gray-300', 'Sin fecha': 'text-gray-500', 'Pagadas': 'text-green-400' }
  const grupos = ORDEN_GRUPOS.map(g => ({ g, filas: filtradas.filter(c => grupoDe(c) === g) })).filter(x => x.filas.length)

  // Tarjetas resumen (sobre todas las cuotas)
  const pendientes = cuotas.filter(c => !pagada(c))
  const totalPorCobrar = pendientes.reduce((s, c) => s + saldo(c), 0)
  const atrasado = pendientes.filter(c => c.fecha_vencimiento && c.fecha_vencimiento < hoy).reduce((s, c) => s + saldo(c), 0)
  const semana = pendientes.filter(c => c.fecha_vencimiento && c.fecha_vencimiento >= hoy && c.fecha_vencimiento <= sumarDias(hoy, 7)).reduce((s, c) => s + saldo(c), 0)
  const cobradoMes = cuotas.filter(c => (c.fecha_pagado || '').slice(0, 7) === hoy.slice(0, 7)).reduce((s, c) => s + (Number(c.monto_pagado) || 0), 0)

  // ---------- Guardar (agregar / editar) ----------
  const abrirNuevo = () => { setForm({ ...FORM_VACIO, sede_id: sedes.length === 1 ? sedes[0].id : '', fecha_vencimiento: hoy }); setBusquedaCli('') }
  const abrirEditar = (c: any) => {
    setForm({ ...FORM_VACIO, ...Object.fromEntries(Object.entries(c).map(([k, v]) => [k, v ?? ''])), color_estado: estadoDe(c) })
    setBusquedaCli('')
  }

  const ventasDelCliente = form?.paciente_id ? ventas.filter(v => v.paciente_id === form.paciente_id).sort((a, b) => String(b.fecha_venta).localeCompare(String(a.fecha_venta))) : []

  const guardar = async () => {
    const f = { ...form }
    if (!f.cliente_nombre.trim()) { alert('Elige o escribe el cliente'); return }
    if (!(Number(f.monto) > 0)) { alert('Ingresa el monto de la cuota'); return }
    // Estado "Pagada" = se pagó completa
    if (f.color_estado === 'verde' && Number(f.monto_pagado) < Number(f.monto)) {
      if (!confirm('Marcaste la cuota como pagada. ¿Registrar el monto pagado completo (' + soles(f.monto) + ')?')) return
      f.monto_pagado = f.monto
      f.fecha_pagado = f.fecha_pagado || hoy
    }
    const payload: any = {
      empresa_id: empresaId,
      paciente_id: f.paciente_id || null,
      cliente_nombre: f.cliente_nombre.trim(),
      ciudad: f.ciudad || null,
      numero_cuota: Number(f.numero_cuota) || 1,
      total_cuotas: Number(f.total_cuotas) || Number(f.numero_cuota) || 1,
      monto: Number(f.monto) || 0,
      monto_pagado: Number(f.monto_pagado) || 0,
      color_estado: f.color_estado,
      estado: f.color_estado === 'verde' ? 'pagado' : 'pendiente',
      fecha_vencimiento: f.fecha_vencimiento || null,
      fecha_pagado: f.fecha_pagado || null,
      sede_id: f.sede_id || null,
      guia_factura: f.guia_factura || null,
      comentario: f.comentario || null,
      venta_especializada_id: f.venta_especializada_id || null,
    }
    const { data, error } = f.id
      ? await supabase.from('cuotas_pago').update(payload).eq('id', f.id).select().single()
      : await supabase.from('cuotas_pago').insert([payload]).select().single()
    if (error) { alert('No se guardó: ' + error.message); return }
    setCuotas(prev => f.id ? prev.map(c => c.id === f.id ? data : c) : [...prev, data])
    setForm(null)
  }

  const eliminar = async (c: any) => {
    if (!confirm(`¿Eliminar la cuota ${c.numero_cuota}${c.total_cuotas ? '/' + c.total_cuotas : ''} de ${c.cliente_nombre}?`)) return
    const { error } = await supabase.from('cuotas_pago').delete().eq('id', c.id)
    if (error) { alert('No se pudo eliminar: ' + error.message); return }
    setCuotas(prev => prev.filter(x => x.id !== c.id))
  }

  const cambiarEstado = async (c: any, color: string) => {
    // Marcar en verde = cuota pagada completa
    if (color === 'verde' && !pagada(c)) { abrirCobro(c); return }
    setCuotas(prev => prev.map(x => x.id === c.id ? { ...x, color_estado: color } : x))
    const { error } = await supabase.from('cuotas_pago').update({ color_estado: color, estado: color === 'verde' ? 'pagado' : 'pendiente' }).eq('id', c.id)
    if (error) alert('No se guardó el estado: ' + error.message)
  }

  // ---------- Registrar pago (cobro) ----------
  const abrirCobro = (c: any) => setCobrando({ cuota: c, monto: saldo(c), fecha: hoy, metodo: 'transferencia', enCaja: true })

  const registrarCobro = async () => {
    const { cuota: c, monto, fecha, metodo, enCaja } = cobrando
    const m = Number(monto) || 0
    if (m <= 0) { alert('Ingresa el monto cobrado'); return }
    const nuevoPagado = r2((Number(c.monto_pagado) || 0) + m)
    const completa = nuevoPagado >= (Number(c.monto) || 0) - 0.009
    const cambios = {
      monto_pagado: nuevoPagado, fecha_pagado: fecha, metodo_pago: metodo,
      color_estado: completa ? 'verde' : (c.fecha_vencimiento && c.fecha_vencimiento < hoy ? 'rojo' : 'naranja'),
      estado: completa ? 'pagado' : 'parcial',
    }
    const { data, error } = await supabase.from('cuotas_pago').update(cambios).eq('id', c.id).select().single()
    if (error) { alert('No se registró el pago: ' + error.message); return }
    if (enCaja) {
      const { error: e2 } = await supabase.from('caja').insert([{
        empresa_id: empresaId, sede_id: c.sede_id || null, paciente_id: c.paciente_id || null, cuota_id: c.id,
        tipo: 'ingreso', monto: m, metodo_pago: metodo, cliente_nombre: c.cliente_nombre,
        concepto: `Cobro cuota ${c.numero_cuota}${c.total_cuotas ? '/' + c.total_cuotas : ''}${c.guia_factura ? ' - ' + c.guia_factura : ''}`,
        fecha: new Date(fecha + 'T12:00:00').toISOString(),
      }])
      if (e2) alert('El pago se registró en la cuota, pero no en Caja: ' + e2.message)
    }
    setCuotas(prev => prev.map(x => x.id === c.id ? data : x))
    setCobrando(null)
    if (completa) setCelebrar({ m: '¡Cuota cobrada!', d: `${c.cliente_nombre} · ${soles(c.monto)}` })
  }

  const descargarCSV = () => {
    const esc = (v: any) => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s }
    const head = ['Cliente', 'Ciudad', 'Cuota', 'N° compra', 'Monto', 'Estado', 'Monto pagado', 'Fecha de pago', 'Fecha pagado', 'Sucursal', 'Factura/Guía', 'Comentario']
    const rows = filtradas.map(c => [c.cliente_nombre, c.ciudad, `${c.numero_cuota}/${c.total_cuotas || c.numero_cuota}`, numCompra[c.venta_especializada_id] || '', c.monto, ESTADO_CUOTA[estadoDe(c)]?.label, c.monto_pagado || 0, c.fecha_vencimiento || '', c.fecha_pagado || '', nombreSede(sedes, c.sede_id, c.sucursal), c.guia_factura || '', c.comentario || ''])
    const csv = '﻿' + [head, ...rows].map(r => r.map(esc).join(';')).join('\n')
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' })); a.download = 'cobranzas.csv'; a.click()
  }

  const ic = 'w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500'
  const th = 'text-left px-3 py-2.5 text-[11px] text-gray-400 uppercase whitespace-nowrap'
  const td = 'px-3 py-2.5 text-sm whitespace-nowrap'

  return (
    <div className="flex h-screen bg-gray-950 text-white">
      <Sidebar menuAbierto={menuAbierto} setMenuAbierto={setMenuAbierto} />
      <div className="flex-1 overflow-auto">
        <div className="border-b border-gray-800 px-4 md:px-8 py-4 flex justify-between items-center gap-2">
          <div className="flex items-center gap-3">
            <button onClick={() => setMenuAbierto(!menuAbierto)} className="md:hidden text-gray-400 hover:text-white text-xl">☰</button>
            <div>
              <h2 className="text-lg font-semibold">Cobranzas</h2>
              <p className="text-xs md:text-sm text-gray-400">Cuotas por cobrar en orden de fecha · conectado con ventas, finanzas, contabilidad y clientes</p>
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={() => setMostrarFiltros(!mostrarFiltros)} className={'px-3 py-2 rounded-lg text-sm ' + (mostrarFiltros ? 'bg-blue-600' : 'bg-gray-700 hover:bg-gray-600')}>🔍 Filtrar</button>
            <button onClick={descargarCSV} className="bg-gray-700 hover:bg-gray-600 px-3 py-2 rounded-lg text-sm hidden md:block">⬇ CSV</button>
            <button onClick={abrirNuevo} className="bg-blue-600 hover:bg-blue-700 px-4 py-2 rounded-lg text-sm">+ Cuota</button>
          </div>
        </div>

        <div className="p-4 md:p-6 space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <Tarjeta titulo="Por cobrar" valor={soles(totalPorCobrar)} sub={`${pendientes.length} cuotas pendientes`} color="text-yellow-300" />
            <Tarjeta titulo="Atrasado" valor={soles(atrasado)} sub="vencido sin pagar" color="text-red-400" onClick={() => { setVista('proximas'); setFiltros(f => ({ ...f, estado: '' })) }} />
            <Tarjeta titulo="Próximos 7 días" valor={soles(semana)} sub="por vencer" color="text-orange-300" />
            <Tarjeta titulo="Cobrado este mes" valor={soles(cobradoMes)} sub="pagos registrados" color="text-green-400" />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {([['proximas', '⏳ Próximas a cobrar'], ['todas', '📋 Todas'], ['pagadas', '✅ Pagadas']] as const).map(([k, l]) => (
              <button key={k} onClick={() => setVista(k)} className={'px-3 py-1.5 rounded-lg text-xs ' + (vista === k ? 'bg-blue-600' : 'bg-gray-900 text-gray-400 hover:bg-gray-800')}>{l}</button>
            ))}
            <input placeholder="Buscar cliente, factura/guía o comentario..." value={filtros.texto} onChange={e => setFiltros({ ...filtros, texto: e.target.value })} className="flex-1 min-w-56 bg-gray-900 border border-gray-800 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:border-blue-500" />
            {filtros.venta && <button onClick={() => setFiltros({ ...filtros, venta: '' })} className="text-xs bg-indigo-900 text-indigo-200 px-2 py-1 rounded-full">Solo una venta ✕</button>}
          </div>

          {mostrarFiltros && (
            <div className="bg-gray-900 border border-gray-800 rounded-xl p-3 grid grid-cols-2 md:grid-cols-6 gap-2">
              <input placeholder="Ciudad..." value={filtros.ciudad} onChange={e => setFiltros({ ...filtros, ciudad: e.target.value })} className={ic} />
              <select value={filtros.sede} onChange={e => setFiltros({ ...filtros, sede: e.target.value })} className={ic}>
                <option value="">Todas las sucursales</option>
                {sedes.map(s => <option key={s.id} value={s.id}>{s.nombre}</option>)}
              </select>
              <select value={filtros.estado} onChange={e => setFiltros({ ...filtros, estado: e.target.value })} className={ic}>
                <option value="">Todos los estados</option>
                <option value="verde">🟢 Pagada</option><option value="naranja">🟠 Pendiente</option><option value="rojo">🔴 Atrasada</option>
              </select>
              <div><input type="date" value={filtros.desde} onChange={e => setFiltros({ ...filtros, desde: e.target.value })} className={ic} title="Desde" /></div>
              <div><input type="date" value={filtros.hasta} onChange={e => setFiltros({ ...filtros, hasta: e.target.value })} className={ic} title="Hasta" /></div>
              <button onClick={() => setFiltros({ texto: '', ciudad: '', sede: '', estado: '', desde: '', hasta: '', venta: '' })} className="bg-gray-700 hover:bg-gray-600 rounded-lg text-xs">Limpiar</button>
            </div>
          )}

          {cargando ? <p className="text-center text-gray-400 py-12">Cargando...</p> : grupos.length === 0 ? (
            <div className="text-center text-gray-400 py-16 bg-gray-900 border border-gray-800 rounded-xl">
              <p className="text-4xl mb-3">🎯</p>
              <p className="text-sm">{vista === 'proximas' ? '¡Nada pendiente por cobrar con estos filtros!' : 'No hay cuotas con estos filtros.'}</p>
            </div>
          ) : grupos.map(({ g, filas }) => (
            <div key={g} className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 border-b border-gray-800 flex justify-between items-center">
                <h3 className={'text-sm font-semibold ' + COLOR_GRUPO[g]}>{g} <span className="text-gray-500 font-normal">· {filas.length}</span></h3>
                <span className="text-xs text-gray-400">{g === 'Pagadas' ? 'Cobrado ' + soles(filas.reduce((s, c) => s + (Number(c.monto_pagado) || 0), 0)) : 'Saldo ' + soles(filas.reduce((s, c) => s + saldo(c), 0))}</span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full min-w-max">
                  <thead className="bg-gray-800/60">
                    <tr>
                      {['Cliente', 'Ciudad', 'Cuota', 'N° compra', 'Monto', 'Estado', 'Monto pagado', 'Fecha de pago', 'Fecha pagado', 'Sucursal', 'Factura / guía', 'Comentario', ''].map(h => <th key={h} className={th}>{h}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {filas.map(c => {
                      const est = estadoDe(c)
                      const v = c.venta_especializada_id ? ventaPorId[c.venta_especializada_id] : null
                      const pct = Math.min(100, ((Number(c.monto_pagado) || 0) / Math.max(Number(c.monto) || 0, 0.01)) * 100)
                      return (
                        <tr key={c.id} className={'border-t border-gray-800 hover:bg-gray-800/60 ' + (pagada(c) ? 'bg-green-950/20' : '')}>
                          <td className={td + ' font-medium'}>
                            <span className={'inline-block w-2 h-2 rounded-full mr-2 ' + ESTADO_CUOTA[est].punto} />
                            {c.paciente_id ? <a href={'/pacientes/' + c.paciente_id} className="hover:text-blue-300">{c.cliente_nombre}</a> : c.cliente_nombre}
                          </td>
                          <td className={td + ' text-gray-300'}>{c.ciudad || '-'}</td>
                          <td className={td}><span className="font-semibold">{c.numero_cuota}</span><span className="text-gray-500">/{c.total_cuotas || c.numero_cuota}</span></td>
                          <td className={td}>{numCompra[c.venta_especializada_id] ? <span className="text-xs bg-blue-900/60 text-blue-200 px-2 py-0.5 rounded-full">{numCompra[c.venta_especializada_id]}</span> : <span className="text-gray-600">-</span>}</td>
                          <td className={td + ' font-bold text-blue-300'}>{soles(c.monto)}</td>
                          <td className={td}>
                            <select value={est} onChange={e => cambiarEstado(c, e.target.value)} className={'text-xs px-2 py-1 rounded-full border-0 cursor-pointer ' + ESTADO_CUOTA[est].clase}>
                              <option value="verde">Pagada</option><option value="naranja">Pendiente</option><option value="rojo">Atrasada</option>
                            </select>
                          </td>
                          <td className={td}>
                            <span className="text-green-400">{soles(c.monto_pagado)}</span>
                            <span className="block w-20 h-1 bg-gray-700 rounded mt-1 overflow-hidden"><span className="block h-full bg-green-500" style={{ width: pct + '%' }} /></span>
                          </td>
                          <td className={td + (!pagada(c) && c.fecha_vencimiento && c.fecha_vencimiento < hoy ? ' text-red-400 font-semibold' : ' text-gray-200')}>{fechaCorta(c.fecha_vencimiento)}</td>
                          <td className={td + ' text-gray-300'}>{fechaCorta(c.fecha_pagado)}</td>
                          <td className={td + ' text-gray-300'}>{nombreSede(sedes, c.sede_id, c.sucursal)}</td>
                          <td className={td + ' text-gray-300'}>{c.guia_factura || v?.guia_factura || '-'}</td>
                          <td className={td + ' text-gray-400 max-w-48 truncate'} title={c.comentario || ''}>{c.comentario || '-'}</td>
                          <td className={td}>
                            {!pagada(c) && <button onClick={() => abrirCobro(c)} className="bg-green-600 hover:bg-green-500 text-white text-xs px-2.5 py-1 rounded-lg mr-2">💵 Cobrar</button>}
                            <button onClick={() => abrirEditar(c)} title="Editar" className="text-blue-400 hover:text-blue-300 mr-2">✏️</button>
                            <button onClick={() => eliminar(c)} title="Eliminar" className="text-red-400 hover:text-red-300">🗑</button>
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Agregar / editar cuota */}
      {form && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-700 rounded-xl p-6 w-full max-w-xl max-h-[95vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-semibold">{form.id ? 'Editar cuota' : 'Nueva cuota por cobrar'}</h3>
              <button onClick={() => setForm(null)} className="text-gray-400 hover:text-white text-xl">✕</button>
            </div>
            <div className="space-y-3">
              <div>
                <label className="text-xs text-gray-400 mb-1 block">Cliente *</label>
                {form.paciente_id ? (
                  <div className="bg-blue-900/50 border border-blue-800 rounded-lg px-3 py-2 flex justify-between items-center">
                    <span className="text-sm text-blue-200">✓ {form.cliente_nombre}</span>
                    <button onClick={() => setForm({ ...form, paciente_id: '', venta_especializada_id: '' })} className="text-xs text-blue-300">Cambiar</button>
                  </div>
                ) : (
                  <div className="relative">
                    <input value={busquedaCli || form.cliente_nombre} placeholder="Buscar cliente registrado..." onChange={e => { setBusquedaCli(e.target.value); setForm({ ...form, cliente_nombre: e.target.value }) }} className={ic} />
                    {busquedaCli && (
                      <div className="absolute top-full left-0 right-0 bg-gray-800 border border-gray-700 rounded-lg mt-1 z-10 max-h-44 overflow-auto">
                        {clientes.filter(c => normal(`${c.nombres} ${c.apellidos} ${c.nombre_optica || ''} ${c.dni || ''} ${c.ruc || ''}`).includes(normal(busquedaCli))).slice(0, 8).map(c => (
                          <button key={c.id} onClick={() => { setForm({ ...form, paciente_id: c.id, cliente_nombre: `${c.nombres || ''} ${c.apellidos || ''}`.trim(), ciudad: form.ciudad || c.ciudad || '' }); setBusquedaCli('') }} className="w-full text-left px-3 py-2 hover:bg-gray-700 text-sm">
                            {c.nombres} {c.apellidos} <span className="text-xs text-gray-400">{c.nombre_optica || ''} · {c.ciudad || ''}</span>
                          </button>
                        ))}
                        <button onClick={() => setBusquedaCli('')} className="w-full text-left px-3 py-2 hover:bg-gray-700 text-xs text-blue-400 border-t border-gray-700">Usar “{busquedaCli}” sin registrar</button>
                      </div>
                    )}
                  </div>
                )}
              </div>
              {ventasDelCliente.length > 0 && (
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">Venta a la que pertenece</label>
                  <select value={form.venta_especializada_id} onChange={e => {
                    const v = ventaPorId[e.target.value]
                    setForm({ ...form, venta_especializada_id: e.target.value, guia_factura: v?.guia_factura || form.guia_factura, sede_id: v?.sede_id || form.sede_id, ciudad: form.ciudad || v?.ciudad || '' })
                  }} className={ic}>
                    <option value="">Sin enlazar</option>
                    {ventasDelCliente.map(v => <option key={v.id} value={v.id}>{numCompra[v.id]} · {fechaCorta(v.fecha_venta)} · {v.guia_factura || 's/n'} · {soles(v.monto)}</option>)}
                  </select>
                </div>
              )}
              <div className="grid grid-cols-3 gap-3">
                <div><label className="text-xs text-gray-400 mb-1 block">Ciudad</label><input value={form.ciudad} onChange={e => setForm({ ...form, ciudad: e.target.value })} className={ic} /></div>
                <div><label className="text-xs text-gray-400 mb-1 block">N° de cuota</label><input type="number" min={1} value={form.numero_cuota} onChange={e => setForm({ ...form, numero_cuota: e.target.value })} className={ic} /></div>
                <div><label className="text-xs text-gray-400 mb-1 block">Total de cuotas</label><input type="number" min={1} value={form.total_cuotas} onChange={e => setForm({ ...form, total_cuotas: e.target.value })} className={ic} /></div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div><label className="text-xs text-gray-400 mb-1 block">Monto de la cuota *</label><input type="number" step="0.01" value={form.monto} onChange={e => setForm({ ...form, monto: e.target.value })} className={ic} /></div>
                <div><label className="text-xs text-gray-400 mb-1 block">Monto pagado</label><input type="number" step="0.01" value={form.monto_pagado} onChange={e => setForm({ ...form, monto_pagado: e.target.value })} className={ic} /></div>
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">Estado</label>
                  <select value={form.color_estado} onChange={e => setForm({ ...form, color_estado: e.target.value })} className={ic}>
                    <option value="verde">🟢 Pagada</option><option value="naranja">🟠 Pendiente</option><option value="rojo">🔴 Atrasada</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="text-xs text-gray-400 mb-1 block">Fecha de pago (vencimiento)</label><input type="date" value={form.fecha_vencimiento} onChange={e => setForm({ ...form, fecha_vencimiento: e.target.value })} className={ic} /></div>
                <div><label className="text-xs text-gray-400 mb-1 block">Fecha en que pagó</label><input type="date" value={form.fecha_pagado} onChange={e => setForm({ ...form, fecha_pagado: e.target.value })} className={ic} /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">Sucursal</label>
                  <select value={form.sede_id} onChange={e => setForm({ ...form, sede_id: e.target.value })} className={ic}>
                    <option value="">Sin sucursal</option>
                    {sedes.map(s => <option key={s.id} value={s.id}>{s.nombre}</option>)}
                  </select>
                </div>
                <div><label className="text-xs text-gray-400 mb-1 block">N° factura / guía</label><input value={form.guia_factura} onChange={e => setForm({ ...form, guia_factura: e.target.value })} className={ic} /></div>
              </div>
              <div><label className="text-xs text-gray-400 mb-1 block">Comentario</label><textarea value={form.comentario} onChange={e => setForm({ ...form, comentario: e.target.value })} className={ic + ' h-16'} /></div>
            </div>
            <div className="flex gap-3 mt-5">
              <button onClick={() => setForm(null)} className="flex-1 bg-gray-800 hover:bg-gray-700 py-2 rounded-lg text-sm">Cancelar</button>
              <button onClick={guardar} className="flex-1 bg-blue-600 hover:bg-blue-700 py-2 rounded-lg text-sm font-medium">Guardar</button>
            </div>
          </div>
        </div>
      )}

      {/* Registrar cobro */}
      {cobrando && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-green-800 rounded-xl p-6 w-full max-w-md">
            <h3 className="text-lg font-semibold mb-1">💵 Registrar cobro</h3>
            <p className="text-xs text-gray-400 mb-4">{cobrando.cuota.cliente_nombre} · cuota {cobrando.cuota.numero_cuota}/{cobrando.cuota.total_cuotas || cobrando.cuota.numero_cuota} · saldo {soles(saldo(cobrando.cuota))}</p>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div><label className="text-xs text-gray-400 mb-1 block">Monto cobrado</label><input type="number" step="0.01" value={cobrando.monto} onChange={e => setCobrando({ ...cobrando, monto: e.target.value })} className={ic} /></div>
                <div><label className="text-xs text-gray-400 mb-1 block">Fecha</label><input type="date" value={cobrando.fecha} onChange={e => setCobrando({ ...cobrando, fecha: e.target.value })} className={ic} /></div>
              </div>
              <div>
                <label className="text-xs text-gray-400 mb-1 block">Método</label>
                <select value={cobrando.metodo} onChange={e => setCobrando({ ...cobrando, metodo: e.target.value })} className={ic}>
                  {METODOS_PAGO.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                </select>
              </div>
              <label className="flex items-center gap-2 text-xs text-gray-300">
                <input type="checkbox" checked={cobrando.enCaja} onChange={e => setCobrando({ ...cobrando, enCaja: e.target.checked })} /> Registrar el ingreso en Finanzas → Caja
              </label>
            </div>
            <div className="flex gap-3 mt-5">
              <button onClick={() => setCobrando(null)} className="flex-1 bg-gray-800 hover:bg-gray-700 py-2 rounded-lg text-sm">Cancelar</button>
              <button onClick={registrarCobro} className="flex-1 bg-green-600 hover:bg-green-500 py-2 rounded-lg text-sm font-semibold">Registrar cobro</button>
            </div>
          </div>
        </div>
      )}

      {celebrar && <Celebracion mensaje={celebrar.m} detalle={celebrar.d} onFin={finCelebrar} />}
    </div>
  )
}

function Tarjeta({ titulo, valor, sub, color, onClick }: { titulo: string, valor: string, sub: string, color: string, onClick?: () => void }) {
  return (
    <div onClick={onClick} className={'bg-gray-900 border border-gray-800 rounded-xl p-4 ' + (onClick ? 'cursor-pointer hover:border-gray-600' : '')}>
      <p className="text-xs text-gray-400">{titulo}</p>
      <p className={'text-xl font-bold mt-1 ' + color}>{valor}</p>
      <p className="text-[11px] text-gray-500 mt-0.5">{sub}</p>
    </div>
  )
}
