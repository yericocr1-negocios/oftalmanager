import { createClient } from '@supabase/supabase-js'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storageKey: 'sb-session',
  }
})

let cache = { empresaId: null, sedeId: null, rol: null, modulos: null }

export async function getEmpresaId() {
  if (cache.empresaId) return cache.empresaId
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data } = await supabase
    .from('usuarios_empresas')
    .select('empresa_id')
    .eq('user_id', user.id)
    .eq('activo', true)
    .single()
  if (data?.empresa_id) cache.empresaId = data.empresa_id
  return data?.empresa_id || null
}

export async function getSedeId() {
  if (cache.sedeId) return cache.sedeId
  const eid = await getEmpresaId()
  if (!eid) return null
  const { data } = await supabase
    .from('sedes')
    .select('id')
    .eq('empresa_id', eid)
    .limit(1)
    .single()
  if (data?.id) cache.sedeId = data.id
  return data?.id || null
}

export async function getRol() {
  if (cache.rol) return cache.rol
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data } = await supabase
    .from('usuarios_empresas')
    .select('rol')
    .eq('user_id', user.id)
    .eq('activo', true)
    .single()
  if (data?.rol) cache.rol = data.rol
  return data?.rol || 'vendedor'
}

export async function isPlatformAdmin() {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return false
  const { data } = await supabase
    .from('platform_admins')
    .select('id')
    .eq('user_id', user.id)
    .maybeSingle()
  return !!data
}

// Módulos por defecto de cada rol (deben coincidir con permisos_default() del SQL 18)
export const PERMISOS_DEFAULT = {
  admin: ['dashboard','pacientes','agenda','ventas','venta_especializada','control_ventas','cobranzas','inventario','finanzas','control_gastos','documentos','reportes','contabilidad','envios','asistente','tributario','configuracion'],
  doctor: ['dashboard','pacientes','agenda','cobranzas','control_gastos','documentos','asistente'],
  vendedor: ['dashboard','pacientes','ventas','venta_especializada','control_ventas','inventario','cobranzas','control_gastos','documentos','asistente'],
  recepcion: ['dashboard','pacientes','agenda','cobranzas','control_gastos','documentos','asistente'],
}

// Módulos que el usuario actual tiene en su empresa (el admin tiene todos)
export async function getModulos() {
  if (cache.modulos) return cache.modulos
  const rol = await getRol()
  const eid = await getEmpresaId()
  let modulos = PERMISOS_DEFAULT[rol] || []
  if (rol !== 'admin' && eid) {
    const { data } = await supabase.from('empresas').select('permisos').eq('id', eid).maybeSingle()
    if (Array.isArray(data?.permisos?.[rol])) modulos = data.permisos[rol]
  }
  cache.modulos = modulos
  return modulos
}

// ¿Tiene alguno de estos módulos?
export const tieneAlguno = (modulos, lista) => lista.some(m => (modulos || []).includes(m))

// Mismos grupos que las políticas del SQL 18
export const MODULOS_CAJA = ['ventas','venta_especializada','control_ventas','finanzas','reportes','contabilidad']
export const MODULOS_CUOTAS = ['ventas','venta_especializada','control_ventas','finanzas','cobranzas']

export function clearCache() {
  cache = { empresaId: null, sedeId: null, rol: null, modulos: null }
}