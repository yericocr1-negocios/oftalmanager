'use client'
// CONTROL DE GASTOS: deudas y cuotas por pagar (luz, alquiler, banco, personal...).
// Usa la MISMA tabla que Finanzas > Cuentas por pagar (cuentas_pagar): todo lo que se registre
// aquí aparece allá y viceversa. Al pagar, se puede registrar el egreso en Finanzas > Caja.
import { useEffect, useMemo, useState, useCallback } from 'react'
import Sidebar from '../../components/Sidebar'
import Celebracion from '../../components/Celebracion'
import { supabase, getEmpresaId } from '../../lib/supabase'
import { useSedes, nombreSede, soles, fechaCorta, hoyISO, r2, METODOS_PAGO, MESES } from '../../lib/negocio'
import { CATEGORIAS_GASTO, categoriaPorKey, ACENTO, CampoGasto } from '../../lib/gastos'

const sumarDias = (iso: string, d: number) => { const x = new Date(iso + 'T12:00:00'); x.setDate(x.getDate() + d); return x.toISOString().split('T')[0] }
const sumarMeses = (iso: string, m: number) => { const x = new Date(iso + 'T12:00:00'); x.setMonth(x.getMonth() + m); return x.toISOString().split('T')[0] }
const diasEntre = (a: string, b: string) => Math.round((new Date(b + 'T12:00:00').getTime() - new Date(a + 'T12:00:00').getTime()) / 86400000)
const normal = (s: any) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
const nombreMes = (ym?: string) => { if (!ym) return ''; const [y, m] = ym.split('-'); return m ? `${MESES[Number(m) - 1]} ${y}` : ym }

const FORM_VACIO = {
  id: '', categoria: '', proveedor: '', producto: '', total: '', fecha_vencimiento: '', periodo: '',
  sede_id: '', responsable: '', comentario: '', detalle: {} as Record<string, any>,
  repetir: false, repeticiones: 12, nombre_categoria: '', campos_extra: [] as { label: string, valor: string }[],
}

export default function ControlGastos() {
  const [menuAbierto, setMenuAbierto] = useState(false)
  const [empresaId, setEmpresaId] = useState<string | null>(null)
  const [cargando, setCargando] = useState(true)
  const [gastos, setGastos] = useState<any[]>([])
  const [equipo, setEquipo] = useState<string[]>([])
  const sedes = useSedes()
  const [vista, setVista] = useState<'porpagar' | 'pagados' | 'todos'>('porpagar')
  const [catFiltro, setCatFiltro] = useState('')
  const [filtros, setFiltros] = useState({ texto: '', sede: '', desde: '', hasta: '', responsable: '' })
  const [mostrarFiltros, setMostrarFiltros] = useState(false)
  const [paso, setPaso] = useState<'cerrado' | 'tipo' | 'form'>('cerrado')
  const [form, setForm] = useState<any>({ ...FORM_VACIO })
  const [guardando, setGuardando] = useState(false)
  const [pagando, setPagando] = useState<any>(null)
  const [celebrar, setCelebrar] = useState<{ m: string, d?: string } | null>(null)
  const [recienPagado, setRecienPagado] = useState<string | null>(null)
  const finCelebrar = useCallback(() => setCelebrar(null), [])

  useEffect(() => { iniciar() }, [])

  const iniciar = async () => {
    const eid = await getEmpresaId()
    setEmpresaId(eid)
    if (!eid) { setCargando(false); return }
    const [g, eq] = await Promise.all([
      supabase.from('cuentas_pagar').select('*').eq('empresa_id', eid).order('fecha_vencimiento', { ascending: true, nullsFirst: false }),
      supabase.from('usuarios_empresas').select('nombres, apellidos').eq('empresa_id', eid).eq('activo', true),
    ])
    if (g.error) alert('Error cargando gastos: ' + g.error.message)
    setGastos(g.data || [])
    setEquipo((eq.data || []).map((u: any) => `${u.nombres || ''} ${u.apellidos || ''}`.trim()).filter(Boolean))
    setCargando(false)
  }

  const hoy = hoyISO()
  const total = (g: any) => Number(g.total) || 0
  const pagadoDe = (g: any) => Number(g.pagado) || 0
  const saldo = (g: any) => r2(total(g) - pagadoDe(g))
  const estaPagado = (g: any) => g.estado === 'pagado' || (total(g) > 0 && saldo(g) <= 0.009)
  const atrasado = (g: any) => !estaPagado(g) && g.fecha_vencimiento && g.fecha_vencimiento < hoy

  const nombresPersonalizados = useMemo(() => [...new Set(gastos.filter(g => g.categoria === 'otro' && g.detalle?.nombre_categoria).map(g => g.detalle.nombre_categoria))], [gastos])

  const filtrados = gastos.filter(g => {
    if (vista === 'porpagar' && estaPagado(g)) return false
    if (vista === 'pagados' && !estaPagado(g)) return false
    if (catFiltro && (g.categoria || 'otro') !== catFiltro) return false
    const t = normal(filtros.texto)
    return (!t || normal(`${g.proveedor} ${g.producto} ${g.tipo} ${g.comentario} ${g.detalle?.nombre_categoria || ''}`).includes(t)) &&
      (!filtros.sede || g.sede_id === filtros.sede) &&
      (!filtros.responsable || normal(g.responsable).includes(normal(filtros.responsable))) &&
      (!filtros.desde || (g.fecha_vencimiento || '') >= filtros.desde) &&
      (!filtros.hasta || (g.fecha_vencimiento || '') <= filtros.hasta)
  }).sort((a, b) => vista === 'pagados'
    ? String(b.fecha_pago || '').localeCompare(String(a.fecha_pago || ''))
    : String(a.fecha_vencimiento || '9999').localeCompare(String(b.fecha_vencimiento || '9999')))

  const grupoDe = (g: any) => {
    if (estaPagado(g)) return 'Pagados'
    const f = g.fecha_vencimiento
    if (!f) return 'Sin fecha'
    if (f < hoy) return 'Atrasados'
    if (f === hoy) return 'Vencen hoy'
    if (f <= sumarDias(hoy, 7)) return 'Próximos 7 días'
    if (f.slice(0, 7) === hoy.slice(0, 7)) return 'Este mes'
    return 'Más adelante'
  }
  const ORDEN = ['Atrasados', 'Vencen hoy', 'Próximos 7 días', 'Este mes', 'Más adelante', 'Sin fecha', 'Pagados']
  const COLOR_GRUPO: Record<string, string> = { 'Atrasados': 'text-red-400', 'Vencen hoy': 'text-yellow-300', 'Próximos 7 días': 'text-orange-300', 'Este mes': 'text-blue-300', 'Más adelante': 'text-gray-300', 'Sin fecha': 'text-gray-500', 'Pagados': 'text-green-400' }
  const grupos = ORDEN.map(n => ({ n, filas: filtrados.filter(g => grupoDe(g) === n) })).filter(x => x.filas.length)

  // Resumen del mes
  const mes = hoy.slice(0, 7)
  const delMes = gastos.filter(g => (g.fecha_vencimiento || '').slice(0, 7) === mes)
  const totalMes = delMes.reduce((s, g) => s + total(g), 0)
  const pagadoMes = delMes.reduce((s, g) => s + Math.min(pagadoDe(g), total(g)), 0)
  const progreso = totalMes > 0 ? Math.round((pagadoMes / totalMes) * 100) : 0
  const totalAtrasado = gastos.filter(atrasado).reduce((s, g) => s + saldo(g), 0)
  const proximos7 = gastos.filter(g => !estaPagado(g) && g.fecha_vencimiento && g.fecha_vencimiento >= hoy && g.fecha_vencimiento <= sumarDias(hoy, 7))
  const deudaTotal = gastos.filter(g => !estaPagado(g)).reduce((s, g) => s + saldo(g), 0)

  // ---------- Agregar / editar ----------
  const abrirNuevo = () => { setForm({ ...FORM_VACIO, fecha_vencimiento: hoy, periodo: mes, sede_id: sedes.length === 1 ? sedes[0].id : '' }); setPaso('tipo') }
  const elegirTipo = (key: string) => {
    const c = categoriaPorKey(key)
    setForm((f: any) => ({ ...f, categoria: key, detalle: { ...(c.campos.some(x => x.key === 'mes_servicio') ? { mes_servicio: mes } : {}), ...f.detalle }, repetir: false }))
    setPaso('form')
  }
  const abrirEditar = (g: any) => {
    const det = { ...(g.detalle || {}) }
    setForm({
      ...FORM_VACIO, id: g.id, categoria: g.categoria || 'otro', proveedor: g.proveedor || '', producto: g.producto || '',
      total: String(g.total ?? ''), fecha_vencimiento: g.fecha_vencimiento || '', periodo: g.periodo || '', sede_id: g.sede_id || '',
      responsable: g.responsable || '', comentario: g.comentario || '', detalle: det,
      nombre_categoria: det.nombre_categoria || (g.categoria ? '' : g.tipo || ''), campos_extra: det.campos_extra || [],
      pagado: g.pagado, fecha_pago: g.fecha_pago, metodo_pago: g.metodo_pago, pagado_por: g.pagado_por, numero_operacion: g.numero_operacion,
    })
    setPaso('form')
  }

  const cat = categoriaPorKey(form.categoria)
  const setDet = (k: string, v: any) => setForm((f: any) => ({ ...f, detalle: { ...f.detalle, [k]: v } }))

  // En préstamos, la cuota mensual es el monto de cada pago
  useEffect(() => {
    if (form.categoria === 'banco' && form.detalle?.cuota_mensual && !form.id) setForm((f: any) => ({ ...f, total: String(f.detalle.cuota_mensual) }))
  }, [form.categoria, form.detalle?.cuota_mensual, form.id])

  const guardar = async () => {
    if (!form.proveedor.trim()) { alert(`Completa: ${cat.acreedor}`); return }
    if (!(Number(form.total) > 0)) { alert('Ingresa el monto a pagar'); return }
    if (!form.fecha_vencimiento) { alert('Ingresa la fecha de pago (vencimiento)'); return }
    if (form.categoria === 'otro' && !form.nombre_categoria.trim()) { alert('Escribe el nombre del gasto personalizado'); return }
    setGuardando(true)
    const detalle = { ...form.detalle }
    if (form.categoria === 'otro') { detalle.nombre_categoria = form.nombre_categoria.trim(); detalle.campos_extra = form.campos_extra.filter((c: any) => c.label) }
    const tipoTexto = form.categoria === 'otro' ? form.nombre_categoria.trim() : cat.label
    const base: any = {
      empresa_id: empresaId, categoria: form.categoria, tipo: tipoTexto, proveedor: form.proveedor.trim(),
      producto: form.producto || tipoTexto, total: Number(form.total), detalle,
      periodo: form.periodo || null, sede_id: form.sede_id || null, responsable: form.responsable || null,
      comentario: form.comentario || null,
    }
    let error: any = null
    if (form.id) {
      const ant = gastos.find(g => g.id === form.id)
      const pend = r2(Number(form.total) - (Number(ant?.pagado) || 0))
      const r = await supabase.from('cuentas_pagar').update({ ...base, fecha_vencimiento: form.fecha_vencimiento, pendiente: pend, estado: pend <= 0.009 ? 'pagado' : (Number(ant?.pagado) > 0 ? 'parcial' : 'pendiente') }).eq('id', form.id).select().single()
      error = r.error
      if (!error) setGastos(prev => prev.map(g => g.id === form.id ? r.data : g))
    } else {
      // Repetir cada mes (alquiler, internet...) o cronograma del préstamo: una fila por mes
      const n = form.repetir ? Math.max(1, Math.min(120, Number(form.repeticiones) || 1)) : 1
      const grupo = n > 1 ? crypto.randomUUID() : null
      const filas = Array.from({ length: n }, (_, i) => {
        const venc = sumarMeses(form.fecha_vencimiento, i)
        const det = { ...detalle }
        if (det.mes_servicio && i > 0) det.mes_servicio = sumarMeses(det.mes_servicio + '-15', i).slice(0, 7)
        return {
          ...base, detalle: det, fecha_vencimiento: venc, periodo: n > 1 ? venc.slice(0, 7) : base.periodo,
          pagado: 0, pendiente: Number(form.total), estado: 'pendiente', tipo_igv: 'incluido',
          grupo_id: grupo, numero_cuota: n > 1 ? i + 1 : null, total_cuotas: n > 1 ? n : null,
        }
      })
      const r = await supabase.from('cuentas_pagar').insert(filas).select()
      error = r.error
      if (!error) setGastos(prev => [...prev, ...(r.data || [])])
    }
    setGuardando(false)
    if (error) { alert('No se guardó: ' + error.message); return }
    setPaso('cerrado')
  }

  const eliminar = async (g: any) => {
    const hermanos = g.grupo_id ? gastos.filter(x => x.grupo_id === g.grupo_id && !estaPagado(x) && x.id !== g.id) : []
    let todos = false
    if (hermanos.length) {
      const r = prompt(`Este gasto es parte de una serie (${g.numero_cuota}/${g.total_cuotas}).\nEscribe 1 para eliminar solo esta cuota\nEscribe 2 para eliminar esta y las ${hermanos.length} pendientes de la serie`, '1')
      if (r === null) return
      todos = r.trim() === '2'
    } else if (!confirm(`¿Eliminar "${g.proveedor} - ${g.producto || g.tipo}"?`)) return
    const ids = todos ? [g.id, ...hermanos.map(x => x.id)] : [g.id]
    const { error } = await supabase.from('cuentas_pagar').delete().in('id', ids)
    if (error) { alert('No se pudo eliminar: ' + error.message); return }
    setGastos(prev => prev.filter(x => !ids.includes(x.id)))
  }

  // ---------- Pagar (segunda capa: quién, cómo y cuándo) ----------
  const abrirPago = (g: any) => setPagando({
    g, monto: saldo(g), fecha_pago: hoy, metodo_pago: g.metodo_pago || 'transferencia', pagado_por: g.responsable || '',
    numero_operacion: '', interes_mes: g.detalle?.interes_mes ?? '', enCaja: true,
  })

  const registrarPago = async () => {
    const { g, monto, fecha_pago, metodo_pago, pagado_por, numero_operacion, interes_mes, enCaja } = pagando
    const m = Number(monto) || 0
    if (m <= 0) { alert('Ingresa el monto pagado'); return }
    if (!pagado_por.trim()) { alert('¿Quién pagó?'); return }
    const nuevoPagado = r2(pagadoDe(g) + m)
    const completo = nuevoPagado >= total(g) - 0.009
    const cambios: any = {
      pagado: nuevoPagado, pendiente: r2(Math.max(0, total(g) - nuevoPagado)), estado: completo ? 'pagado' : 'parcial',
      fecha_pago, metodo_pago, pagado_por: pagado_por.trim(), numero_operacion: numero_operacion || null,
    }
    if (g.categoria === 'banco' && interes_mes !== '') cambios.detalle = { ...(g.detalle || {}), interes_mes: Number(interes_mes) }
    const { data, error } = await supabase.from('cuentas_pagar').update(cambios).eq('id', g.id).select().single()
    if (error) { alert('No se registró el pago: ' + error.message); return }
    if (enCaja) {
      const { error: e2 } = await supabase.from('caja').insert([{
        empresa_id: empresaId, sede_id: g.sede_id || null, gasto_id: g.id, tipo: 'egreso', monto: m, metodo_pago,
        cliente_nombre: g.proveedor, fecha: new Date(fecha_pago + 'T12:00:00').toISOString(),
        concepto: `Pago ${g.tipo || categoriaPorKey(g.categoria).label}${g.numero_cuota ? ` (cuota ${g.numero_cuota}/${g.total_cuotas})` : ''} - pagó ${pagado_por.trim()}`,
      }])
      if (e2) alert('El pago se registró, pero no se pudo anotar en Caja: ' + e2.message)
    }
    setGastos(prev => prev.map(x => x.id === g.id ? data : x))
    setPagando(null)
    if (completo) {
      setRecienPagado(g.id)
      setTimeout(() => setRecienPagado(null), 3500)
      const quedan = gastos.filter(x => x.id !== g.id && !estaPagado(x) && (x.fecha_vencimiento || '').slice(0, 7) === mes).length
      setCelebrar({ m: '¡Pagado! 💪', d: `${g.proveedor} · ${soles(total(g))}` + (quedan === 0 ? ' · ¡Todo el mes al día!' : ` · quedan ${quedan} este mes`) })
    }
  }

  const ic = 'w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500'

  const campoInput = (c: CampoGasto) => {
    const v = form.detalle?.[c.key] ?? ''
    if (c.tipo === 'select') return (
      <select value={v} onChange={e => setDet(c.key, e.target.value)} className={ic}>
        <option value="">Seleccionar...</option>
        {c.opciones!.map(o => <option key={o} value={o}>{o}</option>)}
      </select>
    )
    const type = c.tipo === 'number' || c.tipo === 'percent' ? 'number' : c.tipo === 'date' ? 'date' : c.tipo === 'month' ? 'month' : 'text'
    return <input type={type} step={type === 'number' ? '0.01' : undefined} value={v} onChange={e => setDet(c.key, type === 'number' && e.target.value !== '' ? Number(e.target.value) : e.target.value)} className={ic} />
  }

  return (
    <div className="flex h-screen bg-gray-950 text-white">
      <Sidebar menuAbierto={menuAbierto} setMenuAbierto={setMenuAbierto} />
      <div className="flex-1 overflow-auto">
        <div className="border-b border-gray-800 px-4 md:px-8 py-4 flex justify-between items-center gap-2">
          <div className="flex items-center gap-3">
            <button onClick={() => setMenuAbierto(!menuAbierto)} className="md:hidden text-gray-400 hover:text-white text-xl">☰</button>
            <div>
              <h2 className="text-lg font-semibold">Control de gastos</h2>
              <p className="text-xs md:text-sm text-gray-400">Deudas y cuotas por pagar · conectado con Finanzas → Cuentas por pagar y Caja</p>
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={() => setMostrarFiltros(!mostrarFiltros)} className={'px-3 py-2 rounded-lg text-sm ' + (mostrarFiltros ? 'bg-blue-600' : 'bg-gray-700 hover:bg-gray-600')}>🔍 Filtrar</button>
            <button onClick={abrirNuevo} className="bg-blue-600 hover:bg-blue-700 px-4 py-2 rounded-lg text-sm">+ Agregar gasto</button>
          </div>
        </div>

        <div className="p-4 md:p-6 space-y-4">
          {/* Progreso del mes */}
          <div className="bg-gradient-to-r from-gray-900 to-gray-900 border border-gray-800 rounded-2xl p-5">
            <div className="flex flex-wrap justify-between items-end gap-3">
              <div>
                <p className="text-xs text-gray-400">Gastos de {nombreMes(mes)}</p>
                <p className="text-2xl font-bold">{soles(pagadoMes)} <span className="text-base text-gray-500 font-normal">pagado de {soles(totalMes)}</span></p>
              </div>
              <p className={'text-3xl font-black ' + (progreso === 100 ? 'text-green-400' : progreso >= 50 ? 'text-emerald-300' : 'text-orange-300')}>{progreso}%{progreso === 100 && totalMes > 0 ? ' 🏆' : ''}</p>
            </div>
            <div className="h-3 bg-gray-800 rounded-full mt-3 overflow-hidden">
              <div className="h-full rounded-full bg-gradient-to-r from-emerald-500 to-green-400 transition-all duration-700" style={{ width: progreso + '%' }} />
            </div>
            <p className="text-xs text-gray-500 mt-2">{progreso === 100 && totalMes > 0 ? '¡Excelente! Todos los gastos del mes están pagados.' : `${delMes.filter(g => !estaPagado(g)).length} pago(s) pendientes este mes`}</p>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
            <Tarjeta titulo="Deuda pendiente total" valor={soles(deudaTotal)} color="text-yellow-300" />
            <Tarjeta titulo="Atrasado" valor={soles(totalAtrasado)} color="text-red-400" />
            <Tarjeta titulo="Vence en 7 días" valor={soles(proximos7.reduce((s, g) => s + saldo(g), 0))} color="text-orange-300" sub={`${proximos7.length} pago(s)`} />
          </div>

          {/* Categorías */}
          <div className="flex gap-2 overflow-x-auto pb-1">
            <button onClick={() => setCatFiltro('')} className={'px-3 py-1.5 rounded-full text-xs whitespace-nowrap border ' + (!catFiltro ? 'bg-blue-600 border-blue-500' : 'bg-gray-900 border-gray-800 text-gray-400')}>Todos</button>
            {CATEGORIAS_GASTO.filter(c => gastos.some(g => (g.categoria || 'otro') === c.key)).map(c => (
              <button key={c.key} onClick={() => setCatFiltro(catFiltro === c.key ? '' : c.key)} className={'px-3 py-1.5 rounded-full text-xs whitespace-nowrap border ' + (catFiltro === c.key ? 'bg-blue-600 border-blue-500' : 'bg-gray-900 border-gray-800 text-gray-300')}>
                {c.icono} {c.label} <span className="text-gray-500">{gastos.filter(g => (g.categoria || 'otro') === c.key && !estaPagado(g)).length}</span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {([['porpagar', '⏳ Por pagar'], ['pagados', '✅ Pagados'], ['todos', '📋 Todos']] as const).map(([k, l]) => (
              <button key={k} onClick={() => setVista(k)} className={'px-3 py-1.5 rounded-lg text-xs ' + (vista === k ? 'bg-blue-600' : 'bg-gray-900 text-gray-400 hover:bg-gray-800')}>{l}</button>
            ))}
            <input placeholder="Buscar empresa, a quién se le debe, descripción..." value={filtros.texto} onChange={e => setFiltros({ ...filtros, texto: e.target.value })} className="flex-1 min-w-56 bg-gray-900 border border-gray-800 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:border-blue-500" />
          </div>

          {mostrarFiltros && (
            <div className="bg-gray-900 border border-gray-800 rounded-xl p-3 grid grid-cols-2 md:grid-cols-5 gap-2">
              <select value={filtros.sede} onChange={e => setFiltros({ ...filtros, sede: e.target.value })} className={ic}>
                <option value="">Todas las sucursales</option>
                {sedes.map(s => <option key={s.id} value={s.id}>{s.nombre}</option>)}
              </select>
              <input placeholder="Encargado..." value={filtros.responsable} onChange={e => setFiltros({ ...filtros, responsable: e.target.value })} className={ic} />
              <input type="date" title="Vence desde" value={filtros.desde} onChange={e => setFiltros({ ...filtros, desde: e.target.value })} className={ic} />
              <input type="date" title="Vence hasta" value={filtros.hasta} onChange={e => setFiltros({ ...filtros, hasta: e.target.value })} className={ic} />
              <button onClick={() => { setFiltros({ texto: '', sede: '', desde: '', hasta: '', responsable: '' }); setCatFiltro('') }} className="bg-gray-700 hover:bg-gray-600 rounded-lg text-xs">Limpiar</button>
            </div>
          )}

          {cargando ? <p className="text-center text-gray-400 py-12">Cargando...</p> : grupos.length === 0 ? (
            <div className="text-center py-16 bg-gray-900 border border-gray-800 rounded-xl">
              <p className="text-5xl mb-3">{vista === 'porpagar' ? '🌿' : '📭'}</p>
              <p className="text-sm text-gray-300">{vista === 'porpagar' ? (gastos.length ? '¡Estás al día! No hay pagos pendientes con estos filtros.' : 'Aún no registras gastos. Empieza con “+ Agregar gasto”.') : 'No hay registros con estos filtros.'}</p>
            </div>
          ) : grupos.map(({ n, filas }) => (
            <div key={n}>
              <div className="flex justify-between items-center mb-2 px-1">
                <h3 className={'text-sm font-semibold ' + COLOR_GRUPO[n]}>{n} <span className="text-gray-500 font-normal">· {filas.length}</span></h3>
                <span className="text-xs text-gray-400">{n === 'Pagados' ? 'Pagado ' + soles(filas.reduce((s, g) => s + pagadoDe(g), 0)) : 'Por pagar ' + soles(filas.reduce((s, g) => s + saldo(g), 0))}</span>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                {filas.map(g => {
                  const c = categoriaPorKey(g.categoria)
                  const ac = ACENTO[c.color] || ACENTO.gray
                  const pagado = estaPagado(g)
                  const dias = g.fecha_vencimiento ? diasEntre(hoy, g.fecha_vencimiento) : null
                  const extra = (g.detalle?.campos_extra || []) as { label: string, valor: string }[]
                  const datos = [...c.campos.filter(f => g.detalle?.[f.key] !== undefined && g.detalle?.[f.key] !== '' && g.detalle?.[f.key] !== null).slice(0, 4).map(f => [f.label, f.tipo === 'month' ? nombreMes(g.detalle[f.key]) : f.tipo === 'date' ? fechaCorta(g.detalle[f.key]) : f.tipo === 'percent' ? g.detalle[f.key] + '%' : String(g.detalle[f.key])]), ...extra.slice(0, 3).map(x => [x.label, x.valor])]
                  return (
                    <div key={g.id} className={'relative rounded-xl border p-4 transition-all duration-500 ' + (pagado ? 'bg-gradient-to-br from-green-950/70 to-emerald-950/40 border-green-700' : atrasado(g) ? 'bg-gray-900 border-red-800' : 'bg-gray-900 border-gray-800 hover:border-gray-600') + (recienPagado === g.id ? ' scale-[1.02] ring-2 ring-green-400 shadow-lg shadow-green-500/30' : '')}>
                      {pagado && <span className="absolute -top-2 -right-2 rotate-6 bg-green-500 text-gray-950 text-[11px] font-black px-2 py-0.5 rounded-md shadow">✓ PAGADO</span>}
                      <div className="flex gap-3">
                        <div className={'w-11 h-11 rounded-xl flex items-center justify-center text-2xl flex-shrink-0 border ' + ac.fondo + ' ' + ac.borde}>{c.icono}</div>
                        <div className="flex-1 min-w-0">
                          <div className="flex justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-semibold truncate">{g.proveedor || '-'}</p>
                              <p className={'text-xs ' + ac.texto}>{g.categoria === 'otro' ? (g.detalle?.nombre_categoria || g.tipo || 'Personalizado') : (g.categoria ? c.label : (g.tipo || 'Cuenta por pagar'))}{g.numero_cuota ? ` · cuota ${g.numero_cuota}/${g.total_cuotas}` : ''}{g.producto && g.producto !== g.tipo ? ` · ${g.producto}` : ''}</p>
                            </div>
                            <div className="text-right flex-shrink-0">
                              <p className={'text-lg font-bold ' + (pagado ? 'text-green-400' : 'text-white')}>{soles(g.total)}</p>
                              {!pagado && pagadoDe(g) > 0 && <p className="text-[11px] text-green-400">pagado {soles(pagadoDe(g))}</p>}
                            </div>
                          </div>
                          {datos.length > 0 && (
                            <div className="flex flex-wrap gap-x-3 gap-y-0.5 mt-1.5">
                              {datos.map(([l, v], i) => <span key={i} className="text-[11px] text-gray-400">{l}: <span className="text-gray-200">{v}</span></span>)}
                            </div>
                          )}
                          <div className="flex flex-wrap items-center justify-between gap-2 mt-3">
                            {pagado ? (
                              <p className="text-xs text-green-300">💚 Pagó <b>{g.pagado_por || '-'}</b> · {METODOS_PAGO.find(m => m.value === g.metodo_pago)?.label || g.metodo_pago || '-'} · {fechaCorta(g.fecha_pago)}{g.numero_operacion ? ` · Op. ${g.numero_operacion}` : ''}</p>
                            ) : (
                              <p className={'text-xs ' + (dias === null ? 'text-gray-500' : dias < 0 ? 'text-red-400 font-semibold' : dias <= 3 ? 'text-yellow-300' : 'text-gray-400')}>
                                📅 {fechaCorta(g.fecha_vencimiento)} · {dias === null ? 'sin fecha' : dias < 0 ? `atrasado ${-dias} día(s)` : dias === 0 ? '¡vence hoy!' : `vence en ${dias} día(s)`}
                                {g.responsable ? ` · 👤 ${g.responsable}` : ''}{g.sede_id ? ` · 📍 ${nombreSede(sedes, g.sede_id)}` : ''}
                              </p>
                            )}
                            <div className="flex items-center gap-2">
                              {!pagado && <button onClick={() => abrirPago(g)} className="bg-green-600 hover:bg-green-500 text-white text-xs font-semibold px-3 py-1.5 rounded-lg">✓ Marcar pagado</button>}
                              <button onClick={() => abrirEditar(g)} title="Editar" className="text-blue-400 hover:text-blue-300 text-sm">✏️</button>
                              <button onClick={() => eliminar(g)} title="Eliminar" className="text-red-400 hover:text-red-300 text-sm">🗑</button>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Paso 1: elegir tipo */}
      {paso === 'tipo' && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-700 rounded-xl p-6 w-full max-w-2xl max-h-[95vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-1">
              <h3 className="text-lg font-semibold">¿Qué vas a registrar?</h3>
              <button onClick={() => setPaso('cerrado')} className="text-gray-400 hover:text-white text-xl">✕</button>
            </div>
            <p className="text-xs text-gray-400 mb-4">Elige el tipo de gasto y te pediremos los datos que corresponden.</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
              {CATEGORIAS_GASTO.map(c => {
                const ac = ACENTO[c.color] || ACENTO.gray
                return (
                  <button key={c.key} onClick={() => elegirTipo(c.key)} className={'rounded-xl border p-3 text-left hover:scale-[1.03] transition-transform ' + ac.fondo + ' ' + ac.borde}>
                    <span className="text-2xl">{c.icono}</span>
                    <p className="text-sm font-medium mt-1">{c.label}</p>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {/* Paso 2: datos del gasto */}
      {paso === 'form' && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-700 rounded-xl p-6 w-full max-w-2xl max-h-[95vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-semibold">{cat.icono} {form.id ? 'Editar' : 'Nuevo'}: {form.categoria === 'otro' ? (form.nombre_categoria || 'gasto personalizado') : cat.label}</h3>
              <div className="flex items-center gap-3">
                {!form.id && <button onClick={() => setPaso('tipo')} className="text-xs text-blue-400">Cambiar tipo</button>}
                <button onClick={() => setPaso('cerrado')} className="text-gray-400 hover:text-white text-xl">✕</button>
              </div>
            </div>
            <div className="space-y-4">
              {form.categoria === 'otro' && (
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">Nombre del gasto *</label>
                  <input list="nombres-personalizados" value={form.nombre_categoria} onChange={e => setForm({ ...form, nombre_categoria: e.target.value })} placeholder="Ej. Cochera, Uniformes, Capacitación..." className={ic} />
                  <datalist id="nombres-personalizados">{nombresPersonalizados.map(n => <option key={n} value={n} />)}</datalist>
                </div>
              )}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">{cat.acreedor} *</label>
                  <input list="sugerencias-acreedor" value={form.proveedor} onChange={e => setForm({ ...form, proveedor: e.target.value })} className={ic} />
                  <datalist id="sugerencias-acreedor">{(form.categoria === 'personal' ? equipo : cat.sugerencias || []).map(s => <option key={s} value={s} />)}</datalist>
                </div>
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">Descripción</label>
                  <input value={form.producto} onChange={e => setForm({ ...form, producto: e.target.value })} placeholder={cat.descripcion || `Ej. ${cat.label} de ${nombreMes(mes)}`} className={ic} />
                </div>
              </div>

              {cat.campos.length > 0 && (
                <div className="bg-gray-950/50 border border-gray-800 rounded-xl p-3">
                  <p className="text-xs text-gray-400 mb-2">Datos de {cat.label.toLowerCase()}</p>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {cat.campos.map(c => (
                      <div key={c.key}>
                        <label className="text-[11px] text-gray-400 mb-1 block">{c.label}</label>
                        {campoInput(c)}
                        {c.ayuda && <p className="text-[10px] text-gray-500 mt-0.5">{c.ayuda}</p>}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {form.categoria === 'otro' && (
                <div className="bg-gray-950/50 border border-gray-800 rounded-xl p-3 space-y-2">
                  <p className="text-xs text-gray-400">Datos adicionales (los que tú quieras)</p>
                  {form.campos_extra.map((c: any, i: number) => (
                    <div key={i} className="flex gap-2">
                      <input placeholder="Dato (ej. N° de contrato)" value={c.label} onChange={e => setForm({ ...form, campos_extra: form.campos_extra.map((x: any, j: number) => j === i ? { ...x, label: e.target.value } : x) })} className={ic} />
                      <input placeholder="Valor" value={c.valor} onChange={e => setForm({ ...form, campos_extra: form.campos_extra.map((x: any, j: number) => j === i ? { ...x, valor: e.target.value } : x) })} className={ic} />
                      <button onClick={() => setForm({ ...form, campos_extra: form.campos_extra.filter((_: any, j: number) => j !== i) })} className="text-red-400 px-2">✕</button>
                    </div>
                  ))}
                  <button onClick={() => setForm({ ...form, campos_extra: [...form.campos_extra, { label: '', valor: '' }] })} className="text-xs text-blue-400">+ Agregar dato</button>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">{form.categoria === 'banco' ? 'Monto de esta cuota (S/) *' : 'Monto a pagar (S/) *'}</label>
                  <input type="number" step="0.01" value={form.total} onChange={e => setForm({ ...form, total: e.target.value })} className={ic + ' text-lg font-bold'} />
                </div>
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">{form.repetir ? 'Fecha del primer pago *' : 'Fecha de pago (vence) *'}</label>
                  <input type="date" value={form.fecha_vencimiento} onChange={e => setForm({ ...form, fecha_vencimiento: e.target.value })} className={ic} />
                </div>
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">Mes al que corresponde</label>
                  <input type="month" value={form.periodo} onChange={e => setForm({ ...form, periodo: e.target.value })} className={ic} />
                </div>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">Encargado de pagarlo</label>
                  <input list="lista-equipo" value={form.responsable} onChange={e => setForm({ ...form, responsable: e.target.value })} className={ic} />
                  <datalist id="lista-equipo">{equipo.map(s => <option key={s} value={s} />)}</datalist>
                </div>
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">Sucursal</label>
                  <select value={form.sede_id} onChange={e => setForm({ ...form, sede_id: e.target.value })} className={ic}>
                    <option value="">General (toda la empresa)</option>
                    {sedes.map(s => <option key={s.id} value={s.id}>{s.nombre}</option>)}
                  </select>
                </div>
              </div>
              <div>
                <label className="text-xs text-gray-400 mb-1 block">Comentario</label>
                <textarea value={form.comentario} onChange={e => setForm({ ...form, comentario: e.target.value })} className={ic + ' h-14'} />
              </div>

              {!form.id && (
                <div className="bg-blue-950/40 border border-blue-900 rounded-xl p-3">
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={form.repetir} onChange={e => setForm({ ...form, repetir: e.target.checked, repeticiones: form.categoria === 'banco' ? (form.detalle?.numero_cuotas || 12) : form.repeticiones })} />
                    {form.categoria === 'banco' ? 'Crear el cronograma: una cuota por mes' : 'Se repite cada mes (crear los próximos pagos)'}
                  </label>
                  {form.repetir && (
                    <div className="flex items-center gap-2 mt-2">
                      <span className="text-xs text-gray-400">Cantidad de meses / cuotas</span>
                      <input type="number" min={2} max={120} value={form.repeticiones} onChange={e => setForm({ ...form, repeticiones: e.target.value })} className="w-24 bg-gray-800 border border-gray-700 rounded px-2 py-1 text-sm" />
                      <span className="text-[11px] text-gray-500">{Number(form.repeticiones) > 1 && form.fecha_vencimiento ? `del ${fechaCorta(form.fecha_vencimiento)} al ${fechaCorta(sumarMeses(form.fecha_vencimiento, Number(form.repeticiones) - 1))}` : ''}</span>
                    </div>
                  )}
                </div>
              )}

              {form.id && Number(form.pagado) > 0 && (
                <p className="text-xs text-green-300 bg-green-950/40 border border-green-900 rounded-lg px-3 py-2">Pagado {soles(form.pagado)} · {form.pagado_por || '-'} · {fechaCorta(form.fecha_pago)}. Para corregir el pago edítalo en Finanzas → Cuentas por pagar.</p>
              )}
            </div>
            <div className="flex gap-3 mt-5">
              <button onClick={() => setPaso('cerrado')} className="flex-1 bg-gray-800 hover:bg-gray-700 py-2 rounded-lg text-sm">Cancelar</button>
              <button onClick={guardar} disabled={guardando} className="flex-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 py-2 rounded-lg text-sm font-medium">{guardando ? 'Guardando...' : form.id ? 'Guardar cambios' : form.repetir ? `Guardar ${form.repeticiones} pagos` : 'Guardar gasto'}</button>
            </div>
          </div>
        </div>
      )}

      {/* Registrar pago */}
      {pagando && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-green-800 rounded-xl p-6 w-full max-w-md">
            <h3 className="text-lg font-semibold mb-1">✓ Registrar pago</h3>
            <p className="text-xs text-gray-400 mb-4">{pagando.g.proveedor} · {pagando.g.tipo || ''}{pagando.g.numero_cuota ? ` · cuota ${pagando.g.numero_cuota}/${pagando.g.total_cuotas}` : ''} · saldo {soles(saldo(pagando.g))}</p>
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div><label className="text-xs text-gray-400 mb-1 block">¿Cuánto pagó? (S/)</label><input type="number" step="0.01" value={pagando.monto} onChange={e => setPagando({ ...pagando, monto: e.target.value })} className={ic} /></div>
                <div><label className="text-xs text-gray-400 mb-1 block">¿Cuándo pagó?</label><input type="date" value={pagando.fecha_pago} onChange={e => setPagando({ ...pagando, fecha_pago: e.target.value })} className={ic} /></div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">¿Cómo pagó?</label>
                  <select value={pagando.metodo_pago} onChange={e => setPagando({ ...pagando, metodo_pago: e.target.value })} className={ic}>
                    {METODOS_PAGO.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">¿Quién pagó? *</label>
                  <input list="lista-equipo-pago" value={pagando.pagado_por} onChange={e => setPagando({ ...pagando, pagado_por: e.target.value })} className={ic} />
                  <datalist id="lista-equipo-pago">{equipo.map(s => <option key={s} value={s} />)}</datalist>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className="text-xs text-gray-400 mb-1 block">N° de operación</label><input value={pagando.numero_operacion} onChange={e => setPagando({ ...pagando, numero_operacion: e.target.value })} className={ic} /></div>
                {pagando.g.categoria === 'banco' && <div><label className="text-xs text-gray-400 mb-1 block">Interés de este mes (S/)</label><input type="number" step="0.01" value={pagando.interes_mes} onChange={e => setPagando({ ...pagando, interes_mes: e.target.value })} className={ic} /></div>}
              </div>
              <label className="flex items-center gap-2 text-xs text-gray-300">
                <input type="checkbox" checked={pagando.enCaja} onChange={e => setPagando({ ...pagando, enCaja: e.target.checked })} /> Registrar el egreso en Finanzas → Caja
              </label>
            </div>
            <div className="flex gap-3 mt-5">
              <button onClick={() => setPagando(null)} className="flex-1 bg-gray-800 hover:bg-gray-700 py-2 rounded-lg text-sm">Cancelar</button>
              <button onClick={registrarPago} className="flex-1 bg-green-600 hover:bg-green-500 py-2 rounded-lg text-sm font-bold">Confirmar pago 🎉</button>
            </div>
          </div>
        </div>
      )}

      {celebrar && <Celebracion mensaje={celebrar.m} detalle={celebrar.d} onFin={finCelebrar} />}
    </div>
  )
}

function Tarjeta({ titulo, valor, color, sub }: { titulo: string, valor: string, color: string, sub?: string }) {
  return (
    <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
      <p className="text-xs text-gray-400">{titulo}</p>
      <p className={'text-xl font-bold mt-1 ' + color}>{valor}</p>
      {sub && <p className="text-[11px] text-gray-500 mt-0.5">{sub}</p>}
    </div>
  )
}
