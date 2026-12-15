// POST /api/ia/asistente  body: { mensajes: [{ role: 'user' | 'model', text }] }
// Chatbot de la empresa. Gemini decide qué consultar y llama a estas "herramientas", que leen
// la base de datos CON LOS PERMISOS DEL USUARIO (RLS): solo ve datos de su empresa y de sus módulos.
import { NextResponse } from 'next/server'
import { SupabaseClient } from '@supabase/supabase-js'
import { sesionDesdeRequest, llamarGemini, textoDeRespuesta } from '../../../../lib/iaServidor'
import { mapaNumeroCompra } from '../../../../lib/numeroCompra'

export const maxDuration = 60

const normal = (s: any) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/\s+/g, ' ').trim()
const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100
const hoyLima = () => new Date(Date.now() - 5 * 3600 * 1000).toISOString().slice(0, 10)
const okFecha = (s: any) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null

// Trae todas las filas (Supabase devuelve máximo 1000 por consulta)
async function todas(armar: () => any, max = 20000): Promise<any[]> {
  const res: any[] = []
  for (let desde = 0; desde < max; desde += 1000) {
    const { data, error } = await armar().range(desde, desde + 999)
    if (error) throw new Error(error.message)
    res.push(...(data || []))
    if (!data || data.length < 1000) break
  }
  return res
}

const S = (description: string) => ({ type: 'STRING', description })
const herramientas = [
  { name: 'buscar_clientes', description: 'Busca clientes registrados por nombre, nombre de óptica, DNI, RUC o ciudad.', parameters: { type: 'OBJECT', properties: { texto: S('Texto a buscar') }, required: ['texto'] } },
  { name: 'historial_cliente', description: 'Compras de un cliente (ventas especializadas y ventas diarias): última compra, cuántas compras, total comprado, N° de compra del año, y resumen de sus cuotas y envíos.', parameters: { type: 'OBJECT', properties: { cliente: S('Nombre, óptica, DNI o RUC del cliente'), desde: S('AAAA-MM-DD opcional'), hasta: S('AAAA-MM-DD opcional') }, required: ['cliente'] } },
  { name: 'cuotas_cliente', description: 'Cuotas por cobrar de un cliente: cuántas le faltan pagar, montos, saldos, fechas y cuáles están atrasadas.', parameters: { type: 'OBJECT', properties: { cliente: S('Nombre, óptica, DNI o RUC del cliente') }, required: ['cliente'] } },
  { name: 'resumen_ventas', description: 'Total vendido/facturado en un rango de fechas, con filtros opcionales por vendedor, sucursal, ciudad o cliente, y agrupación opcional.', parameters: { type: 'OBJECT', properties: { desde: S('AAAA-MM-DD'), hasta: S('AAAA-MM-DD'), vendedor: S('opcional'), sucursal: S('opcional, nombre de la sede'), ciudad: S('opcional'), cliente: S('opcional'), agrupar_por: { type: 'STRING', enum: ['ninguno', 'vendedor', 'sucursal', 'ciudad', 'cliente', 'mes', 'dia'], description: 'opcional' } }, required: ['desde', 'hasta'] } },
  { name: 'cobranzas', description: 'Lista de cuotas por cobrar de toda la empresa en un rango de fechas de vencimiento (próximas, atrasadas o pagadas).', parameters: { type: 'OBJECT', properties: { desde: S('AAAA-MM-DD opcional'), hasta: S('AAAA-MM-DD opcional'), estado: { type: 'STRING', enum: ['pendientes', 'atrasadas', 'pagadas', 'todas'] }, sucursal: S('opcional') } } },
  { name: 'gastos', description: 'Gastos y deudas por pagar (luz, alquiler, banco, personal, proveedores...): pendientes, atrasados o pagados en un rango de fechas.', parameters: { type: 'OBJECT', properties: { desde: S('AAAA-MM-DD opcional'), hasta: S('AAAA-MM-DD opcional'), estado: { type: 'STRING', enum: ['pendientes', 'atrasados', 'pagados', 'todos'] }, categoria: S('opcional: luz, agua, alquiler, banco, personal, internet...'), acreedor: S('opcional: a quién se le debe') } } },
  { name: 'caja', description: 'Ingresos y egresos de caja en un rango de fechas, por método de pago.', parameters: { type: 'OBJECT', properties: { desde: S('AAAA-MM-DD'), hasta: S('AAAA-MM-DD'), sucursal: S('opcional') }, required: ['desde', 'hasta'] } },
  { name: 'productos_mas_vendidos', description: 'Productos más vendidos (ventas especializadas) en un rango de fechas.', parameters: { type: 'OBJECT', properties: { desde: S('AAAA-MM-DD'), hasta: S('AAAA-MM-DD'), sucursal: S('opcional') }, required: ['desde', 'hasta'] } },
  { name: 'inventario', description: 'Consulta productos del inventario: stock, precio, costo. Puede buscar por texto o listar los de stock bajo.', parameters: { type: 'OBJECT', properties: { texto: S('opcional'), solo_stock_bajo: { type: 'BOOLEAN' } } } },
  { name: 'envios', description: 'Envíos realizados, filtrables por cliente y fechas.', parameters: { type: 'OBJECT', properties: { cliente: S('opcional'), desde: S('opcional'), hasta: S('opcional') } } },
]

class Ctx {
  private cacheClientes: any[] | null = null
  constructor(public db: SupabaseClient, public eid: string, public sedes: any[]) {}

  async clientes() {
    if (!this.cacheClientes) this.cacheClientes = await todas(() => this.db.from('pacientes').select('id, nombres, apellidos, nombre_optica, dni, ruc, ciudad, telefono').eq('empresa_id', this.eid))
    return this.cacheClientes
  }
  async buscarClientes(texto: string) {
    const palabras = normal(texto).split(' ').filter(Boolean)
    if (!palabras.length) return []
    return (await this.clientes()).filter(c => {
      const h = normal(`${c.nombres} ${c.apellidos} ${c.nombre_optica || ''} ${c.dni || ''} ${c.ruc || ''} ${c.ciudad || ''}`)
      return palabras.every(p => h.includes(p))
    })
  }
  sedesIds(nombre?: string) {
    if (!nombre) return null
    const ids = this.sedes.filter(s => normal(s.nombre).includes(normal(nombre)) || normal(nombre).includes(normal(s.nombre))).map(s => s.id)
    return ids
  }
  nombreSede(id?: string) { return this.sedes.find(s => s.id === id)?.nombre || 'Sin sucursal' }
  nombreCli(c: any) { return `${c.nombres || ''} ${c.apellidos || ''}`.trim() + (c.nombre_optica ? ` (${c.nombre_optica})` : '') }

  // Clientes que coinciden: registrados + nombre suelto (ventas sin cliente registrado)
  async resolver(texto: string) {
    const encontrados = await this.buscarClientes(texto)
    return { ids: encontrados.map(c => c.id), encontrados, texto: normal(texto) }
  }
}

async function ejecutar(ctx: Ctx, nombre: string, a: any): Promise<any> {
  const { db, eid } = ctx
  const hoy = hoyLima()
  switch (nombre) {
    case 'buscar_clientes': {
      const r = await ctx.buscarClientes(a.texto || '')
      return { total: r.length, clientes: r.slice(0, 15).map(c => ({ nombre: ctx.nombreCli(c), dni: c.dni, ruc: c.ruc, ciudad: c.ciudad, telefono: c.telefono })) }
    }
    case 'historial_cliente': {
      const { ids, encontrados, texto } = await ctx.resolver(a.cliente || '')
      if (encontrados.length > 5) return { aviso: 'Hay muchos clientes que coinciden, pide más detalle', coincidencias: encontrados.slice(0, 10).map(c => ctx.nombreCli(c)) }
      const esp = await todas(() => db.from('ventas_especializadas').select('id, paciente_id, cliente, fecha_venta, created_at, monto, guia_factura, vendedor, sede_id, tipo_pago, num_cuotas, cantidad').eq('empresa_id', eid))
      const numero = mapaNumeroCompra(esp)
      let propias = esp.filter(v => (v.paciente_id && ids.includes(v.paciente_id)) || (texto && normal(v.cliente).includes(texto)))
      if (okFecha(a.desde)) propias = propias.filter(v => (v.fecha_venta || '') >= a.desde)
      if (okFecha(a.hasta)) propias = propias.filter(v => (v.fecha_venta || '') <= a.hasta)
      propias.sort((x, y) => String(y.fecha_venta || '').localeCompare(String(x.fecha_venta || '')))
      let diarias: any[] = []
      if (ids.length) {
        const { data } = await db.from('ventas').select('id, created_at, total, metodo_pago, sede_id, paciente_id').eq('empresa_id', eid).in('paciente_id', ids).order('created_at', { ascending: false }).limit(200)
        diarias = data || []
      }
      if (!propias.length && !diarias.length && !encontrados.length) return { aviso: 'No se encontró ningún cliente ni venta con ese nombre' }
      const ultima = propias[0]
      return {
        clientes: encontrados.map(c => ctx.nombreCli(c)),
        ventas_especializadas: { cantidad: propias.length, total: r2(propias.reduce((s, v) => s + (Number(v.monto) || 0), 0)) },
        ultima_compra: ultima ? { fecha: ultima.fecha_venta, monto: ultima.monto, guia_factura: ultima.guia_factura, vendedor: ultima.vendedor, sucursal: ctx.nombreSede(ultima.sede_id), n_compra_anio: numero[ultima.id], forma_pago: ultima.tipo_pago } : null,
        compras: propias.slice(0, 25).map(v => ({ fecha: v.fecha_venta, n_compra_anio: numero[v.id], monto: v.monto, guia: v.guia_factura, vendedor: v.vendedor, sucursal: ctx.nombreSede(v.sede_id), pago: v.tipo_pago })),
        ventas_diarias: { cantidad: diarias.length, total: r2(diarias.reduce((s, v) => s + (Number(v.total) || 0), 0)), ultima: diarias[0] ? { fecha: String(diarias[0].created_at).slice(0, 10), total: diarias[0].total } : null },
      }
    }
    case 'cuotas_cliente': {
      const { ids, encontrados, texto } = await ctx.resolver(a.cliente || '')
      if (encontrados.length > 5) return { aviso: 'Hay muchos clientes que coinciden, pide más detalle', coincidencias: encontrados.slice(0, 10).map(c => ctx.nombreCli(c)) }
      const cuotas = (await todas(() => db.from('cuotas_pago').select('*').eq('empresa_id', eid)))
        .filter(c => (c.paciente_id && ids.includes(c.paciente_id)) || (texto && normal(c.cliente_nombre).includes(texto)))
        .sort((x, y) => String(x.fecha_vencimiento || '').localeCompare(String(y.fecha_vencimiento || '')))
      const saldo = (c: any) => r2((Number(c.monto) || 0) - (Number(c.monto_pagado) || 0))
      const pend = cuotas.filter(c => saldo(c) > 0.009)
      return {
        clientes: encontrados.map(c => ctx.nombreCli(c)),
        cuotas_totales: cuotas.length, cuotas_pagadas: cuotas.length - pend.length, cuotas_por_cobrar: pend.length,
        saldo_por_cobrar: r2(pend.reduce((s, c) => s + saldo(c), 0)),
        atrasadas: pend.filter(c => c.fecha_vencimiento && c.fecha_vencimiento < hoy).length,
        proxima: pend[0] ? { fecha: pend[0].fecha_vencimiento, monto: saldo(pend[0]), cuota: `${pend[0].numero_cuota}/${pend[0].total_cuotas || pend[0].numero_cuota}` } : null,
        detalle: cuotas.slice(0, 40).map(c => ({ cliente: c.cliente_nombre, cuota: `${c.numero_cuota}/${c.total_cuotas || c.numero_cuota}`, vence: c.fecha_vencimiento, monto: c.monto, pagado: c.monto_pagado || 0, fecha_pagado: c.fecha_pagado, guia: c.guia_factura, sucursal: ctx.nombreSede(c.sede_id) })),
      }
    }
    case 'resumen_ventas': {
      const desde = okFecha(a.desde) || '2000-01-01', hasta = okFecha(a.hasta) || hoy
      let esp = await todas(() => db.from('ventas_especializadas').select('id, paciente_id, cliente, ciudad, vendedor, sede_id, fecha_venta, monto, margen, cantidad').eq('empresa_id', eid).gte('fecha_venta', desde).lte('fecha_venta', hasta))
      const sedeIds = ctx.sedesIds(a.sucursal)
      if (sedeIds) esp = esp.filter(v => sedeIds.includes(v.sede_id))
      if (a.vendedor) esp = esp.filter(v => normal(v.vendedor).includes(normal(a.vendedor)))
      if (a.ciudad) esp = esp.filter(v => normal(v.ciudad).includes(normal(a.ciudad)))
      if (a.cliente) { const { ids, texto } = await ctx.resolver(a.cliente); esp = esp.filter(v => (v.paciente_id && ids.includes(v.paciente_id)) || normal(v.cliente).includes(texto)) }
      const res: any = {
        periodo: { desde, hasta },
        ventas_especializadas: { cantidad: esp.length, total: r2(esp.reduce((s, v) => s + (Number(v.monto) || 0), 0)), margen: r2(esp.reduce((s, v) => s + (Number(v.margen) || 0), 0)) },
      }
      res.ventas_especializadas.igv_incluido = r2(res.ventas_especializadas.total - res.ventas_especializadas.total / 1.18)
      // Ventas diarias (mostrador): no tienen vendedor ni ciudad, solo se suman si no se filtró por eso
      if (!a.vendedor && !a.ciudad && !a.cliente) {
        let vd = await todas(() => db.from('ventas').select('total, sede_id, created_at').eq('empresa_id', eid).gte('created_at', desde + 'T00:00:00-05:00').lte('created_at', hasta + 'T23:59:59-05:00'))
        if (sedeIds) vd = vd.filter(v => sedeIds.includes(v.sede_id))
        res.ventas_diarias = { cantidad: vd.length, total: r2(vd.reduce((s, v) => s + (Number(v.total) || 0), 0)) }
        res.total_general = r2(res.ventas_especializadas.total + res.ventas_diarias.total)
      }
      const g = a.agrupar_por
      if (g && g !== 'ninguno') {
        const clave = (v: any) => g === 'vendedor' ? (v.vendedor || 'Sin vendedor') : g === 'sucursal' ? ctx.nombreSede(v.sede_id) : g === 'ciudad' ? (v.ciudad || 'Sin ciudad') : g === 'cliente' ? (v.cliente || 'Sin cliente') : g === 'mes' ? String(v.fecha_venta).slice(0, 7) : String(v.fecha_venta).slice(0, 10)
        const acc: Record<string, { ventas: number, total: number }> = {}
        for (const v of esp) { const k = clave(v); acc[k] = acc[k] || { ventas: 0, total: 0 }; acc[k].ventas++; acc[k].total += Number(v.monto) || 0 }
        res.agrupado = Object.entries(acc).map(([k, x]) => ({ [g]: k, ventas: x.ventas, total: r2(x.total) })).sort((x: any, y: any) => g === 'mes' || g === 'dia' ? String(x[g]).localeCompare(String(y[g])) : y.total - x.total).slice(0, 40)
      }
      return res
    }
    case 'cobranzas': {
      let c = await todas(() => db.from('cuotas_pago').select('*').eq('empresa_id', eid))
      const saldo = (x: any) => r2((Number(x.monto) || 0) - (Number(x.monto_pagado) || 0))
      const est = a.estado || 'pendientes'
      if (est === 'pendientes') c = c.filter(x => saldo(x) > 0.009)
      if (est === 'atrasadas') c = c.filter(x => saldo(x) > 0.009 && x.fecha_vencimiento && x.fecha_vencimiento < hoy)
      if (est === 'pagadas') c = c.filter(x => saldo(x) <= 0.009)
      if (okFecha(a.desde)) c = c.filter(x => (est === 'pagadas' ? x.fecha_pagado || '' : x.fecha_vencimiento || '') >= a.desde)
      if (okFecha(a.hasta)) c = c.filter(x => (est === 'pagadas' ? x.fecha_pagado || '' : x.fecha_vencimiento || '') <= a.hasta)
      const sedeIds = ctx.sedesIds(a.sucursal)
      if (sedeIds) c = c.filter(x => sedeIds.includes(x.sede_id))
      c.sort((x, y) => String(x.fecha_vencimiento || '').localeCompare(String(y.fecha_vencimiento || '')))
      return { cantidad: c.length, monto_total: r2(c.reduce((s, x) => s + (Number(x.monto) || 0), 0)), saldo_por_cobrar: r2(c.reduce((s, x) => s + Math.max(0, saldo(x)), 0)), cobrado: r2(c.reduce((s, x) => s + (Number(x.monto_pagado) || 0), 0)),
        cuotas: c.slice(0, 40).map(x => ({ cliente: x.cliente_nombre, ciudad: x.ciudad, cuota: `${x.numero_cuota}/${x.total_cuotas || x.numero_cuota}`, vence: x.fecha_vencimiento, monto: x.monto, pagado: x.monto_pagado || 0, sucursal: ctx.nombreSede(x.sede_id), guia: x.guia_factura })) }
    }
    case 'gastos': {
      let g = await todas(() => db.from('cuentas_pagar').select('*').eq('empresa_id', eid))
      const pagado = (x: any) => x.estado === 'pagado' || ((Number(x.total) || 0) - (Number(x.pagado) || 0)) <= 0.009
      const est = a.estado || 'pendientes'
      if (est === 'pendientes') g = g.filter(x => !pagado(x))
      if (est === 'atrasados') g = g.filter(x => !pagado(x) && x.fecha_vencimiento && x.fecha_vencimiento < hoy)
      if (est === 'pagados') g = g.filter(pagado)
      const fechaRef = (x: any) => est === 'pagados' ? (x.fecha_pago || x.fecha_vencimiento || '') : (x.fecha_vencimiento || '')
      if (okFecha(a.desde)) g = g.filter(x => fechaRef(x) >= a.desde)
      if (okFecha(a.hasta)) g = g.filter(x => fechaRef(x) <= a.hasta)
      if (a.categoria) g = g.filter(x => normal(`${x.categoria} ${x.tipo}`).includes(normal(a.categoria)))
      if (a.acreedor) g = g.filter(x => normal(x.proveedor).includes(normal(a.acreedor)))
      const porCat: Record<string, number> = {}
      for (const x of g) porCat[x.tipo || x.categoria || 'Otro'] = r2((porCat[x.tipo || x.categoria || 'Otro'] || 0) + (Number(x.total) || 0))
      g.sort((x, y) => fechaRef(x).localeCompare(fechaRef(y)))
      return { cantidad: g.length, total: r2(g.reduce((s, x) => s + (Number(x.total) || 0), 0)), pendiente: r2(g.reduce((s, x) => s + Math.max(0, (Number(x.total) || 0) - (Number(x.pagado) || 0)), 0)), por_categoria: porCat,
        detalle: g.slice(0, 40).map(x => ({ tipo: x.tipo || x.categoria, a_quien: x.proveedor, descripcion: x.producto, monto: x.total, pagado: x.pagado || 0, vence: x.fecha_vencimiento, pagado_el: x.fecha_pago, pagado_por: x.pagado_por, metodo: x.metodo_pago, cuota: x.numero_cuota ? `${x.numero_cuota}/${x.total_cuotas}` : null })) }
    }
    case 'caja': {
      const desde = okFecha(a.desde) || hoy, hasta = okFecha(a.hasta) || hoy
      let m = await todas(() => db.from('caja').select('tipo, monto, metodo_pago, sede_id, fecha').eq('empresa_id', eid).gte('fecha', desde + 'T00:00:00-05:00').lte('fecha', hasta + 'T23:59:59-05:00'))
      const sedeIds = ctx.sedesIds(a.sucursal)
      if (sedeIds) m = m.filter(x => sedeIds.includes(x.sede_id))
      const porMetodo: Record<string, number> = {}
      for (const x of m.filter(x => x.tipo === 'ingreso')) porMetodo[x.metodo_pago || 'otro'] = r2((porMetodo[x.metodo_pago || 'otro'] || 0) + (Number(x.monto) || 0))
      const ing = r2(m.filter(x => x.tipo === 'ingreso').reduce((s, x) => s + (Number(x.monto) || 0), 0))
      const egr = r2(m.filter(x => x.tipo === 'egreso').reduce((s, x) => s + (Number(x.monto) || 0), 0))
      return { periodo: { desde, hasta }, ingresos: ing, egresos: egr, saldo: r2(ing - egr), ingresos_por_metodo: porMetodo, movimientos: m.length }
    }
    case 'productos_mas_vendidos': {
      const desde = okFecha(a.desde) || '2000-01-01', hasta = okFecha(a.hasta) || hoy
      let ventas = await todas(() => db.from('ventas_especializadas').select('id, sede_id').eq('empresa_id', eid).gte('fecha_venta', desde).lte('fecha_venta', hasta))
      const sedeIds = ctx.sedesIds(a.sucursal)
      if (sedeIds) ventas = ventas.filter(v => sedeIds.includes(v.sede_id))
      const ids = ventas.map(v => v.id)
      const acc: Record<string, { cantidad: number, total: number }> = {}
      for (let i = 0; i < ids.length; i += 200) {
        const { data } = await db.from('ventas_especializadas_detalle').select('nombre_producto, cantidad, subtotal').in('venta_especializada_id', ids.slice(i, i + 200))
        for (const d of data || []) { const k = d.nombre_producto || 'Producto'; acc[k] = acc[k] || { cantidad: 0, total: 0 }; acc[k].cantidad += Number(d.cantidad) || 0; acc[k].total += Number(d.subtotal) || 0 }
      }
      return { periodo: { desde, hasta }, productos: Object.entries(acc).map(([p, x]) => ({ producto: p, cantidad: x.cantidad, total: r2(x.total) })).sort((x, y) => y.cantidad - x.cantidad).slice(0, 15) }
    }
    case 'inventario': {
      let p = await todas(() => db.from('productos').select('codigo, nombre, stock, precio, costo, categoria, minimo').eq('empresa_id', eid))
      if (a.texto) p = p.filter(x => normal(`${x.codigo} ${x.nombre} ${x.categoria}`).includes(normal(a.texto)))
      if (a.solo_stock_bajo) p = p.filter(x => (Number(x.stock) || 0) <= Math.max(Number(x.minimo) || 0, 0))
      return { cantidad: p.length, productos: p.slice(0, 40) }
    }
    case 'envios': {
      let e = await todas(() => db.from('envios').select('cliente_nombre, paciente_id, ciudad, fecha, empresa_envio, codigo_envio, numero_envio, monto, cantidad_paquetes, sede_id').eq('empresa_id', eid))
      if (a.cliente) { const { ids, texto } = await ctx.resolver(a.cliente); e = e.filter(x => (x.paciente_id && ids.includes(x.paciente_id)) || normal(x.cliente_nombre).includes(texto)) }
      if (okFecha(a.desde)) e = e.filter(x => (x.fecha || '') >= a.desde)
      if (okFecha(a.hasta)) e = e.filter(x => (x.fecha || '') <= a.hasta)
      e.sort((x, y) => String(y.fecha || '').localeCompare(String(x.fecha || '')))
      return { cantidad: e.length, monto_total: r2(e.reduce((s, x) => s + (Number(x.monto) || 0), 0)), envios: e.slice(0, 30).map(x => ({ ...x, paciente_id: undefined, sede_id: undefined, sucursal: ctx.nombreSede(x.sede_id) })) }
    }
  }
  return { error: 'Herramienta desconocida' }
}

export async function POST(req: Request) {
  let body: any
  try { body = await req.json() } catch { return NextResponse.json({ error: 'JSON inválido' }, { status: 400 }) }
  const mensajes: { role: string, text: string }[] = Array.isArray(body?.mensajes) ? body.mensajes.slice(-20) : []
  if (!mensajes.length || mensajes[mensajes.length - 1].role !== 'user') return NextResponse.json({ error: 'Falta la pregunta' }, { status: 400 })

  const ses = await sesionDesdeRequest(req, ['asistente'])
  if ('error' in ses) return NextResponse.json({ error: ses.error }, { status: ses.status })

  const [emp, sed, eq] = await Promise.all([
    ses.db.from('empresas').select('nombre').eq('id', ses.empresaId).maybeSingle(),
    ses.db.from('sedes').select('id, nombre, ciudad').eq('empresa_id', ses.empresaId),
    ses.db.from('usuarios_empresas').select('nombres, apellidos, rol').eq('empresa_id', ses.empresaId).eq('activo', true),
  ])
  const ctx = new Ctx(ses.db, ses.empresaId, sed.data || [])
  const hoy = hoyLima()

  const sistema = `Eres el asistente virtual de "${emp.data?.nombre || 'la empresa'}", una óptica/clínica oftalmológica en Perú, dentro del sistema OFTALMANAGER.
Hoy es ${hoy} (hora de Lima). Moneda: soles (S/).
Sucursales: ${(sed.data || []).map(s => s.nombre).join(', ') || 'ninguna registrada'}.
Equipo: ${(eq.data || []).map(u => `${u.nombres || ''} ${u.apellidos || ''} (${u.rol})`.trim()).join(', ') || '-'}.
Reglas:
- Responde SIEMPRE en español, claro, breve y amable, para el dueño o un trabajador del negocio.
- Para cualquier dato del negocio usa las herramientas; nunca inventes cifras. Si una herramienta devuelve error de permisos, dilo.
- Convierte fechas relativas ("este mes", "la semana pasada", "en marzo") a rangos AAAA-MM-DD exactos y menciona el periodo usado.
- Si un nombre coincide con varios clientes, muestra las opciones y pregunta a cuál se refiere.
- Formatea montos como "S/ 1,234.50". Usa listas o tablas cortas en Markdown cuando ayuden.
- "N° de compra del año" tiene formato 02.2026 (= segunda compra del cliente en 2026).
- No puedes modificar datos: solo consultar. Si piden registrar algo, indica en qué sección hacerlo.`

  const contents: any[] = mensajes.map(m => ({ role: m.role === 'model' ? 'model' : 'user', parts: [{ text: String(m.text || '').slice(0, 4000) }] }))

  try {
    for (let paso = 0; paso < 8; paso++) {
      const j = await llamarGemini({
        systemInstruction: { parts: [{ text: sistema }] },
        contents,
        tools: [{ functionDeclarations: herramientas }],
        generationConfig: { temperature: 0.2 },
      })
      const contenido = j?.candidates?.[0]?.content
      const llamadas = (contenido?.parts || []).filter((p: any) => p.functionCall)
      if (!llamadas.length) {
        const texto = textoDeRespuesta(j)
        return NextResponse.json({ respuesta: texto || 'No encontré una respuesta. ¿Puedes reformular la pregunta?' })
      }
      contents.push(contenido) // se devuelve tal cual (incluye firmas de razonamiento del modelo)
      const respuestas = await Promise.all(llamadas.map(async (p: any) => {
        let resultado: any
        try { resultado = await ejecutar(ctx, p.functionCall.name, p.functionCall.args || {}) }
        catch (e: any) { resultado = { error: /permission|policy|row-level/i.test(e?.message || '') ? 'Sin permiso para ver estos datos' : (e?.message || 'Error') } }
        return { functionResponse: { name: p.functionCall.name, response: { resultado } } }
      }))
      contents.push({ role: 'user', parts: respuestas })
    }
    return NextResponse.json({ respuesta: 'La consulta fue demasiado compleja. Intenta dividirla en preguntas más simples.' })
  } catch (e: any) {
    return NextResponse.json({ error: e?.message || 'Error del asistente' }, { status: 500 })
  }
}
