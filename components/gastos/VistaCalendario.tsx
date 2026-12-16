'use client'
// Control de gastos > vista CALENDARIO: cada gasto en su día de pago, con color según estado.
// Al tocar un día se ve la lista de ese día y se marca pagado / no pagado.
import { useState } from 'react'
import { MESES, soles, hoyISO } from '../../lib/negocio'
import { categoriaPorKey, ACENTO, estaPagadoGasto, saldoGasto, totalGasto, pagadoGasto, etiquetaGasto, mesSiguiente } from '../../lib/gastos'

const DIAS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom']

export default function VistaCalendario({ gastos, mes, setMes, onPagar, onDesmarcar, onEditar, onVerPrestamo, nombreSede }: {
  gastos: any[], mes: string, setMes: (m: string) => void,
  onPagar: (g: any) => void, onDesmarcar: (g: any) => void, onEditar: (g: any) => void, onVerPrestamo?: (g: any) => void, nombreSede: (id?: string) => string,
}) {
  const hoy = hoyISO()
  const [diaSel, setDiaSel] = useState<string | null>(null)
  const [y, m] = mes.split('-').map(Number)
  const primerDia = new Date(y, m - 1, 1)
  const diasMes = new Date(y, m, 0).getDate()
  const offset = (primerDia.getDay() + 6) % 7 // lunes = 0
  const celdas = Array.from({ length: Math.ceil((offset + diasMes) / 7) * 7 }, (_, i) => {
    const d = i - offset + 1
    return d >= 1 && d <= diasMes ? `${mes}-${String(d).padStart(2, '0')}` : null
  })

  const delMes = gastos.filter(g => (g.fecha_vencimiento || '').slice(0, 7) === mes)
  const porDia = (f: string) => delMes.filter(g => g.fecha_vencimiento === f)
  const total = delMes.reduce((s, g) => s + totalGasto(g), 0)
  const pagado = delMes.reduce((s, g) => s + Math.min(pagadoGasto(g), totalGasto(g)), 0)
  const atrasado = delMes.filter(g => !estaPagadoGasto(g) && g.fecha_vencimiento < hoy).reduce((s, g) => s + saldoGasto(g), 0)
  const listaDia = diaSel ? porDia(diaSel) : []

  const colorChip = (g: any) => estaPagadoGasto(g) ? 'bg-green-600/30 text-green-200 border-green-700/60'
    : g.fecha_vencimiento < hoy ? 'bg-red-600/30 text-red-200 border-red-700/60'
    : 'bg-gray-700/60 text-gray-100 border-gray-600'

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <button onClick={() => { setMes(mesSiguiente(mes, -1)); setDiaSel(null) }} className="w-9 h-9 rounded-lg bg-gray-800 hover:bg-gray-700">‹</button>
          <h3 className="text-lg font-semibold w-44 text-center">{MESES[m - 1]} {y}</h3>
          <button onClick={() => { setMes(mesSiguiente(mes, 1)); setDiaSel(null) }} className="w-9 h-9 rounded-lg bg-gray-800 hover:bg-gray-700">›</button>
          {mes !== hoy.slice(0, 7) && <button onClick={() => { setMes(hoy.slice(0, 7)); setDiaSel(null) }} className="text-xs text-blue-400 ml-1">Hoy</button>}
        </div>
        <div className="flex flex-wrap gap-3 text-xs">
          <span className="text-gray-400">Total <b className="text-white">{soles(total)}</b></span>
          <span className="text-gray-400">Pagado <b className="text-green-400">{soles(pagado)}</b></span>
          <span className="text-gray-400">Falta <b className="text-yellow-300">{soles(total - pagado)}</b></span>
          {atrasado > 0 && <span className="text-gray-400">Atrasado <b className="text-red-400">{soles(atrasado)}</b></span>}
        </div>
      </div>

      <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
        <div className="grid grid-cols-7 border-b border-gray-800">
          {DIAS.map(d => <div key={d} className="text-center text-[11px] text-gray-500 py-2">{d}</div>)}
        </div>
        <div className="grid grid-cols-7">
          {celdas.map((f, i) => {
            if (!f) return <div key={i} className="min-h-20 md:min-h-28 border-b border-r border-gray-800/60 bg-gray-950/40" />
            const lista = porDia(f)
            const pend = lista.filter(g => !estaPagadoGasto(g))
            const esHoy = f === hoy
            return (
              <button key={i} onClick={() => setDiaSel(diaSel === f ? null : f)}
                className={'min-h-20 md:min-h-28 border-b border-r border-gray-800/60 p-1 md:p-1.5 text-left align-top flex flex-col gap-0.5 transition-colors ' + (diaSel === f ? 'bg-blue-900/30 ring-1 ring-inset ring-blue-500' : 'hover:bg-gray-800/50')}>
                <div className="flex justify-between items-center">
                  <span className={'text-xs w-6 h-6 flex items-center justify-center rounded-full ' + (esHoy ? 'bg-blue-600 text-white font-bold' : 'text-gray-400')}>{Number(f.slice(8))}</span>
                  {lista.length > 0 && <span className="text-[10px] text-gray-500 hidden md:inline">{soles(lista.reduce((s, g) => s + totalGasto(g), 0)).replace('S/ ', '')}</span>}
                </div>
                {/* En celular: puntitos; en PC: chips */}
                <div className="flex flex-wrap gap-0.5 md:hidden">
                  {lista.slice(0, 6).map(g => <span key={g.id} className={'w-2 h-2 rounded-full ' + (estaPagadoGasto(g) ? 'bg-green-500' : g.fecha_vencimiento < hoy ? 'bg-red-500' : 'bg-gray-400')} />)}
                </div>
                <div className="hidden md:flex flex-col gap-0.5">
                  {lista.slice(0, 3).map(g => (
                    <span key={g.id} className={'text-[10px] truncate rounded border px-1 py-0.5 ' + colorChip(g)}>
                      {estaPagadoGasto(g) ? '✓ ' : ''}{categoriaPorKey(g.categoria).icono} {soles(g.total).replace('S/ ', '')} · {g.proveedor}
                    </span>
                  ))}
                  {lista.length > 3 && <span className="text-[10px] text-gray-400 px-1">+{lista.length - 3} más</span>}
                </div>
                {pend.length > 0 && lista.length > 0 && pend.length === lista.length && f < hoy && <span className="md:hidden text-[9px] text-red-400">atrasado</span>}
              </button>
            )
          })}
        </div>
      </div>

      <div className="flex flex-wrap gap-4 text-[11px] text-gray-400">
        <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-green-500" /> Pagado</span>
        <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-gray-400" /> Por pagar</span>
        <span className="flex items-center gap-1"><span className="w-2.5 h-2.5 rounded-full bg-red-500" /> Atrasado</span>
        <span>· Toca un día para ver y marcar sus pagos</span>
      </div>

      {diaSel && (
        <div className="bg-gray-900 border border-blue-900 rounded-xl p-4">
          <div className="flex justify-between items-center mb-3">
            <h4 className="font-semibold text-sm">📅 {Number(diaSel.slice(8))} de {MESES[m - 1]} · {listaDia.length} gasto(s)</h4>
            <button onClick={() => setDiaSel(null)} className="text-gray-400 hover:text-white">✕</button>
          </div>
          {listaDia.length === 0 ? <p className="text-xs text-gray-500">No hay gastos este día.</p> : (
            <div className="space-y-2">
              {listaDia.map(g => <FilaGasto key={g.id} g={g} hoy={hoy} onPagar={onPagar} onDesmarcar={onDesmarcar} onEditar={onEditar} onVerPrestamo={onVerPrestamo} nombreSede={nombreSede} />)}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export function FilaGasto({ g, hoy, onPagar, onDesmarcar, onEditar, onVerPrestamo, nombreSede }: {
  g: any, hoy: string, onPagar: (g: any) => void, onDesmarcar: (g: any) => void, onEditar: (g: any) => void, onVerPrestamo?: (g: any) => void, nombreSede: (id?: string) => string,
}) {
  const c = categoriaPorKey(g.categoria)
  const ac = ACENTO[c.color] || ACENTO.gray
  const pagado = estaPagadoGasto(g)
  return (
    <div className={'flex items-center gap-3 rounded-lg border p-2.5 ' + (pagado ? 'bg-green-950/40 border-green-800' : g.fecha_vencimiento < hoy ? 'bg-gray-950 border-red-900' : 'bg-gray-950 border-gray-800')}>
      <div className={'w-9 h-9 rounded-lg flex items-center justify-center text-lg border flex-shrink-0 ' + ac.fondo + ' ' + ac.borde}>{c.icono}</div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium truncate">{g.proveedor}</p>
        <p className={'text-[11px] truncate ' + ac.texto}>{etiquetaGasto(g)}{g.numero_cuota ? ` · cuota ${g.numero_cuota}/${g.total_cuotas}` : ''}{g.sede_id ? ` · 📍 ${nombreSede(g.sede_id)}` : ''}</p>
      </div>
      <p className={'font-bold text-sm whitespace-nowrap ' + (pagado ? 'text-green-400' : 'text-white')}>{soles(g.total)}</p>
      {pagado
        ? <button onClick={() => onDesmarcar(g)} title="Marcar como NO pagado" className="text-[11px] bg-green-600/20 text-green-300 border border-green-700 rounded-lg px-2 py-1 whitespace-nowrap hover:bg-red-900/40 hover:text-red-200 hover:border-red-700">✓ Pagado</button>
        : <button onClick={() => onPagar(g)} className="text-[11px] bg-green-600 hover:bg-green-500 text-white font-semibold rounded-lg px-2 py-1 whitespace-nowrap">Marcar pagado</button>}
      {g.categoria === 'banco' && onVerPrestamo && <button onClick={() => onVerPrestamo(g)} title="Ver el préstamo completo" className="text-sm">🏦</button>}
      <button onClick={() => onEditar(g)} title="Editar" className="text-blue-400 text-sm">✏️</button>
    </div>
  )
}
