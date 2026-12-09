'use client'
// Panel del dueño de la plataforma: estadísticas de TODAS las empresas.
// Los datos vienen ya resumidos de la función plataforma_resumen() (SQL 19),
// que solo pueden usar los administradores de plataforma.
import { useEffect, useState } from 'react'
import { supabase, isPlatformAdmin } from '../../../lib/supabase'
import Sidebar from '../../../components/Sidebar'

const BARRA = '#338ced' // un solo tono (azul) para todas las barras: la identidad la da el texto, no el color

const soles = (n: any) => 'S/ ' + Number(n || 0).toLocaleString('es-PE', { minimumFractionDigits: 0, maximumFractionDigits: 2 })
const compacto = (n: any) => {
  const v = Number(n || 0)
  if (Math.abs(v) >= 1_000_000) return 'S/ ' + (v / 1_000_000).toLocaleString('es-PE', { maximumFractionDigits: 1 }) + ' M'
  if (Math.abs(v) >= 10_000) return 'S/ ' + (v / 1_000).toLocaleString('es-PE', { maximumFractionDigits: 1 }) + ' mil'
  return soles(v)
}
const entero = (n: any) => Number(n || 0).toLocaleString('es-PE')
const fecha = (f: any) => f ? new Date(String(f).length <= 10 ? f + 'T12:00:00' : f).toLocaleDateString('es-PE', { day: '2-digit', month: 'short', year: 'numeric' }) : '—'
const nombreMes = (ym: string) => {
  const [y, m] = ym.split('-').map(Number)
  return new Date(y, m - 1, 1).toLocaleDateString('es-PE', { month: 'short', year: '2-digit' })
}

const PERIODOS = [
  { key: 'mes', label: 'Este mes' },
  { key: '3m', label: 'Últimos 3 meses' },
  { key: 'anio', label: 'Este año' },
  { key: 'todo', label: 'Todo' },
]
const rango = (p: string) => {
  const hoy = new Date()
  const iso = (d: Date) => d.toISOString().slice(0, 10)
  if (p === 'mes') return { desde: iso(new Date(hoy.getFullYear(), hoy.getMonth(), 1)), hasta: iso(hoy) }
  if (p === '3m') return { desde: iso(new Date(hoy.getFullYear(), hoy.getMonth() - 2, 1)), hasta: iso(hoy) }
  if (p === 'anio') return { desde: iso(new Date(hoy.getFullYear(), 0, 1)), hasta: iso(hoy) }
  return { desde: null, hasta: null }
}

function Tile({ label, value, nota }: { label: string, value: string, nota?: string }) {
  return (
    <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
      <p className="text-xs text-gray-400">{label}</p>
      <p className="text-xl font-semibold mt-1">{value}</p>
      {nota && <p className="text-xs text-gray-500 mt-1">{nota}</p>}
    </div>
  )
}

// Ranking con barra horizontal; el valor va escrito en texto (no depende del color)
function Ranking({ titulo, filas, nombre, detalle, valor, nota }: {
  titulo: string, filas: any[], nombre: (f: any) => string, detalle: (f: any) => string, valor: (f: any) => number, nota?: string
}) {
  const max = Math.max(...filas.map(valor), 1)
  return (
    <div className="bg-gray-900 border border-gray-800 rounded-xl p-5">
      <h3 className="font-semibold mb-1">{titulo}</h3>
      {nota && <p className="text-xs text-gray-500 mb-3">{nota}</p>}
      {filas.length === 0 ? <p className="text-sm text-gray-500 py-6 text-center">Sin datos en este período</p> : (
        <ol className="space-y-3 mt-3">
          {filas.map((f, i) => (
            <li key={i} title={`${nombre(f)} — ${soles(valor(f))}`}>
              <div className="flex justify-between gap-3 text-sm">
                <span className="truncate"><span className="text-gray-500 mr-2">{i + 1}.</span>{nombre(f)}</span>
                <span className="font-medium whitespace-nowrap tabular-nums">{soles(valor(f))}</span>
              </div>
              <div className="flex items-center gap-2 mt-1">
                <div className="flex-1 h-2 bg-gray-800 rounded">
                  <div className="h-2 rounded" style={{ width: `${Math.max(valor(f) / max * 100, 2)}%`, background: BARRA }} />
                </div>
              </div>
              <p className="text-xs text-gray-500 mt-0.5 truncate">{detalle(f)}</p>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

// Facturación por mes: barras verticales, una sola serie, tooltip al pasar el mouse y vista de tabla
function Mensual({ datos }: { datos: any[] }) {
  const [hover, setHover] = useState<number | null>(null)
  const [tabla, setTabla] = useState(false)
  const max = Math.max(...datos.map(d => Number(d.facturado)), 1)
  return (
    <div className="bg-gray-900 border border-gray-800 rounded-xl p-5">
      <div className="flex justify-between items-center mb-4">
        <div>
          <h3 className="font-semibold">Facturación por mes</h3>
          <p className="text-xs text-gray-500">Ventas diarias + especializadas, todas las empresas filtradas</p>
        </div>
        <button onClick={() => setTabla(!tabla)} className="text-xs text-blue-400 hover:text-blue-300">{tabla ? 'Ver gráfico' : 'Ver tabla'}</button>
      </div>
      {tabla ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-gray-400 text-xs text-left">
              <th className="py-2">Mes</th><th className="text-right">Facturado</th><th className="text-right">Ventas</th>
              <th className="text-right">Ingresos caja</th><th className="text-right">Egresos caja</th><th className="text-right">Clientes nuevos</th>
            </tr></thead>
            <tbody>{datos.map(d => (
              <tr key={d.mes} className="border-t border-gray-800 tabular-nums">
                <td className="py-2">{nombreMes(d.mes)}</td><td className="text-right">{soles(d.facturado)}</td><td className="text-right">{entero(d.ventas)}</td>
                <td className="text-right">{soles(d.ingresos)}</td><td className="text-right">{soles(d.egresos)}</td><td className="text-right">{entero(d.clientes_nuevos)}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : (
        <div className="relative">
          <div className="flex items-end gap-1 h-48 border-b border-gray-700">
            {datos.map((d, i) => (
              <div key={d.mes} className="flex-1 h-full flex items-end justify-center cursor-default"
                onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
                <div className="w-full max-w-10 rounded-t" style={{
                  height: `${Number(d.facturado) > 0 ? Math.max(Number(d.facturado) / max * 100, 1.5) : 0}%`,
                  background: BARRA, opacity: hover === null || hover === i ? 1 : 0.45,
                }} />
              </div>
            ))}
          </div>
          <div className="flex gap-1 mt-1">
            {datos.map(d => <div key={d.mes} className="flex-1 text-center text-[10px] text-gray-500 truncate">{nombreMes(d.mes)}</div>)}
          </div>
          {hover !== null && datos[hover] && (
            <div className="absolute top-0 right-0 bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-xs pointer-events-none">
              <p className="font-semibold mb-1">{nombreMes(datos[hover].mes)}</p>
              <p>Facturado: <b>{soles(datos[hover].facturado)}</b></p>
              <p>Ventas: {entero(datos[hover].ventas)}</p>
              <p>Ingresos caja: {soles(datos[hover].ingresos)}</p>
              <p>Clientes nuevos: {entero(datos[hover].clientes_nuevos)}</p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default function EstadisticasPlataforma() {
  const [menuAbierto, setMenuAbierto] = useState(false)
  const [permitido, setPermitido] = useState<boolean | null>(null)
  const [periodo, setPeriodo] = useState('todo')
  const [empresa, setEmpresa] = useState('')
  const [empresas, setEmpresas] = useState<any[]>([])
  const [datos, setDatos] = useState<any>(null)
  const [cargando, setCargando] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    isPlatformAdmin().then(ok => {
      setPermitido(ok)
      if (ok) supabase.from('empresas').select('id, nombre').order('nombre').then(({ data }) => setEmpresas(data || []))
    })
  }, [])

  useEffect(() => {
    if (!permitido) return
    const { desde, hasta } = rango(periodo)
    setCargando(true)
    setError('')
    supabase.rpc('plataforma_resumen', { p_desde: desde, p_hasta: hasta, p_empresa: empresa || null }).then(({ data, error }) => {
      if (error) setError(error.message)
      else setDatos(data)
      setCargando(false)
    })
  }, [permitido, periodo, empresa])

  if (permitido === false) {
    return (
      <div className="flex h-screen bg-gray-950 text-white items-center justify-center">
        <div className="text-center">
          <p className="text-lg font-semibold mb-2">Acceso restringido</p>
          <p className="text-gray-400 text-sm">Solo el dueño de la plataforma puede ver estas estadísticas</p>
          <a href="/" className="mt-4 inline-block bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm">Volver</a>
        </div>
      </div>
    )
  }

  const k = datos?.kpis || {}
  const utilidad = Number(k.ingresos_caja || 0) - Number(k.egresos_caja || 0) - Number(k.compras || 0)

  return (
    <div className="flex h-screen bg-gray-950 text-white">
      <Sidebar menuAbierto={menuAbierto} setMenuAbierto={setMenuAbierto} />
      <div className="flex-1 overflow-auto">
        <div className="border-b border-gray-800 px-4 md:px-8 py-4 flex items-center gap-3">
          <button onClick={() => setMenuAbierto(!menuAbierto)} className="md:hidden text-gray-400 hover:text-white text-xl">☰</button>
          <div>
            <h2 className="text-base md:text-lg font-semibold">Estadísticas de la plataforma</h2>
            <p className="text-xs md:text-sm text-gray-400">Todas las empresas registradas en OFTALMANAGER</p>
          </div>
        </div>

        <div className="p-4 md:p-8 space-y-6">
          {/* Filtros: una sola fila */}
          <div className="flex flex-wrap gap-2 items-center">
            <div className="flex bg-gray-900 border border-gray-800 rounded-lg p-1">
              {PERIODOS.map(p => (
                <button key={p.key} onClick={() => setPeriodo(p.key)}
                  className={'px-3 py-1.5 rounded-md text-sm ' + (periodo === p.key ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-white')}>
                  {p.label}
                </button>
              ))}
            </div>
            <select value={empresa} onChange={e => setEmpresa(e.target.value)}
              className="bg-gray-900 border border-gray-800 rounded-lg px-3 py-2 text-sm text-white focus:outline-none">
              <option value="">Todas las empresas</option>
              {empresas.map(e => <option key={e.id} value={e.id}>{e.nombre}</option>)}
            </select>
            {datos && <span className="text-xs text-gray-500">Datos al {new Date(datos.generado).toLocaleString('es-PE')}</span>}
          </div>

          {error && <p className="text-sm text-red-400">No se pudo cargar: {error}</p>}
          {cargando && !datos ? <p className="text-gray-400 text-sm">Cargando estadísticas...</p> : datos && (
            <div className={'space-y-6 ' + (cargando ? 'opacity-60' : '')}>
              {/* Cifra principal + resumen */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="bg-gray-900 border border-gray-800 rounded-xl p-6 flex flex-col justify-center">
                  <p className="text-sm text-gray-400">Facturado</p>
                  <p className="text-5xl font-semibold mt-2">{compacto(k.facturado)}</p>
                  <p className="text-sm text-gray-400 mt-3">{entero(k.num_ventas)} ventas · ticket promedio {soles(k.ticket_promedio)}</p>
                  <p className="text-xs text-gray-500 mt-1">Diarias {soles(k.ventas_diarias)} · Especializadas {soles(k.ventas_especializadas)}</p>
                </div>
                <div className="lg:col-span-2 grid grid-cols-2 md:grid-cols-3 gap-3">
                  <Tile label="Ingresos en caja" value={soles(k.ingresos_caja)} />
                  <Tile label="Egresos en caja" value={soles(k.egresos_caja)} />
                  <Tile label="Resultado de caja" value={soles(utilidad)} nota="Ingresos − egresos − compras" />
                  <Tile label="Por cobrar (cuotas)" value={soles(k.por_cobrar)} nota="Pendiente a hoy" />
                  <Tile label="Por pagar" value={soles(k.por_pagar)} nota="Pendiente a hoy" />
                  <Tile label="Compras" value={soles(k.compras)} />
                </div>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-3">
                <Tile label="Empresas" value={`${entero(k.empresas_activas)} / ${entero(k.empresas)}`} nota="activas / total" />
                <Tile label="Usuarios" value={entero(k.usuarios)} />
                <Tile label="Clientes" value={entero(k.clientes)} nota={`${entero(k.clientes_nuevos)} nuevos`} />
                <Tile label="Sedes" value={entero(k.sedes)} />
                <Tile label="Citas" value={entero(k.citas)} />
                <Tile label="Consultas" value={entero(k.consultas)} />
                <Tile label="Productos" value={entero(k.productos)} />
                <Tile label="Inventario" value={compacto(k.valor_inventario)} nota="a costo" />
              </div>

              <Mensual datos={datos.mensual || []} />

              {/* Empresas */}
              <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
                <div className="px-5 py-4 border-b border-gray-800">
                  <h3 className="font-semibold">Empresas</h3>
                  <p className="text-xs text-gray-500">Ordenadas por facturación del período</p>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead><tr className="text-gray-400 text-xs text-left">
                      <th className="px-5 py-2">Empresa</th><th className="text-right px-3">Facturado</th><th className="text-right px-3">Ventas</th>
                      <th className="text-right px-3">Ingresos</th><th className="text-right px-3">Egresos</th><th className="text-right px-3">Por cobrar</th>
                      <th className="text-right px-3">Clientes</th><th className="text-right px-3">Usuarios</th><th className="text-right px-3">Citas</th>
                      <th className="px-3">Última venta</th><th className="px-3">Último acceso</th><th className="px-3">Estado</th>
                    </tr></thead>
                    <tbody>{(datos.por_empresa || []).map((e: any) => (
                      <tr key={e.id} className="border-t border-gray-800 tabular-nums">
                        <td className="px-5 py-3">
                          <button onClick={() => setEmpresa(empresa === e.id ? '' : e.id)} className="text-left hover:text-blue-400">
                            <p className="font-medium">{e.nombre}</p>
                          </button>
                          <p className="text-xs text-gray-500">{e.ciudad || 'Sin ciudad'} · desde {fecha(e.desde)} · {entero(e.sedes)} sede(s)</p>
                        </td>
                        <td className="text-right px-3 font-medium">{soles(e.facturado)}</td>
                        <td className="text-right px-3">{entero(e.num_ventas)}</td>
                        <td className="text-right px-3">{soles(e.ingresos)}</td>
                        <td className="text-right px-3">{soles(e.egresos)}</td>
                        <td className="text-right px-3">{soles(e.por_cobrar)}</td>
                        <td className="text-right px-3">{entero(e.clientes)}</td>
                        <td className="text-right px-3">{entero(e.usuarios)}</td>
                        <td className="text-right px-3">{entero(e.citas)}</td>
                        <td className="px-3 whitespace-nowrap">{fecha(e.ultima_venta)}</td>
                        <td className="px-3 whitespace-nowrap">{fecha(e.ultimo_acceso)}</td>
                        <td className="px-3">
                          <span className={'text-xs px-2 py-0.5 rounded-full ' + (e.activo ? 'bg-green-900 text-green-300' : 'bg-gray-800 text-gray-400')}>
                            {e.activo ? '● Activa' : '○ Inactiva'}
                          </span>
                        </td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              </div>

              {/* Rankings */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Ranking titulo="Productos más vendidos" filas={datos.top_productos || []}
                  nombre={f => f.producto} valor={f => Number(f.monto)}
                  detalle={f => `${entero(f.cantidad)} und. · ${f.empresas}${f.estimado ? ' · estimado' : ''}`}
                  nota="Las ventas antiguas sin detalle se estiman desde el concepto de caja (monto repartido en partes iguales)." />
                <Ranking titulo="Mejores clientes" filas={datos.top_clientes || []}
                  nombre={f => f.cliente} valor={f => Number(f.monto)}
                  detalle={f => `${f.empresa} · ${entero(f.compras)} compra(s) · última ${fecha(f.ultima)}`} />
                <Ranking titulo="Mejores sedes" filas={datos.top_sedes || []}
                  nombre={f => f.sede} valor={f => Number(f.monto)}
                  detalle={f => `${f.empresa}${f.ciudad ? ' · ' + f.ciudad : ''} · ${entero(f.ventas)} venta(s)`} />
                <Ranking titulo="Mejores vendedores" filas={datos.top_vendedores || []}
                  nombre={f => f.vendedor} valor={f => Number(f.monto)}
                  detalle={f => `${f.empresa} · ${entero(f.ventas)} venta(s)`} />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Ranking titulo="Ingresos por método de pago" filas={datos.metodos_pago || []}
                  nombre={f => f.metodo.charAt(0).toUpperCase() + f.metodo.slice(1)} valor={f => Number(f.monto)}
                  detalle={f => `${entero(f.n)} movimiento(s) de caja`} />

                {/* Base de datos */}
                <div className="bg-gray-900 border border-gray-800 rounded-xl p-5">
                  <h3 className="font-semibold mb-1">Base de datos</h3>
                  <p className="text-xs text-gray-500 mb-4">Total de la plataforma (no depende de los filtros)</p>
                  <div className="grid grid-cols-2 gap-3 mb-4">
                    <Tile label="Tamaño" value={datos.base_datos?.tamano || '—'} />
                    <Tile label="Cuentas de acceso" value={entero(datos.base_datos?.cuentas)} />
                  </div>
                  <table className="w-full text-sm">
                    <tbody>{(datos.base_datos?.tablas || []).map((t: any) => (
                      <tr key={t.tabla} className="border-t border-gray-800">
                        <td className="py-1.5 text-gray-300">{t.tabla}</td>
                        <td className="text-right tabular-nums">{entero(t.filas)}</td>
                      </tr>
                    ))}</tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
