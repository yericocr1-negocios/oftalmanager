// IGV en Perú: los montos que se registran en OFTALMANAGER YA INCLUYEN el IGV (18%).
//   Base imponible (valor venta) = Total / 1.18
//   IGV incluido                 = Total - Base imponible
export const TASA_IGV = 0.18

const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100

/** Base imponible (sin IGV) de un monto que ya incluye IGV. */
export const baseSinIgv = (total: any) => r2((Number(total) || 0) / (1 + TASA_IGV))

/** IGV contenido en un monto que ya incluye IGV. */
export const igvIncluido = (total: any) => r2((Number(total) || 0) - (Number(total) || 0) / (1 + TASA_IGV))
