'use client'
import { useState, useEffect } from 'react'
import Sidebar from '../../components/Sidebar'
import { supabase, getEmpresaId } from '../../lib/supabase'
import { mapaNumeroCompra } from '../../lib/numeroCompra'

const meses = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre']

export default function Reportes() {
  const [menuAbierto, setMenuAbierto] = useState(false)
  const [cargando, setCargando] = useState(true)
  const [empresaId, setEmpresaId] = useState<string|null>(null)

  // Datos base
  const [espData, setEspData] = useState<any[]>([])
  const [cajaData, setCajaData] = useState<any[]>([])
  const [detalleData, setDetalleData] = useState<any[]>([])

  // Filtros
  const [filtroMes, setFiltroMes] = useState('')
  const [filtroVendedor, setFiltroVendedor] = useState('')
  const [filtroCiudad, setFiltroCiudad] = useState('')
  const [filtroDoctor, setFiltroDoctor] = useState('')
  const [filtroSede, setFiltroSede] = useState('')
  const [filtroCliente, setFiltroCliente] = useState('')

  // Opciones de filtros
  const [vendedores, setVendedores] = useState<string[]>([])
  const [sedes, setSedes] = useState<any[]>([])

  // Modo grafico
  const [modoDia, setModoDia] = useState('dia')
  const [modoDetalle, setModoDetalle] = useState('vendedor')

  useEffect(() => { iniciar() }, [])

  const iniciar = async () => {
    setCargando(true)
    const eid = await getEmpresaId()
    setEmpresaId(eid)
    if (!eid) { setCargando(false); return }

    // Cargar todo en paralelo
    const [espRes, cajaRes, ventasRes, vendRes, sedesRes] = await Promise.all([
      supabase.from('ventas_especializadas').select('*').eq('empresa_id', eid),
      supabase.from('caja').select('*').eq('tipo', 'ingreso').eq('empresa_id', eid).limit(2000),
      supabase.from('ventas').select('id, ventas_detalle(nombre_producto, cantidad, subtotal)').eq('empresa_id', eid),
      // Vendedores registrados en el equipo
      supabase.from('usuarios_empresas').select('nombres, apellidos, rol').eq('empresa_id', eid).in('rol', ['vendedor', 'admin']).eq('activo', true),
      supabase.from('sedes').select('id, nombre').eq('empresa_id', eid),
    ])

    setEspData(espRes.data || [])
    setCajaData(cajaRes.data || [])
    setSedes(sedesRes.data || [])

    // Flatten ventas_detalle
    const detalle: any[] = []
    for (const v of (ventasRes.data || [])) {
      for (const d of (v.ventas_detalle || [])) detalle.push(d)
    }
    setDetalleData(detalle)

    // Vendedores: team registrado + únicos de ventas
    const teamVends = (vendRes.data || []).map((u: any) => [u.nombres, u.apellidos].filter(Boolean).join(' ')).filter(Boolean)
    const espVends = (espRes.data || []).map((v: any) => v.vendedor).filter(Boolean)
    setVendedores([...new Set([...teamVends, ...espVends])])

    setCargando(false)
  }

  // Datos filtrados
  const getFiltrado = () => {
    let esp = [...espData]
    let caja = [...cajaData]

    if (filtroMes) {
      const mesIdx = meses.indexOf(filtroMes)
      esp = esp.filter(v => v.mes === filtroMes)
      caja = caja.filter(v => v.fecha && new Date(v.fecha).getMonth() === mesIdx)
    }
    if (filtroVendedor) esp = esp.filter(v => (v.vendedor || '').toLowerCase().includes(filtroVendedor.toLowerCase()))
    if (filtroCiudad) esp = esp.filter(v => (v.ciudad || '').toLowerCase() === filtroCiudad.toLowerCase())
    if (filtroDoctor) esp = esp.filter(v => (v.facturado_por || '').toLowerCase().includes(filtroDoctor.toLowerCase()))
    if (filtroCliente) {
      esp = esp.filter(v => (v.cliente || '').toLowerCase().includes(filtroCliente.toLowerCase()))
      caja = caja.filter(v => (v.cliente_nombre || '').toLowerCase().includes(filtroCliente.toLowerCase()))
    }
    if (filtroSede) {
      caja = caja.filter(v => v.sede_id === filtroSede)
      esp = esp.filter(v => v.sede_id === filtroSede)
    }

    return { esp, caja }
  }

  const { esp: espF, caja: cajaF } = getFiltrado()

  // KPIs calculados sobre datos filtrados
  const totalIngresos = cajaF.reduce((s: number, v: any) => s + (v.monto || 0), 0)
  const totalEsp = espF.length
  const ticketPromedio = totalEsp > 0 ? Math.round(espF.reduce((s: number, v: any) => s + (v.monto || 0), 0) / totalEsp) : 0

  // Grafico 7 dias (caja)
  const hoy = new Date()
  const ventasDia = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(hoy)
    d.setDate(hoy.getDate() - (6 - i))
    const diaStr = d.toISOString().split('T')[0]
    const nombre = ['Dom','Lun','Mar','Mie','Jue','Vie','Sab'][d.getDay()]
    const total = cajaF.filter((m: any) => m.fecha?.startsWith(diaStr)).reduce((s: number, m: any) => s + (m.monto || 0), 0)
    return { dia: nombre, ventas: total, fecha: diaStr }
  })

  // Grafico por mes (caja)
  const cajaMes = meses.map((mes, mesIdx) => ({
    mes,
    ventas: cajaF.filter((m: any) => m.fecha && new Date(m.fecha).getMonth() === mesIdx).reduce((s: number, m: any) => s + (m.monto || 0), 0)
  }))

  const datosGrafico = modoDia === 'dia' ? ventasDia : cajaMes.filter(m => m.ventas > 0)
  const maxGrafico = datosGrafico.length > 0 ? Math.max(...datosGrafico.map((v: any) => v.ventas), 1) : 1

  // Detalle por dimension (ventas_especializadas)
  const getDetalleData = () => {
    const acc: Record<string, { nombre: string; ventas: number; monto: number }> = {}
    for (const v of espF) {
      let key = ''
      if (modoDetalle === 'ciudad') key = v.ciudad || 'Sin ciudad'
      else if (modoDetalle === 'doctor') key = v.facturado_por || 'Sin doctor'
      else if (modoDetalle === 'cliente') key = v.cliente || 'Sin cliente'
      else if (modoDetalle === 'sucursal') key = sedes.find((s: any) => s.id === v.sede_id)?.nombre || 'Sin sucursal'
      else key = v.vendedor || 'Sin vendedor'
      if (!acc[key]) acc[key] = { nombre: key, ventas: 0, monto: 0 }
      acc[key].ventas++
      acc[key].monto += v.monto || 0
    }
    return Object.values(acc).sort((a, b) => b.monto - a.monto).slice(0, 6)
  }

  const detalleDim = getDetalleData()
  const maxDetalle = detalleDim.length > 0 ? Math.max(...detalleDim.map(d => d.monto), 1) : 1

  // Top 10 Clientes
  const getTopClientes = () => {
    const acc: Record<string, { nombre: string; total: number; tx: number }> = {}
    for (const v of espF) {
      const k = (v.cliente || '').trim()
      if (!k) continue
      if (!acc[k]) acc[k] = { nombre: k, total: 0, tx: 0 }
      acc[k].total += v.monto || 0
      acc[k].tx++
    }
    for (const v of cajaF) {
      // Evita contar dos veces: las ventas especializadas y sus cobros de cuotas ya están arriba
      if (v.cuota_id || String(v.concepto || '').startsWith('Venta especializada')) continue
      const k = (v.cliente_nombre || '').trim()
      if (!k) continue
      if (!acc[k]) acc[k] = { nombre: k, total: 0, tx: 0 }
      acc[k].total += v.monto || 0
      acc[k].tx++
    }
    return Object.values(acc).sort((a, b) => b.total - a.total).slice(0, 10)
  }

  // Top 10 Productos
  const getTopProductos = () => {
    const acc: Record<string, { nombre: string; cantidad: number; total: number }> = {}
    for (const d of detalleData) {
      const k = (d.nombre_producto || '').trim()
      if (!k) continue
      if (!acc[k]) acc[k] = { nombre: k, cantidad: 0, total: 0 }
      acc[k].cantidad += d.cantidad || 1
      acc[k].total += d.subtotal || 0
    }
    for (const v of cajaF) {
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

  const ciudadesOpts = [...new Set(espData.map((v: any) => v.ciudad).filter(Boolean))]
  const doctoresOpts = [...new Set(espData.map((v: any) => v.facturado_por).filter(Boolean))]
  const hayFiltros = !!(filtroMes || filtroVendedor || filtroCiudad || filtroDoctor || filtroSede || filtroCliente)

  const limpiarFiltros = () => { setFiltroMes(''); setFiltroVendedor(''); setFiltroCiudad(''); setFiltroDoctor(''); setFiltroSede(''); setFiltroCliente('') }

  return (
    <div className="flex h-screen bg-gray-950 text-white">
      <Sidebar menuAbierto={menuAbierto} setMenuAbierto={setMenuAbierto} />
      <div className="flex-1 overflow-auto">
        <div className="border-b border-gray-800 px-4 md:px-8 py-4 flex items-center gap-3">
          <button onClick={() => setMenuAbierto(!menuAbierto)} className="md:hidden text-gray-400 hover:text-white text-xl">☰</button>
          <div>
            <h2 className="text-base md:text-lg font-semibold">Reportes</h2>
            <p className="text-xs md:text-sm text-gray-400">Datos en tiempo real desde Caja y Ventas</p>
          </div>
        </div>

        <div className="p-4 md:p-8">
          {cargando ? (
            <div className="text-center text-gray-400 py-12">Cargando reportes...</div>
          ) : (
            <>
              {/* KPIs */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mb-6">
                {[
                  { label: 'Total ingresos caja', value: 'S/ ' + totalIngresos.toLocaleString(), color: 'text-green-400', icon: '💰' },
                  { label: 'Ventas especializadas', value: totalEsp.toString(), color: 'text-blue-400', icon: '🛒' },
                  { label: 'Ticket promedio esp.', value: 'S/ ' + ticketPromedio.toLocaleString(), color: 'text-purple-400', icon: '🎫' },
                  { label: 'Con filtros activos', value: hayFiltros ? 'Si' : 'Sin filtros', color: hayFiltros ? 'text-yellow-400' : 'text-gray-400', icon: '🔍' },
                ].map((card) => (
                  <div key={card.label} className="bg-gray-900 border border-gray-800 rounded-xl p-3 md:p-5">
                    <div className="flex justify-between items-start mb-2">
                      <p className="text-xs text-gray-400">{card.label}</p>
                      <span className="text-base md:text-xl">{card.icon}</span>
                    </div>
                    <p className={'text-lg md:text-2xl font-bold ' + card.color}>{card.value}</p>
                  </div>
                ))}
              </div>

              {/* Filtros */}
              <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 mb-6">
                <p className="text-xs text-gray-400 mb-3 font-medium">Filtrar por:</p>
                <div className="flex flex-wrap gap-2">
                  <select value={filtroMes} onChange={e => setFiltroMes(e.target.value)} className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none">
                    <option value="">Todos los meses</option>
                    {meses.map(m => <option key={m} value={m}>{m}</option>)}
                  </select>
                  <select value={filtroVendedor} onChange={e => setFiltroVendedor(e.target.value)} className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none">
                    <option value="">Todos los vendedores</option>
                    {vendedores.map(v => <option key={v} value={v}>{v}</option>)}
                  </select>
                  {ciudadesOpts.length > 0 && (
                    <select value={filtroCiudad} onChange={e => setFiltroCiudad(e.target.value)} className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none">
                      <option value="">Todas las ciudades</option>
                      {ciudadesOpts.map((c: any) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  )}
                  {doctoresOpts.length > 0 && (
                    <select value={filtroDoctor} onChange={e => setFiltroDoctor(e.target.value)} className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none">
                      <option value="">Todos los doctores</option>
                      {doctoresOpts.map((d: any) => <option key={d} value={d}>{d}</option>)}
                    </select>
                  )}
                  {sedes.length > 0 && (
                    <select value={filtroSede} onChange={e => setFiltroSede(e.target.value)} className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none">
                      <option value="">Todas las sucursales</option>
                      {sedes.map((s: any) => <option key={s.id} value={s.id}>{s.nombre}</option>)}
                    </select>
                  )}
                  <input
                    type="text"
                    value={filtroCliente}
                    onChange={e => setFiltroCliente(e.target.value)}
                    placeholder="Buscar cliente..."
                    className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none w-36"
                  />
                  {hayFiltros && (
                    <button onClick={limpiarFiltros} className="text-xs text-gray-400 hover:text-white px-3 py-1.5 rounded-lg bg-gray-800 hover:bg-gray-700">
                      Limpiar
                    </button>
                  )}
                </div>
              </div>

              {/* Graficos */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
                <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 md:p-6">
                  <div className="flex justify-between items-center mb-4">
                    <h3 className="font-semibold text-sm md:text-base">
                      Ingresos {modoDia === 'dia' ? 'ultimos 7 dias' : 'por mes'} (Caja)
                    </h3>
                    <div className="flex gap-2">
                      <button onClick={() => setModoDia('dia')} className={'px-2 py-1 rounded-lg text-xs ' + (modoDia === 'dia' ? 'bg-blue-600 text-white' : 'bg-gray-800 text-gray-400')}>7 dias</button>
                      <button onClick={() => setModoDia('mes')} className={'px-2 py-1 rounded-lg text-xs ' + (modoDia === 'mes' ? 'bg-blue-600 text-white' : 'bg-gray-800 text-gray-400')}>Por mes</button>
                    </div>
                  </div>
                  {datosGrafico.length === 0 || datosGrafico.every((v: any) => v.ventas === 0) ? (
                    <div className="text-center text-gray-500 text-sm py-8">
                      <p className="text-2xl mb-2">📊</p>
                      <p>No hay ingresos en Caja para mostrar</p>
                    </div>
                  ) : (
                    <div className="flex items-end gap-1 md:gap-2 h-36 md:h-44">
                      {datosGrafico.map((v: any, i: number) => (
                        <div key={i} className="flex-1 flex flex-col items-center gap-1">
                          <p className="text-xs text-gray-500 hidden md:block truncate w-full text-center">S/{(v.ventas||0).toLocaleString()}</p>
                          <div
                            className="w-full bg-blue-600 rounded-t-md hover:bg-blue-500 transition-all"
                            style={{ height: (v.ventas||0) > 0 ? Math.max(((v.ventas||0) / maxGrafico * 100), 5) + '%' : '2px', opacity: (v.ventas||0) > 0 ? 1 : 0.2 }}
                          />
                          <p className="text-xs text-gray-400 truncate w-full text-center">{modoDia === 'dia' ? v.dia : v.mes?.slice(0,3)}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 md:p-6">
                  <div className="flex justify-between items-center mb-4">
                    <h3 className="font-semibold text-sm md:text-base">
                      Por {modoDetalle}
                    </h3>
                    <div className="flex gap-1 flex-wrap justify-end">
                      {['vendedor', 'sucursal', 'ciudad', 'doctor', 'cliente'].map(modo => (
                        <button key={modo} onClick={() => setModoDetalle(modo)} className={'px-2 py-1 rounded-lg text-xs ' + (modoDetalle === modo ? 'bg-blue-600 text-white' : 'bg-gray-800 text-gray-400')}>
                          {modo.charAt(0).toUpperCase() + modo.slice(1)}
                        </button>
                      ))}
                    </div>
                  </div>
                  {detalleDim.length === 0 ? (
                    <div className="text-center text-gray-500 text-sm py-8">
                      <p className="text-2xl mb-2">📋</p>
                      <p>Sin datos disponibles</p>
                    </div>
                  ) : (
                    <div className="space-y-3 md:space-y-4">
                      {detalleDim.map((d, i) => (
                        <div key={i}>
                          <div className="flex justify-between text-xs md:text-sm mb-1">
                            <span className="truncate mr-2 font-medium">{d.nombre}</span>
                            <span className="text-green-400 flex-shrink-0">S/ {d.monto.toLocaleString()}</span>
                          </div>
                          <div className="w-full bg-gray-800 rounded-full h-2">
                            <div className="bg-blue-600 h-2 rounded-full" style={{ width: (d.monto / maxDetalle * 100) + '%' }}></div>
                          </div>
                          <p className="text-xs text-gray-500 mt-1">{d.ventas} {d.ventas === 1 ? 'venta' : 'ventas'}</p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Top 10 Rankings */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
                {/* Top 10 Clientes */}
                <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
                  <div className="px-6 py-4 border-b border-gray-800">
                    <h3 className="font-semibold">Top 10 Clientes</h3>
                    <p className="text-xs text-gray-400 mt-1">Caja + ventas especializadas{hayFiltros ? ' (filtrado)' : ''}</p>
                  </div>
                  {topClientes.length === 0 ? (
                    <div className="text-center text-gray-500 py-8 text-sm">Sin datos</div>
                  ) : (
                    <div className="divide-y divide-gray-800">
                      {topClientes.map((c, i) => (
                        <div key={c.nombre} className="px-4 py-3 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <span className={'text-xs font-bold w-5 flex-shrink-0 ' + (i === 0 ? 'text-yellow-400' : i === 1 ? 'text-gray-300' : i === 2 ? 'text-orange-400' : 'text-gray-500')}>#{i+1}</span>
                            <div className="min-w-0">
                              <p className="text-sm font-medium truncate">{c.nombre}</p>
                              <div className="w-full bg-gray-800 rounded-full h-1 mt-1">
                                <div className="bg-blue-600 h-1 rounded-full" style={{ width: (c.total / maxCliente * 100) + '%' }}></div>
                              </div>
                            </div>
                          </div>
                          <div className="text-right flex-shrink-0">
                            <p className="text-green-400 text-sm font-bold">S/ {c.total.toLocaleString()}</p>
                            <p className="text-gray-500 text-xs">{c.tx} compra(s)</p>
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
                    <p className="text-xs text-gray-400 mt-1">Ventas diarias + caja{hayFiltros ? ' (filtrado)' : ''}</p>
                  </div>
                  {topProductos.length === 0 ? (
                    <div className="text-center text-gray-500 py-8 text-sm">Sin datos</div>
                  ) : (
                    <div className="divide-y divide-gray-800">
                      {topProductos.map((p, i) => (
                        <div key={p.nombre} className="px-4 py-3 flex items-center justify-between gap-3">
                          <div className="flex items-center gap-3 min-w-0">
                            <span className={'text-xs font-bold w-5 flex-shrink-0 ' + (i === 0 ? 'text-yellow-400' : i === 1 ? 'text-gray-300' : i === 2 ? 'text-orange-400' : 'text-gray-500')}>#{i+1}</span>
                            <div className="min-w-0">
                              <p className="text-sm font-medium truncate">{p.nombre}</p>
                              <div className="w-full bg-gray-800 rounded-full h-1 mt-1">
                                <div className="bg-purple-600 h-1 rounded-full" style={{ width: (p.total / maxProducto * 100) + '%' }}></div>
                              </div>
                            </div>
                          </div>
                          <div className="text-right flex-shrink-0">
                            <p className="text-green-400 text-sm font-bold">S/ {p.total.toLocaleString()}</p>
                            <p className="text-gray-500 text-xs">{p.cantidad} uds</p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {/* Ventas especializadas por mes */}
              <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 md:p-6">
                <h3 className="font-semibold mb-4 text-sm md:text-base">Ventas especializadas por mes{hayFiltros ? ' (filtrado)' : ''}</h3>
                {espF.length === 0 ? (
                  <div className="text-center text-gray-500 text-sm py-6">No hay ventas especializadas</div>
                ) : (() => {
                  const ventasPorMes = meses.map(mes => ({
                    mes,
                    ventas: espF.filter((v: any) => v.mes === mes).reduce((s: number, v: any) => s + (v.monto || 0), 0),
                    count: espF.filter((v: any) => v.mes === mes).length,
                  })).filter(m => m.ventas > 0)
                  if (ventasPorMes.length === 0) return <div className="text-center text-gray-500 text-sm py-6">Sin datos con estos filtros</div>
                  const totalAnio = ventasPorMes.reduce((s, x) => s + x.ventas, 0)
                  const maxMes = Math.max(...ventasPorMes.map(x => x.ventas), 1)
                  return (
                    <>
                      <div className="md:hidden space-y-2">
                        {ventasPorMes.map((m) => (
                          <div key={m.mes} className="flex justify-between items-center py-1">
                            <span className="text-sm">{m.mes}</span>
                            <span className="text-green-400 font-bold text-sm">S/ {m.ventas.toLocaleString()}</span>
                          </div>
                        ))}
                      </div>
                      <table className="w-full hidden md:table">
                        <thead>
                          <tr className="border-b border-gray-800">
                            <th className="text-left py-3 text-xs text-gray-400 uppercase">Mes</th>
                            <th className="text-left py-3 text-xs text-gray-400 uppercase">Ventas</th>
                            <th className="text-left py-3 text-xs text-gray-400 uppercase">Monto</th>
                            <th className="text-left py-3 text-xs text-gray-400 uppercase">Participacion</th>
                          </tr>
                        </thead>
                        <tbody>
                          {ventasPorMes.map((m) => (
                            <tr key={m.mes} className="border-b border-gray-800 hover:bg-gray-800">
                              <td className="py-3 text-sm">{m.mes}</td>
                              <td className="py-3 text-sm text-gray-300">{m.count}</td>
                              <td className="py-3 text-sm text-green-400 font-bold">S/ {m.ventas.toLocaleString()}</td>
                              <td className="py-3">
                                <div className="flex items-center gap-2">
                                  <div className="flex-1 bg-gray-800 rounded-full h-2">
                                    <div className="bg-green-600 h-2 rounded-full" style={{ width: (m.ventas / maxMes * 100) + '%' }}></div>
                                  </div>
                                  <span className="text-xs text-gray-400 w-8">{Math.round(m.ventas / Math.max(totalAnio, 1) * 100)}%</span>
                                </div>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </>
                  )
                })()}
              </div>
            </>
          )}

          {!cargando && espF.length > 0 && (() => {
            const num = mapaNumeroCompra(espData)
            const ultimas = [...espF].sort((a, b) => String(b.fecha_venta || '').localeCompare(String(a.fecha_venta || ''))).slice(0, 15)
            return (
              <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 md:p-6 mt-6 overflow-x-auto">
                <h3 className="font-semibold mb-3">Últimas ventas especializadas</h3>
                <table className="w-full min-w-max text-sm">
                  <thead><tr className="text-xs text-gray-400 uppercase border-b border-gray-800">
                    {['Fecha', 'N° compra', 'Cliente', 'Ciudad', 'Sucursal', 'Vendedor', 'Guía / factura', 'Monto'].map(h => <th key={h} className="text-left py-2 pr-4">{h}</th>)}
                  </tr></thead>
                  <tbody>
                    {ultimas.map(v => (
                      <tr key={v.id} className="border-b border-gray-800">
                        <td className="py-2 pr-4 text-gray-300">{v.fecha_venta || '-'}</td>
                        <td className="py-2 pr-4"><span className="text-xs bg-blue-900/60 text-blue-200 px-2 py-0.5 rounded-full">{num[v.id] || '-'}</span></td>
                        <td className="py-2 pr-4">{v.cliente || '-'}</td>
                        <td className="py-2 pr-4 text-gray-300">{v.ciudad || '-'}</td>
                        <td className="py-2 pr-4 text-gray-300">{sedes.find((s: any) => s.id === v.sede_id)?.nombre || '-'}</td>
                        <td className="py-2 pr-4 text-gray-300">{v.vendedor || '-'}</td>
                        <td className="py-2 pr-4 text-gray-300">{v.guia_factura || '-'}</td>
                        <td className="py-2 pr-4 text-green-400 font-semibold">S/ {Number(v.monto || 0).toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )
          })()}
        </div>
      </div>
    </div>
  )
}
