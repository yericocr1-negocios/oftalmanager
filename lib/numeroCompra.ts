// Sin dependencias: se usa en el navegador y en el servidor (asistente).
// ---------------- N° de compra del cliente en el año ----------------
// Ej.: la 2.ª compra de un cliente en 2026 -> "02.2026"
const claveCliente = (v: any) => v.paciente_id || ('n:' + String(v.cliente || v.cliente_nombre || '').trim().toLowerCase())

export function mapaNumeroCompra(ventas: any[]): Record<string, string> {
  const grupos: Record<string, any[]> = {}
  for (const v of ventas) {
    const fecha = String(v.fecha_venta || v.created_at || '').slice(0, 10)
    const anio = fecha.slice(0, 4)
    if (!anio) continue
    const k = claveCliente(v) + '|' + anio
    ;(grupos[k] = grupos[k] || []).push({ v, fecha })
  }
  const res: Record<string, string> = {}
  for (const k in grupos) {
    grupos[k]
      .sort((a, b) => a.fecha.localeCompare(b.fecha) || String(a.v.created_at || '').localeCompare(String(b.v.created_at || '')))
      .forEach((x, i) => { res[x.v.id] = String(i + 1).padStart(2, '0') + '.' + x.fecha.slice(0, 4) })
  }
  return res
}

