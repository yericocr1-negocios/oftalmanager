// Edge Function "colaboradores": el admin de una empresa crea cuentas para su equipo
// (doctor, vendedor, recepción, admin) y les cambia la contraseña.
// Usa la clave de servicio que Supabase inyecta en el entorno (nunca llega al navegador).
// Solo puede usarla: el admin activo de esa empresa o un administrador de plataforma.
import { createClient } from 'jsr:@supabase/supabase-js@2'

const ROLES = ['admin', 'doctor', 'vendedor', 'recepcion']
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const responder = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { ...cors, 'Content-Type': 'application/json' } })
const texto = (v: unknown, max = 120) => String(v ?? '').trim().slice(0, max)

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return responder({ error: 'Método no permitido' })

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  // 1. ¿Quién llama?
  const jwt = (req.headers.get('authorization') || '').replace(/^bearer\s+/i, '')
  const { data: quien } = await admin.auth.getUser(jwt)
  if (!quien?.user) return responder({ error: 'Sesión no válida. Vuelve a iniciar sesión.' })

  let body: any
  try { body = await req.json() } catch { return responder({ error: 'Datos inválidos' }) }
  const empresaId = texto(body.empresa_id, 40)
  if (!empresaId) return responder({ error: 'Falta la empresa' })

  // 2. ¿Es admin de esa empresa o administrador de plataforma?
  const [{ data: esAdmin }, { data: esDueno }] = await Promise.all([
    admin.from('usuarios_empresas').select('user_id').eq('user_id', quien.user.id)
      .eq('empresa_id', empresaId).eq('rol', 'admin').eq('activo', true).maybeSingle(),
    admin.from('platform_admins').select('id').eq('user_id', quien.user.id).maybeSingle(),
  ])
  if (!esAdmin && !esDueno) return responder({ error: 'Solo el administrador de la empresa puede hacer esto.' })

  const password = String(body.password ?? '')
  if (password.length < 6) return responder({ error: 'La contraseña debe tener al menos 6 caracteres.' })

  // 3a. Cambiar contraseña de un miembro de la empresa
  if (body.accion === 'password') {
    const userId = texto(body.user_id, 40)
    const { data: miembro } = await admin.from('usuarios_empresas').select('user_id')
      .eq('user_id', userId).eq('empresa_id', empresaId).maybeSingle()
    if (!miembro) return responder({ error: 'Ese usuario no pertenece a la empresa.' })
    const { error } = await admin.auth.admin.updateUserById(userId, { password })
    return responder(error ? { error: 'No se pudo cambiar la contraseña: ' + error.message } : { ok: true })
  }

  // 3b. Crear colaborador
  if (body.accion === 'crear') {
    const email = texto(body.email).toLowerCase()
    const rol = texto(body.rol, 20)
    const nombres = texto(body.nombres)
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return responder({ error: 'Correo inválido.' })
    if (!ROLES.includes(rol)) return responder({ error: 'Rol inválido.' })
    if (!nombres) return responder({ error: 'Los nombres son obligatorios.' })

    const sedeId = texto(body.sede_id, 40) || null
    if (sedeId) {
      const { data: sede } = await admin.from('sedes').select('id').eq('id', sedeId).eq('empresa_id', empresaId).maybeSingle()
      if (!sede) return responder({ error: 'La sede no pertenece a la empresa.' })
    }

    const { data: creado, error: errCrear } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
    if (errCrear || !creado?.user) {
      const yaExiste = /already|registered|exists/i.test(errCrear?.message || '')
      return responder({ error: yaExiste ? 'Ese correo ya tiene una cuenta en OFTALMANAGER. Usa otro correo.' : 'No se pudo crear la cuenta: ' + errCrear?.message })
    }

    const { error: errMiembro } = await admin.from('usuarios_empresas').insert({
      user_id: creado.user.id, empresa_id: empresaId, rol, email, activo: true, nombres,
      apellidos: texto(body.apellidos), telefono: texto(body.telefono, 30), dni: texto(body.dni, 20), sede_id: sedeId,
    })
    if (errMiembro) {
      await admin.auth.admin.deleteUser(creado.user.id) // no dejar cuentas sueltas
      return responder({ error: 'No se pudo agregar a la empresa: ' + errMiembro.message })
    }
    return responder({ ok: true, user_id: creado.user.id })
  }

  return responder({ error: 'Acción desconocida' })
})
