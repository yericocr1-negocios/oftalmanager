'use client'
import { useState, useEffect } from 'react'
import { supabase, getEmpresaId, getModulos, tieneAlguno, MODULOS_CAJA } from '../lib/supabase'
import Sidebar from '../components/Sidebar'

const meses = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre']

export default function Home() {
  const [menuAbierto, setMenuAbierto] = useState(false)
  const [cargando, setCargando] = useState(true)
  const [empresaId, setEmpresaId] = useState<string|null>(null)
  // Montos y rankings solo para roles con acceso a ventas/caja (igual que en la base de datos)
  const [verDinero, setVerDinero] = useState(false)

  // KPIs
  const [ventasHoy, setVentasHoy] = useState(0)
  const [ventasMes, setVentasMes] = useState(0)
  const [clientesTotal, setClientesTotal] = useState(0)
  const [ultimasVentas, setUltimasVentas] = useState<any[]>([])

  // Datos para rankings
  const [espData, setEspData] = useState<any[]>([])
  const [cajaIngData, setCajaIngData] = useState<any[]>([])
  const [detalleData, setDetalleData] = useState<any[]>([])

  // Filtros
  const [filtroMes, setFiltroMes] = useState('')
  const [filtroVendedor, setFiltroVendedor] = useState('')
  const [filtroCiudad, setFiltroCiudad] = useState('')
  const [filtroSede, setFiltroSede] = useState('')
  const [sedes, setSedes] = useState<any[]>([])

  useEffect(() => { iniciar() }, [])

  const iniciar = async () => {
    setCargando(true)
    const eid = await getEmpresaId()
    setEmpresaId(eid)

    const hoy = new Date()
    const inicioHoy = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate()).toISOString()
    const inicioMes = new Date(hoy.getFullYear(), hoy.getMonth(), 1).toISOString()

    if (!eid) { setCargando(false); return }

    const puedeVerDinero = tieneAlguno(await getModulos(), MODULOS_CAJA)
    setVerDinero(puedeVerDinero)
    if (!puedeVerDinero) {
      const { count } = await supabase.from('pacientes').select('id', { count: 'exact', head: true }).eq('empresa_id', eid)
      setClientesTotal(count || 0)
      setCargando(false)
      return
    }

    // KPI: ventas hoy y mes desde caja
    const { data: cajahoy } = await supabase.from('caja').select('monto').eq('tipo', 'ingreso').eq('empresa_id', eid).gte('fecha', inicioHoy)
    setVentasHoy(cajahoy?.reduce((s: number, v: any) => s + (v.monto || 0), 0) || 0)

    const { data: cajames } = await supabase.from('caja').select('monto').eq('tipo', 'ingreso').eq('empresa_id', eid).gte('fecha', inicioMes)
    setVentasMes(cajames?.reduce((s: number, v: any) => s + (v.monto || 0), 0) || 0)

    const { count } = await supabase.from('pacientes').select('id', { count: 'exact', head: true }).eq('empresa_id', eid)
    setClientesTotal(count || 0)

    const { data: ultimas } = await supabase.from('caja').select('*').eq('tipo', 'ingreso').eq('empresa_id', eid).order('fecha', { ascending: false }).limit(5)
    setUltimasVentas(ultimas || [])

    // Datos para Top 10
    const { data: esp } = await supabase.from('ventas_especializadas').select('cliente, vendedor, ciudad, monto, mes').eq('empresa_id', eid)
    setEspData(esp || [])

    const { data: caja } = await supabase.from('caja').select('cliente_nombre, concepto, monto, fecha, sede_id').eq('tipo', 'ingreso').eq('empresa_id', eid).limit(1000)
    setCajaIngData(caja || [])

    // ventas_detalle para Top productos
    const { data: ventasAll } = await supabase.from('ventas').select('id, ventas_detalle(nombre_producto, cantidad, subtotal)').eq('empresa_id', eid)
    const detalle: any[] = []
    for (const v of (ventasAll || [])) {
      for (const d of (v.ventas_detalle || [])) detalle.push(d)
    }
    setDetalleData(detalle)

    const { data: sedesData } = await supabase.from('sedes').select('id, nombre').eq('empresa_id', eid)
    setSedes(sedesData || [])

    setCargando(false)
  }

  // Filtrado client-side
  const getFiltrado = () => {
    let esp = [...espData]
    let caja = [...cajaIngData]

    if (filtroMes) {
      const mesIdx = meses.indexOf(filtroMes)
      esp = esp.filter(v => v.mes === filtroMes)
      caja = caja.filter(v => v.fecha && new Date(v.fecha).getMonth() === mesIdx)
    }
    if (filtroVendedor) esp = esp.filter(v => (v.vendedor || '').toLowerCase() === filtroVendedor.toLowerCase())
    if (filtroCiudad) esp = esp.filter(v => (v.ciudad || '').toLowerCase() === filtroCiudad.toLowerCase())
    if (filtroSede) caja = caja.filter(v => v.sede_id === filtroSede)

    return { esp, caja }
  }

  const getTopClientes = () => {
    const { esp, caja } = getFiltrado()
    const acc: Record<string, { nombre: string; total: number; tx: number }> = {}

    for (const v of esp) {
      const k = (v.cliente || '').trim()
      if (!k) continue
      if (!acc[k]) acc[k] = { nombre: k, total: 0, tx: 0 }
      acc[k].total += v.monto || 0
      acc[k].tx++
    }
    for (const v of caja) {
      const k = (v.cliente_nombre || '').trim()
      if (!k) continue
      if (!acc[k]) acc[k] = { nombre: k, total: 0, tx: 0 }
      acc[k].total += v.monto || 0
      acc[k].tx++
    }
    return Object.values(acc).sort((a, b) => b.total - a.total).slice(0, 10)
  }

  const getTopProductos = () => {
    const acc: Record<string, { nombre: string; cantidad: number; total: number }> = {}

    for (const d of detalleData) {
      const k = (d.nombre_producto || '').trim()
      if (!k) continue
      if (!acc[k]) acc[k] = { nombre: k, cantidad: 0, total: 0 }
      acc[k].cantidad += d.cantidad || 1
      acc[k].total += d.subtotal || 0
    }

    // Complementar con caja.concepto para movimientos sin ventas_detalle
    const { caja } = getFiltrado()
    for (const v of caja) {
      const k = (v.concepto || '').trim()
      if (!k || k.length < 3) continue
      if (!acc[k]) acc[k] = { nombre: k, cantidad: 0, total: 0 }
      acc[k].cantidad++
      acc[k].total += v.monto || 0
    }
    return Object.values(acc).sort((a, b) => b.total - a.total).slice(0, 10)
  }

  const topClientes = getTopClientes()
  const topProductos = getTopProductos()
  const maxCliente = topClientes.length > 0 ? Math.max(...topClientes.map(c => c.total), 1) : 1
  const maxProducto = topProductos.length > 0 ? Math.max(...topProductos.map(p => p.total), 1) : 1

  const vendedoresOpts = [...new Set(espData.map((v: any) => v.vendedor).filter(Boolean))]
  const ciudadesOpts = [...new Set(espData.map((v: any) => v.ciudad).filter(Boolean))]
  const hayFiltros = !!(filtroMes || filtroVendedor || filtroCiudad || filtroSede)

  const accesos = [
    { label: 'Nuevo cliente', href: '/pacientes', color: 'bg-blue-600 hover:bg-blue-700', icon: '👤' },
    { label: 'Nueva cita', href: '/agenda', color: 'bg-purple-600 hover:bg-purple-700', icon: '📅' },
    { label: 'Nueva venta', href: '/ventas', color: 'bg-green-600 hover:bg-green-700', icon: '💰' },
    { label: 'Control ventas', href: '/control-ventas', color: 'bg-pink-600 hover:bg-pink-700', icon: '📊' },
  ]

  return (
    <div className="flex h-screen bg-gray-950 text-white overflow-hidden">
      <Sidebar menuAbierto={menuAbierto} setMenuAbierto={setMenuAbierto} />
      <div className="flex-1 overflow-auto">
        <div className="border-b border-gray-800 px-4 md:px-8 py-4 flex justify-between items-center">
          <div className="flex items-center gap-3">
            <button onClick={() => setMenuAbierto(!menuAbierto)} className="md:hidden text-gray-400 hover:text-white">☰</button>
            <div>
              <h2 className="text-base md:text-lg font-semibold">Dashboard</h2>
              <p className="text-xs md:text-sm text-gray-400">Bienvenido a OFTALMANAGER</p>
            </div>
          </div>
          <button onClick={async () => { await supabase.auth.signOut(); window.location.href = '/login' }} className="text-xs text-gray-400 hover:text-white px-3 py-2 rounded-lg hover:bg-gray-800">
            Cerrar sesion
          </button>
        </div>

        <div className="p-4 md:p-8">
          {/* KPI Cards */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 md:gap-4 mb-6">
            {[
              ...(!verDinero ? [] : [
              { label: 'Ventas hoy', value: 'S/ ' + ventasHoy.toLocaleString(), icon: '💰', color: 'text-green-400' },
              { label: 'Ingresos mes', value: 'S/ ' + ventasMes.toLocaleString(), icon: '📈', color: 'text-blue-400' },
              ]),
              { label: 'Total clientes', value: clientesTotal.toString(), icon: '👤', color: 'text-orange-400' },
              { label: 'Mi empresa', value: empresaId ? '✓ Activo' : 'Sin empresa', icon: '🏥', color: empresaId ? 'text-green-400' : 'text-red-400' },
            ].map((card) => (
              <div key={card.label} className="bg-gray-900 border border-gray-800 rounded-xl p-4 md:p-5">
                <div className="flex justify-between items-start mb-2">
                  <p className="text-xs text-gray-400">{card.label}</p>
                  <span className="text-lg md:text-xl">{card.icon}</span>
                </div>
                <p className={'text-xl md:text-2xl font-bold ' + card.color}>{cargando ? '...' : card.value}</p>
              </div>
            ))}
          </div>

          {/* Accesos rapidos + Ultimos ingresos */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
            <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 md:p-5">
              <h3 className="font-semibold mb-4 text-sm md:text-base">Accesos rapidos</h3>
              <div className="grid grid-cols-2 gap-3">
                {accesos.map((btn) => (
                  <a key={btn.label} href={btn.href} className={'text-white text-xs md:text-sm px-3 py-3 rounded-lg text-center transition-all flex flex-col items-center gap-1 ' + btn.color}>
                    <span className="text-xl">{btn.icon}</span>
                    <span>{btn.label}</span>
                  </a>
                ))}
              </div>
            </div>

            {verDinero && (
            <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 md:p-5">
              <h3 className="font-semibold mb-4 text-sm md:text-base">Ultimos ingresos</h3>
              {cargando ? (
                <p className="text-gray-400 text-sm">Cargando...</p>
              ) : ultimasVentas.length === 0 ? (
                <p className="text-gray-500 text-sm text-center py-4">No hay ventas registradas aun</p>
              ) : (
                <div className="space-y-3">
                  {ultimasVentas.map((v: any) => (
                    <div key={v.id} className="flex justify-between items-center">
                      <div>
                        <p className="text-xs md:text-sm font-medium">{v.cliente_nombre || 'Cliente'}</p>
                        <p className="text-xs text-gray-400">{v.concepto || '-'}</p>
                      </div>
                      <span className="text-green-400 font-bold text-sm">S/ {(v.monto || 0).toLocaleString()}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
            )}
          </div>

          {verDinero && (<>
          {/* Filtros */}
          <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 mb-6">
            <p className="text-xs text-gray-400 mb-3 font-medium">Filtrar rankings:</p>
            <div className="flex flex-wrap gap-2">
              <select value={filtroMes} onChange={e => setFiltroMes(e.target.value)} className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none">
                <option value="">Todos los meses</option>
                {meses.map(m => <option key={m} value={m}>{m}</option>)}
              </select>
              {vendedoresOpts.length > 0 && (
                <select value={filtroVendedor} onChange={e => setFiltroVendedor(e.target.value)} className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none">
                  <option value="">Todos los vendedores</option>
                  {vendedoresOpts.map((v: any) => <option key={v} value={v}>{v}</option>)}
                </select>
              )}
              {ciudadesOpts.length > 0 && (
                <select value={filtroCiudad} onChange={e => setFiltroCiudad(e.target.value)} className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none">
                  <option value="">Todas las ciudades</option>
                  {ciudadesOpts.map((c: any) => <option key={c} value={c}>{c}</option>)}
                </select>
              )}
              {sedes.length > 1 && (
                <select value={filtroSede} onChange={e => setFiltroSede(e.target.value)} className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none">
                  <option value="">Todas las sedes</option>
                  {sedes.map((s: any) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
                </select>
              )}
              {hayFiltros && (
                <button onClick={() => { setFiltroMes(''); setFiltroVendedor(''); setFiltroCiudad(''); setFiltroSede('') }} className="text-xs text-gray-400 hover:text-white px-3 py-1.5 rounded-lg bg-gray-800 hover:bg-gray-700">
                  Limpiar
                </button>
              )}
            </div>
          </div>

          {/* Top 10 Rankings */}
          {cargando ? (
            <div className="text-center text-gray-400 py-8">Calculando rankings...</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Top 10 Clientes */}
              <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-gray-800">
                  <h3 className="font-semibold">Top 10 Mejores Clientes</h3>
                  <p className="text-xs text-gray-400 mt-1">Suma de caja + ventas especializadas</p>
                </div>
                {topClientes.length === 0 ? (
                  <div className="text-center text-gray-500 py-10 text-sm">
                    <p className="text-2xl mb-2">👥</p>
                    <p>Sin datos{hayFiltros ? ' con estos filtros' : ''}</p>
                  </div>
                ) : (
                  <div className="p-4 space-y-3">
                    {topClientes.map((c, i) => (
                      <div key={c.nombre}>
                        <div className="flex justify-between items-center mb-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className={'text-xs font-bold w-5 flex-shrink-0 ' + (i === 0 ? 'text-yellow-400' : i === 1 ? 'text-gray-300' : i === 2 ? 'text-orange-400' : 'text-gray-500')}>#{i+1}</span>
                            <span className="text-sm font-medium truncate">{c.nombre}</span>
                          </div>
                          <div className="text-right flex-shrink-0 ml-2">
                            <span className="text-green-400 text-sm font-bold">S/ {c.total.toLocaleString()}</span>
                            <span className="text-gray-500 text-xs ml-1">({c.tx})</span>
                          </div>
                        </div>
                        <div className="w-full bg-gray-800 rounded-full h-1.5">
                          <div className="bg-blue-600 h-1.5 rounded-full" style={{ width: (c.total / maxCliente * 100) + '%' }}></div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Top 10 Productos */}
              <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
                <div className="px-6 py-4 border-b border-gray-800">
                  <h3 className="font-semibold">Top 10 Productos / Servicios</h3>
                  <p className="text-xs text-gray-400 mt-1">Por ventas diarias y caja</p>
                </div>
                {topProductos.length === 0 ? (
                  <div className="text-center text-gray-500 py-10 text-sm">
                    <p className="text-2xl mb-2">🛒</p>
                    <p>Sin datos{hayFiltros ? ' con estos filtros' : ''}</p>
                  </div>
                ) : (
                  <div className="p-4 space-y-3">
                    {topProductos.map((p, i) => (
                      <div key={p.nombre}>
                        <div className="flex justify-between items-center mb-1">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className={'text-xs font-bold w-5 flex-shrink-0 ' + (i === 0 ? 'text-yellow-400' : i === 1 ? 'text-gray-300' : i === 2 ? 'text-orange-400' : 'text-gray-500')}>#{i+1}</span>
                            <span className="text-sm font-medium truncate">{p.nombre}</span>
                          </div>
                          <div className="text-right flex-shrink-0 ml-2">
                            <span className="text-green-400 text-sm font-bold">S/ {p.total.toLocaleString()}</span>
                            <span className="text-gray-500 text-xs ml-1">{p.cantidad} uds</span>
                          </div>
                        </div>
                        <div className="w-full bg-gray-800 rounded-full h-1.5">
                          <div className="bg-purple-600 h-1.5 rounded-full" style={{ width: (p.total / maxProducto * 100) + '%' }}></div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
          </>)}
        </div>
      </div>
    </div>
  )
}
