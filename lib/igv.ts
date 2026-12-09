// IGV en Perú: los montos que se registran en OFTALMANAGER YA INCLUYEN el IGV (18%).
//   Base imponible (valor venta) = Total / 1.18
//   IGV incluido                 = Total - Base imponible
export const TASA_IGV = 0.18

const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100

/** Base imponible (sin IGV) de un monto que ya incluye IGV. */
export const baseSinIgv = (total: any) => r2((Number(total) || 0) / (1 + TASA_IGV))

/** IGV contenido en un monto que ya incluye IGV. */
export const igvIncluido = (total: any) => r2((Number(total) || 0) - (Number(total) || 0) / (1 + TASA_IGV))

// ---------- Compras: cada compra indica cómo viene el IGV ----------
export type TipoIgv = 'incluido' | 'adicional' | 'exonerado'

export const OPCIONES_IGV: { value: TipoIgv, label: string }[] = [
  { value: 'incluido', label: 'El monto ya incluye IGV' },
  { value: 'adicional', label: 'Monto sin IGV (se suma 18% encima)' },
  { value: 'exonerado', label: 'Sin IGV (exonerado / no da crédito fiscal)' },
]

/** A partir del monto que escribe el usuario devuelve total a pagar, base e IGV. */
export function desglosarCompra(montoIngresado: any, tipo: TipoIgv = 'incluido') {
  const m = Number(montoIngresado) || 0
  if (tipo === 'adicional') {
    const igv = r2(m * TASA_IGV)
    return { total: r2(m + igv), base: r2(m), igv }
  }
  if (tipo === 'exonerado') return { total: r2(m), base: r2(m), igv: 0 }
  return { total: r2(m), base: baseSinIgv(m), igv: igvIncluido(m) }
}

/** IGV (crédito fiscal) de una compra guardada. En la base, "monto" siempre es el total pagado. */
export function igvDeCompra(c: any) {
  if (c?.tipo_igv === 'exonerado') return 0
  if (c?.tipo_igv === 'adicional' && c?.impuesto !== null && c?.impuesto !== undefined) return r2(c.impuesto)
  return igvIncluido(c?.monto)
}

/** Base sin IGV de una compra guardada. */
export const baseDeCompra = (c: any) => r2((Number(c?.monto) || 0) - igvDeCompra(c))
