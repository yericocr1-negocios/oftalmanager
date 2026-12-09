// Utilidades compartidas de productos (inventario, ventas diarias, venta especializada).

const norm = (v: any) => String(v ?? '').trim().toLowerCase()

/** Busca un producto por código corto, código de barras o contenido de QR. */
export function buscarPorCodigo(productos: any[], texto: string): any | null {
  const t = norm(texto)
  if (!t) return null
  return (
    productos.find(p => norm(p.codigo) === t) ||
    productos.find(p => norm(p.codigo_barras) === t) ||
    null
  )
}

/** Valor que se imprime en el código de barras: el de fábrica si existe, si no el código corto. */
export const valorBarras = (p: any) => String(p?.codigo_barras || p?.codigo || '').trim()

/** Margen en soles por unidad (precio venta - precio costo). */
export const margenSoles = (p: any) => Number(p?.precio || 0) - Number(p?.costo || 0)

/** Margen en % sobre el costo (mismo criterio que se guardaba antes en productos.margen). */
export const margenPct = (precio: number, costo: number) =>
  costo > 0 ? Math.round(((precio - costo) / costo) * 100) : 0

export const redondear = (n: number) => Math.round((Number(n) || 0) * 100) / 100

export const soles = (n: number) =>
  'S/ ' + (Number(n) || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
