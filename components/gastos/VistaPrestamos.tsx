'use client'
// Control de gastos > PRÉSTAMOS: resumen de cada préstamo y cronograma tipo Excel
// (filas = meses, columnas = préstamos). Tocar una celda marca la cuota pagada / no pagada.
import { useState } from 'react'
import { MESES, soles, hoyISO, fechaCorta } from '../../lib/negocio'
import { estaPagadoGasto, saldoGasto, totalGasto, pagadoGasto, mesSiguiente } from '../../lib/gastos'

type Prestamo = { key: string, banco: string, descripcion: string, cuotas: any[], det: any }

export default function VistaPrestamos({ gastos, onPagar, onDesmarcar, onEditar, onVerPrestamo, onNuevo, nombreSede }: {
  gastos: any[], onPagar: (g: any) => void, onDesmarcar: (g: any) => void, onEditar: (g: any) => void, onVerPrestamo: (g: any) => void, onNuevo: () => void, nombreSede: (id?: string) => string,
}) {
  const hoy = hoyISO()
  const mesHoy = hoy.slice(0, 7)
  const [verTerminados, setVerTerminados] = useState(false)
  const [verPasados, setVerPasados] = useState(false)

  // Agrupar cuotas por préstamo (grupo_id) — un préstamo de una sola cuota usa su propio id
  const mapa = new Map<string, Prestamo>()
  gastos.filter(g => g.categoria === 'banco').forEach(g => {
    const k = g.grupo_id || g.id
    if (!mapa.has(k)) mapa.set(k, { key: k, banco: g.proveedor, descripcion: g.producto || g.detalle?.tipo_credito || 'Préstamo', cuotas: [], det: g.detalle || {} })
    mapa.get(k)!.cuotas.push(g)
  })
  const todos = [...mapa.values()].map(p => ({ ...p, cuotas: p.cuotas.sort((a, b) => String(a.fecha_vencimiento).localeCompare(String(b.fecha_vencimiento))) }))
  const activos = todos.filter(p => p.cuotas.some(c => !estaPagadoGasto(c)))
  const prestamos = (verTerminados ? todos : activos).sort((a, b) => a.banco.localeCompare(b.banco))

  const cuotasMes = activos.flatMap(p => p.cuotas).filter(c => (c.fecha_vencimiento || '').slice(0, 7) === mesHoy)
  const deudaTotal = activos.flatMap(p => p.cuotas).filter(c => !estaPagadoGasto(c)).reduce((s, c) => s + saldoGasto(c), 0)
  const interesMes = cuotasMes.reduce((s, c) => s + (Number(c.detalle?.interes_mes) || 0), 0)

  // Meses del cronograma
  const fechas = prestamos.flatMap(p => p.cuotas.map(c => (c.fecha_vencimiento || '').slice(0, 7))).filter(Boolean).sort()
  const primerPend = prestamos.flatMap(p => p.cuotas).filter(c => !estaPagadoGasto(c)).map(c => (c.fecha_vencimiento || '').slice(0, 7)).filter(Boolean).sort()[0]
  let desde = verPasados ? fechas[0] : [primerPend || mesHoy, mesHoy].sort()[0]
  const hasta = fechas[fechas.length - 1]
  const meses: string[] = []
  if (desde && hasta) { let x = desde; let g = 0; while (x <= hasta && g++ < 240) { meses.push(x); x = mesSiguiente(x, 1) } }
  if (!desde) desde = mesHoy

  const celda = (p: Prestamo, mes: string) => p.cuotas.filter(c => (c.fecha_vencimiento || '').slice(0, 7) === mes)

  if (!todos.length) return (
    <div className="text-center py-16 bg-gray-900 border border-gray-800 rounded-xl">
      <p className="text-5xl mb-3">🏦</p>
      <p className="text-sm text-gray-300">Aún no registras préstamos.</p>
      <p className="text-xs text-gray-500 mt-1 mb-4">Pon el monto prestado, el interés y el N° de cuotas: el cronograma se arma solo.</p>
      <button onClick={onNuevo} className="bg-blue-600 hover:bg-blue-700 px-4 py-2 rounded-lg text-sm">+ Registrar préstamo</button>
    </div>
  )

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Mini titulo="Deuda total en préstamos" valor={soles(deudaTotal)} color="text-yellow-300" />
        <Mini titulo={`Cuotas de ${MESES[Number(mesHoy.slice(5)) - 1]}`} valor={soles(cuotasMes.reduce((s, c) => s + totalGasto(c), 0))} sub={`${cuotasMes.filter(c => !estaPagadoGasto(c)).length} por pagar`} color="text-white" />
        <Mini titulo="Pagado este mes" valor={soles(cuotasMes.reduce((s, c) => s + Math.min(pagadoGasto(c), totalGasto(c)), 0))} color="text-green-400" />
        <Mini titulo="Interés estimado del mes" valor={soles(interesMes)} sub="se ajusta al pagar cada cuota" color="text-orange-300" />
      </div>

      {/* Tarjetas por préstamo */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {prestamos.map(p => {
          const pagadas = p.cuotas.filter(estaPagadoGasto).length
          const n = p.cuotas.length
          const saldo = p.cuotas.filter(c => !estaPagadoGasto(c)).reduce((s, c) => s + saldoGasto(c), 0)
          const prox = p.cuotas.find(c => !estaPagadoGasto(c))
          const atrasadas = p.cuotas.filter(c => !estaPagadoGasto(c) && c.fecha_vencimiento < hoy).length
          const pct = n ? Math.round(pagadas / n * 100) : 0
          return (
            <div key={p.key} onClick={() => onVerPrestamo(p.cuotas[0])} title="Ver el préstamo completo" className={'group bg-gray-900 border rounded-xl p-4 cursor-pointer transition-all hover:-translate-y-0.5 hover:shadow-lg hover:shadow-blue-900/30 ' + (atrasadas ? 'border-red-800 hover:border-red-600' : !prox ? 'border-green-800 hover:border-green-600' : 'border-gray-800 hover:border-blue-600')}>
              <div className="flex justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold truncate">🏦 {p.banco}</p>
                  <p className="text-xs text-blue-300 truncate">{p.descripcion}{p.det.numero_credito ? ` · N° ${p.det.numero_credito}` : ''}</p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-gray-500">Saldo</p>
                  <p className="font-bold text-yellow-300">{soles(saldo)}</p>
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2 mt-3 text-[11px]">
                <div><p className="text-gray-500">Prestado</p><p className="text-gray-200">{p.det.monto_prestamo ? soles(p.det.monto_prestamo) : '-'}</p></div>
                <div><p className="text-gray-500">Total a pagar</p><p className="text-gray-200">{p.det.monto_total ? soles(p.det.monto_total) : soles(p.cuotas.reduce((s, c) => s + totalGasto(c), 0))}</p></div>
                <div><p className="text-gray-500">Interés</p><p className="text-orange-300">{p.det.interes_total ? soles(p.det.interes_total) : '-'}{p.det.interes_pct ? ` (${p.det.interes_pct}%)` : ''}</p></div>
              </div>
              <div className="mt-3">
                <div className="flex justify-between text-[11px] text-gray-400 mb-1"><span>{pagadas} de {n} cuotas pagadas</span><span>{pct}%</span></div>
                <div className="h-2 bg-gray-800 rounded-full overflow-hidden"><div className="h-full bg-gradient-to-r from-blue-500 to-green-400" style={{ width: pct + '%' }} /></div>
              </div>
              {prox ? (
                <div className="flex items-center justify-between mt-3 gap-2">
                  <p className={'text-xs ' + (prox.fecha_vencimiento < hoy ? 'text-red-400 font-semibold' : 'text-gray-300')}>
                    Próxima: cuota {prox.numero_cuota || 1} · {soles(saldoGasto(prox))} · {fechaCorta(prox.fecha_vencimiento)}{atrasadas ? ` · ${atrasadas} atrasada(s)` : ''}
                  </p>
                  <button onClick={e => { e.stopPropagation(); onPagar(prox) }} className="bg-green-600 hover:bg-green-500 text-xs font-semibold px-2.5 py-1 rounded-lg whitespace-nowrap">Pagar</button>
                </div>
              ) : <p className="text-xs text-green-400 mt-3">🎉 Préstamo pagado por completo</p>}
              <p className="text-[11px] text-blue-400 mt-2 group-hover:text-blue-300">Ver detalle completo →</p>
              {(p.det.asesor || p.cuotas[0]?.sede_id) && <p className="text-[11px] text-gray-500 mt-2">{p.det.asesor ? `Asesor: ${p.det.asesor}${p.det.asesor_telefono ? ' · ' + p.det.asesor_telefono : ''}` : ''}{p.cuotas[0]?.sede_id ? ` · 📍 ${nombreSede(p.cuotas[0].sede_id)}` : ''}</p>}
            </div>
          )
        })}
      </div>

      {/* Cronograma mensual */}
      <div className="bg-gray-900 border border-gray-800 rounded-xl">
        <div className="flex flex-wrap justify-between items-center gap-2 px-4 py-3 border-b border-gray-800">
          <div>
            <h3 className="font-semibold text-sm">📅 Cronograma de pagos por mes</h3>
            <p className="text-[11px] text-gray-500">Toca una cuota para marcarla pagada (o desmarcarla)</p>
          </div>
          <div className="flex gap-3 text-xs text-gray-400">
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={verPasados} onChange={e => setVerPasados(e.target.checked)} /> Meses pasados</label>
            <label className="flex items-center gap-1.5"><input type="checkbox" checked={verTerminados} onChange={e => setVerTerminados(e.target.checked)} /> Préstamos terminados</label>
          </div>
        </div>
        {prestamos.length === 0 ? <p className="text-center text-xs text-gray-500 py-8">No hay préstamos activos. 🎉</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-gray-950 text-gray-400">
                <tr>
                  <th className="px-3 py-2 text-left font-medium sticky left-0 bg-gray-950 z-10">Mes</th>
                  {prestamos.map(p => <th key={p.key} onClick={() => onVerPrestamo(p.cuotas[0])} title="Ver el préstamo completo" className="px-3 py-2 text-right font-medium whitespace-nowrap cursor-pointer hover:text-blue-300">{p.banco}<p className="text-[10px] text-gray-500 font-normal truncate max-w-32 ml-auto">{p.descripcion}</p></th>)}
                  <th className="px-3 py-2 text-right font-medium">Total del mes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-800/70">
                {meses.map(mes => {
                  const delMes = prestamos.flatMap(p => celda(p, mes))
                  const totalMes = delMes.reduce((s, c) => s + totalGasto(c), 0)
                  const pagMes = delMes.filter(estaPagadoGasto).length
                  return (
                    <tr key={mes} className={mes === mesHoy ? 'bg-blue-950/30' : ''}>
                      <td className={'px-3 py-2 whitespace-nowrap sticky left-0 z-10 ' + (mes === mesHoy ? 'bg-blue-950 text-blue-200 font-semibold' : 'bg-gray-900 text-gray-300')}>{MESES[Number(mes.slice(5)) - 1].slice(0, 3)} {mes.slice(0, 4)}{mes === mesHoy ? ' · hoy' : ''}</td>
                      {prestamos.map(p => {
                        const cs = celda(p, mes)
                        return (
                          <td key={p.key} className="px-2 py-1.5 text-right">
                            {cs.map(c => {
                              const pag = estaPagadoGasto(c)
                              const atr = !pag && c.fecha_vencimiento < hoy
                              return (
                                <button key={c.id} onClick={() => pag ? onDesmarcar(c) : onPagar(c)} onContextMenu={e => { e.preventDefault(); onEditar(c) }}
                                  title={`Cuota ${c.numero_cuota || 1}/${c.total_cuotas || 1} · vence ${fechaCorta(c.fecha_vencimiento)}${c.detalle?.interes_mes ? ` · interés ${soles(c.detalle.interes_mes)}` : ''}\n${pag ? 'Pagada — toca para desmarcar' : 'Toca para marcar pagada'} · clic derecho para editar`}
                                  className={'inline-block rounded-md px-2 py-1 border whitespace-nowrap ' + (pag ? 'bg-green-600/25 border-green-700 text-green-200' : atr ? 'bg-red-600/25 border-red-700 text-red-200' : 'bg-gray-800 border-gray-700 text-gray-100 hover:border-green-600')}>
                                  {pag ? '✓ ' : ''}{soles(c.total)}
                                  <span className="block text-[9px] opacity-70">{c.numero_cuota || 1}/{c.total_cuotas || 1} · {c.fecha_vencimiento?.slice(8)}/{c.fecha_vencimiento?.slice(5, 7)}</span>
                                </button>
                              )
                            })}
                            {!cs.length && <span className="text-gray-700">—</span>}
                          </td>
                        )
                      })}
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        <p className="font-semibold">{totalMes ? soles(totalMes) : '—'}</p>
                        {delMes.length > 0 && <p className={'text-[10px] ' + (pagMes === delMes.length ? 'text-green-400' : 'text-gray-500')}>{pagMes}/{delMes.length} pagadas</p>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

function Mini({ titulo, valor, color, sub }: { titulo: string, valor: string, color: string, sub?: string }) {
  return (
    <div className="bg-gray-900 border border-gray-800 rounded-xl p-3">
      <p className="text-[11px] text-gray-400">{titulo}</p>
      <p className={'text-lg font-bold mt-0.5 ' + color}>{valor}</p>
      {sub && <p className="text-[10px] text-gray-500">{sub}</p>}
    </div>
  )
}
