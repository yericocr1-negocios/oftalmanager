'use client'
import { useState, useEffect } from 'react'
import Sidebar from '../../components/Sidebar'
import EscanerCodigo from '../../components/EscanerCodigo'
import { supabase, getEmpresaId, getSedeId } from '../../lib/supabase'
import { buscarPorCodigo, redondear, soles } from '../../lib/productos'
import { descargarGuiaPDF } from '../../lib/guiaPdf'
import LectorDocumentoIA from '../../components/LectorDocumentoIA'
import PlanCuotasEditor from '../../components/PlanCuotasEditor'
import { useSedes, nombreSede, planCuotas, crearCuotasDeVenta, mapaNumeroCompra, CuotaPlan } from '../../lib/negocio'

const meses = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre']
const hoyISO = () => new Date().toISOString().split('T')[0]
const inputClass = 'w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-blue-500'

type Linea = { key: string, producto_id: string|null, codigo: string, nombre: string, cantidad: number, precio: number, costo: number, stock: number|null }

const CABECERA_VACIA = {
  cliente: '', ruc_dni: '', direccion: '', nombre_optica: '', encargado: '', ciudad: '',
  vendedor: '', fecha_venta: hoyISO(), guia_factura: '', facturado_por: '', sede_id: '',
  tipo_pago: 'directo', metodo_pago: 'transferencia', num_cuotas: 2, envio: 0, comentarios: '', status: 'verde',
}

let contadorLinea = 0
const nuevaKey = () => 'l' + (++contadorLinea) + '-' + Date.now()

export default function VentaEspecializada() {
  const [menuAbierto, setMenuAbierto] = useState(false)
  const [tab, setTab] = useState<'nueva'|'historial'>('nueva')
  const [empresaId, setEmpresaId] = useState<string|null>(null)
  const [sedeId, setSedeId] = useState<string|null>(null)
  const [empresa, setEmpresa] = useState<any>(null)
  const [clientes, setClientes] = useState<any[]>([])
  const [vendedores, setVendedores] = useState<any[]>([])
  const [productos, setProductos] = useState<any[]>([])
  const [historial, setHistorial] = useState<any[]>([])
  const [cargando, setCargando] = useState(true)

  const [clienteSel, setClienteSel] = useState<any>(null)
  const [busquedaCliente, setBusquedaCliente] = useState('')
  // Cliente: elegir uno ya registrado o escribir los datos a mano
  const [modoCliente, setModoCliente] = useState<'registrado'|'manual'>('registrado')
  const [guardarComoCliente, setGuardarComoCliente] = useState(true)
  const [cab, setCab] = useState({ ...CABECERA_VACIA })
  const [lineas, setLineas] = useState<Linea[]>([])
  const [busquedaProd, setBusquedaProd] = useState('')
  // Descuento: se guarda lo último que editó el usuario (% o total)
  const [descuento, setDescuento] = useState<{ tipo: 'pct'|'total', valor: number }>({ tipo: 'pct', valor: 0 })
  const [guardando, setGuardando] = useState(false)
  const [ventaGuardada, setVentaGuardada] = useState<{ venta: any, items: any[] }|null>(null)
  const sedes = useSedes()
  const [numCompra, setNumCompra] = useState<Record<string, string>>({})
  // Plan de cuotas editable (fecha y monto de cada cuota)
  const [plan, setPlan] = useState<CuotaPlan[]>([])
  const [planEditado, setPlanEditado] = useState(false)
  const [lecturaIA, setLecturaIA] = useState<string[]>([])

  // Si solo hay una sucursal, se elige sola
  useEffect(() => { if (sedes.length === 1) setCab(c => c.sede_id ? c : { ...c, sede_id: sedes[0].id }) }, [sedes])

  useEffect(() => { iniciar() }, [])

  const iniciar = async () => {
    const eid = await getEmpresaId()
    const sid = await getSedeId()
    setEmpresaId(eid); setSedeId(sid)
    if (!eid) { setCargando(false); return }
    const [empRes, cliRes, venRes, prodRes] = await Promise.all([
      supabase.from('empresas').select('nombre, ruc, direccion, telefono, email').eq('id', eid).maybeSingle(),
      supabase.from('pacientes').select('*').eq('empresa_id', eid).order('nombres'),
      supabase.from('usuarios_empresas').select('nombres, apellidos, rol').eq('empresa_id', eid).in('rol', ['vendedor', 'admin']).eq('activo', true),
      supabase.from('productos').select('id, codigo, codigo_barras, nombre, precio, costo, stock, categoria').eq('empresa_id', eid).order('nombre'),
    ])
    setEmpresa(empRes.data)
    setClientes(cliRes.data || [])
    setVendedores((venRes.data || []).filter((v: any) => v.nombres || v.apellidos))
    setProductos(prodRes.data || [])
    if (prodRes.error) alert('Error cargando productos: ' + prodRes.error.message)
    setCab(c => ({ ...c, facturado_por: empRes.data?.nombre || '' }))
    await cargarHistorial(eid)
    setCargando(false)
  }

  const cargarHistorial = async (eid: string) => {
    const { data, error } = await supabase
      .from('ventas_especializadas')
      .select('*, ventas_especializadas_detalle(*)')
      .eq('empresa_id', eid).eq('origen', 'guia')
      .order('created_at', { ascending: false }).limit(200)
    if (error) { console.error(error); return }
    setHistorial(data || [])
    // N° de compra del cliente en el año (se cuenta sobre TODAS las ventas especializadas)
    const { data: todas } = await supabase.from('ventas_especializadas').select('id, paciente_id, cliente, fecha_venta, created_at').eq('empresa_id', eid)
    setNumCompra(mapaNumeroCompra(todas || []))
  }

  // ---------- Cliente ----------
  const clientesFiltrados = clientes.filter(c => {
    const t = busquedaCliente.toLowerCase().trim()
    if (!t) return true
    return (`${c.nombres || ''} ${c.apellidos || ''}`).toLowerCase().includes(t) ||
      (c.nombre_optica || '').toLowerCase().includes(t) ||
      (c.dni || '').includes(busquedaCliente.trim()) || (c.ruc || '').includes(busquedaCliente.trim()) ||
      (c.ciudad || '').toLowerCase().includes(t)
  }).slice(0, 50)

  const elegirCliente = (c: any) => {
    setClienteSel(c)
    setBusquedaCliente('')
    setCab(prev => ({
      ...prev,
      cliente: `${c.nombres || ''} ${c.apellidos || ''}`.trim(),
      ruc_dni: c.ruc || c.dni || '',
      direccion: c.direccion || '',
      nombre_optica: c.nombre_optica || '',
      encargado: c.encargado || '',
      ciudad: c.ciudad || '',
    }))
  }

  // ---------- Productos ----------
  const agregarProducto = (p: any) => {
    setLineas(prev => {
      const ultima = prev[prev.length - 1]
      // Escaneos seguidos del mismo producto suman cantidad; si no, se agrega una línea nueva (productos repetibles)
      if (ultima && ultima.producto_id === p.id) {
        return prev.map((l, i) => i === prev.length - 1 ? { ...l, cantidad: l.cantidad + 1 } : l)
      }
      return [...prev, {
        key: nuevaKey(), producto_id: p.id, codigo: p.codigo || '', nombre: p.nombre,
        cantidad: 1, precio: Number(p.precio) || 0, costo: Number(p.costo) || 0,
        stock: p.stock === null || p.stock === undefined ? null : Number(p.stock),
      }]
    })
  }

  const agregarPorCodigo = (codigo: string) => {
    const p = buscarPorCodigo(productos, codigo)
    if (!p) return false
    agregarProducto(p)
    return true
  }

  const productosBuscados = busquedaProd.trim()
    ? productos.filter(p => (p.nombre || '').toLowerCase().includes(busquedaProd.toLowerCase()) || (p.codigo || '').toLowerCase().includes(busquedaProd.toLowerCase())).slice(0, 8)
    : []

  const editarLinea = (key: string, campo: 'cantidad'|'precio', valor: number) =>
    setLineas(prev => prev.map(l => l.key === key ? { ...l, [campo]: valor } : l))
  const duplicarLinea = (key: string) =>
    setLineas(prev => prev.flatMap(l => l.key === key ? [l, { ...l, key: nuevaKey() }] : [l]))
  const quitarLinea = (key: string) => setLineas(prev => prev.filter(l => l.key !== key))

  // ---------- Totales ----------
  const subtotal = redondear(lineas.reduce((s, l) => s + (l.cantidad || 0) * (l.precio || 0), 0))
  const total = redondear(descuento.tipo === 'total'
    ? descuento.valor
    : subtotal * (1 - (descuento.valor || 0) / 100))
  const descuentoPct = descuento.tipo === 'pct'
    ? (descuento.valor || 0)
    : (subtotal > 0 ? redondear((1 - total / subtotal) * 100) : 0)
  const gravada = redondear(total / 1.18)
  const igv = redondear(total - gravada)
  const cantidadTotal = lineas.reduce((s, l) => s + (l.cantidad || 0), 0)
  const costoTotal = redondear(lineas.reduce((s, l) => s + (l.cantidad || 0) * (l.costo || 0), 0))
  const margen = redondear(total - costoTotal - (Number(cab.envio) || 0))

  // Plan de cuotas: se reparte solo, salvo que el usuario (o la IA) lo haya editado
  useEffect(() => {
    if (cab.tipo_pago !== 'credito') return
    if (planEditado) return
    setPlan(planCuotas(total, plan.length || cab.num_cuotas || 2, cab.fecha_venta))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cab.tipo_pago, total, cab.fecha_venta, planEditado])
  const fechasCuotas = cab.tipo_pago === 'credito' ? plan.map(p => p.fecha) : []

  // ---------- Guardar ----------
  const siguienteNumeroGuia = async () => {
    const { count } = await supabase.from('ventas_especializadas').select('id', { count: 'exact', head: true })
      .eq('empresa_id', empresaId).eq('origen', 'guia')
    return 'GE-' + String((count || 0) + 1).padStart(6, '0')
  }

  const cambiarModoCliente = (modo: 'registrado'|'manual') => {
    setModoCliente(modo)
    setClienteSel(null)
    setBusquedaCliente('')
    setCab(prev => ({ ...prev, cliente: '', ruc_dni: '', direccion: '', nombre_optica: '', encargado: '', ciudad: '' }))
  }

  const validar = () => {
    if (!empresaId) return 'No se encontró la empresa'
    if (modoCliente === 'registrado' && !clienteSel) return 'Elige un cliente de la lista, o usa "Escribir datos" para llenarlo a mano'
    if (!cab.cliente.trim()) return 'Elige o escribe el cliente'
    if (!cab.vendedor) return 'Elige el vendedor'
    if (sedes.length > 0 && !cab.sede_id) return 'Elige la sucursal que hizo la venta'
    if (cab.tipo_pago === 'credito') {
      if (plan.length === 0) return 'Indica las cuotas'
      if (plan.some(p => !p.fecha)) return 'Todas las cuotas deben tener fecha'
      const suma = plan.reduce((t, p) => t + (Number(p.monto) || 0), 0)
      if (Math.abs(suma - total) > 0.05) return `La suma de las cuotas (S/ ${suma.toFixed(2)}) no coincide con el total (S/ ${total.toFixed(2)})`
    }
    if (!cab.fecha_venta) return 'Elige la fecha'
    if (lineas.length === 0) return 'Agrega al menos un producto'
    if (lineas.some(l => !(l.cantidad > 0))) return 'Todas las cantidades deben ser mayores a 0'
    if (lineas.some(l => l.precio < 0)) return 'Hay precios negativos'
    if (total < 0) return 'El total no puede ser negativo'
    return ''
  }

  const guardar = async () => {
    const err = validar()
    if (err) { alert(err); return }

    // Stock: avisar y permitir (sumando líneas repetidas del mismo producto)
    const porProducto: Record<string, { nombre: string, cant: number, stock: number }> = {}
    for (const l of lineas) {
      if (!l.producto_id || l.stock === null) continue
      porProducto[l.producto_id] = porProducto[l.producto_id] || { nombre: l.nombre, cant: 0, stock: l.stock }
      porProducto[l.producto_id].cant += l.cantidad
    }
    const faltantes = Object.values(porProducto).filter(x => x.cant > x.stock)
    if (faltantes.length > 0) {
      const lista = faltantes.map(x => `• ${x.nombre}: vendes ${x.cant}, hay ${x.stock}`).join('\n')
      if (!confirm('Stock insuficiente:\n' + lista + '\n\n¿Vender de todas formas? El stock quedará en negativo.')) return
    }

    setGuardando(true)

    // Modo manual + "guardar en Clientes": se crea el cliente para que la venta quede en su historial
    let pacienteId: string|null = clienteSel ? clienteSel.id : null
    if (modoCliente === 'manual' && guardarComoCliente) {
      const doc = cab.ruc_dni.replace(/\s/g, '')
      const { data: nuevoCli, error: errCli } = await supabase.from('pacientes').insert([{
        empresa_id: empresaId,
        nombres: cab.cliente.trim(), apellidos: '',
        ruc: doc.length === 11 ? doc : null,
        dni: doc.length === 11 ? null : (doc || null),
        nombre_optica: cab.nombre_optica || null, encargado: cab.encargado || null,
        direccion: cab.direccion || null, ciudad: cab.ciudad || null, status: 'verde',
      }]).select().single()
      if (errCli) {
        setGuardando(false)
        alert('No se pudo guardar el cliente nuevo: ' + errCli.message + '\n\nPuedes desmarcar "Guardar también en Clientes" para registrar solo la venta.')
        return
      }
      pacienteId = nuevoCli.id
      setClientes(prev => [...prev, nuevoCli])
    }

    const guia = cab.guia_factura.trim() || await siguienteNumeroGuia()
    const fecha = cab.fecha_venta
    const venta: any = {
      empresa_id: empresaId,
      sede_id: cab.sede_id || sedeId,
      paciente_id: pacienteId,
      mes: meses[new Date(fecha + 'T12:00:00').getMonth()],
      cliente: cab.cliente.trim(),
      ruc_dni: cab.ruc_dni, ciudad: cab.ciudad, direccion: cab.direccion,
      nombre_optica: cab.nombre_optica, encargado: cab.encargado,
      vendedor: cab.vendedor,
      monto: total,
      cantidad: cantidadTotal,
      precio_unitario: cantidadTotal > 0 ? redondear(total / cantidadTotal) : 0,
      precio_costo: cantidadTotal > 0 ? redondear(costoTotal / cantidadTotal) : 0,
      envio: Number(cab.envio) || 0,
      margen,
      subtotal,
      descuento_pct: descuentoPct,
      facturado_por: cab.facturado_por,
      fecha_venta: fecha,
      guia_factura: guia,
      comentarios: cab.comentarios,
      tipo_pago: cab.tipo_pago,
      num_cuotas: cab.tipo_pago === 'credito' ? fechasCuotas.length : 0,
      fechas_pago: fechasCuotas.join(', '),
      status: cab.status,
      origen: 'guia',
    }
    const items = lineas.map(l => ({
      producto_id: l.producto_id, codigo: l.codigo, nombre_producto: l.nombre,
      cantidad: l.cantidad, precio_unitario: l.precio, costo_unitario: l.costo,
      subtotal: redondear(l.cantidad * l.precio),
    }))

    // 1) Cabecera + productos + descuento de stock en una sola transacción
    const { data: ventaId, error } = await supabase.rpc('registrar_venta_especializada', { p_venta: venta, p_items: items })
    if (error) {
      setGuardando(false)
      alert('No se guardó la venta: ' + error.message + (error.code === 'PGRST202' ? '\n\nFalta ejecutar el SQL 06 en Supabase.' : ''))
      return
    }

    // 2) Verificar leyendo de vuelta desde la base
    const { data: leida, error: errLeer } = await supabase.from('ventas_especializadas').select('*').eq('id', ventaId).single()
    if (errLeer || !leida) {
      setGuardando(false)
      alert('La venta no se pudo verificar en la base: ' + (errLeer?.message || 'no encontrada'))
      return
    }

    // 3) Finanzas: contado -> ingreso en caja; crédito -> cuotas por cobrar
    const avisos: string[] = []
    if (cab.tipo_pago === 'directo') {
      const { error: e } = await supabase.from('caja').insert([{
        empresa_id: empresaId, sede_id: venta.sede_id, paciente_id: venta.paciente_id,
        tipo: 'ingreso', concepto: `Venta especializada ${guia} - ${venta.cliente}`,
        monto: total, metodo_pago: cab.metodo_pago, cliente_nombre: venta.cliente,
        fecha: new Date().toISOString(),
      }])
      if (e) avisos.push('Caja: ' + e.message)
    } else {
      const e = await crearCuotasDeVenta(leida, plan)
      if (e) avisos.push('Cuotas: ' + e.message)
    }

    // Actualizar stock en pantalla
    const vendidos: Record<string, number> = {}
    for (const l of lineas) if (l.producto_id) vendidos[l.producto_id] = (vendidos[l.producto_id] || 0) + l.cantidad
    setProductos(prev => prev.map(p => vendidos[p.id] ? { ...p, stock: Number(p.stock || 0) - vendidos[p.id] } : p))

    setGuardando(false)
    setVentaGuardada({ venta: leida, items })
    if (empresaId) cargarHistorial(empresaId)
    if (avisos.length) alert('La venta se guardó, pero hubo errores al registrar en Finanzas:\n' + avisos.join('\n'))
  }

  const nuevaVenta = () => {
    setVentaGuardada(null)
    setClienteSel(null)
    setModoCliente('registrado')
    setGuardarComoCliente(true)
    setBusquedaCliente('')
    setCab({ ...CABECERA_VACIA, fecha_venta: hoyISO(), facturado_por: empresa?.nombre || '' })
    setLineas([])
    setDescuento({ tipo: 'pct', valor: 0 })
    setPlan([]); setPlanEditado(false); setLecturaIA([])
    if (sedes.length === 1) setCab(c => ({ ...c, sede_id: sedes[0].id }))
  }

  // ---------- Lectura con IA (factura / guía de remisión) ----------
  const normal = (x: any) => String(x || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim()
  const aplicarIA = (d: any) => {
    const avisos: string[] = []
    // 1) Cliente: se busca entre los registrados por RUC/DNI o nombre
    const doc = String(d.cliente_ruc_dni || '').replace(/\D/g, '')
    const cli = clientes.find(c => doc && (c.ruc === doc || c.dni === doc))
      || clientes.find(c => d.cliente_razon_social && [`${c.nombres || ''} ${c.apellidos || ''}`, c.nombre_optica].some(n => normal(n) && normal(n) === normal(d.cliente_razon_social)))
    if (cli) {
      setModoCliente('registrado')
      elegirCliente(cli)
      avisos.push('Cliente reconocido: ' + `${cli.nombres || ''} ${cli.apellidos || ''}`.trim())
    } else if (d.cliente_razon_social || doc) {
      setModoCliente('manual'); setClienteSel(null)
      setCab(prev => ({ ...prev, cliente: d.cliente_razon_social || '', ruc_dni: doc || '', direccion: d.cliente_direccion || '', nombre_optica: d.nombre_optica || '', ciudad: d.ciudad || '', encargado: '' }))
      avisos.push('Cliente nuevo (no estaba registrado): revisa sus datos')
    }
    // 2) Cabecera
    const vend = d.vendedor ? vendedores.map(v => `${v.nombres || ''} ${v.apellidos || ''}`.trim()).find(n => normal(n).includes(normal(d.vendedor)) || normal(d.vendedor).includes(normal(n))) : ''
    const credito = /credit/i.test(String(d.forma_pago || '')) || (Array.isArray(d.cuotas) && d.cuotas.length > 0)
    setCab(prev => ({
      ...prev,
      guia_factura: d.numero_documento || prev.guia_factura,
      fecha_venta: /^\d{4}-\d{2}-\d{2}$/.test(d.fecha_emision || '') ? d.fecha_emision : prev.fecha_venta,
      vendedor: vend || prev.vendedor,
      tipo_pago: credito ? 'credito' : 'directo',
      envio: Number(d.costo_envio) || prev.envio,
      comentarios: [prev.comentarios, d.observaciones].filter(Boolean).join(' · '),
    }))
    // 3) Productos: se enlazan al inventario por código o nombre; si no existen quedan como línea libre
    const items: any[] = Array.isArray(d.items) ? d.items.filter((it: any) => it && (it.descripcion || it.codigo)) : []
    let sinInventario = 0
    let nuevas: Linea[] = items.map((it: any) => {
      const p = (it.codigo && buscarPorCodigo(productos, String(it.codigo))) || productos.find(x => normal(x.nombre) && normal(x.nombre) === normal(it.descripcion))
      if (!p) sinInventario++
      const cant = Number(it.cantidad) || 1
      const precio = Number(it.precio_unitario) || (Number(it.importe) ? Number(it.importe) / cant : 0) || (p ? Number(p.precio) || 0 : 0)
      return {
        key: nuevaKey(), producto_id: p?.id || null, codigo: p?.codigo || it.codigo || '', nombre: p?.nombre || it.descripcion || 'Producto',
        cantidad: cant, precio: redondear(precio), costo: p ? Number(p.costo) || 0 : 0,
        stock: p && p.stock !== null && p.stock !== undefined ? Number(p.stock) : null,
      }
    })
    const docTotal = Number(d.total) || 0
    const suma = nuevas.reduce((t, l) => t + l.cantidad * l.precio, 0)
    // Si la IA devolvió precios sin IGV (la suma da el total / 1.18), se les suma el IGV
    if (docTotal > 0 && suma > 0 && Math.abs(suma * 1.18 - docTotal) < Math.abs(suma - docTotal) && Math.abs(suma * 1.18 - docTotal) < 1) {
      nuevas = nuevas.map(l => ({ ...l, precio: redondear(l.precio * 1.18) }))
    }
    if (nuevas.length) setLineas(nuevas)
    const nuevoSub = nuevas.reduce((t, l) => t + l.cantidad * l.precio, 0)
    if (docTotal > 0 && Math.abs(nuevoSub - docTotal) > 0.05) setDescuento({ tipo: 'total', valor: redondear(docTotal) })
    else setDescuento({ tipo: 'pct', valor: 0 })
    // 4) Cuotas del documento
    if (credito && Array.isArray(d.cuotas) && d.cuotas.length > 0) {
      setPlan(d.cuotas.map((c: any) => ({ fecha: c.fecha || '', monto: Number(c.monto) || 0 })))
      setPlanEditado(true)
    } else {
      setPlanEditado(false)
    }
    if (nuevas.length) avisos.push(`${nuevas.length} producto(s) leídos` + (sinInventario ? ` · ${sinInventario} no están en Inventario (no descontarán stock)` : ''))
    if (d.tipo_documento || d.numero_documento) avisos.push(`${d.tipo_documento || 'Documento'} ${d.numero_documento || ''}`.trim())
    setLecturaIA(avisos)
  }

  const pdfHistorial = (v: any) => {
    const items = (v.ventas_especializadas_detalle || [])
      .sort((a: any, b: any) => String(a.created_at).localeCompare(String(b.created_at)))
    descargarGuiaPDF(v, items, empresa)
  }

  // ---------- UI ----------
  return (
    <div className="flex h-screen bg-gray-950 text-white">
      <Sidebar menuAbierto={menuAbierto} setMenuAbierto={setMenuAbierto} />
      <div className="flex-1 overflow-auto">
        <div className="border-b border-gray-800 px-4 md:px-8 py-4 flex justify-between items-center">
          <div className="flex items-center gap-3">
            <button onClick={() => setMenuAbierto(!menuAbierto)} className="md:hidden text-gray-400 hover:text-white text-xl">☰</button>
            <div>
              <h2 className="text-base md:text-lg font-semibold">Venta especializada</h2>
              <p className="text-xs md:text-sm text-gray-400">Mayoristas · guía con productos</p>
            </div>
          </div>
          <div className="flex gap-2">
            {(['nueva', 'historial'] as const).map(t => (
              <button key={t} onClick={() => setTab(t)} className={'px-3 py-2 rounded-lg text-xs md:text-sm ' + (tab === t ? 'bg-blue-600 text-white' : 'bg-gray-800 text-gray-400 hover:bg-gray-700')}>
                {t === 'nueva' ? 'Nueva guía' : 'Historial'}
              </button>
            ))}
          </div>
        </div>

        {cargando ? (
          <div className="text-center text-gray-400 py-12">Cargando...</div>
        ) : tab === 'historial' ? (
          <div className="p-4 md:p-8">
            {historial.length === 0 ? (
              <p className="text-center text-gray-400 py-12 text-sm">Aún no hay guías registradas desde esta sección.</p>
            ) : (
              <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-gray-800 text-xs text-gray-400 uppercase">
                      <th className="text-left px-4 py-3">Guía</th><th className="text-left px-4 py-3">Fecha</th>
                      <th className="text-left px-4 py-3">Cliente</th><th className="text-left px-4 py-3">N° compra</th><th className="text-left px-4 py-3">Sucursal</th><th className="text-left px-4 py-3">Vendedor</th>
                      <th className="text-right px-4 py-3">Productos</th><th className="text-right px-4 py-3">Total</th>
                      <th className="px-4 py-3"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {historial.map(v => (
                      <tr key={v.id} className="border-b border-gray-800 hover:bg-gray-800">
                        <td className="px-4 py-3 font-medium">{v.guia_factura || '-'}</td>
                        <td className="px-4 py-3 text-gray-300">{v.fecha_venta || '-'}</td>
                        <td className="px-4 py-3">{v.cliente}<span className="block text-xs text-gray-500">{v.nombre_optica || ''}</span></td>
                        <td className="px-4 py-3"><span className="text-xs bg-blue-900/60 text-blue-200 px-2 py-0.5 rounded-full">{numCompra[v.id] || '-'}</span></td>
                        <td className="px-4 py-3 text-gray-300">{nombreSede(sedes, v.sede_id)}</td>
                        <td className="px-4 py-3 text-gray-300">{v.vendedor || '-'}</td>
                        <td className="px-4 py-3 text-right text-gray-300">{v.cantidad || 0}</td>
                        <td className="px-4 py-3 text-right font-medium text-green-400">{soles(v.monto)}</td>
                        <td className="px-4 py-3 text-right"><button onClick={() => pdfHistorial(v)} className="text-blue-400 hover:text-blue-300 text-xs">⬇ PDF</button></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : ventaGuardada ? (
          <div className="p-4 md:p-8 max-w-xl">
            <div className="bg-gray-900 border border-green-700 rounded-xl p-6">
              <p className="text-green-400 font-semibold mb-1">✓ Venta guardada y verificada</p>
              <p className="text-sm text-gray-300 mb-4">
                Guía <b>{ventaGuardada.venta.guia_factura}</b> · {ventaGuardada.venta.cliente} · {soles(ventaGuardada.venta.monto)}
              </p>
              <p className="text-xs text-gray-400 mb-4">Se descontó el stock, aparece en Control de ventas, Contabilidad Reportes y en el historial del cliente{ventaGuardada.venta.tipo_pago === 'credito' ? ', y se crearon las cuotas en Cobranzas' : ', y se registró el ingreso en Caja'}.</p>
              <div className="flex gap-3">
                <button onClick={() => descargarGuiaPDF(ventaGuardada.venta, ventaGuardada.items, empresa)} className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm">⬇ Descargar PDF</button>
                <button onClick={nuevaVenta} className="bg-gray-700 hover:bg-gray-600 text-white px-4 py-2 rounded-lg text-sm">+ Nueva venta</button>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-4 md:p-8 space-y-4">
            <LectorDocumentoIA tipo="venta" onDatos={aplicarIA} titulo="Rellenar con IA desde una factura o guía de remisión" />
            {lecturaIA.length > 0 && (
              <div className="bg-indigo-950/60 border border-indigo-800 rounded-xl px-4 py-3 text-xs text-indigo-200 space-y-0.5">
                <p className="font-semibold">La IA llenó la venta. Verifica cada dato, edita lo necesario y luego guarda:</p>
                {lecturaIA.map((a, i) => <p key={i}>• {a}</p>)}
              </div>
            )}
            {/* Cliente, vendedor, fecha */}
            <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 md:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h3 className="text-sm font-semibold">Cliente</h3>
                <div className="flex bg-gray-800 rounded-lg p-1">
                  <button onClick={() => cambiarModoCliente('registrado')} className={'px-3 py-1.5 rounded-md text-xs ' + (modoCliente === 'registrado' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-white')}>👤 Cliente registrado</button>
                  <button onClick={() => cambiarModoCliente('manual')} className={'px-3 py-1.5 rounded-md text-xs ' + (modoCliente === 'manual' ? 'bg-blue-600 text-white' : 'text-gray-400 hover:text-white')}>✍️ Escribir datos</button>
                </div>
              </div>

              {modoCliente === 'registrado' && !clienteSel && (
                <div className="mb-4">
                  <input type="text" autoFocus placeholder="Buscar por nombre, óptica, RUC, DNI o ciudad..." value={busquedaCliente}
                    onChange={(e) => setBusquedaCliente(e.target.value)} className={inputClass} />
                  <div className="mt-2 border border-gray-800 rounded-lg max-h-72 overflow-auto divide-y divide-gray-800">
                    {clientes.length === 0 ? (
                      <div className="p-4 text-center text-sm text-gray-400">
                        Aún no tienes clientes registrados.
                        <button onClick={() => cambiarModoCliente('manual')} className="block mx-auto mt-2 text-blue-400 hover:text-blue-300 text-xs">✍️ Escribir los datos del cliente</button>
                      </div>
                    ) : clientesFiltrados.length === 0 ? (
                      <div className="p-4 text-center text-sm text-gray-400">
                        Ningún cliente coincide con “{busquedaCliente}”.
                        <button onClick={() => { const t = busquedaCliente; cambiarModoCliente('manual'); setCab(prev => ({ ...prev, cliente: t })) }} className="block mx-auto mt-2 text-blue-400 hover:text-blue-300 text-xs">✍️ Escribir los datos a mano</button>
                      </div>
                    ) : clientesFiltrados.map(c => (
                      <button key={c.id} onClick={() => elegirCliente(c)} className="w-full text-left px-3 py-2 hover:bg-gray-800 text-sm flex justify-between gap-3">
                        <span className="min-w-0">
                          <span className="block truncate">{c.nombres} {c.apellidos} {c.nombre_optica ? <span className="text-gray-400">· {c.nombre_optica}</span> : null}</span>
                          <span className="block text-xs text-gray-500">{c.ruc || c.dni || 'Sin RUC/DNI'} · {c.ciudad || '-'}</span>
                        </span>
                        <span className="text-xs text-blue-400 flex-shrink-0 self-center">Elegir</span>
                      </button>
                    ))}
                  </div>
                  {clientes.length > 0 && <p className="text-[11px] text-gray-500 mt-1">{clientes.length} clientes registrados{clientesFiltrados.length === 50 ? ' · mostrando 50, escribe para filtrar' : ''}</p>}
                </div>
              )}

              {modoCliente === 'registrado' && clienteSel && (
                <div className="mb-4 bg-blue-900/40 border border-blue-800 rounded-lg px-3 py-2 flex justify-between items-center gap-3">
                  <p className="text-xs text-blue-200">✓ Cliente registrado: <b>{clienteSel.nombres} {clienteSel.apellidos}</b>{clienteSel.nombre_optica ? ' · ' + clienteSel.nombre_optica : ''} — la venta quedará en su historial. Puedes corregir los datos de abajo solo para esta guía.</p>
                  <button onClick={() => cambiarModoCliente('registrado')} className="text-blue-300 hover:text-white text-xs whitespace-nowrap">Cambiar cliente</button>
                </div>
              )}

              {modoCliente === 'manual' && (
                <label className="mb-4 flex items-center gap-2 text-xs text-gray-300 bg-gray-800 rounded-lg px-3 py-2">
                  <input type="checkbox" checked={guardarComoCliente} onChange={(e) => setGuardarComoCliente(e.target.checked)} className="w-4 h-4" />
                  Guardar también en Clientes (así la venta aparece en su historial y la próxima vez lo eliges de la lista)
                </label>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {(modoCliente === 'manual' || clienteSel) && ([
                  ['cliente', 'Nombre / Razón social *'], ['ruc_dni', 'RUC / DNI'], ['nombre_optica', 'Nombre de óptica'],
                  ['encargado', 'Persona a cargo'], ['direccion', 'Dirección'], ['ciudad', 'Ciudad'],
                ] as const).map(([k, label]) => (
                  <div key={k}>
                    <label className="text-xs text-gray-400 mb-1 block">{label}</label>
                    <input type="text" value={(cab as any)[k]} onChange={(e) => setCab({ ...cab, [k]: e.target.value })} className={inputClass} />
                  </div>
                ))}
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">Vendedor *</label>
                  <select value={cab.vendedor} onChange={(e) => setCab({ ...cab, vendedor: e.target.value })} className={inputClass}>
                    <option value="">Seleccionar...</option>
                    {vendedores.map((v, i) => {
                      const nombre = `${v.nombres || ''} ${v.apellidos || ''}`.trim()
                      return <option key={i} value={nombre}>{nombre}</option>
                    })}
                  </select>
                  {vendedores.length === 0 && <p className="text-[11px] text-orange-400 mt-1">Registra a tu equipo en Configuración → Equipo.</p>}
                </div>
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">Fecha *</label>
                  <input type="date" value={cab.fecha_venta} onChange={(e) => setCab({ ...cab, fecha_venta: e.target.value })} className={inputClass} />
                </div>
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">Sucursal *</label>
                  <select value={cab.sede_id} onChange={(e) => setCab({ ...cab, sede_id: e.target.value })} className={inputClass}>
                    <option value="">Seleccionar...</option>
                    {sedes.map(s => <option key={s.id} value={s.id}>{s.nombre}</option>)}
                  </select>
                  {sedes.length === 0 && <p className="text-[11px] text-orange-400 mt-1">Registra tus sucursales en Configuración → Sedes.</p>}
                </div>
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">N° guía / factura</label>
                  <input type="text" placeholder="Vacío = automático (GE-000001)" value={cab.guia_factura} onChange={(e) => setCab({ ...cab, guia_factura: e.target.value })} className={inputClass} />
                </div>
              </div>
            </div>

            {/* Productos */}
            <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 md:p-6">
              <h3 className="text-sm font-semibold mb-3">Productos</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4">
                <EscanerCodigo onCodigo={agregarPorCodigo} />
                <div className="relative">
                  <input type="text" placeholder="O busca por nombre..." value={busquedaProd} onChange={(e) => setBusquedaProd(e.target.value)} className="w-full bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500" />
                  {productosBuscados.length > 0 && (
                    <div className="absolute top-full left-0 right-0 bg-gray-800 border border-gray-700 rounded-lg mt-1 z-20 max-h-64 overflow-auto">
                      {productosBuscados.map(p => (
                        <button key={p.id} onClick={() => { agregarProducto(p); setBusquedaProd('') }} className="w-full text-left px-3 py-2 hover:bg-gray-700 text-sm flex justify-between">
                          <span>{p.nombre} <span className="text-xs text-gray-400">{p.codigo}</span></span>
                          <span className="text-xs text-gray-400">{soles(p.precio)} · stock {p.stock ?? 0}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              {lineas.length === 0 ? (
                <p className="text-center text-gray-500 text-sm py-8">Escanea o busca productos para agregarlos a la guía.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-gray-800 text-xs text-gray-400 uppercase">
                        <th className="text-left px-2 py-2">#</th><th className="text-left px-2 py-2">Código</th>
                        <th className="text-left px-2 py-2">Producto</th><th className="text-right px-2 py-2">Cant.</th>
                        <th className="text-right px-2 py-2">P. unit. S/</th><th className="text-right px-2 py-2">Importe</th><th></th>
                      </tr>
                    </thead>
                    <tbody>
                      {lineas.map((l, i) => (
                        <tr key={l.key} className="border-b border-gray-800">
                          <td className="px-2 py-2 text-gray-500">{i + 1}</td>
                          <td className="px-2 py-2 text-gray-400 text-xs">{l.codigo}</td>
                          <td className="px-2 py-2">
                            {l.nombre}
                            {l.stock !== null && <span className={'block text-[11px] ' + (l.stock <= 0 ? 'text-red-400' : 'text-gray-500')}>stock {l.stock}</span>}
                          </td>
                          <td className="px-2 py-2 text-right">
                            <input type="number" min={1} value={l.cantidad} onChange={(e) => editarLinea(l.key, 'cantidad', Number(e.target.value))} className="w-20 bg-gray-800 border border-gray-700 rounded px-2 py-1 text-right" />
                          </td>
                          <td className="px-2 py-2 text-right">
                            <input type="number" min={0} step="0.01" value={l.precio} onChange={(e) => editarLinea(l.key, 'precio', Number(e.target.value))} className="w-24 bg-gray-800 border border-gray-700 rounded px-2 py-1 text-right" />
                          </td>
                          <td className="px-2 py-2 text-right font-medium">{soles(l.cantidad * l.precio)}</td>
                          <td className="px-2 py-2 text-right whitespace-nowrap">
                            <button onClick={() => duplicarLinea(l.key)} title="Repetir línea" className="text-gray-400 hover:text-white text-xs mr-2">⧉</button>
                            <button onClick={() => quitarLinea(l.key)} title="Quitar" className="text-red-400 hover:text-red-300 text-xs">✕</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Pago y totales */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 md:p-6 space-y-3">
                <h3 className="text-sm font-semibold">Pago</h3>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-gray-400 mb-1 block">Forma de pago</label>
                    <select value={cab.tipo_pago} onChange={(e) => setCab({ ...cab, tipo_pago: e.target.value })} className={inputClass}>
                      <option value="directo">Contado</option>
                      <option value="credito">Crédito (cuotas)</option>
                    </select>
                  </div>
                  {cab.tipo_pago === 'directo' ? (
                    <div>
                      <label className="text-xs text-gray-400 mb-1 block">Método</label>
                      <select value={cab.metodo_pago} onChange={(e) => setCab({ ...cab, metodo_pago: e.target.value })} className={inputClass}>
                        <option value="transferencia">Transferencia</option>
                        <option value="efectivo">Efectivo</option>
                        <option value="yape">Yape</option>
                        <option value="plin">Plin</option>
                        <option value="tarjeta">Tarjeta</option>
                      </select>
                    </div>
                  ) : <div />}
                </div>
                {cab.tipo_pago === 'credito' && (
                  <div className="bg-gray-950/50 border border-gray-800 rounded-lg p-3">
                    <p className="text-xs text-gray-300 mb-2">Cuotas por cobrar <span className="text-gray-500">(aparecerán en Cobranzas, Finanzas, Contabilidad y en la ficha del cliente)</span></p>
                    <PlanCuotasEditor total={total} plan={plan} fechaBase={cab.fecha_venta} onChange={(p) => { setPlan(p); setPlanEditado(true) }} />
                  </div>
                )}
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-gray-400 mb-1 block">Facturado por</label>
                    <input type="text" value={cab.facturado_por} onChange={(e) => setCab({ ...cab, facturado_por: e.target.value })} className={inputClass} />
                  </div>
                  <div>
                    <label className="text-xs text-gray-400 mb-1 block">Costo de envío S/</label>
                    <input type="number" min={0} value={cab.envio} onChange={(e) => setCab({ ...cab, envio: Number(e.target.value) })} className={inputClass} />
                  </div>
                </div>
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">Comentarios</label>
                  <textarea value={cab.comentarios} onChange={(e) => setCab({ ...cab, comentarios: e.target.value })} className={inputClass + ' h-16'} />
                </div>
              </div>

              <div className="bg-gray-900 border border-gray-800 rounded-xl p-4 md:p-6">
                <h3 className="text-sm font-semibold mb-3">Totales</h3>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between"><span className="text-gray-400">Subtotal ({cantidadTotal} uds)</span><span>{soles(subtotal)}</span></div>
                  <div className="flex justify-between items-center gap-2">
                    <span className="text-gray-400">Descuento %</span>
                    <input type="number" min={0} max={100} step="0.01"
                      value={descuento.tipo === 'pct' ? descuento.valor : descuentoPct}
                      onChange={(e) => setDescuento({ tipo: 'pct', valor: Number(e.target.value) })}
                      className="w-24 bg-gray-800 border border-gray-700 rounded px-2 py-1 text-right" />
                  </div>
                  {subtotal - total > 0.004 && (
                    <div className="flex justify-between text-orange-300"><span>Descuento</span><span>- {soles(subtotal - total)}</span></div>
                  )}
                  <div className="flex justify-between text-gray-400"><span>Op. gravada</span><span>{soles(gravada)}</span></div>
                  <div className="flex justify-between text-gray-400"><span>IGV 18% (incluido)</span><span>{soles(igv)}</span></div>
                  <div className="flex justify-between items-center border-t border-gray-800 pt-3">
                    <span className="font-bold text-base">TOTAL S/</span>
                    <input type="number" min={0} step="0.01"
                      value={descuento.tipo === 'total' ? descuento.valor : total}
                      onChange={(e) => setDescuento({ tipo: 'total', valor: Number(e.target.value) })}
                      className="w-32 bg-gray-800 border border-gray-700 rounded px-2 py-1 text-right text-lg font-bold text-green-400" />
                  </div>
                  <p className="text-[11px] text-gray-500 text-right">Puedes escribir el total final y el descuento % se calcula solo.</p>
                  <div className="flex justify-between text-xs text-gray-500 pt-2"><span>Costo productos / margen</span><span>{soles(costoTotal)} / <span className={margen < 0 ? 'text-red-400' : 'text-emerald-400'}>{soles(margen)}</span></span></div>
                </div>
                <button onClick={guardar} disabled={guardando} className={'w-full mt-5 text-white py-3 rounded-lg font-bold ' + (guardando ? 'bg-gray-600' : 'bg-purple-600 hover:bg-purple-700')}>
                  {guardando ? 'Guardando...' : 'Guardar venta ' + soles(total)}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
