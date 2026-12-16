'use client'
// DASHBOARD: lo importante del negocio en una mirada.
//  1) 4 cifras clave (ventas de hoy, del mes, por cobrar, por pagar)
//  2) Ingresos de los últimos 30 días + "Necesita tu atención" (cobros/pagos atrasados, stock bajo, citas por confirmar)
//  3) Agenda de hoy, Top clientes y Top productos
// Cada bloque se muestra solo si el rol tiene ese módulo. Todo se filtra por sucursal.
import { useState, useEffect, useMemo } from 'react'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid, Cell } from 'recharts'
import { supabase, getEmpresaId, getModulos, tieneAlguno, MODULOS_CAJA } from '../lib/supabase'
import { soles, hoyISO, MESES } from '../lib/negocio'
import Sidebar from '../components/Sidebar'

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
const localISO = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10)
const sumarDias = (iso: string, n: number) => { const d = new Date(iso + 'T12:00:00'); d.setDate(d.getDate() + n); return localISO(d) }
const compacto = (n: number) => n >= 1000 ? 'S/ ' + (n / 1000).toLocaleString('es-PE', { maximumFractionDigits: 1 }) + 'k' : 'S/ ' + Math.round(n)
const MODULOS_CUOTAS_V = ['ventas', 'venta_especializada', 'control_ventas', 'finanzas', 'cobranzas']
const MODULOS_GASTOS_V = ['finanzas', 'contabilidad', 'tributario', 'control_gastos']

// Supabase devuelve máximo 1000 filas por consulta: se piden por páginas
async function traerTodo(armar: () => any) {
  const filas: any[] = []
  for (let desde = 0; desde < 20000; desde += 1000) {
    const { data, error } = await armar().range(desde, desde + 999)
    if (error || !data) break
    filas.push(...data)
    if (data.length < 1000) break
  }
  return filas
}

export default function Home() {
  const [menuAbierto, setMenuAbierto] = useState(false)
  const [cargando, setCargando] = useState(true)
  const [nombre, setNombre] = useState('')
  const [mods, setMods] = useState<string[]>([])
  const [sedes, setSedes] = useState<any[]>([])
  const [sede, setSede] = useState('')
  const [periodo, setPeriodo] = useState<'mes' | 'anio'>('mes')

  const [caja, setCaja] = useState<any[]>([])
  const [cuotas, setCuotas] = useState<any[]>([])
  const [gastos, setGastos] = useState<any[]>([])
  const [citas, setCitas] = useState<any[]>([])
  const [stockBajo, setStockBajo] = useState<any[]>([])
  const [items, setItems] = useState<{ nombre: string, cantidad: number, subtotal: number, fecha: string, sede_id: string | null }[]>([])
  const [clientesTotal, setClientesTotal] = useState(0)

  const hoy = hoyISO()
  const mes = hoy.slice(0, 7)
  const ahora = new Date()
  const horaActual = ahora.toTimeString().slice(0, 5)
  const saludo = ahora.getHours() < 12 ? 'Buenos días' : ahora.getHours() < 19 ? 'Buenas tardes' : 'Buenas noches'

  useEffect(() => { iniciar() }, [])

  const iniciar = async () => {
    const eid = await getEmpresaId()
    if (!eid) { setCargando(false); return }
    const m: string[] = await getModulos()
    setMods(m)

    // Desde el 1 de enero (o antes si hace falta para comparar con el mes anterior y los 30 días)
    const inicioAnio = hoy.slice(0, 4) + '-01-01'
    const mesAnterior = localISO(new Date(ahora.getFullYear(), ahora.getMonth() - 1, 1))
    const desde = [inicioAnio, mesAnterior, sumarDias(hoy, -31)].sort()[0] + 'T00:00:00'

    const { data: { user } } = await supabase.auth.getUser()
    const tareas: Promise<any>[] = [
      Promise.resolve(supabase.from('usuarios_empresas').select('nombres').eq('empresa_id', eid).eq('user_id', user?.id || '').maybeSingle()).then(r => setNombre(String(r.data?.nombres || '').split(' ')[0])),
      Promise.resolve(supabase.from('sedes').select('id, nombre').eq('empresa_id', eid).order('nombre')).then(r => setSedes(r.data || [])),
      Promise.resolve(supabase.from('pacientes').select('id', { count: 'exact', head: true }).eq('empresa_id', eid)).then(r => setClientesTotal(r.count || 0)),
    ]
    if (tieneAlguno(m, MODULOS_CAJA)) {
      tareas.push(traerTodo(() => supabase.from('caja').select('monto, fecha, sede_id, cliente_nombre').eq('empresa_id', eid).eq('tipo', 'ingreso').gte('fecha', desde).order('fecha')).then(setCaja))
      // Productos vendidos (ventas diarias + venta especializada)
      tareas.push(Promise.all([
        traerTodo(() => supabase.from('ventas').select('created_at, sede_id, ventas_detalle(nombre_producto, cantidad, subtotal)').eq('empresa_id', eid).gte('created_at', desde)),
        traerTodo(() => supabase.from('ventas_especializadas').select('id, sede_id').eq('empresa_id', eid).gte('created_at', desde)),
        traerTodo(() => supabase.from('ventas_especializadas_detalle').select('nombre_producto, cantidad, subtotal, created_at, venta_especializada_id').eq('empresa_id', eid).gte('created_at', desde)),
      ]).then(([vd, ve, ved]) => {
        const sedeVe = new Map(ve.map((v: any) => [v.id, v.sede_id]))
        setItems([
          ...vd.flatMap((v: any) => (v.ventas_detalle || []).map((d: any) => ({ nombre: d.nombre_producto, cantidad: Number(d.cantidad) || 1, subtotal: Number(d.subtotal) || 0, fecha: localISO(new Date(v.created_at)), sede_id: v.sede_id }))),
          ...ved.map((d: any) => ({ nombre: d.nombre_producto, cantidad: Number(d.cantidad) || 1, subtotal: Number(d.subtotal) || 0, fecha: localISO(new Date(d.created_at)), sede_id: sedeVe.get(d.venta_especializada_id) || null })),
        ].filter(x => x.nombre))
      }))
    }
    if (tieneAlguno(m, MODULOS_CUOTAS_V)) tareas.push(traerTodo(() => supabase.from('cuotas_pago').select('monto, monto_pagado, fecha_vencimiento, sede_id, estado').eq('empresa_id', eid)).then(setCuotas))
    if (tieneAlguno(m, MODULOS_GASTOS_V)) tareas.push(traerTodo(() => supabase.from('cuentas_pagar').select('total, pagado, estado, fecha_vencimiento, sede_id').eq('empresa_id', eid).neq('estado', 'pagado')).then(setGastos))
    if (m.includes('agenda')) tareas.push(Promise.resolve(supabase.from('citas').select('id, hora, fecha, estado, especialidad, doctor, sede_id, pacientes(nombres, apellidos)').eq('empresa_id', eid).or(`fecha.eq.${hoy},estado.eq.solicitada`).order('hora')).then(r => setCitas(r.data || [])))
    if (m.includes('inventario')) tareas.push(Promise.resolve(supabase.from('productos').select('id, nombre, stock, minimo').eq('empresa_id', eid).or('activo.is.null,activo.eq.true').limit(1000)).then(r => setStockBajo((r.data || []).filter((p: any) => (Number(p.minimo) || 0) > 0 && (Number(p.stock) || 0) <= Number(p.minimo)))))
    await Promise.all(tareas)
    setCargando(false)
  }

  const verDinero = tieneAlguno(mods, MODULOS_CAJA)
  const verCuotas = tieneAlguno(mods, MODULOS_CUOTAS_V)
  const verGastos = tieneAlguno(mods, MODULOS_GASTOS_V)
  const deSede = (x: any) => !sede || x.sede_id === sede
  const ingresos = useMemo(() => caja.filter(deSede).map(c => ({ ...c, dia: localISO(new Date(c.fecha)), monto: Number(c.monto) || 0 })), [caja, sede])

  // ---------- Cifras clave ----------
  const sumaDe = (f: (d: string) => boolean) => ingresos.filter(c => f(c.dia)).reduce((s, c) => s + c.monto, 0)
  const ventasHoy = sumaDe(d => d === hoy)
  const ventasAyer = sumaDe(d => d === sumarDias(hoy, -1))
  const ventasMes = sumaDe(d => d.slice(0, 7) === mes)
  // Mes anterior hasta el mismo día, para comparar justo
  const fechaMesAnt = new Date(ahora.getFullYear(), ahora.getMonth() - 1, 1)
  const mesAnt = localISO(fechaMesAnt).slice(0, 7)
  const ultimoDiaMesAnt = new Date(ahora.getFullYear(), ahora.getMonth(), 0).getDate()
  const corteMesAnt = `${mesAnt}-${String(Math.min(ahora.getDate(), ultimoDiaMesAnt)).padStart(2, '0')}`
  const ventasMesAntParcial = sumaDe(d => d.slice(0, 7) === mesAnt && d <= corteMesAnt)

  const cuotasS = cuotas.filter(deSede).map(c => ({ ...c, saldo: Math.max(0, (Number(c.monto) || 0) - (Number(c.monto_pagado) || 0)) })).filter(c => c.saldo > 0.009)
  const porCobrar = cuotasS.reduce((s, c) => s + c.saldo, 0)
  const cobrosAtrasados = cuotasS.filter(c => c.fecha_vencimiento && c.fecha_vencimiento < hoy)
  const gastosS = gastos.filter(deSede).map(g => ({ ...g, saldo: Math.max(0, (Number(g.total) || 0) - (Number(g.pagado) || 0)) })).filter(g => g.saldo > 0.009)
  const pagarMes = gastosS.filter(g => (g.fecha_vencimiento || '') <= `${mes}-31`)
  const gastosAtrasados = gastosS.filter(g => g.fecha_vencimiento && g.fecha_vencimiento < hoy)
  const gastosSemana = gastosS.filter(g => g.fecha_vencimiento && g.fecha_vencimiento >= hoy && g.fecha_vencimiento <= sumarDias(hoy, 7))
  const suma = (l: any[]) => l.reduce((s, x) => s + x.saldo, 0)

  // ---------- Gráfico 30 días ----------
  const serie = useMemo(() => {
    const porDia: Record<string, number> = {}
    ingresos.forEach(c => { porDia[c.dia] = (porDia[c.dia] || 0) + c.monto })
    return Array.from({ length: 30 }, (_, i) => {
      const d = sumarDias(hoy, i - 29)
      const f = new Date(d + 'T12:00:00')
      return { d, etiqueta: `${f.getDate()}/${f.getMonth() + 1}`, dia: DIAS[f.getDay()], monto: Math.round((porDia[d] || 0) * 100) / 100 }
    })
  }, [ingresos, hoy])
  const total30 = serie.reduce((s, x) => s + x.monto, 0)
  const diasConVenta = serie.filter(x => x.monto > 0).length
  const mejorDia = serie.reduce((a, b) => b.monto > a.monto ? b : a, serie[0])

  // ---------- Rankings ----------
  const enPeriodo = (d: string) => periodo === 'mes' ? d.slice(0, 7) === mes : d.slice(0, 4) === hoy.slice(0, 4)
  const topClientes = useMemo(() => {
    const acc: Record<string, { nombre: string, total: number, n: number }> = {}
    ingresos.filter(c => enPeriodo(c.dia)).forEach(c => {
      const k = String(c.cliente_nombre || '').trim()
      if (!k) return
      const key = k.toLowerCase()
      if (!acc[key]) acc[key] = { nombre: k, total: 0, n: 0 }
      acc[key].total += c.monto; acc[key].n++
    })
    return Object.values(acc).sort((a, b) => b.total - a.total).slice(0, 5)
  }, [ingresos, periodo])
  const topProductos = useMemo(() => {
    const acc: Record<string, { nombre: string, total: number, cantidad: number }> = {}
    items.filter(x => deSede(x) && enPeriodo(x.fecha)).forEach(x => {
      const key = x.nombre.trim().toLowerCase()
      if (!acc[key]) acc[key] = { nombre: x.nombre.trim(), total: 0, cantidad: 0 }
      acc[key].total += x.subtotal; acc[key].cantidad += x.cantidad
    })
    return Object.values(acc).sort((a, b) => b.total - a.total).slice(0, 5)
  }, [items, periodo, sede])

  const citasHoy = citas.filter(c => c.fecha === hoy && deSede(c) && c.estado !== 'cancelada')
  const solicitadas = citas.filter(c => c.estado === 'solicitada' && deSede(c))
  const proximaCita = citasHoy.find(c => String(c.hora || '').slice(0, 5) >= horaActual)

  // ---------- Necesita tu atención ----------
  const alertas = [
    cobrosAtrasados.length > 0 && { icono: '💰', color: 'red', texto: `${cobrosAtrasados.length} cuota(s) por cobrar atrasada(s)`, valor: soles(suma(cobrosAtrasados)), href: '/cobranzas' },
    gastosAtrasados.length > 0 && { icono: '💸', color: 'red', texto: `${gastosAtrasados.length} pago(s) atrasado(s)`, valor: soles(suma(gastosAtrasados)), href: '/control-gastos' },
    gastosSemana.length > 0 && { icono: '📅', color: 'amber', texto: `${gastosSemana.length} pago(s) vencen esta semana`, valor: soles(suma(gastosSemana)), href: '/control-gastos' },
    solicitadas.length > 0 && { icono: '🙋', color: 'violet', texto: `${solicitadas.length} cita(s) pedidas por pacientes`, valor: 'Por confirmar', href: '/agenda' },
    stockBajo.length > 0 && { icono: '📦', color: 'amber', texto: `${stockBajo.length} producto(s) con stock bajo`, valor: stockBajo.slice(0, 2).map(p => p.nombre).join(', ') + (stockBajo.length > 2 ? '…' : ''), href: '/inventario' },
  ].filter(Boolean) as { icono: string, color: string, texto: string, valor: string, href: string }[]
  const COLOR_ALERTA: Record<string, string> = { red: 'border-l-red-500 hover:bg-red-950/30', amber: 'border-l-amber-400 hover:bg-amber-950/20', violet: 'border-l-violet-400 hover:bg-violet-950/30' }

  const accesos = [
    mods.includes('ventas') && { label: 'Venta', href: '/ventas', icon: '💰' },
    mods.includes('agenda') && { label: 'Cita', href: '/agenda', icon: '📅' },
    mods.includes('pacientes') && { label: 'Cliente', href: '/pacientes', icon: '👤' },
    mods.includes('control_gastos') && { label: 'Gasto', href: '/control-gastos', icon: '💸' },
  ].filter(Boolean) as { label: string, href: string, icon: string }[]

  const fechaLarga = `${DIAS[ahora.getDay()]} ${ahora.getDate()} de ${MESES[ahora.getMonth()].toLowerCase()}`

  return (
    <div className="flex h-screen bg-gray-950 text-white overflow-hidden">
      <Sidebar menuAbierto={menuAbierto} setMenuAbierto={setMenuAbierto} />
      <div className="flex-1 overflow-auto">
        {/* Encabezado */}
        <div className="px-4 md:px-8 pt-5 pb-4 flex flex-wrap justify-between items-end gap-3">
          <div className="flex items-center gap-3">
            <button onClick={() => setMenuAbierto(!menuAbierto)} className="md:hidden text-gray-400 hover:text-white text-xl">☰</button>
            <div>
              <p className="text-xs text-gray-500 first-letter:uppercase">{fechaLarga}</p>
              <h2 className="text-xl md:text-2xl font-bold">{saludo}{nombre ? `, ${nombre}` : ''} 👋</h2>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {sedes.length > 1 && (
              <select value={sede} onChange={e => setSede(e.target.value)} className="bg-gray-900 border border-gray-800 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500">
                <option value="">📍 Todas las sucursales</option>
                {sedes.map(s => <option key={s.id} value={s.id}>{s.nombre}</option>)}
              </select>
            )}
            {accesos.map(a => (
              <a key={a.href} href={a.href} title={`Nuevo: ${a.label}`} className="bg-gray-900 hover:bg-gray-800 border border-gray-800 px-3 py-2 rounded-lg text-sm whitespace-nowrap">
                <span className="text-blue-400 font-bold">+</span> {a.icon} <span className="hidden sm:inline">{a.label}</span>
              </a>
            ))}
          </div>
        </div>

        <div className="px-4 md:px-8 pb-8 space-y-4">
          {/* 1. Cifras clave */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {verDinero ? (
              <>
                <Cifra titulo="Ventas de hoy" valor={soles(ventasHoy)} cargando={cargando} cambio={comparar(ventasHoy, ventasAyer)} sub="vs. ayer" />
                <Cifra titulo={`Ventas de ${MESES[ahora.getMonth()].toLowerCase()}`} valor={soles(ventasMes)} cargando={cargando} cambio={comparar(ventasMes, ventasMesAntParcial)} sub={`vs. ${MESES[fechaMesAnt.getMonth()].toLowerCase()} a la fecha`} />
              </>
            ) : (
              <>
                <Cifra titulo="Citas de hoy" valor={String(citasHoy.length)} cargando={cargando} sub={proximaCita ? `próxima ${String(proximaCita.hora).slice(0, 5)}` : citasHoy.length ? 'no quedan más hoy' : 'sin citas'} />
                <Cifra titulo="Clientes registrados" valor={clientesTotal.toLocaleString('es-PE')} cargando={cargando} />
              </>
            )}
            {verCuotas && <Cifra titulo="Por cobrar" valor={soles(porCobrar)} cargando={cargando} href="/cobranzas" alerta={cobrosAtrasados.length ? `${soles(suma(cobrosAtrasados))} atrasado` : undefined} sub={!cobrosAtrasados.length ? 'todo al día ✓' : undefined} />}
            {verGastos && <Cifra titulo="Por pagar este mes" valor={soles(suma(pagarMes))} cargando={cargando} href="/control-gastos" alerta={gastosAtrasados.length ? `${gastosAtrasados.length} atrasado(s)` : undefined} sub={!gastosAtrasados.length ? `${pagarMes.length} pago(s) pendientes` : undefined} />}
          </div>

          {/* 2. Ingresos 30 días + Atención */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {verDinero && (
              <div className="lg:col-span-2 bg-gray-900 border border-gray-800 rounded-2xl p-4 md:p-5">
                <div className="flex flex-wrap justify-between items-start gap-2 mb-3">
                  <div>
                    <h3 className="font-semibold text-sm text-gray-300">Ingresos de los últimos 30 días</h3>
                    <p className="text-2xl font-bold mt-0.5">{soles(total30)}</p>
                  </div>
                  <div className="flex gap-5 text-xs text-gray-400">
                    <div><p>Promedio por día con venta</p><p className="text-gray-100 font-semibold text-sm">{soles(diasConVenta ? total30 / diasConVenta : 0)}</p></div>
                    <div><p>Mejor día</p><p className="text-gray-100 font-semibold text-sm">{mejorDia?.monto ? `${mejorDia.etiqueta} · ${compacto(mejorDia.monto)}` : '—'}</p></div>
                  </div>
                </div>
                <div className="h-56" role="img" aria-label={`Ingresos diarios de los últimos 30 días. Total ${soles(total30)}.`}>
                  {cargando ? <div className="h-full flex items-center justify-center text-sm text-gray-500">Cargando...</div> : (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={serie} margin={{ top: 4, right: 4, left: -8, bottom: 0 }} barCategoryGap={2}>
                        <CartesianGrid vertical={false} stroke="#1f2937" />
                        <XAxis dataKey="etiqueta" tick={{ fill: '#6b7280', fontSize: 10 }} axisLine={false} tickLine={false} interval={4} />
                        <YAxis tickFormatter={compacto} tick={{ fill: '#6b7280', fontSize: 10 }} axisLine={false} tickLine={false} width={56} />
                        <Tooltip cursor={{ fill: 'rgba(148,163,184,0.08)' }} content={({ active, payload }: any) => active && payload?.length ? (
                          <div className="bg-gray-950 border border-gray-700 rounded-lg px-3 py-2 text-xs shadow-xl">
                            <p className="text-gray-400 first-letter:uppercase">{payload[0].payload.dia} {payload[0].payload.etiqueta}{payload[0].payload.d === hoy ? ' · hoy' : ''}</p>
                            <p className="font-bold text-white text-sm">{soles(payload[0].value)}</p>
                          </div>
                        ) : null} />
                        <Bar dataKey="monto" radius={[4, 4, 0, 0]} maxBarSize={22}>
                          {serie.map(x => <Cell key={x.d} fill={x.d === hoy ? '#60a5fa' : '#3b82f6'} />)}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  )}
                </div>
              </div>
            )}

            <div className={'bg-gray-900 border border-gray-800 rounded-2xl p-4 md:p-5 ' + (verDinero ? '' : 'lg:col-span-3')}>
              <h3 className="font-semibold text-sm text-gray-300 mb-3">Necesita tu atención</h3>
              {cargando ? <p className="text-sm text-gray-500">Revisando...</p> : alertas.length === 0 ? (
                <div className="text-center py-8">
                  <p className="text-4xl mb-2">🌿</p>
                  <p className="text-sm text-gray-200">Todo en orden</p>
                  <p className="text-xs text-gray-500">No hay cobros ni pagos atrasados.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  {alertas.map(a => (
                    <a key={a.texto} href={a.href} className={'flex items-center gap-3 bg-gray-950/60 border border-gray-800 border-l-4 rounded-lg px-3 py-2.5 transition-colors ' + COLOR_ALERTA[a.color]}>
                      <span className="text-xl">{a.icono}</span>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm text-gray-100">{a.texto}</p>
                        <p className="text-xs text-gray-400 truncate">{a.valor}</p>
                      </div>
                      <span className="text-gray-600">›</span>
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 3. Agenda de hoy + Rankings */}
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {mods.includes('agenda') && (
              <div className="bg-gray-900 border border-gray-800 rounded-2xl p-4 md:p-5">
                <div className="flex justify-between items-center mb-3">
                  <h3 className="font-semibold text-sm text-gray-300">Agenda de hoy</h3>
                  <a href="/agenda" className="text-xs text-blue-400 hover:text-blue-300">Ver agenda ›</a>
                </div>
                {citasHoy.length === 0 ? <p className="text-sm text-gray-500 py-6 text-center">Sin citas para hoy</p> : (
                  <div className="space-y-1">
                    {citasHoy.slice(0, 6).map(c => {
                      const pasada = String(c.hora || '').slice(0, 5) < horaActual
                      return (
                        <div key={c.id} className={'flex items-center gap-3 px-2 py-1.5 rounded-lg ' + (c === proximaCita ? 'bg-blue-950/40' : pasada ? 'opacity-50' : '')}>
                          <span className="text-sm font-mono text-blue-300 w-12">{String(c.hora || '').slice(0, 5)}</span>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm truncate">{c.pacientes ? `${c.pacientes.nombres || ''} ${c.pacientes.apellidos || ''}`.trim() : 'Paciente'}</p>
                            <p className="text-[11px] text-gray-500 truncate">{[c.especialidad, c.doctor].filter(Boolean).join(' · ') || '—'}</p>
                          </div>
                          <EstadoCita e={c.estado} />
                        </div>
                      )
                    })}
                    {citasHoy.length > 6 && <a href="/agenda" className="block text-xs text-gray-400 text-center pt-1">+{citasHoy.length - 6} más</a>}
                  </div>
                )}
              </div>
            )}

            {verDinero && (
              <Ranking titulo="Mejores clientes" filas={topClientes.map(c => ({ nombre: c.nombre, valor: c.total, sub: `${c.n} compra(s)` }))}
                periodo={periodo} setPeriodo={setPeriodo} vacio="Aún no hay ventas en este periodo" />
            )}
            {verDinero && (
              <Ranking titulo="Productos más vendidos" filas={topProductos.map(p => ({ nombre: p.nombre, valor: p.total, sub: `${p.cantidad} und.` }))}
                periodo={periodo} setPeriodo={setPeriodo} vacio="Aún no hay productos vendidos en este periodo" />
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

function comparar(actual: number, antes: number) {
  if (!antes && !actual) return null
  if (!antes) return { pct: null, sube: true }
  const pct = Math.round((actual - antes) / antes * 100)
  return { pct, sube: pct >= 0 }
}

function Cifra({ titulo, valor, cargando, cambio, sub, alerta, href }: {
  titulo: string, valor: string, cargando: boolean, cambio?: { pct: number | null, sube: boolean } | null, sub?: string, alerta?: string, href?: string,
}) {
  const cuerpo = (
    <>
      <p className="text-xs text-gray-400">{titulo}</p>
      <p className="text-xl md:text-2xl font-bold mt-1 tracking-tight">{cargando ? '…' : valor}</p>
      <div className="flex flex-wrap items-center gap-x-1.5 mt-1 text-[11px] min-h-4">
        {!cargando && cambio && (
          <span className={'font-semibold ' + (cambio.sube ? 'text-green-400' : 'text-red-400')}>{cambio.sube ? '▲' : '▼'} {cambio.pct === null ? 'nuevo' : Math.abs(cambio.pct) + '%'}</span>
        )}
        {!cargando && alerta && <span className="text-red-400 font-medium">⚠ {alerta}</span>}
        {!cargando && sub && <span className="text-gray-500">{sub}</span>}
      </div>
    </>
  )
  const cls = 'block bg-gray-900 border border-gray-800 rounded-2xl p-4 transition-colors'
  return href ? <a href={href} className={cls + ' hover:border-gray-600'}>{cuerpo}</a> : <div className={cls}>{cuerpo}</div>
}

function Ranking({ titulo, filas, periodo, setPeriodo, vacio }: {
  titulo: string, filas: { nombre: string, valor: number, sub: string }[], periodo: 'mes' | 'anio', setPeriodo: (p: 'mes' | 'anio') => void, vacio: string,
}) {
  const max = Math.max(1, ...filas.map(f => f.valor))
  return (
    <div className="bg-gray-900 border border-gray-800 rounded-2xl p-4 md:p-5">
      <div className="flex justify-between items-center mb-3">
        <h3 className="font-semibold text-sm text-gray-300">{titulo}</h3>
        <div className="flex bg-gray-950 border border-gray-800 rounded-lg p-0.5 text-[11px]">
          {([['mes', 'Este mes'], ['anio', 'Este año']] as const).map(([k, l]) => (
            <button key={k} onClick={() => setPeriodo(k)} className={'px-2 py-0.5 rounded-md ' + (periodo === k ? 'bg-gray-700 text-white' : 'text-gray-500 hover:text-gray-300')}>{l}</button>
          ))}
        </div>
      </div>
      {filas.length === 0 ? <p className="text-sm text-gray-500 py-6 text-center">{vacio}</p> : (
        <div className="space-y-3">
          {filas.map((f, i) => (
            <div key={f.nombre} title={`${f.nombre}: ${soles(f.valor)} · ${f.sub}`}>
              <div className="flex justify-between items-baseline gap-2 text-sm">
                <span className="truncate"><span className="text-gray-500 mr-1.5">{i + 1}</span>{f.nombre}</span>
                <span className="font-semibold whitespace-nowrap">{soles(f.valor)}</span>
              </div>
              <div className="flex items-center gap-2 mt-1">
                <div className="flex-1 h-1.5 bg-gray-800 rounded-full overflow-hidden"><div className="h-full bg-blue-500 rounded-full" style={{ width: (f.valor / max * 100) + '%' }} /></div>
                <span className="text-[10px] text-gray-500 w-16 text-right">{f.sub}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function EstadoCita({ e }: { e: string }) {
  const m: Record<string, [string, string]> = {
    programada: ['Programada', 'bg-gray-800 text-gray-300'], confirmada: ['Confirmada', 'bg-green-900/60 text-green-300'],
    en_atencion: ['En atención', 'bg-orange-900/60 text-orange-300'], atendida: ['Atendida', 'bg-blue-900/60 text-blue-300'],
    no_vino: ['No vino', 'bg-red-900/60 text-red-300'], solicitada: ['Por confirmar', 'bg-violet-900/60 text-violet-300'],
  }
  const [t, c] = m[e] || [e || '—', 'bg-gray-800 text-gray-300']
  return <span className={'text-[10px] px-2 py-0.5 rounded-full whitespace-nowrap ' + c}>{t}</span>
}
