'use client'
// Detalle completo de UN préstamo: avance, cuánto se pagó, cuánto falta, intereses,
// todas las cuotas (pagadas y pendientes) y los datos registrados. Se puede pagar,
// desmarcar o editar cada cuota, editar los datos del préstamo y eliminarlo.
import { useState } from 'react'
import { soles, fechaCorta, hoyISO, METODOS_PAGO, MESES } from '../../lib/negocio'
import { estaPagadoGasto, saldoGasto, totalGasto, pagadoGasto, r2g } from '../../lib/gastos'

const TIPOS_CREDITO = ['Capital de trabajo', 'Activo fijo', 'Tarjeta de crédito', 'Leasing', 'Hipotecario', 'Vehicular', 'Personal', 'Otro']

export default function DetallePrestamo({ cuotas, sedes, equipo, onCerrar, onPagar, onDesmarcar, onEditarCuota, onGuardarDatos, onEliminar }: {
  cuotas: any[], sedes: { id: string, nombre: string }[], equipo: string[],
  onCerrar: () => void, onPagar: (g: any) => void, onDesmarcar: (g: any) => void, onEditarCuota: (g: any) => void,
  onGuardarDatos: (cambios: { proveedor: string, producto: string, sede_id: string | null, responsable: string | null, comentario: string | null, detalle: Record<string, any> }) => Promise<boolean>,
  onEliminar: () => void,
}) {
  const hoy = hoyISO()
  const [editando, setEditando] = useState(false)
  const [guardando, setGuardando] = useState(false)
  const [filtro, setFiltro] = useState<'todas' | 'pendientes' | 'pagadas'>('todas')
  const lista = [...cuotas].sort((a, b) => (a.numero_cuota || 0) - (b.numero_cuota || 0) || String(a.fecha_vencimiento).localeCompare(String(b.fecha_vencimiento)))
  const g0 = lista[0] || {}
  const det = g0.detalle || {}
  const [datos, setDatos] = useState<any>({
    proveedor: g0.proveedor || '', producto: g0.producto || '', sede_id: g0.sede_id || '', responsable: g0.responsable || '', comentario: g0.comentario || '',
    tipo_credito: det.tipo_credito || '', numero_credito: det.numero_credito || '', tea: det.tea ?? '', tcea: det.tcea ?? '',
    asesor: det.asesor || '', asesor_telefono: det.asesor_telefono || '',
  })

  if (!lista.length) return null

  const n = lista.length
  const pagadas = lista.filter(estaPagadoGasto)
  const pendientes = lista.filter(c => !estaPagadoGasto(c))
  const atrasadas = pendientes.filter(c => c.fecha_vencimiento && c.fecha_vencimiento < hoy)
  const totalPagar = det.monto_total ? Number(det.monto_total) : lista.reduce((s, c) => s + totalGasto(c), 0)
  const pagado = lista.reduce((s, c) => s + Math.min(pagadoGasto(c), totalGasto(c)), 0)
  const saldo = pendientes.reduce((s, c) => s + saldoGasto(c), 0)
  const interesPagado = pagadas.reduce((s, c) => s + (Number(c.detalle?.interes_mes) || 0), 0)
  const interesTotal = det.interes_total ? Number(det.interes_total) : lista.reduce((s, c) => s + (Number(c.detalle?.interes_mes) || 0), 0)
  const pct = totalPagar > 0 ? Math.min(100, Math.round(pagado / totalPagar * 100)) : 0
  const prox = pendientes[0]
  const nombreSede = (id?: string) => (id && sedes.find(s => s.id === id)?.nombre) || 'General'
  const estado = !pendientes.length ? { t: '🎉 Pagado por completo', c: 'bg-green-500/20 text-green-300 border-green-700' }
    : atrasadas.length ? { t: `⚠️ ${atrasadas.length} cuota(s) atrasada(s)`, c: 'bg-red-500/20 text-red-300 border-red-700' }
    : { t: '✓ Al día', c: 'bg-blue-500/20 text-blue-200 border-blue-700' }
  const visibles = lista.filter(c => filtro === 'todas' || (filtro === 'pagadas' ? estaPagadoGasto(c) : !estaPagadoGasto(c)))

  // Anillo de avance (SVG)
  const R = 46, C = 2 * Math.PI * R

  const guardarDatos = async () => {
    if (!datos.proveedor.trim()) { alert('Escribe el banco / entidad'); return }
    setGuardando(true)
    const ok = await onGuardarDatos({
      proveedor: datos.proveedor.trim(), producto: datos.producto, sede_id: datos.sede_id || null, responsable: datos.responsable || null, comentario: datos.comentario || null,
      detalle: {
        tipo_credito: datos.tipo_credito, numero_credito: datos.numero_credito, asesor: datos.asesor, asesor_telefono: datos.asesor_telefono,
        tea: datos.tea === '' ? '' : Number(datos.tea), tcea: datos.tcea === '' ? '' : Number(datos.tcea),
      },
    })
    setGuardando(false)
    if (ok) setEditando(false)
  }

  const ic = 'w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500'
  const dato = (label: string, valor: any) => (valor === undefined || valor === null || valor === '') ? null : (
    <div className="bg-gray-950/60 border border-gray-800 rounded-lg px-3 py-2">
      <p className="text-[10px] text-gray-500 uppercase tracking-wide">{label}</p>
      <p className="text-sm text-gray-100 truncate">{valor}</p>
    </div>
  )

  return (
    <div className="fixed inset-0 bg-black/75 z-50 flex items-stretch md:items-center justify-center md:p-4" onClick={onCerrar}>
      <div className="bg-gray-900 border border-gray-700 md:rounded-2xl w-full max-w-4xl max-h-screen md:max-h-[94vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
        {/* Encabezado */}
        <div className="sticky top-0 z-10 bg-gradient-to-r from-blue-950 via-gray-900 to-gray-900 border-b border-gray-800 px-5 py-4 flex justify-between items-start gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-xl bg-blue-500/15 border border-blue-600 flex items-center justify-center text-2xl flex-shrink-0">🏦</div>
            <div className="min-w-0">
              <h3 className="text-lg font-bold truncate">{g0.proveedor}</h3>
              <p className="text-xs text-blue-300 truncate">{g0.producto || det.tipo_credito || 'Préstamo'}{det.numero_credito ? ` · N° ${det.numero_credito}` : ''} · 📍 {nombreSede(g0.sede_id)}</p>
              <span className={'inline-block mt-1 text-[11px] px-2 py-0.5 rounded-full border ' + estado.c}>{estado.t}</span>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0">
            {!editando && <button onClick={() => setEditando(true)} className="text-xs bg-gray-800 hover:bg-gray-700 px-3 py-1.5 rounded-lg">✏️ Editar datos</button>}
            <button onClick={onCerrar} className="text-gray-400 hover:text-white text-2xl leading-none px-1">✕</button>
          </div>
        </div>

        <div className="p-5 space-y-5">
          {/* Avance */}
          <div className="flex flex-col md:flex-row gap-5 items-center">
            <div className="relative w-36 h-36 flex-shrink-0">
              <svg viewBox="0 0 110 110" className="w-full h-full -rotate-90">
                <circle cx="55" cy="55" r={R} fill="none" stroke="#1f2937" strokeWidth="10" />
                <circle cx="55" cy="55" r={R} fill="none" stroke="url(#gradPrestamo)" strokeWidth="10" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C - C * pct / 100} style={{ transition: 'stroke-dashoffset .8s' }} />
                <defs><linearGradient id="gradPrestamo" x1="0" x2="1"><stop offset="0%" stopColor="#3b82f6" /><stop offset="100%" stopColor="#4ade80" /></linearGradient></defs>
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <p className="text-3xl font-black">{pct}%</p>
                <p className="text-[11px] text-gray-400">{pagadas.length} de {n} cuotas</p>
              </div>
            </div>
            <div className="flex-1 w-full grid grid-cols-2 lg:grid-cols-3 gap-3">
              <Kpi t="Ya pagaste" v={soles(pagado)} c="text-green-400" s={`${pagadas.length} cuota(s) pagada(s)`} />
              <Kpi t="Te falta pagar" v={soles(saldo)} c="text-yellow-300" s={`${pendientes.length} cuota(s) pendiente(s)`} />
              <Kpi t="Próxima cuota" v={prox ? soles(saldoGasto(prox)) : '—'} c={prox && prox.fecha_vencimiento < hoy ? 'text-red-400' : 'text-white'} s={prox ? `${fechaCorta(prox.fecha_vencimiento)} · cuota ${prox.numero_cuota || 1}/${n}` : 'No quedan cuotas'} />
              <Kpi t="Monto prestado" v={det.monto_prestamo ? soles(det.monto_prestamo) : '—'} c="text-gray-100" />
              <Kpi t="Total a pagar" v={soles(totalPagar)} c="text-gray-100" s={det.cuota_mensual ? `cuota de ${soles(det.cuota_mensual)}` : undefined} />
              <Kpi t="Interés" v={soles(interesTotal)} c="text-orange-300" s={`${det.interes_pct ? det.interes_pct + '% · ' : ''}pagado ${soles(interesPagado)}`} />
            </div>
          </div>

          {/* Línea de tiempo de cuotas (mini) */}
          <div>
            <div className="flex gap-1">
              {lista.map(c => {
                const pag = estaPagadoGasto(c)
                const atr = !pag && c.fecha_vencimiento < hoy
                return <div key={c.id} title={`Cuota ${c.numero_cuota || 1} · ${fechaCorta(c.fecha_vencimiento)} · ${soles(c.total)}${pag ? ' · pagada' : atr ? ' · atrasada' : ''}`} className={'h-2.5 flex-1 rounded-full ' + (pag ? 'bg-green-500' : atr ? 'bg-red-500' : c === prox ? 'bg-yellow-400 animate-pulse' : 'bg-gray-700')} />
              })}
            </div>
            <div className="flex justify-between text-[10px] text-gray-500 mt-1">
              <span>{fechaCorta(lista[0].fecha_vencimiento)}</span>
              <span>{fechaCorta(lista[n - 1].fecha_vencimiento)}</span>
            </div>
          </div>

          {/* Datos del préstamo */}
          {editando ? (
            <div className="bg-gray-950/50 border border-blue-900 rounded-xl p-4 space-y-3">
              <p className="text-sm font-semibold">✏️ Editar datos del préstamo <span className="text-xs text-gray-400 font-normal">(se aplica a todas las cuotas)</span></p>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <Campo l="Banco / entidad *"><input value={datos.proveedor} onChange={e => setDatos({ ...datos, proveedor: e.target.value })} className={ic} /></Campo>
                <Campo l="Descripción"><input value={datos.producto} onChange={e => setDatos({ ...datos, producto: e.target.value })} className={ic} /></Campo>
                <Campo l="Sucursal">
                  <select value={datos.sede_id} onChange={e => setDatos({ ...datos, sede_id: e.target.value })} className={ic}>
                    <option value="">General (toda la empresa)</option>
                    {sedes.map(s => <option key={s.id} value={s.id}>📍 {s.nombre}</option>)}
                  </select>
                </Campo>
                <Campo l="Tipo de crédito">
                  <select value={datos.tipo_credito} onChange={e => setDatos({ ...datos, tipo_credito: e.target.value })} className={ic}>
                    <option value="">Seleccionar...</option>
                    {TIPOS_CREDITO.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </Campo>
                <Campo l="N° de crédito / cuenta"><input value={datos.numero_credito} onChange={e => setDatos({ ...datos, numero_credito: e.target.value })} className={ic} /></Campo>
                <Campo l="Encargado de pagarlo">
                  <input list="equipo-prestamo" value={datos.responsable} onChange={e => setDatos({ ...datos, responsable: e.target.value })} className={ic} />
                  <datalist id="equipo-prestamo">{equipo.map(s => <option key={s} value={s} />)}</datalist>
                </Campo>
                <Campo l="TEA (%)"><input type="number" step="0.01" value={datos.tea} onChange={e => setDatos({ ...datos, tea: e.target.value })} className={ic} /></Campo>
                <Campo l="TCEA (%)"><input type="number" step="0.01" value={datos.tcea} onChange={e => setDatos({ ...datos, tcea: e.target.value })} className={ic} /></Campo>
                <Campo l="Asesor"><input value={datos.asesor} onChange={e => setDatos({ ...datos, asesor: e.target.value })} className={ic} /></Campo>
                <Campo l="Teléfono del asesor"><input value={datos.asesor_telefono} onChange={e => setDatos({ ...datos, asesor_telefono: e.target.value })} className={ic} /></Campo>
                <div className="md:col-span-2"><Campo l="Comentario"><input value={datos.comentario} onChange={e => setDatos({ ...datos, comentario: e.target.value })} className={ic} /></Campo></div>
              </div>
              <p className="text-[11px] text-gray-500">Para cambiar el monto o la fecha de una cuota, usa ✏️ en esa cuota.</p>
              <div className="flex gap-2 justify-end">
                <button onClick={() => setEditando(false)} className="bg-gray-800 hover:bg-gray-700 px-4 py-2 rounded-lg text-sm">Cancelar</button>
                <button onClick={guardarDatos} disabled={guardando} className="bg-blue-600 hover:bg-blue-700 disabled:opacity-50 px-4 py-2 rounded-lg text-sm font-medium">{guardando ? 'Guardando...' : 'Guardar cambios'}</button>
              </div>
            </div>
          ) : (
            <div>
              <p className="text-xs text-gray-400 mb-2 font-medium">📄 Datos registrados</p>
              <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                {dato('Tipo de crédito', det.tipo_credito)}
                {dato('N° de crédito', det.numero_credito)}
                {dato('Fecha en que se sacó', det.fecha_desembolso ? fechaCorta(det.fecha_desembolso) : '')}
                {dato('Termina', fechaCorta(det.fecha_fin || lista[n - 1].fecha_vencimiento))}
                {dato('N° de cuotas', n)}
                {dato('Cuota mensual', det.cuota_mensual ? soles(det.cuota_mensual) : '')}
                {dato('TEA', det.tea !== '' && det.tea !== undefined ? det.tea + '%' : '')}
                {dato('TCEA', det.tcea !== '' && det.tcea !== undefined ? det.tcea + '%' : '')}
                {dato('Sucursal', nombreSede(g0.sede_id))}
                {dato('Encargado', g0.responsable)}
                {dato('Asesor', det.asesor ? det.asesor + (det.asesor_telefono ? ' · ' + det.asesor_telefono : '') : '')}
                {dato('Registrado', fechaCorta(String(g0.created_at || '').slice(0, 10)))}
              </div>
              {g0.comentario && <p className="text-xs text-gray-400 mt-2 bg-gray-950/60 border border-gray-800 rounded-lg px-3 py-2">💬 {g0.comentario}</p>}
            </div>
          )}

          {/* Cuotas */}
          <div>
            <div className="flex flex-wrap justify-between items-center gap-2 mb-2">
              <p className="text-xs text-gray-400 font-medium">🗓️ Cuotas</p>
              <div className="flex bg-gray-950 border border-gray-800 rounded-lg p-0.5 text-xs">
                {([['todas', `Todas (${n})`], ['pendientes', `Pendientes (${pendientes.length})`], ['pagadas', `Pagadas (${pagadas.length})`]] as const).map(([k, l]) => (
                  <button key={k} onClick={() => setFiltro(k)} className={'px-2.5 py-1 rounded-md ' + (filtro === k ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-white')}>{l}</button>
                ))}
              </div>
            </div>
            <div className="border border-gray-800 rounded-xl divide-y divide-gray-800 overflow-hidden">
              {visibles.map(c => {
                const pag = estaPagadoGasto(c)
                const atr = !pag && c.fecha_vencimiento < hoy
                const esProx = c === prox
                const [y, m] = String(c.fecha_vencimiento || '').split('-')
                return (
                  <div key={c.id} className={'flex items-center gap-3 px-3 py-2.5 ' + (pag ? 'bg-green-950/20' : atr ? 'bg-red-950/20' : esProx ? 'bg-yellow-950/20' : '')}>
                    <div className={'w-10 h-10 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 border-2 ' + (pag ? 'bg-green-500 border-green-400 text-gray-950' : atr ? 'border-red-500 text-red-300' : esProx ? 'border-yellow-400 text-yellow-300' : 'border-gray-700 text-gray-400')}>
                      {pag ? '✓' : c.numero_cuota || 1}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium">Cuota {c.numero_cuota || 1} de {c.total_cuotas || n} <span className="text-gray-500 font-normal">· {m ? `${MESES[Number(m) - 1]} ${y}` : ''}</span></p>
                      <p className={'text-[11px] truncate ' + (pag ? 'text-green-300' : atr ? 'text-red-400' : 'text-gray-400')}>
                        {pag
                          ? `Pagada el ${fechaCorta(c.fecha_pago || c.fecha_vencimiento)}${c.metodo_pago ? ' · ' + (METODOS_PAGO.find(x => x.value === c.metodo_pago)?.label || c.metodo_pago) : ''}${c.pagado_por ? ' · ' + c.pagado_por : ''}${c.numero_operacion ? ' · Op. ' + c.numero_operacion : ''}`
                          : `Vence ${fechaCorta(c.fecha_vencimiento)}${atr ? ' · atrasada' : esProx ? ' · próxima' : ''}${pagadoGasto(c) > 0 ? ` · abonado ${soles(pagadoGasto(c))}` : ''}`}
                        {Number(c.detalle?.interes_mes) ? ` · interés ${soles(c.detalle.interes_mes)}` : ''}
                      </p>
                    </div>
                    <p className={'font-bold text-sm whitespace-nowrap ' + (pag ? 'text-green-400' : 'text-white')}>{soles(c.total)}</p>
                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      {pag
                        ? <button onClick={() => onDesmarcar(c)} title="Marcar como NO pagada" className="text-[11px] text-gray-400 hover:text-red-300 px-1">↩</button>
                        : <button onClick={() => onPagar(c)} className="bg-green-600 hover:bg-green-500 text-[11px] font-semibold px-2.5 py-1 rounded-lg">Pagar</button>}
                      <button onClick={() => onEditarCuota(c)} title="Editar cuota" className="text-blue-400 text-sm px-1">✏️</button>
                    </div>
                  </div>
                )
              })}
              {!visibles.length && <p className="text-center text-xs text-gray-500 py-6">No hay cuotas aquí.</p>}
            </div>
            <div className="flex justify-between text-xs text-gray-400 mt-2 px-1">
              <span>Suma de cuotas: <b className="text-gray-200">{soles(r2g(lista.reduce((s, c) => s + totalGasto(c), 0)))}</b></span>
              <span>Pagado <b className="text-green-400">{soles(pagado)}</b> · Falta <b className="text-yellow-300">{soles(saldo)}</b></span>
            </div>
          </div>

          <div className="flex justify-between items-center pt-2 border-t border-gray-800">
            <button onClick={onEliminar} className="text-xs text-red-400 hover:text-red-300">🗑 Eliminar préstamo</button>
            <button onClick={onCerrar} className="bg-gray-800 hover:bg-gray-700 px-4 py-2 rounded-lg text-sm">Cerrar</button>
          </div>
        </div>
      </div>
    </div>
  )
}

function Kpi({ t, v, c, s }: { t: string, v: string, c: string, s?: string }) {
  return (
    <div className="bg-gray-950/60 border border-gray-800 rounded-xl px-3 py-2.5">
      <p className="text-[11px] text-gray-400">{t}</p>
      <p className={'text-lg font-bold leading-tight ' + c}>{v}</p>
      {s && <p className="text-[10px] text-gray-500 mt-0.5 truncate">{s}</p>}
    </div>
  )
}

function Campo({ l, children }: { l: string, children: React.ReactNode }) {
  return <div><label className="text-[11px] text-gray-400 mb-1 block">{l}</label>{children}</div>
}
