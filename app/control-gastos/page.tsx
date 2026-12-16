'use client'
// CONTROL DE GASTOS: deudas y cuotas por pagar (luz, alquiler, banco, personal...).
// Usa la MISMA tabla que Finanzas > Cuentas por pagar (cuentas_pagar): todo lo que se registre
// aquí aparece allá y viceversa. Al pagar, se puede registrar el egreso en Finanzas > Caja.
// Vistas: Lista, Calendario, Tabla (tipo Excel) y Préstamos (cronograma mensual).
import { useEffect, useMemo, useState, useCallback } from 'react'
import Sidebar from '../../components/Sidebar'
import Celebracion from '../../components/Celebracion'
import VistaCalendario from '../../components/gastos/VistaCalendario'
import VistaTabla from '../../components/gastos/VistaTabla'
import VistaPrestamos from '../../components/gastos/VistaPrestamos'
import FormPrestamo, { CAMPOS_PRESTAMO } from '../../components/gastos/FormPrestamo'
import DetallePrestamo from '../../components/gastos/DetallePrestamo'
import { supabase, getEmpresaId } from '../../lib/supabase'
import { useSedes, nombreSede, soles, fechaCorta, hoyISO, r2, METODOS_PAGO, MESES } from '../../lib/negocio'
import { CATEGORIAS_GASTO, categoriaPorKey, ACENTO, CampoGasto, CuotaPrestamo, estaPagadoGasto, saldoGasto, totalGasto, pagadoGasto, etiquetaGasto, sumarMesesISO } from '../../lib/gastos'

const sumarDias = (iso: string, d: number) => { const x = new Date(iso + 'T12:00:00'); x.setDate(x.getDate() + d); return x.toISOString().split('T')[0] }
const diasEntre = (a: string, b: string) => Math.round((new Date(b + 'T12:00:00').getTime() - new Date(a + 'T12:00:00').getTime()) / 86400000)
const normal = (s: any) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const nombreMes = (ym?: string) => { if (!ym) return ''; const [y, m] = ym.split('-'); return m ? `${MESES[Number(m) - 1]} ${y}` : ym }

// Datos que cambian cada mes y no se copian del pago anterior
const NO_COPIAR = ['mes_servicio', 'periodo', 'consumo_kwh', 'consumo_m3', 'bonos', 'descuentos', 'interes_mes', 'campania', 'trabajo', 'factura', 'formulario', ...CAMPOS_PRESTAMO]

type Modo = 'lista' | 'calendario' | 'tabla' | 'prestamos'
type Estado = 'todos' | 'porpagar' | 'pagados' | 'atrasados'

const FORM_VACIO = {
  id: '', categoria: '', proveedor: '', producto: '', total: '', fecha_vencimiento: '', periodo: '',
  sede_id: '', responsable: '', comentario: '', detalle: {} as Record<string, any>,
  repetir: false, repeticiones: 12, nombre_categoria: '', campos_extra: [] as { label: string, valor: string }[],
  // Solo para "gasto ya pagado"
  fecha_pago: '', metodo_pago: 'transferencia', pagado_por: '', numero_operacion: '', enCaja: true,
}

export default function ControlGastos() {
  const [menuAbierto, setMenuAbierto] = useState(false)
  const [empresaId, setEmpresaId] = useState<string | null>(null)
  const [cargando, setCargando] = useState(true)
  const [gastos, setGastos] = useState<any[]>([])
  const [equipo, setEquipo] = useState<string[]>([])
  const [yo, setYo] = useState<{ nombre: string, sede_id: string | null }>({ nombre: '', sede_id: null })
  const sedes = useSedes()
  const hoy = hoyISO()
  const mes = hoy.slice(0, 7)
  const [modo, setModo] = useState<Modo>('lista')
  const [mesVista, setMesVista] = useState(mes)
  const [estado, setEstado] = useState<Estado>('porpagar')
  const [catFiltro, setCatFiltro] = useState('')
  const [filtros, setFiltros] = useState({ texto: '', sede: '', desde: '', hasta: '', responsable: '' })
  const [mostrarFiltros, setMostrarFiltros] = useState(false)
  const [paso, setPaso] = useState<'cerrado' | 'inicio' | 'tipo' | 'form'>('cerrado')
  const [registro, setRegistro] = useState<'pagado' | 'nuevo'>('nuevo')
  const [form, setForm] = useState<any>({ ...FORM_VACIO })
  const [crono, setCrono] = useState<CuotaPrestamo[]>([])
  const [guardando, setGuardando] = useState(false)
  const [pagando, setPagando] = useState<any>(null)
  const [prestamoSel, setPrestamoSel] = useState<string | null>(null)
  const [celebrar, setCelebrar] = useState<{ m: string, d?: string } | null>(null)
  const [recienPagado, setRecienPagado] = useState<string | null>(null)
  const finCelebrar = useCallback(() => setCelebrar(null), [])

  useEffect(() => {
    const m = localStorage.getItem('gastos_modo') as Modo | null
    if (m && ['lista', 'calendario', 'tabla', 'prestamos'].includes(m)) cambiarModo(m)
    iniciar()
  }, [])

  const cambiarModo = (m: Modo) => {
    setModo(m)
    localStorage.setItem('gastos_modo', m)
    // En calendario y tabla conviene ver pagados y pendientes juntos
    if (m !== 'lista') setEstado(e => e === 'porpagar' ? 'todos' : e)
  }

  const iniciar = async () => {
    const eid = await getEmpresaId()
    setEmpresaId(eid)
    if (!eid) { setCargando(false); return }
    const [g, eq, u] = await Promise.all([
      supabase.from('cuentas_pagar').select('*').eq('empresa_id', eid).order('fecha_vencimiento', { ascending: true, nullsFirst: false }),
      supabase.from('usuarios_empresas').select('nombres, apellidos, user_id, sede_id').eq('empresa_id', eid).eq('activo', true),
      supabase.auth.getUser(),
    ])
    if (g.error) alert('Error cargando gastos: ' + g.error.message)
    setGastos(g.data || [])
    const lista = eq.data || []
    setEquipo(lista.map((x: any) => `${x.nombres || ''} ${x.apellidos || ''}`.trim()).filter(Boolean))
    const mio = lista.find((x: any) => x.user_id === u.data.user?.id)
    if (mio) setYo({ nombre: `${mio.nombres || ''} ${mio.apellidos || ''}`.trim(), sede_id: mio.sede_id || null })
    setCargando(false)
  }

  const estaPagado = estaPagadoGasto
  const saldo = saldoGasto
  const total = totalGasto
  const pagadoDe = pagadoGasto
  const atrasado = (g: any) => !estaPagado(g) && g.fecha_vencimiento && g.fecha_vencimiento < hoy
  const sedeNombre = (id?: string) => id ? nombreSede(sedes, id) : 'General'

  const nombresPersonalizados = useMemo(() => [...new Set(gastos.filter(g => g.categoria === 'otro' && g.detalle?.nombre_categoria).map(g => g.detalle.nombre_categoria))], [gastos])

  // Filtros comunes (texto, sucursal, encargado, fechas). La categoría y el estado se aplican aparte.
  const pasaFiltrosBase = (g: any) => {
    const t = normal(filtros.texto)
    return (!t || normal(`${g.proveedor} ${g.producto} ${g.tipo} ${g.comentario} ${g.detalle?.nombre_categoria || ''} ${g.responsable || ''}`).includes(t)) &&
      (!filtros.sede || (filtros.sede === 'general' ? !g.sede_id : g.sede_id === filtros.sede)) &&
      (!filtros.responsable || normal(`${g.responsable} ${g.pagado_por}`).includes(normal(filtros.responsable))) &&
      (!filtros.desde || (g.fecha_vencimiento || '') >= filtros.desde) &&
      (!filtros.hasta || (g.fecha_vencimiento || '') <= filtros.hasta)
  }
  const pasaEstado = (g: any) => estado === 'todos' || (estado === 'pagados' ? estaPagado(g) : estado === 'atrasados' ? atrasado(g) : !estaPagado(g))
  const base = gastos.filter(pasaFiltrosBase)
  const filtrados = base.filter(g => (!catFiltro || (g.categoria || 'otro') === catFiltro) && pasaEstado(g))
    .sort((a, b) => estado === 'pagados'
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

  // Resumen del mes (respeta sucursal y categoría elegidas)
  const paraResumen = base.filter(g => !catFiltro || (g.categoria || 'otro') === catFiltro)
  const delMes = paraResumen.filter(g => (g.fecha_vencimiento || '').slice(0, 7) === mes)
  const totalMes = delMes.reduce((s, g) => s + total(g), 0)
  const pagadoMes = delMes.reduce((s, g) => s + Math.min(pagadoDe(g), total(g)), 0)
  const progreso = totalMes > 0 ? Math.round((pagadoMes / totalMes) * 100) : 0
  const totalAtrasado = paraResumen.filter(atrasado).reduce((s, g) => s + saldo(g), 0)
  const proximos7 = paraResumen.filter(g => !estaPagado(g) && g.fecha_vencimiento && g.fecha_vencimiento >= hoy && g.fecha_vencimiento <= sumarDias(hoy, 7))
  const deudaTotal = paraResumen.filter(g => !estaPagado(g)).reduce((s, g) => s + saldo(g), 0)

  // Resumen de UN tipo de gasto (cuando se filtra por categoría)
  const resumenCat = useMemo(() => {
    if (!catFiltro) return null
    const lista = base.filter(g => (g.categoria || 'otro') === catFiltro)
    const anio = hoy.slice(0, 4)
    const pagadosAnio = lista.filter(g => estaPagado(g) && (g.fecha_pago || g.fecha_vencimiento || '').slice(0, 4) === anio)
    const porMes: Record<string, number> = {}
    lista.filter(estaPagado).forEach(g => { const k = (g.periodo || g.fecha_pago || g.fecha_vencimiento || '').slice(0, 7); if (k) porMes[k] = (porMes[k] || 0) + total(g) })
    const ultimos = Object.keys(porMes).sort().slice(-6)
    const ultimo = lista.filter(estaPagado).sort((a, b) => String(b.fecha_pago || '').localeCompare(String(a.fecha_pago || '')))[0]
    return {
      cat: categoriaPorKey(catFiltro), cantidad: lista.length,
      pagadoAnio: pagadosAnio.reduce((s, g) => s + total(g), 0),
      pendiente: lista.filter(g => !estaPagado(g)).reduce((s, g) => s + saldo(g), 0),
      promedio: ultimos.length ? ultimos.reduce((s, k) => s + porMes[k], 0) / ultimos.length : 0,
      barras: ultimos.map(k => ({ k, v: porMes[k] })), ultimo,
    }
  }, [catFiltro, gastos, filtros])

  // ---------- Agregar / editar ----------
  const sedeDefecto = () => sedes.length === 1 ? sedes[0].id : (yo.sede_id || '')
  const abrirNuevo = () => { setForm({ ...FORM_VACIO, fecha_vencimiento: hoy, periodo: mes, sede_id: sedeDefecto(), fecha_pago: hoy, pagado_por: yo.nombre }); setCrono([]); setPaso('inicio') }
  const elegirRegistro = (r: 'pagado' | 'nuevo') => { setRegistro(r); setPaso('tipo') }
  const elegirTipo = (key: string, reg: 'pagado' | 'nuevo' = registro) => {
    const c = categoriaPorKey(key)
    // Se copian los datos del último gasto del mismo tipo (proveedor, suministro, sucursal...)
    const ultimo = key !== 'otro' && key !== 'banco' ? [...gastos].filter(g => g.categoria === key).sort((a, b) => String(b.fecha_vencimiento || '').localeCompare(String(a.fecha_vencimiento || '')))[0] : null
    const copia: Record<string, any> = {}
    if (ultimo?.detalle) Object.entries(ultimo.detalle).forEach(([k, v]) => { if (!NO_COPIAR.includes(k)) copia[k] = v })
    setForm((f: any) => ({
      ...f, categoria: key, repetir: false,
      proveedor: (f.categoria === key ? f.proveedor : '') || ultimo?.proveedor || '',
      sede_id: f.sede_id || ultimo?.sede_id || '',
      responsable: f.responsable || ultimo?.responsable || '',
      metodo_pago: ultimo?.metodo_pago || f.metodo_pago,
      detalle: { ...copia, ...(c.campos.some(x => x.key === 'mes_servicio') ? { mes_servicio: mes } : {}), ...(c.campos.some(x => x.key === 'periodo') && reg === 'pagado' ? { periodo: mes } : {}) },
      ultimoRef: ultimo ? { monto: ultimo.total, mes: ultimo.periodo || (ultimo.fecha_vencimiento || '').slice(0, 7) } : null,
    }))
    setRegistro(reg)
    setPaso('form')
  }
  const abrirEditar = (g: any) => {
    const det = { ...(g.detalle || {}) }
    setRegistro('nuevo')
    setForm({
      ...FORM_VACIO, id: g.id, categoria: g.categoria || 'otro', proveedor: g.proveedor || '', producto: g.producto || '',
      total: String(g.total ?? ''), fecha_vencimiento: g.fecha_vencimiento || '', periodo: g.periodo || '', sede_id: g.sede_id || '',
      responsable: g.responsable || '', comentario: g.comentario || '', detalle: det,
      nombre_categoria: det.nombre_categoria || (g.categoria ? '' : g.tipo || ''), campos_extra: det.campos_extra || [],
      pagado: g.pagado, fecha_pago_ant: g.fecha_pago, pagado_por_ant: g.pagado_por,
    })
    setPaso('form')
  }

  const cat = categoriaPorKey(form.categoria)
  const setDet = (k: string, v: any) => setForm((f: any) => ({ ...f, detalle: { ...f.detalle, [k]: v } }))
  const esPrestamoNuevo = form.categoria === 'banco' && !form.id && registro === 'nuevo'
  const camposVisibles = esPrestamoNuevo ? cat.campos.filter(c => !CAMPOS_PRESTAMO.includes(c.key)) : cat.campos

  const guardar = async () => {
    if (!form.proveedor.trim()) { alert(`Completa: ${cat.acreedor}`); return }
    if (form.categoria === 'otro' && !form.nombre_categoria.trim()) { alert('Escribe el nombre del gasto personalizado'); return }
    if (esPrestamoNuevo) {
      if (!crono.length) { alert('Completa el monto, el N° de cuotas y la fecha de la 1ra cuota para generar el cronograma'); return }
      if (crono.some(c => !c.fecha || !(Number(c.monto) > 0))) { alert('Revisa el cronograma: cada cuota necesita fecha y monto'); return }
    } else if (registro === 'pagado' && !form.id) {
      if (!(Number(form.total) > 0)) { alert('Ingresa cuánto pagaste'); return }
      if (!form.fecha_pago) { alert('¿Cuándo pagaste?'); return }
      if (!form.pagado_por.trim()) { alert('¿Quién pagó?'); return }
    } else {
      if (!(Number(form.total) > 0)) { alert('Ingresa el monto a pagar'); return }
      if (!form.fecha_vencimiento) { alert('Ingresa la fecha de pago (vencimiento)'); return }
    }
    setGuardando(true)
    const detalle = { ...form.detalle }
    if (form.categoria === 'otro') { detalle.nombre_categoria = form.nombre_categoria.trim(); detalle.campos_extra = form.campos_extra.filter((c: any) => c.label) }
    const tipoTexto = form.categoria === 'otro' ? form.nombre_categoria.trim() : cat.label
    const comun: any = {
      empresa_id: empresaId, categoria: form.categoria, tipo: tipoTexto, proveedor: form.proveedor.trim(),
      producto: form.producto || tipoTexto, detalle,
      periodo: form.periodo || null, sede_id: form.sede_id || null, responsable: form.responsable || null,
      comentario: form.comentario || null,
    }
    let error: any = null
    let pagadoAhora: any = null
    let nuevoPrestamo: string | null = null
    if (form.id) {
      const ant = gastos.find(g => g.id === form.id)
      const pend = r2(Number(form.total) - (Number(ant?.pagado) || 0))
      const r = await supabase.from('cuentas_pagar').update({ ...comun, total: Number(form.total), fecha_vencimiento: form.fecha_vencimiento, pendiente: Math.max(0, pend), estado: pend <= 0.009 ? 'pagado' : (Number(ant?.pagado) > 0 ? 'parcial' : 'pendiente') }).eq('id', form.id).select().single()
      error = r.error
      if (!error) setGastos(prev => prev.map(g => g.id === form.id ? r.data : g))
    } else if (esPrestamoNuevo) {
      // Préstamo: una fila por cuota del cronograma
      const grupo = crypto.randomUUID()
      const n = crono.length
      detalle.fecha_fin = crono[n - 1].fecha
      const filas = crono.map((c, i) => ({
        ...comun, detalle: { ...detalle, interes_mes: Number(c.interes) || 0 }, total: Number(c.monto),
        fecha_vencimiento: c.fecha, periodo: c.fecha.slice(0, 7), tipo_igv: 'incluido',
        grupo_id: grupo, numero_cuota: i + 1, total_cuotas: n,
        // Cuotas que ya se pagaron antes de registrar el préstamo
        ...(c.pagada
          ? { pagado: Number(c.monto), pendiente: 0, estado: 'pagado', fecha_pago: c.fecha }
          : { pagado: 0, pendiente: Number(c.monto), estado: 'pendiente' }),
      }))
      const r = await supabase.from('cuentas_pagar').insert(filas).select()
      error = r.error
      if (!error) { setGastos(prev => [...prev, ...(r.data || [])]); nuevoPrestamo = grupo }
    } else if (registro === 'pagado') {
      // Gasto que YA se pagó (luz, agua... el monto varía cada mes)
      const m = Number(form.total)
      const r = await supabase.from('cuentas_pagar').insert([{
        ...comun, total: m, pagado: m, pendiente: 0, estado: 'pagado', tipo_igv: 'incluido',
        fecha_vencimiento: form.fecha_pago, periodo: form.periodo || form.fecha_pago.slice(0, 7),
        fecha_pago: form.fecha_pago, metodo_pago: form.metodo_pago, pagado_por: form.pagado_por.trim(), numero_operacion: form.numero_operacion || null,
      }]).select().single()
      error = r.error
      if (!error) {
        setGastos(prev => [...prev, r.data])
        pagadoAhora = r.data
        if (form.enCaja) {
          const { error: e2 } = await supabase.from('caja').insert([{
            empresa_id: empresaId, sede_id: form.sede_id || null, gasto_id: r.data.id, tipo: 'egreso', monto: m, metodo_pago: form.metodo_pago,
            cliente_nombre: form.proveedor.trim(), fecha: new Date(form.fecha_pago + 'T12:00:00').toISOString(),
            concepto: `Pago ${tipoTexto}${form.periodo ? ` ${nombreMes(form.periodo)}` : ''} - pagó ${form.pagado_por.trim()}`,
          }])
          if (e2) alert('El gasto se guardó, pero no se pudo anotar en Caja: ' + e2.message)
        }
      }
    } else {
      // Gasto nuevo por pagar. Repetir cada mes (alquiler, internet...): una fila por mes
      const n = form.repetir ? Math.max(1, Math.min(120, Number(form.repeticiones) || 1)) : 1
      const grupo = n > 1 ? crypto.randomUUID() : null
      const filas = Array.from({ length: n }, (_, i) => {
        const venc = sumarMesesISO(form.fecha_vencimiento, i)
        const det = { ...detalle }
        if (det.mes_servicio && i > 0) det.mes_servicio = sumarMesesISO(det.mes_servicio + '-15', i).slice(0, 7)
        return {
          ...comun, detalle: det, total: Number(form.total), fecha_vencimiento: venc, periodo: n > 1 ? venc.slice(0, 7) : comun.periodo,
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
    if (nuevoPrestamo) { cambiarModo('prestamos'); setPrestamoSel(nuevoPrestamo) }
    if (pagadoAhora) {
      setRecienPagado(pagadoAhora.id)
      setTimeout(() => setRecienPagado(null), 3500)
      setCelebrar({ m: '¡Gasto registrado! ✅', d: `${pagadoAhora.proveedor} · ${soles(pagadoAhora.total)}` })
    }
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
    g, monto: saldo(g), fecha_pago: hoy, metodo_pago: g.metodo_pago || 'transferencia', pagado_por: g.responsable || yo.nombre || '',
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

  // Desmarcar: vuelve a "por pagar" y borra el egreso que se anotó en Caja por ese gasto
  const desmarcarPago = async (g: any) => {
    if (!confirm(`¿Marcar "${g.proveedor} · ${soles(g.total)}" como NO pagado?\nSe borrará el registro del pago${g.fecha_pago ? ` del ${fechaCorta(g.fecha_pago)}` : ''} y su egreso en Caja.`)) return
    const { data, error } = await supabase.from('cuentas_pagar').update({
      pagado: 0, pendiente: total(g), estado: 'pendiente', fecha_pago: null, metodo_pago: null, pagado_por: null, numero_operacion: null,
    }).eq('id', g.id).select().single()
    if (error) { alert('No se pudo desmarcar: ' + error.message); return }
    const { error: e2 } = await supabase.from('caja').delete().eq('empresa_id', empresaId).eq('gasto_id', g.id)
    if (e2) alert('Se desmarcó, pero no se pudo borrar el egreso en Caja: ' + e2.message)
    setGastos(prev => prev.map(x => x.id === g.id ? data : x))
  }

  // ---------- Préstamo completo ----------
  const verPrestamo = (g: any) => setPrestamoSel(g.grupo_id || g.id)
  const cuotasPrestamo = prestamoSel ? gastos.filter(g => g.categoria === 'banco' && (g.grupo_id || g.id) === prestamoSel) : []

  const guardarDatosPrestamo = async (cambios: any) => {
    const res = await Promise.all(cuotasPrestamo.map(c => supabase.from('cuentas_pagar').update({
      proveedor: cambios.proveedor, producto: cambios.producto || c.producto, sede_id: cambios.sede_id, responsable: cambios.responsable,
      comentario: cambios.comentario, detalle: { ...(c.detalle || {}), ...cambios.detalle },
    }).eq('id', c.id).select().single()))
    const err = res.find(r => r.error)
    if (err) { alert('No se guardó: ' + err.error!.message); return false }
    const nuevos = new Map(res.map(r => [r.data.id, r.data]))
    setGastos(prev => prev.map(g => nuevos.get(g.id) || g))
    return true
  }

  const eliminarPrestamo = async () => {
    const pagadas = cuotasPrestamo.filter(estaPagado).length
    if (!confirm(`¿Eliminar el préstamo de ${cuotasPrestamo[0]?.proveedor} con sus ${cuotasPrestamo.length} cuotas?${pagadas ? `\n(${pagadas} ya están pagadas; sus egresos en Caja se mantienen)` : ''}\nNo se puede deshacer.`)) return
    const ids = cuotasPrestamo.map(c => c.id)
    const { error } = await supabase.from('cuentas_pagar').delete().in('id', ids)
    if (error) { alert('No se pudo eliminar: ' + error.message); return }
    setGastos(prev => prev.filter(g => !ids.includes(g.id)))
    setPrestamoSel(null)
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

  const selectorSede = (
    <div>
      <label className="text-xs text-gray-400 mb-1 block">Sucursal *</label>
      <select value={form.sede_id} onChange={e => setForm({ ...form, sede_id: e.target.value })} className={ic}>
        <option value="">General (toda la empresa)</option>
        {sedes.map(s => <option key={s.id} value={s.id}>📍 {s.nombre}</option>)}
      </select>
    </div>
  )

  const MODOS: [Modo, string][] = [['lista', '📋 Lista'], ['calendario', '📅 Calendario'], ['tabla', '📊 Tabla'], ['prestamos', '🏦 Préstamos']]
  const hayFiltros = !!(filtros.texto || filtros.sede || filtros.desde || filtros.hasta || filtros.responsable || catFiltro)

  return (
    <div className="flex h-screen bg-gray-950 text-white">
      <Sidebar menuAbierto={menuAbierto} setMenuAbierto={setMenuAbierto} />
      <div className="flex-1 overflow-auto">
        <div className="border-b border-gray-800 px-4 md:px-8 py-4 flex justify-between items-center gap-2">
          <div className="flex items-center gap-3">
            <button onClick={() => setMenuAbierto(!menuAbierto)} className="md:hidden text-gray-400 hover:text-white text-xl">☰</button>
            <div>
              <h2 className="text-lg font-semibold">Control de gastos</h2>
              <p className="text-xs md:text-sm text-gray-400 hidden sm:block">Deudas, pagos y préstamos · conectado con Finanzas → Cuentas por pagar y Caja</p>
            </div>
          </div>
          <button onClick={abrirNuevo} className="bg-blue-600 hover:bg-blue-700 px-4 py-2 rounded-lg text-sm whitespace-nowrap">+ Agregar gasto</button>
        </div>

        <div className="p-4 md:p-6 space-y-4">
          {/* Progreso del mes */}
          {modo !== 'prestamos' && (
            <>
              <div className="bg-gray-900 border border-gray-800 rounded-2xl p-5">
                <div className="flex flex-wrap justify-between items-end gap-3">
                  <div>
                    <p className="text-xs text-gray-400">Gastos de {nombreMes(mes)}{catFiltro ? ` · ${categoriaPorKey(catFiltro).label}` : ''}{filtros.sede ? ` · ${filtros.sede === 'general' ? 'General' : sedeNombre(filtros.sede)}` : ''}</p>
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
            </>
          )}

          {/* Vistas */}
          <div className="flex flex-wrap items-center gap-2 justify-between">
            <div className="flex bg-gray-900 border border-gray-800 rounded-xl p-1 overflow-x-auto">
              {MODOS.map(([k, l]) => (
                <button key={k} onClick={() => cambiarModo(k)} className={'px-3 md:px-4 py-1.5 rounded-lg text-sm whitespace-nowrap transition-colors ' + (modo === k ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-white')}>{l}</button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <select value={filtros.sede} onChange={e => setFiltros({ ...filtros, sede: e.target.value })} className="bg-gray-900 border border-gray-800 rounded-lg px-2 py-1.5 text-sm focus:outline-none focus:border-blue-500">
                <option value="">📍 Todas las sucursales</option>
                <option value="general">General (sin sucursal)</option>
                {sedes.map(s => <option key={s.id} value={s.id}>{s.nombre}</option>)}
              </select>
              <button onClick={() => setMostrarFiltros(!mostrarFiltros)} className={'px-3 py-1.5 rounded-lg text-sm ' + (mostrarFiltros ? 'bg-blue-600' : 'bg-gray-800 hover:bg-gray-700')}>🔍 Más filtros</button>
            </div>
          </div>

          {/* Categorías: ver cada tipo de gasto por separado */}
          {modo !== 'prestamos' && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              <button onClick={() => setCatFiltro('')} className={'px-3 py-1.5 rounded-full text-xs whitespace-nowrap border ' + (!catFiltro ? 'bg-blue-600 border-blue-500' : 'bg-gray-900 border-gray-800 text-gray-400')}>Todos los tipos</button>
              {CATEGORIAS_GASTO.filter(c => gastos.some(g => (g.categoria || 'otro') === c.key)).map(c => {
                const pend = base.filter(g => (g.categoria || 'otro') === c.key && !estaPagado(g)).length
                return (
                  <button key={c.key} onClick={() => setCatFiltro(catFiltro === c.key ? '' : c.key)} className={'px-3 py-1.5 rounded-full text-xs whitespace-nowrap border ' + (catFiltro === c.key ? 'bg-blue-600 border-blue-500' : 'bg-gray-900 border-gray-800 text-gray-300')}>
                    {c.icono} {c.label}{pend ? <span className={catFiltro === c.key ? 'text-blue-100' : 'text-yellow-400'}> · {pend}</span> : null}
                  </button>
                )
              })}
            </div>
          )}

          {mostrarFiltros && (
            <div className="bg-gray-900 border border-gray-800 rounded-xl p-3 grid grid-cols-2 md:grid-cols-6 gap-2">
              <input placeholder="Buscar empresa, descripción..." value={filtros.texto} onChange={e => setFiltros({ ...filtros, texto: e.target.value })} className={ic + ' col-span-2'} />
              <input placeholder="Encargado / quién pagó" value={filtros.responsable} onChange={e => setFiltros({ ...filtros, responsable: e.target.value })} className={ic} />
              <div><input type="date" title="Vence desde" value={filtros.desde} onChange={e => setFiltros({ ...filtros, desde: e.target.value })} className={ic} /><p className="text-[10px] text-gray-500 mt-0.5">Desde</p></div>
              <div><input type="date" title="Vence hasta" value={filtros.hasta} onChange={e => setFiltros({ ...filtros, hasta: e.target.value })} className={ic} /><p className="text-[10px] text-gray-500 mt-0.5">Hasta</p></div>
              <select value={estado} onChange={e => setEstado(e.target.value as Estado)} className={ic}>
                <option value="todos">Todos los estados</option>
                <option value="porpagar">Por pagar</option>
                <option value="atrasados">Atrasados</option>
                <option value="pagados">Pagados</option>
              </select>
              {hayFiltros && <button onClick={() => { setFiltros({ texto: '', sede: '', desde: '', hasta: '', responsable: '' }); setCatFiltro('') }} className="bg-gray-700 hover:bg-gray-600 rounded-lg text-xs py-2 col-span-2 md:col-span-6">Limpiar filtros</button>}
            </div>
          )}

          {/* Resumen del tipo elegido */}
          {resumenCat && modo !== 'prestamos' && (() => {
            const ac = ACENTO[resumenCat.cat.color] || ACENTO.gray
            const max = Math.max(1, ...resumenCat.barras.map(b => b.v))
            return (
              <div className={'rounded-xl border p-4 flex flex-wrap gap-4 items-center justify-between ' + ac.fondo + ' ' + ac.borde}>
                <div className="flex items-center gap-3">
                  <span className="text-3xl">{resumenCat.cat.icono}</span>
                  <div>
                    <p className="font-semibold">{resumenCat.cat.label}</p>
                    <p className="text-[11px] text-gray-300">{resumenCat.cantidad} registro(s){resumenCat.ultimo ? ` · último pago ${soles(resumenCat.ultimo.total)} el ${fechaCorta(resumenCat.ultimo.fecha_pago)}` : ''}</p>
                  </div>
                </div>
                <div className="flex gap-5 text-xs">
                  <div><p className="text-gray-400">Pagado en {hoy.slice(0, 4)}</p><p className="font-bold text-green-400 text-sm">{soles(resumenCat.pagadoAnio)}</p></div>
                  <div><p className="text-gray-400">Pendiente</p><p className="font-bold text-yellow-300 text-sm">{soles(resumenCat.pendiente)}</p></div>
                  <div><p className="text-gray-400">Promedio mensual</p><p className="font-bold text-sm">{soles(resumenCat.promedio)}</p></div>
                </div>
                {resumenCat.barras.length > 1 && (
                  <div className="flex items-end gap-1 h-12" title="Lo pagado en los últimos meses">
                    {resumenCat.barras.map(b => (
                      <div key={b.k} className="flex flex-col items-center gap-0.5">
                        <div className="w-6 rounded-t bg-white/40" style={{ height: Math.max(3, b.v / max * 36) }} title={`${nombreMes(b.k)}: ${soles(b.v)}`} />
                        <span className="text-[9px] text-gray-400">{MESES[Number(b.k.slice(5)) - 1]?.slice(0, 3)}</span>
                      </div>
                    ))}
                  </div>
                )}
                <button onClick={() => { abrirNuevo(); elegirTipo(resumenCat.cat.key, 'pagado') }} className="bg-green-600 hover:bg-green-500 text-xs font-semibold px-3 py-1.5 rounded-lg">✅ Registrar pago de {resumenCat.cat.label.toLowerCase()}</button>
              </div>
            )
          })()}

          {cargando ? <p className="text-center text-gray-400 py-12">Cargando...</p> : modo === 'calendario' ? (
            <VistaCalendario gastos={filtrados} mes={mesVista} setMes={setMesVista} onPagar={abrirPago} onDesmarcar={desmarcarPago} onEditar={abrirEditar} onVerPrestamo={verPrestamo} nombreSede={sedeNombre} />
          ) : modo === 'tabla' ? (
            <VistaTabla gastos={filtrados} mes={mesVista} setMes={setMesVista} onPagar={abrirPago} onDesmarcar={desmarcarPago} onEditar={abrirEditar} onEliminar={eliminar} onVerPrestamo={verPrestamo} nombreSede={sedeNombre} />
          ) : modo === 'prestamos' ? (
            <VistaPrestamos gastos={base} onPagar={abrirPago} onDesmarcar={desmarcarPago} onEditar={abrirEditar} onVerPrestamo={verPrestamo} nombreSede={sedeNombre}
              onNuevo={() => { abrirNuevo(); elegirTipo('banco', 'nuevo') }} />
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                {([['porpagar', '⏳ Por pagar'], ['atrasados', '🔴 Atrasados'], ['pagados', '✅ Pagados'], ['todos', '📋 Todos']] as const).map(([k, l]) => (
                  <button key={k} onClick={() => setEstado(k)} className={'px-3 py-1.5 rounded-lg text-xs ' + (estado === k ? 'bg-blue-600' : 'bg-gray-900 text-gray-400 hover:bg-gray-800')}>{l}</button>
                ))}
                <input placeholder="Buscar empresa, a quién se le debe, descripción..." value={filtros.texto} onChange={e => setFiltros({ ...filtros, texto: e.target.value })} className="flex-1 min-w-56 bg-gray-900 border border-gray-800 rounded-lg px-3 py-1.5 text-sm focus:outline-none focus:border-blue-500" />
              </div>
              {grupos.length === 0 ? (
                <div className="text-center py-16 bg-gray-900 border border-gray-800 rounded-xl">
                  <p className="text-5xl mb-3">{estado === 'porpagar' ? '🌿' : '📭'}</p>
                  <p className="text-sm text-gray-300">{estado === 'porpagar' ? (gastos.length ? '¡Estás al día! No hay pagos pendientes con estos filtros.' : 'Aún no registras gastos. Empieza con “+ Agregar gasto”.') : 'No hay registros con estos filtros.'}</p>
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
                                  <p className={'text-xs ' + ac.texto}>{etiquetaGasto(g)}{g.numero_cuota ? ` · cuota ${g.numero_cuota}/${g.total_cuotas}` : ''}{g.producto && g.producto !== g.tipo ? ` · ${g.producto}` : ''}</p>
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
                                  <p className="text-xs text-green-300">💚 Pagó <b>{g.pagado_por || '-'}</b> · {METODOS_PAGO.find(m => m.value === g.metodo_pago)?.label || g.metodo_pago || '-'} · {fechaCorta(g.fecha_pago)}{g.numero_operacion ? ` · Op. ${g.numero_operacion}` : ''}{g.sede_id ? ` · 📍 ${sedeNombre(g.sede_id)}` : ''}</p>
                                ) : (
                                  <p className={'text-xs ' + (dias === null ? 'text-gray-500' : dias < 0 ? 'text-red-400 font-semibold' : dias <= 3 ? 'text-yellow-300' : 'text-gray-400')}>
                                    📅 {fechaCorta(g.fecha_vencimiento)} · {dias === null ? 'sin fecha' : dias < 0 ? `atrasado ${-dias} día(s)` : dias === 0 ? '¡vence hoy!' : `vence en ${dias} día(s)`}
                                    {g.responsable ? ` · 👤 ${g.responsable}` : ''}{g.sede_id ? ` · 📍 ${sedeNombre(g.sede_id)}` : ''}
                                  </p>
                                )}
                                <div className="flex items-center gap-2">
                                  {!pagado && <button onClick={() => abrirPago(g)} className="bg-green-600 hover:bg-green-500 text-white text-xs font-semibold px-3 py-1.5 rounded-lg">✓ Marcar pagado</button>}
                                  {g.categoria === 'banco' && <button onClick={() => verPrestamo(g)} title="Ver el préstamo completo" className="text-[11px] bg-blue-600/20 text-blue-300 border border-blue-800 hover:bg-blue-600/40 px-2 py-1 rounded-lg">🏦 Ver préstamo</button>}
                                  {pagado && <button onClick={() => desmarcarPago(g)} title="Marcar como NO pagado" className="text-[11px] text-gray-400 hover:text-red-300">↩ No pagado</button>}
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
            </>
          )}
        </div>
      </div>

      {prestamoSel && cuotasPrestamo.length > 0 && (
        <DetallePrestamo key={prestamoSel} cuotas={cuotasPrestamo} sedes={sedes} equipo={equipo} onCerrar={() => setPrestamoSel(null)}
          onPagar={abrirPago} onDesmarcar={desmarcarPago} onEditarCuota={abrirEditar} onGuardarDatos={guardarDatosPrestamo} onEliminar={eliminarPrestamo} />
      )}

      {/* Paso 0: ¿pagado o nuevo? */}
      {paso === 'inicio' && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4" onClick={() => setPaso('cerrado')}>
          <div className="bg-gray-900 border border-gray-700 rounded-xl p-6 w-full max-w-xl" onClick={e => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-1">
              <h3 className="text-lg font-semibold">¿Qué quieres registrar?</h3>
              <button onClick={() => setPaso('cerrado')} className="text-gray-400 hover:text-white text-xl">✕</button>
            </div>
            <p className="text-xs text-gray-400 mb-4">Elige una opción</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button onClick={() => elegirRegistro('pagado')} className="text-left rounded-xl border border-green-700 bg-green-950/40 hover:bg-green-900/40 p-4 transition-colors">
                <span className="text-3xl">✅</span>
                <p className="font-semibold mt-2">Gasto pagado</p>
                <p className="text-xs text-gray-400 mt-1">Un pago que <b>ya hiciste</b>. Ideal para luz, agua, teléfono… donde el monto cambia cada mes. Se guarda directo como pagado.</p>
              </button>
              <button onClick={() => elegirRegistro('nuevo')} className="text-left rounded-xl border border-blue-700 bg-blue-950/40 hover:bg-blue-900/40 p-4 transition-colors">
                <span className="text-3xl">🗓️</span>
                <p className="font-semibold mt-2">Gasto nuevo</p>
                <p className="text-xs text-gray-400 mt-1">Algo que <b>tienes que pagar</b>: alquiler, préstamo, una deuda. Puede repetirse cada mes y te avisa cuando vence.</p>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Paso 1: elegir tipo */}
      {paso === 'tipo' && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-700 rounded-xl p-6 w-full max-w-2xl max-h-[95vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-1">
              <h3 className="text-lg font-semibold">{registro === 'pagado' ? '✅ ¿Qué pagaste?' : '🗓️ ¿Qué gasto vas a agregar?'}</h3>
              <div className="flex items-center gap-3">
                <button onClick={() => setPaso('inicio')} className="text-xs text-blue-400">← Volver</button>
                <button onClick={() => setPaso('cerrado')} className="text-gray-400 hover:text-white text-xl">✕</button>
              </div>
            </div>
            <p className="text-xs text-gray-400 mb-4">Elige el tipo de gasto y te pediremos los datos que corresponden.</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2">
              {[...CATEGORIAS_GASTO].sort((a, b) => registro === 'pagado' ? Number(!!b.recurrente) - Number(!!a.recurrente) : 0).map(c => {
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
            <div className="flex justify-between items-center mb-4 gap-2">
              <div>
                <h3 className="text-lg font-semibold">{cat.icono} {form.id ? 'Editar' : registro === 'pagado' ? 'Gasto pagado' : esPrestamoNuevo ? 'Nuevo préstamo' : 'Gasto nuevo'}: {form.categoria === 'otro' ? (form.nombre_categoria || 'personalizado') : cat.label}</h3>
                {!form.id && form.ultimoRef && <p className="text-[11px] text-gray-400">Datos copiados del último registro · último monto {soles(form.ultimoRef.monto)}{form.ultimoRef.mes ? ` (${nombreMes(form.ultimoRef.mes)})` : ''}</p>}
              </div>
              <div className="flex items-center gap-3">
                {!form.id && <button onClick={() => setPaso('tipo')} className="text-xs text-blue-400 whitespace-nowrap">Cambiar tipo</button>}
                <button onClick={() => setPaso('cerrado')} className="text-gray-400 hover:text-white text-xl">✕</button>
              </div>
            </div>
            <div className="space-y-4">
              {form.categoria === 'otro' && (
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">Nombre del gasto *</label>
                  <input list="nombres-personalizados" value={form.nombre_categoria} onChange={e => setForm({ ...form, nombre_categoria: e.target.value })} placeholder="Ej. Cochera, Uniformes, Importación..." className={ic} />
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

              {registro === 'pagado' && !form.id && form.categoria === 'banco' && (
                <div className="flex flex-wrap items-center justify-between gap-2 bg-blue-950/40 border border-blue-800 rounded-xl px-3 py-2">
                  <p className="text-xs text-blue-200">¿Vas a registrar un <b>préstamo nuevo</b> con todas sus cuotas?</p>
                  <button onClick={() => setRegistro('nuevo')} className="text-xs bg-blue-600 hover:bg-blue-700 px-3 py-1 rounded-lg">Registrar préstamo completo →</button>
                </div>
              )}
              {esPrestamoNuevo && <FormPrestamo form={form} setForm={setForm} crono={crono} setCrono={setCrono} />}

              {camposVisibles.length > 0 && (
                <div className="bg-gray-950/50 border border-gray-800 rounded-xl p-3">
                  <p className="text-xs text-gray-400 mb-2">{esPrestamoNuevo ? 'Otros datos del préstamo (opcional)' : `Datos de ${cat.label.toLowerCase()}`}</p>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {camposVisibles.map(c => (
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

              {/* Monto y fechas */}
              {registro === 'pagado' && !form.id ? (
                <div className="bg-green-950/30 border border-green-900 rounded-xl p-3 space-y-3">
                  <p className="text-xs text-green-300 font-medium">💚 Datos del pago</p>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="text-xs text-gray-400 mb-1 block">¿Cuánto pagaste? (S/) *</label>
                      <input type="number" step="0.01" autoFocus value={form.total} onChange={e => setForm({ ...form, total: e.target.value })} className={ic + ' text-lg font-bold'} />
                    </div>
                    <div>
                      <label className="text-xs text-gray-400 mb-1 block">¿Cuándo pagaste? *</label>
                      <input type="date" value={form.fecha_pago} onChange={e => setForm({ ...form, fecha_pago: e.target.value })} className={ic} />
                    </div>
                    <div>
                      <label className="text-xs text-gray-400 mb-1 block">Mes al que corresponde</label>
                      <input type="month" value={form.periodo} onChange={e => setForm({ ...form, periodo: e.target.value })} className={ic} />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="text-xs text-gray-400 mb-1 block">¿Cómo pagaste?</label>
                      <select value={form.metodo_pago} onChange={e => setForm({ ...form, metodo_pago: e.target.value })} className={ic}>
                        {METODOS_PAGO.map(m => <option key={m.value} value={m.value}>{m.label}</option>)}
                      </select>
                    </div>
                    <div>
                      <label className="text-xs text-gray-400 mb-1 block">¿Quién pagó? *</label>
                      <input list="lista-equipo" value={form.pagado_por} onChange={e => setForm({ ...form, pagado_por: e.target.value })} className={ic} />
                    </div>
                    <div>
                      <label className="text-xs text-gray-400 mb-1 block">N° de operación</label>
                      <input value={form.numero_operacion} onChange={e => setForm({ ...form, numero_operacion: e.target.value })} className={ic} />
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-xs text-gray-300">
                    <input type="checkbox" checked={form.enCaja} onChange={e => setForm({ ...form, enCaja: e.target.checked })} /> Registrar el egreso en Finanzas → Caja
                  </label>
                </div>
              ) : !esPrestamoNuevo && (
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
              )}

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {selectorSede}
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">Encargado de pagarlo</label>
                  <input list="lista-equipo" value={form.responsable} onChange={e => setForm({ ...form, responsable: e.target.value })} className={ic} />
                  <datalist id="lista-equipo">{equipo.map(s => <option key={s} value={s} />)}</datalist>
                </div>
              </div>
              <div>
                <label className="text-xs text-gray-400 mb-1 block">Comentario</label>
                <textarea value={form.comentario} onChange={e => setForm({ ...form, comentario: e.target.value })} className={ic + ' h-14'} />
              </div>

              {!form.id && registro === 'nuevo' && !esPrestamoNuevo && (
                <div className="bg-blue-950/40 border border-blue-900 rounded-xl p-3">
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" checked={form.repetir} onChange={e => setForm({ ...form, repetir: e.target.checked })} />
                    {form.categoria === 'banco' ? 'Crear una cuota por mes' : 'Se repite cada mes (crear los próximos pagos)'}
                  </label>
                  {form.repetir && (
                    <div className="flex items-center gap-2 mt-2">
                      <span className="text-xs text-gray-400">Cantidad de meses</span>
                      <input type="number" min={2} max={120} value={form.repeticiones} onChange={e => setForm({ ...form, repeticiones: e.target.value })} className="w-24 bg-gray-800 border border-gray-700 rounded px-2 py-1 text-sm" />
                      <span className="text-[11px] text-gray-500">{Number(form.repeticiones) > 1 && form.fecha_vencimiento ? `del ${fechaCorta(form.fecha_vencimiento)} al ${fechaCorta(sumarMesesISO(form.fecha_vencimiento, Number(form.repeticiones) - 1))}` : ''}</span>
                    </div>
                  )}
                </div>
              )}

              {form.id && Number(form.pagado) > 0 && (
                <p className="text-xs text-green-300 bg-green-950/40 border border-green-900 rounded-lg px-3 py-2">Pagado {soles(form.pagado)} · {form.pagado_por_ant || '-'} · {fechaCorta(form.fecha_pago_ant)}. Para corregir el pago usa “↩ No pagado” y vuelve a marcarlo.</p>
              )}
            </div>
            <div className="flex gap-3 mt-5">
              <button onClick={() => setPaso('cerrado')} className="flex-1 bg-gray-800 hover:bg-gray-700 py-2 rounded-lg text-sm">Cancelar</button>
              <button onClick={guardar} disabled={guardando} className={'flex-1 disabled:opacity-50 py-2 rounded-lg text-sm font-medium ' + (registro === 'pagado' && !form.id ? 'bg-green-600 hover:bg-green-500' : 'bg-blue-600 hover:bg-blue-700')}>
                {guardando ? 'Guardando...' : form.id ? 'Guardar cambios' : esPrestamoNuevo ? `Guardar préstamo (${crono.length} cuotas)` : registro === 'pagado' ? 'Guardar gasto pagado ✓' : form.repetir ? `Guardar ${form.repeticiones} pagos` : 'Guardar gasto'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Registrar pago */}
      {pagando && (
        <div className="fixed inset-0 bg-black/70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-green-800 rounded-xl p-6 w-full max-w-md">
            <h3 className="text-lg font-semibold mb-1">✓ Registrar pago</h3>
            <p className="text-xs text-gray-400 mb-4">{pagando.g.proveedor} · {etiquetaGasto(pagando.g)}{pagando.g.numero_cuota ? ` · cuota ${pagando.g.numero_cuota}/${pagando.g.total_cuotas}` : ''} · saldo {soles(saldo(pagando.g))}</p>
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
                {pagando.g.categoria === 'banco' && <div><label className="text-xs text-gray-400 mb-1 block">Interés real de este mes (S/)</label><input type="number" step="0.01" value={pagando.interes_mes} onChange={e => setPagando({ ...pagando, interes_mes: e.target.value })} className={ic} /><p className="text-[10px] text-gray-500 mt-0.5">Viene el estimado; corrígelo con lo que dice tu voucher</p></div>}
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
