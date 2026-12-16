'use client'
// Control de gastos > vista TABLA (tipo Excel): todos los gastos del mes en filas,
// con casilla para marcar pagado / no pagado, totales y descarga a Excel (CSV).
import { useState } from 'react'
import { MESES, soles, hoyISO, fechaCorta, METODOS_PAGO } from '../../lib/negocio'
import { categoriaPorKey, estaPagadoGasto, saldoGasto, totalGasto, pagadoGasto, etiquetaGasto, mesSiguiente } from '../../lib/gastos'

type Col = 'fecha_vencimiento' | 'tipo' | 'proveedor' | 'sede' | 'total' | 'estado'

export default function VistaTabla({ gastos, mes, setMes, onPagar, onDesmarcar, onEditar, onEliminar, onVerPrestamo, nombreSede }: {
  gastos: any[], mes: string, setMes: (m: string) => void,
  onPagar: (g: any) => void, onDesmarcar: (g: any) => void, onEditar: (g: any) => void, onEliminar: (g: any) => void, onVerPrestamo?: (g: any) => void, nombreSede: (id?: string) => string,
}) {
  const hoy = hoyISO()
  const [orden, setOrden] = useState<{ c: Col, asc: boolean }>({ c: 'fecha_vencimiento', asc: true })
  const [todoElAnio, setTodoElAnio] = useState(false)
  const [y, m] = mes.split('-').map(Number)

  const val = (g: any, c: Col): any => c === 'tipo' ? etiquetaGasto(g) : c === 'sede' ? nombreSede(g.sede_id) : c === 'total' ? totalGasto(g) : c === 'estado' ? (estaPagadoGasto(g) ? 2 : g.fecha_vencimiento < hoy ? 0 : 1) : (g[c] || '')
  const filas = gastos
    .filter(g => todoElAnio ? (g.fecha_vencimiento || '').slice(0, 4) === String(y) : (g.fecha_vencimiento || '').slice(0, 7) === mes)
    .sort((a, b) => {
      const va = val(a, orden.c), vb = val(b, orden.c)
      const r = typeof va === 'number' ? va - vb : String(va).localeCompare(String(vb), 'es')
      return orden.asc ? r : -r
    })
  const total = filas.reduce((s, g) => s + totalGasto(g), 0)
  const pagado = filas.reduce((s, g) => s + Math.min(pagadoGasto(g), totalGasto(g)), 0)

  const th = (c: Col, l: string, cls = '') => (
    <th onClick={() => setOrden(o => ({ c, asc: o.c === c ? !o.asc : true }))} className={'px-2 py-2 font-medium text-left cursor-pointer hover:bg-gray-800 whitespace-nowrap ' + cls}>
      {l} {orden.c === c ? (orden.asc ? '▲' : '▼') : ''}
    </th>
  )

  const descargarExcel = () => {
    const cab = ['Vence', 'Tipo', 'A quién', 'Descripción', 'Cuota', 'Sucursal', 'Encargado', 'Monto', 'Pagado', 'Saldo', 'Estado', 'Fecha de pago', 'Método', 'Pagó', 'N° operación']
    const esc = (v: any) => { const s = String(v ?? ''); return /[";\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s }
    const lineas = filas.map(g => [
      g.fecha_vencimiento || '', etiquetaGasto(g), g.proveedor, g.producto || '', g.numero_cuota ? `${g.numero_cuota}/${g.total_cuotas}` : '',
      nombreSede(g.sede_id), g.responsable || '', totalGasto(g).toFixed(2), pagadoGasto(g).toFixed(2), saldoGasto(g).toFixed(2),
      estaPagadoGasto(g) ? 'Pagado' : g.fecha_vencimiento < hoy ? 'Atrasado' : 'Por pagar', g.fecha_pago || '',
      METODOS_PAGO.find(x => x.value === g.metodo_pago)?.label || g.metodo_pago || '', g.pagado_por || '', g.numero_operacion || '',
    ].map(esc).join(';'))
    // BOM + punto y coma: Excel en español lo abre directo con columnas y tildes correctas
    const blob = new Blob(['\uFEFF' + [cab.join(';'), ...lineas].join('\r\n')], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `gastos_${todoElAnio ? y : mes}.csv`; a.click(); URL.revokeObjectURL(a.href)
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button onClick={() => setMes(mesSiguiente(mes, todoElAnio ? -12 : -1))} className="w-9 h-9 rounded-lg bg-gray-800 hover:bg-gray-700">‹</button>
          <h3 className="text-lg font-semibold w-44 text-center">{todoElAnio ? `Año ${y}` : `${MESES[m - 1]} ${y}`}</h3>
          <button onClick={() => setMes(mesSiguiente(mes, todoElAnio ? 12 : 1))} className="w-9 h-9 rounded-lg bg-gray-800 hover:bg-gray-700">›</button>
          <label className="flex items-center gap-1.5 text-xs text-gray-400 ml-2"><input type="checkbox" checked={todoElAnio} onChange={e => setTodoElAnio(e.target.checked)} /> Todo el año</label>
        </div>
        <button onClick={descargarExcel} disabled={!filas.length} className="bg-emerald-700 hover:bg-emerald-600 disabled:opacity-40 px-3 py-1.5 rounded-lg text-xs">⬇️ Descargar Excel</button>
      </div>

      <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-x-auto">
        <table className="w-full text-xs">
          <thead className="bg-gray-950 text-gray-400 border-b border-gray-800">
            <tr>
              {th('estado', 'Pagado', 'text-center w-16')}
              {th('fecha_vencimiento', 'Vence')}
              {th('tipo', 'Tipo')}
              {th('proveedor', 'A quién')}
              <th className="px-2 py-2 font-medium text-left">Descripción</th>
              {th('sede', 'Sucursal')}
              {th('total', 'Monto', 'text-right')}
              <th className="px-2 py-2 font-medium text-left whitespace-nowrap">Pago (fecha · método · quién)</th>
              <th className="px-2 py-2 w-14" />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-800/70">
            {filas.length === 0 && <tr><td colSpan={9} className="text-center text-gray-500 py-10">No hay gastos en este periodo con los filtros elegidos.</td></tr>}
            {filas.map(g => {
              const pag = estaPagadoGasto(g)
              const atr = !pag && g.fecha_vencimiento < hoy
              return (
                <tr key={g.id} className={pag ? 'bg-green-950/25' : atr ? 'bg-red-950/20' : 'hover:bg-gray-800/40'}>
                  <td className="px-2 py-1.5 text-center">
                    <input type="checkbox" checked={pag} onChange={() => pag ? onDesmarcar(g) : onPagar(g)} title={pag ? 'Desmarcar (no pagado)' : 'Marcar como pagado'} className="w-4 h-4 accent-green-500 cursor-pointer" />
                  </td>
                  <td className={'px-2 py-1.5 whitespace-nowrap ' + (atr ? 'text-red-400 font-semibold' : 'text-gray-300')}>{fechaCorta(g.fecha_vencimiento)}</td>
                  <td className="px-2 py-1.5 whitespace-nowrap">{categoriaPorKey(g.categoria).icono} {etiquetaGasto(g)}{g.numero_cuota ? <span className="text-gray-500"> {g.numero_cuota}/{g.total_cuotas}</span> : null}</td>
                  <td className="px-2 py-1.5 font-medium whitespace-nowrap">{g.proveedor}</td>
                  <td className="px-2 py-1.5 text-gray-400 max-w-48 truncate">{g.producto && g.producto !== g.tipo ? g.producto : ''}</td>
                  <td className="px-2 py-1.5 text-gray-400 whitespace-nowrap">{nombreSede(g.sede_id)}</td>
                  <td className={'px-2 py-1.5 text-right font-semibold whitespace-nowrap ' + (pag ? 'text-green-400' : '')}>
                    {soles(g.total)}
                    {!pag && pagadoGasto(g) > 0 && <p className="text-[10px] text-green-400 font-normal">pagó {soles(pagadoGasto(g))}</p>}
                  </td>
                  <td className="px-2 py-1.5 text-gray-400 whitespace-nowrap">{pag || pagadoGasto(g) > 0 ? `${fechaCorta(g.fecha_pago)} · ${METODOS_PAGO.find(x => x.value === g.metodo_pago)?.label || g.metodo_pago || '-'} · ${g.pagado_por || '-'}` : atr ? <span className="text-red-400">Atrasado</span> : 'Por pagar'}</td>
                  <td className="px-2 py-1.5 whitespace-nowrap text-right">
                    {g.categoria === 'banco' && onVerPrestamo && <button onClick={() => onVerPrestamo(g)} title="Ver el préstamo completo" className="mr-2">🏦</button>}
                    <button onClick={() => onEditar(g)} title="Editar" className="text-blue-400 mr-2">✏️</button>
                    <button onClick={() => onEliminar(g)} title="Eliminar" className="text-red-400">🗑</button>
                  </td>
                </tr>
              )
            })}
          </tbody>
          {filas.length > 0 && (
            <tfoot className="bg-gray-950 border-t border-gray-700 text-gray-300">
              <tr>
                <td colSpan={6} className="px-2 py-2 text-right">{filas.length} gasto(s) · <span className="text-green-400">{filas.filter(estaPagadoGasto).length} pagados</span> · <span className="text-yellow-300">{filas.filter(g => !estaPagadoGasto(g)).length} por pagar</span></td>
                <td className="px-2 py-2 text-right font-bold text-white whitespace-nowrap">{soles(total)}</td>
                <td colSpan={2} className="px-2 py-2 whitespace-nowrap">Pagado <b className="text-green-400">{soles(pagado)}</b> · Falta <b className="text-yellow-300">{soles(total - pagado)}</b></td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  )
}
