// POST /api/ia/extraer  body: { tipo: 'envio' | 'venta', archivo: { mimeType, data(base64) } }
// Gemini lee la foto/PDF y devuelve los campos del formulario. NO guarda nada:
// el usuario revisa, corrige y recién ahí guarda desde la pantalla.
import { NextResponse } from 'next/server'
import { sesionDesdeRequest, llamarGemini, textoDeRespuesta } from '../../../../lib/iaServidor'

export const maxDuration = 60

const S = (description: string) => ({ type: 'STRING', nullable: true, description })
const N = (description: string) => ({ type: 'NUMBER', nullable: true, description })

const ESQUEMAS: Record<string, { modulos: string[], prompt: string, schema: any }> = {
  envio: {
    modulos: ['envios'],
    prompt: `Eres un asistente de una óptica en Perú. La imagen es un comprobante de envío / guía de encomienda
(Shalom, Olva Courier, Marvisur, Cruz del Sur Cargo, Flores, Serpost, etc.) o una guía de remisión.
Extrae los datos del ENVÍO. El "cliente" es el DESTINATARIO (a quien se le envía), no el remitente si el remitente es la óptica.
Fechas en formato AAAA-MM-DD. Montos como número sin "S/". Si un dato no aparece, devuelve null. No inventes datos.`,
    schema: {
      type: 'OBJECT',
      properties: {
        cliente_nombre: S('Nombre o razón social del destinatario'),
        ruc_dni: S('RUC o DNI del destinatario'),
        ciudad: S('Ciudad / agencia de destino'),
        fecha: S('Fecha del envío AAAA-MM-DD'),
        codigo_envio: S('Código de seguimiento, clave o código de la orden'),
        numero_envio: S('Número de guía / orden / ticket del envío'),
        tema: S('Contenido o descripción de lo enviado'),
        empresa_envio: S('Empresa de transporte o courier'),
        cantidad_paquetes: N('Cantidad de bultos o paquetes'),
        monto: N('Monto pagado por el envío en soles'),
        comentario: S('Otros datos útiles (remitente, agencia de origen, observaciones)'),
      },
    },
  },
  venta: {
    modulos: ['venta_especializada', 'control_ventas'],
    prompt: `Eres un asistente contable de una óptica mayorista en Perú. La imagen es una FACTURA, BOLETA o GUÍA DE REMISIÓN emitida por la óptica a su cliente.
Extrae los datos de la venta. El "cliente" es el ADQUIRIENTE / DESTINATARIO (no el emisor).
- numero_documento: serie y número, ej. "F001-000123" o "T001-45".
- items: cada línea de producto. "precio_unitario" debe ser el precio CON IGV incluido; si el documento solo muestra el valor unitario sin IGV, multiplícalo por 1.18.
- Si es a crédito y aparecen cuotas, ponlas en "cuotas" con su fecha (AAAA-MM-DD) y monto.
Montos como número sin "S/". Si un dato no aparece, devuelve null. No inventes datos.`,
    schema: {
      type: 'OBJECT',
      properties: {
        tipo_documento: S('factura, boleta o guia_remision'),
        numero_documento: S('Serie y número del documento'),
        fecha_emision: S('Fecha de emisión AAAA-MM-DD'),
        cliente_razon_social: S('Nombre o razón social del cliente'),
        cliente_ruc_dni: S('RUC o DNI del cliente'),
        cliente_direccion: S('Dirección del cliente o punto de llegada'),
        ciudad: S('Ciudad / provincia del cliente'),
        nombre_optica: S('Nombre comercial de la óptica cliente si aparece'),
        vendedor: S('Vendedor si aparece'),
        forma_pago: S('contado o credito'),
        cuotas: {
          type: 'ARRAY', nullable: true,
          items: { type: 'OBJECT', properties: { fecha: S('AAAA-MM-DD'), monto: N('Monto de la cuota') } },
        },
        items: {
          type: 'ARRAY',
          items: {
            type: 'OBJECT',
            properties: {
              codigo: S('Código del producto'),
              descripcion: S('Descripción del producto'),
              cantidad: N('Cantidad'),
              precio_unitario: N('Precio unitario CON IGV'),
              importe: N('Importe de la línea con IGV'),
            },
          },
        },
        total: N('Importe total con IGV'),
        igv: N('IGV'),
        costo_envio: N('Costo de envío / flete si aparece'),
        observaciones: S('Observaciones, orden de compra u otros datos útiles'),
      },
    },
  },
}

export async function POST(req: Request) {
  let body: any
  try { body = await req.json() } catch { return NextResponse.json({ error: 'JSON inválido' }, { status: 400 }) }
  const conf = ESQUEMAS[body?.tipo]
  if (!conf) return NextResponse.json({ error: 'Tipo no válido' }, { status: 400 })
  const mime = String(body?.archivo?.mimeType || '')
  const data = String(body?.archivo?.data || '')
  if (!data || !(mime.startsWith('image/') || mime === 'application/pdf')) {
    return NextResponse.json({ error: 'Sube una imagen (foto) o un PDF' }, { status: 400 })
  }

  const ses = await sesionDesdeRequest(req, conf.modulos)
  if ('error' in ses) return NextResponse.json({ error: ses.error }, { status: ses.status })

  try {
    const j = await llamarGemini({
      contents: [{ role: 'user', parts: [{ inlineData: { mimeType: mime, data } }, { text: conf.prompt }] }],
      generationConfig: { responseMimeType: 'application/json', responseSchema: conf.schema, temperature: 0 },
    })
    const texto = textoDeRespuesta(j)
    let datos: any
    try { datos = JSON.parse(texto) } catch { return NextResponse.json({ error: 'La IA no pudo leer el documento. Prueba con una foto más nítida.' }, { status: 422 }) }
    return NextResponse.json({ datos })
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'Error al leer el documento' }, { status: 500 })
  }
}
