// Reglas de negocio compartidas por Venta especializada, Control de ventas, Cobranzas,
// Finanzas, Contabilidad, Reportes, Clientes y Envíos, para que todos muestren lo mismo.
import { useEffect, useState } from 'react'
import { supabase, getEmpresaId } from './supabase'

export const MESES = ['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre']

export const hoyISO = () => {
  const d = new Date()
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().split('T')[0]
}

export const r2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100
export const soles = (n: any) => 'S/ ' + (Number(n) || 0).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

export const fechaCorta = (iso?: string | null) => {
  if (!iso) return '-'
  const [y, m, d] = String(iso).slice(0, 10).split('-')
  return d && m && y ? `${d}/${m}/${y}` : String(iso)
}

// ---------------- Sucursales (tabla "sedes") ----------------
export type Sede = { id: string, nombre: string, ciudad?: string }

export function useSedes() {
  const [sedes, setSedes] = useState<Sede[]>([])
  useEffect(() => {
    (async () => {
      const eid = await getEmpresaId()
      if (!eid) return
      const { data } = await supabase.from('sedes').select('id, nombre, ciudad').eq('empresa_id', eid).order('nombre')
      setSedes(data || [])
    })()
  }, [])
  return sedes
}

export const nombreSede = (sedes: Sede[], id?: string | null, textoLibre?: string | null) =>
  (id && sedes.find(s => s.id === id)?.nombre) || textoLibre || '-'

// N° de compra del cliente en el año ("02.2026"): ver lib/numeroCompra.ts
export { mapaNumeroCompra } from './numeroCompra'

// ---------------- Cuotas ----------------
export type CuotaPlan = { fecha: string, monto: number }

// Reparte el total en n cuotas mensuales (la última absorbe los céntimos)
export function planCuotas(total: number, n: number, fechaBase: string): CuotaPlan[] {
  const cant = Math.max(1, Math.min(60, Math.floor(n) || 1))
  const base = Math.floor((total / cant) * 100) / 100
  const inicio = new Date((fechaBase || hoyISO()) + 'T12:00:00')
  return Array.from({ length: cant }, (_, i) => {
    const d = new Date(inicio); d.setMonth(d.getMonth() + i + 1)
    return { fecha: d.toISOString().split('T')[0], monto: i === cant - 1 ? r2(total - base * (cant - 1)) : base }
  })
}

// Estado de una cuota por cobrar: verde = pagada, naranja = pendiente, rojo = vencida
export function estadoSugerido(c: any): 'verde' | 'naranja' | 'rojo' {
  const pagado = Number(c.monto_pagado) || 0
  if (pagado >= (Number(c.monto) || 0) - 0.009 && (Number(c.monto) || 0) > 0) return 'verde'
  if (c.fecha_vencimiento && c.fecha_vencimiento < hoyISO()) return 'rojo'
  return 'naranja'
}

export const ESTADO_CUOTA: Record<string, { label: string, clase: string, punto: string }> = {
  verde:   { label: 'Pagada',    clase: 'bg-green-600 text-white',  punto: 'bg-green-400' },
  naranja: { label: 'Pendiente', clase: 'bg-orange-500 text-white', punto: 'bg-orange-400' },
  rojo:    { label: 'Atrasada',  clase: 'bg-red-600 text-white',    punto: 'bg-red-400' },
}

// Inserta las cuotas por cobrar de una venta (una fila por cuota, ligada a la venta)
export async function crearCuotasDeVenta(venta: any, plan: CuotaPlan[]) {
  if (!plan.length) return null
  const { error } = await supabase.from('cuotas_pago').insert(plan.map((p, i) => ({
    empresa_id: venta.empresa_id,
    venta_especializada_id: venta.id,
    paciente_id: venta.paciente_id || null,
    cliente_nombre: venta.cliente,
    ciudad: venta.ciudad || null,
    sede_id: venta.sede_id || null,
    guia_factura: venta.guia_factura || null,
    numero_cuota: i + 1,
    total_cuotas: plan.length,
    monto: p.monto,
    fecha_vencimiento: p.fecha || null,
    monto_pagado: 0,
    color_estado: 'naranja',
    estado: 'pendiente',
  })))
  return error
}

export const METODOS_PAGO = [
  { value: 'efectivo', label: 'Efectivo' },
  { value: 'transferencia', label: 'Transferencia' },
  { value: 'yape', label: 'Yape' },
  { value: 'plin', label: 'Plin' },
  { value: 'tarjeta', label: 'Tarjeta' },
  { value: 'deposito', label: 'Depósito' },
  { value: 'debito_automatico', label: 'Débito automático' },
  { value: 'cheque', label: 'Cheque' },
]
