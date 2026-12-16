'use client'
// Formulario de PRÉSTAMO con cálculo automático (todo editable):
//  monto prestado + monto total a pagar  -> interés (S/ y %)
//  monto prestado + interés %            -> monto total
//  monto total / N° de cuotas            -> cuota mensual
// y genera el cronograma de pagos (una fila por mes) que se guarda como cuotas por pagar.
import { useEffect } from 'react'
import { soles, fechaCorta } from '../../lib/negocio'
import { CuotaPrestamo, cronogramaPrestamo, r2g, sumarMesesISO } from '../../lib/gastos'

// Campos del préstamo que maneja este formulario (no se repiten en "Datos de banco")
export const CAMPOS_PRESTAMO = ['monto_prestamo', 'cuota_mensual', 'interes_total', 'interes_mes', 'monto_total', 'numero_cuotas', 'fecha_fin', 'fecha_desembolso']

const num = (v: any) => Number(v) || 0

export default function FormPrestamo({ form, setForm, crono, setCrono }: {
  form: any, setForm: (f: any) => void, crono: CuotaPrestamo[], setCrono: (c: CuotaPrestamo[]) => void,
}) {
  const d = form.detalle || {}
  const ic = 'w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500'

  // Recalcula a partir de lo que se acaba de escribir
  const actualizar = (campo: string, valor: string) => {
    setForm((f: any) => {
      const x: any = { ...f.detalle, [campo]: valor === '' ? '' : Number(valor) }
      const prestado = num(x.monto_prestamo)
      const n = Math.max(0, Math.floor(num(x.numero_cuotas)))
      const conPct = () => { x.interes_total = r2g(prestado * num(x.interes_pct) / 100); x.monto_total = r2g(prestado + x.interes_total) }
      const desdeTotal = () => { if (prestado > 0) { x.interes_total = r2g(num(x.monto_total) - prestado); x.interes_pct = r2g(x.interes_total / prestado * 100) } }
      const cuota = () => { if (n > 0 && num(x.monto_total) > 0) x.cuota_mensual = r2g(num(x.monto_total) / n) }
      if (campo === 'monto_prestamo') {
        if (x.interes_pct !== '' && x.interes_pct !== undefined) conPct()
        else if (num(x.monto_total) > 0) desdeTotal()
        cuota()
      } else if (campo === 'interes_pct') { conPct(); cuota() }
      else if (campo === 'interes_total') { x.monto_total = r2g(prestado + num(x.interes_total)); if (prestado > 0) x.interes_pct = r2g(num(x.interes_total) / prestado * 100); cuota() }
      else if (campo === 'monto_total') { desdeTotal(); cuota() }
      else if (campo === 'numero_cuotas') {
        if (num(x.monto_total) > 0) cuota()
        else if (num(x.cuota_mensual) > 0 && n > 0) { x.monto_total = r2g(num(x.cuota_mensual) * n); desdeTotal() }
      }
      else if (campo === 'cuota_mensual' && n > 0) { x.monto_total = r2g(num(x.cuota_mensual) * n); desdeTotal() }
      return { ...f, detalle: x }
    })
  }

  // Cronograma por defecto: se rehace cuando cambian los datos principales
  useEffect(() => {
    const n = Math.floor(num(d.numero_cuotas))
    const total = num(d.monto_total) || (num(d.cuota_mensual) * n)
    const cuotaPareja = n > 0 && Math.abs(num(d.cuota_mensual) * n - total) < 0.011 ? num(d.cuota_mensual) : undefined
    setCrono(n > 0 && total > 0 && form.fecha_vencimiento ? cronogramaPrestamo(total, n, form.fecha_vencimiento, num(d.interes_total), cuotaPareja) : [])
  }, [d.monto_total, d.numero_cuotas, d.cuota_mensual, d.interes_total, form.fecha_vencimiento])

  const suma = r2g(crono.reduce((s, c) => s + num(c.monto), 0))
  const totalEsperado = num(d.monto_total)
  const descuadre = totalEsperado > 0 && Math.abs(suma - totalEsperado) > 0.009

  const campo = (k: string, label: string, ayuda?: string, extra?: string) => (
    <div>
      <label className="text-[11px] text-gray-400 mb-1 block">{label}</label>
      <input type="number" step="0.01" min={0} value={d[k] ?? ''} onChange={e => actualizar(k, e.target.value)} className={ic + (extra ? ' ' + extra : '')} />
      {ayuda && <p className="text-[10px] text-gray-500 mt-0.5">{ayuda}</p>}
    </div>
  )

  return (
    <div className="bg-blue-950/30 border border-blue-900 rounded-xl p-3 space-y-3">
      <div>
        <p className="text-sm font-semibold text-blue-200">🏦 Datos del préstamo</p>
        <p className="text-[11px] text-gray-400">Llena lo que sepas: lo demás se calcula solo y todo se puede corregir.</p>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
        {campo('monto_prestamo', 'Monto prestado (S/) *')}
        {campo('interes_pct', 'Interés total (%)', 'Ej. 10 = pagas 10% más')}
        {campo('interes_total', 'Interés total (S/)')}
        {campo('monto_total', 'Monto total a pagar (S/)', 'Prestado + interés')}
        <div>
          <label className="text-[11px] text-gray-400 mb-1 block">N° de cuotas (meses) *</label>
          <input type="number" min={1} max={120} value={d.numero_cuotas ?? ''} onChange={e => actualizar('numero_cuotas', e.target.value)} className={ic} />
        </div>
        {campo('cuota_mensual', 'Cuota mensual (S/)', 'Total ÷ N° de cuotas', 'font-bold')}
        <div>
          <label className="text-[11px] text-gray-400 mb-1 block">Fecha en que se sacó</label>
          <input type="date" value={d.fecha_desembolso || ''} onChange={e => {
            const v = e.target.value
            setForm((f: any) => ({ ...f, detalle: { ...f.detalle, fecha_desembolso: v }, fecha_vencimiento: v ? sumarMesesISO(v, 1) : f.fecha_vencimiento }))
          }} className={ic} />
        </div>
        <div>
          <label className="text-[11px] text-gray-400 mb-1 block">Fecha de la 1ra cuota *</label>
          <input type="date" value={form.fecha_vencimiento} onChange={e => setForm((f: any) => ({ ...f, fecha_vencimiento: e.target.value }))} className={ic} />
          <p className="text-[10px] text-gray-500 mt-0.5">Las demás, el mismo día cada mes</p>
        </div>
      </div>

      {crono.length > 0 ? (
        <div>
          <div className="flex justify-between items-center mb-1.5">
            <p className="text-xs text-gray-300 font-medium">Cronograma: {crono.length} pago(s) del {fechaCorta(crono[0].fecha)} al {fechaCorta(crono[crono.length - 1].fecha)}</p>
            <p className={'text-[11px] ' + (descuadre ? 'text-orange-400' : 'text-green-400')}>Suma {soles(suma)}{descuadre ? ` · total ${soles(totalEsperado)}` : ' ✓'}</p>
          </div>
          <div className="border border-gray-800 rounded-lg max-h-60 overflow-auto">
            <table className="w-full text-xs">
              <thead className="bg-gray-950 text-gray-400 sticky top-0">
                <tr><th className="px-2 py-1.5 text-left font-medium">Cuota</th><th className="px-2 py-1.5 text-left font-medium">Fecha</th><th className="px-2 py-1.5 text-right font-medium">Monto (S/)</th><th className="px-2 py-1.5 text-right font-medium">Interés aprox. (S/)</th><th className="px-2 py-1.5 text-center font-medium">¿Ya pagada?</th></tr>
              </thead>
              <tbody className="divide-y divide-gray-800">
                {crono.map((c, i) => (
                  <tr key={i} className={c.pagada ? 'bg-green-950/30' : ''}>
                    <td className="px-2 py-1 text-gray-400">{i + 1}/{crono.length}</td>
                    <td className="px-2 py-1"><input type="date" value={c.fecha} onChange={e => setCrono(crono.map((x, j) => j === i ? { ...x, fecha: e.target.value } : x))} className="bg-gray-800 border border-gray-700 rounded px-1.5 py-0.5 text-xs" /></td>
                    <td className="px-2 py-1 text-right"><input type="number" step="0.01" value={c.monto} onChange={e => setCrono(crono.map((x, j) => j === i ? { ...x, monto: Number(e.target.value) } : x))} className="w-28 bg-gray-800 border border-gray-700 rounded px-1.5 py-0.5 text-xs text-right font-semibold" /></td>
                    <td className="px-2 py-1 text-right"><input type="number" step="0.01" value={c.interes} onChange={e => setCrono(crono.map((x, j) => j === i ? { ...x, interes: Number(e.target.value) } : x))} className="w-24 bg-gray-800 border border-gray-700 rounded px-1.5 py-0.5 text-xs text-right text-orange-300" /></td>
                    <td className="px-2 py-1 text-center"><input type="checkbox" checked={!!c.pagada} onChange={e => setCrono(crono.map((x, j) => j === i ? { ...x, pagada: e.target.checked } : x))} className="w-4 h-4 accent-green-500" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {crono.some(c => c.pagada) && <p className="text-[11px] text-green-300 mt-1">✓ {crono.filter(c => c.pagada).length} cuota(s) se guardarán como ya pagadas (fechas pasadas). Desmárcalas si aún no las pagaste.</p>}
          <p className="text-[10px] text-gray-500 mt-1">El interés de cada mes es un estimado (interés total ÷ cuotas). Cuando pagues cada cuota puedes poner el interés real que te cobró el banco.</p>
        </div>
      ) : (
        <p className="text-[11px] text-gray-500">Completa el monto, el N° de cuotas y la fecha de la 1ra cuota para ver el cronograma.</p>
      )}
    </div>
  )
}
