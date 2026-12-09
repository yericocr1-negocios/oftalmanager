// Facturación electrónica con Nubefact — PREPARACIÓN (todavía no envía nada).
// Ver docs/FACTURACION_ELECTRONICA.md para el diseño completo.
// Los nombres de campos siguen el formato JSON de la API de Nubefact; antes de activar
// el envío real, verificarlos contra el manual vigente que Nubefact entrega a cada cuenta.

export type TipoComprobante = 'factura' | 'boleta' | 'nota_credito' | 'nota_debito'

export const CODIGO_TIPO: Record<TipoComprobante, number> = {
  factura: 1, boleta: 2, nota_credito: 3, nota_debito: 4,
}

export interface ItemComprobante {
  codigo?: string
  descripcion: string
  cantidad: number
  precio_unitario: number // precio CON IGV (así se manejan los precios en OFTALMANAGER)
}

export interface DatosComprobante {
  tipo: TipoComprobante
  serie: string
  numero: number
  fecha_emision: string // YYYY-MM-DD
  cliente_num_doc?: string
  cliente_denominacion: string
  cliente_direccion?: string
  cliente_email?: string
  items: ItemComprobante[]
}

const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100
const IGV = 0.18

/** RUC (11 dígitos) -> 6, DNI (8 dígitos) -> 1, otro -> "-" (sin documento, solo boletas). */
export function tipoDocumentoCliente(doc?: string): '6' | '1' | '-' {
  const d = String(doc || '').replace(/\D/g, '')
  if (d.length === 11) return '6'
  if (d.length === 8) return '1'
  return '-'
}

/** Reglas SUNAT básicas antes de emitir. Devuelve la lista de problemas (vacía = OK). */
export function validarComprobante(c: DatosComprobante): string[] {
  const errores: string[] = []
  const tipoDoc = tipoDocumentoCliente(c.cliente_num_doc)
  if (c.tipo === 'factura' && tipoDoc !== '6') errores.push('La factura requiere RUC del cliente (11 dígitos)')
  if (c.tipo === 'factura' && !c.serie.toUpperCase().startsWith('F')) errores.push('La serie de factura debe empezar con F')
  if (c.tipo === 'boleta' && !c.serie.toUpperCase().startsWith('B')) errores.push('La serie de boleta debe empezar con B')
  if (!c.items.length) errores.push('El comprobante no tiene productos')
  if (c.items.some(i => !(i.cantidad > 0) || i.precio_unitario < 0)) errores.push('Cantidades y precios deben ser válidos')
  const total = c.items.reduce((s, i) => s + i.cantidad * i.precio_unitario, 0)
  if (c.tipo === 'boleta' && tipoDoc === '-' && total >= 700) errores.push('Boletas desde S/ 700 requieren DNI del cliente')
  return errores
}

/** Arma el JSON que se enviará a Nubefact (precios incluyen IGV). */
export function construirPayloadNubefact(c: DatosComprobante) {
  const items = c.items.map(i => {
    const total = r2(i.cantidad * i.precio_unitario)
    const valorUnitario = r2(i.precio_unitario / (1 + IGV))
    const subtotal = r2(total / (1 + IGV))
    return {
      unidad_de_medida: 'NIU',
      codigo: i.codigo || '',
      descripcion: i.descripcion,
      cantidad: i.cantidad,
      valor_unitario: valorUnitario,
      precio_unitario: r2(i.precio_unitario),
      descuento: '',
      subtotal,
      tipo_de_igv: 1, // gravado - operación onerosa
      igv: r2(total - subtotal),
      total,
      anticipo_regularizacion: false,
    }
  })
  const total = r2(items.reduce((s, i) => s + i.total, 0))
  const gravada = r2(items.reduce((s, i) => s + i.subtotal, 0))
  const [y, m, d] = c.fecha_emision.split('-')
  return {
    operacion: 'generar_comprobante',
    tipo_de_comprobante: CODIGO_TIPO[c.tipo],
    serie: c.serie.toUpperCase(),
    numero: c.numero,
    sunat_transaction: 1,
    cliente_tipo_de_documento: tipoDocumentoCliente(c.cliente_num_doc),
    cliente_numero_de_documento: String(c.cliente_num_doc || '-').replace(/\s/g, '') || '-',
    cliente_denominacion: c.cliente_denominacion,
    cliente_direccion: c.cliente_direccion || '',
    cliente_email: c.cliente_email || '',
    fecha_de_emision: `${d}-${m}-${y}`,
    moneda: 1, // soles
    porcentaje_de_igv: 18.0,
    total_gravada: gravada,
    total_igv: r2(total - gravada),
    total,
    enviar_automaticamente_a_la_sunat: true,
    enviar_automaticamente_al_cliente: !!c.cliente_email,
    items,
  }
}
