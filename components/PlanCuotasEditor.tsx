'use client'
// Lista editable de cuotas (fecha + monto) para ventas a crédito.
import { CuotaPlan, planCuotas, r2, soles } from '../lib/negocio'

export default function PlanCuotasEditor({ total, plan, onChange, fechaBase }: {
  total: number, plan: CuotaPlan[], onChange: (p: CuotaPlan[]) => void, fechaBase: string
}) {
  const suma = r2(plan.reduce((s, p) => s + (Number(p.monto) || 0), 0))
  const diferencia = r2(total - suma)
  const cls = 'bg-gray-800 border border-gray-700 rounded px-2 py-1 text-xs text-white focus:outline-none focus:border-blue-500'

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <label className="text-xs text-gray-400">N° de cuotas</label>
        <input type="number" min={1} max={60} value={plan.length || 1}
          onChange={(e) => onChange(planCuotas(total, Number(e.target.value), fechaBase))}
          className={cls + ' w-20'} />
        <button type="button" onClick={() => onChange(planCuotas(total, plan.length || 1, fechaBase))}
          className="text-xs text-blue-400 hover:text-blue-300">↻ Repartir en partes iguales</button>
      </div>
      <div className="border border-gray-800 rounded-lg divide-y divide-gray-800 max-h-56 overflow-auto">
        {plan.map((p, i) => (
          <div key={i} className="flex items-center gap-2 px-2 py-1.5">
            <span className="text-xs text-gray-400 w-16">Cuota {i + 1}/{plan.length}</span>
            <input type="date" value={p.fecha} onChange={(e) => onChange(plan.map((x, j) => j === i ? { ...x, fecha: e.target.value } : x))} className={cls} />
            <span className="text-xs text-gray-500">S/</span>
            <input type="number" step="0.01" min={0} value={p.monto} onChange={(e) => onChange(plan.map((x, j) => j === i ? { ...x, monto: Number(e.target.value) } : x))} className={cls + ' w-28 text-right'} />
          </div>
        ))}
      </div>
      <p className={'text-[11px] ' + (Math.abs(diferencia) > 0.009 ? 'text-orange-400' : 'text-gray-500')}>
        Suma de cuotas {soles(suma)} {Math.abs(diferencia) > 0.009 ? `· falta repartir ${soles(diferencia)}` : '✓ cuadra con el total'}
      </p>
    </div>
  )
}
