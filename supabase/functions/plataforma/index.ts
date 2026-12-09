// Edge Function "plataforma": alta de empresas (clientes de OFTALMANAGER).
//  - registrar      : cualquiera (página /registro). Crea empresa + sede + usuario admin INACTIVOS (pendiente).
//  - crear_cliente  : solo dueño de la plataforma. Crea todo ya activo.
//  - aprobar        : solo dueño. Activa la empresa y su usuario.
//  - rechazar       : solo dueño. Borra la solicitud pendiente (empresa, sede, usuario).
//  - eliminar       : solo dueño. Borra la empresa y TODA su información (exige escribir su nombre exacto).
// Usa la clave de servicio que Supabase inyecta en el entorno (nunca llega al navegador).
import { createClient } from 'jsr:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const responder = (body: unknown) =>
  new Response(JSON.stringify(body), { headers: { ...cors, 'Content-Type': 'application/json' } })
const texto = (v: unknown, max = 120) => String(v ?? '').trim().slice(0, max)
const emailValido = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return responder({ error: 'Método no permitido' })

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  let body: any
  try { body = await req.json() } catch { return responder({ error: 'Datos inválidos' }) }
  const accion = texto(body.accion, 30)

  // ¿Quien llama es el dueño de la plataforma?
  const esDueno = async () => {
    const jwt = (req.headers.get('authorization') || '').replace(/^bearer\s+/i, '')
    const { data } = await admin.auth.getUser(jwt)
    if (!data?.user) return false
    const { data: pa } = await admin.from('platform_admins').select('id').eq('user_id', data.user.id).maybeSingle()
    return !!pa
  }

  // Crea empresa + sede principal + usuario admin. Si algo falla, deshace lo creado.
  const crearEmpresa = async (activa: boolean) => {
    const empresa = texto(body.empresa)
    const email = texto(body.email).toLowerCase()
    const password = String(body.password ?? '')
    const contacto = texto(body.contacto)
    const telefono = texto(body.telefono, 30)
    const ciudad = texto(body.ciudad, 60)
    const ruc = texto(body.ruc, 11)

    if (!empresa) return { error: 'El nombre de la óptica o clínica es obligatorio.' }
    if (!emailValido(email)) return { error: 'Correo inválido.' }
    if (password.length < 8) return { error: 'La contraseña debe tener al menos 8 caracteres.' }
    if (!activa && (!contacto || !telefono)) return { error: 'Tu nombre y teléfono son obligatorios.' }
    if (ruc && !/^\d{11}$/.test(ruc)) return { error: 'El RUC debe tener 11 dígitos.' }

    const { data: creado, error: errUser } = await admin.auth.admin.createUser({ email, password, email_confirm: true })
    if (errUser || !creado?.user) {
      const yaExiste = /already|registered|exists/i.test(errUser?.message || '')
      return { error: yaExiste ? 'Ese correo ya tiene una cuenta en OFTALMANAGER.' : 'No se pudo crear la cuenta: ' + errUser?.message }
    }
    const userId = creado.user.id

    const { data: emp, error: errEmp } = await admin.from('empresas').insert({
      nombre: empresa, email, ruc: ruc || null, telefono, ciudad, activo: activa,
      estado_aprobacion: activa ? 'aprobada' : 'pendiente',
      solicitado_at: new Date().toISOString(), aprobado_at: activa ? new Date().toISOString() : null,
      contacto_nombre: contacto || null, contacto_telefono: telefono || null,
    }).select('id').single()
    if (errEmp || !emp) {
      await admin.auth.admin.deleteUser(userId)
      return { error: 'No se pudo crear la empresa: ' + errEmp?.message }
    }

    const deshacer = async () => {
      await admin.from('usuarios_empresas').delete().eq('empresa_id', emp.id)
      await admin.from('sedes').delete().eq('empresa_id', emp.id)
      await admin.from('empresas').delete().eq('id', emp.id)
      await admin.auth.admin.deleteUser(userId)
    }

    const { data: sede, error: errSede } = await admin.from('sedes')
      .insert({ empresa_id: emp.id, nombre: 'Sede Principal', ciudad: ciudad || 'Lima', activo: true })
      .select('id').single()
    if (errSede) { await deshacer(); return { error: 'No se pudo crear la sede: ' + errSede.message } }

    const partes = contacto.split(/\s+/)
    const { error: errMiembro } = await admin.from('usuarios_empresas').insert({
      user_id: userId, empresa_id: emp.id, rol: 'admin', activo: activa, email,
      nombres: partes[0] || null, apellidos: partes.slice(1).join(' ') || null,
      telefono: telefono || null, sede_id: sede?.id || null,
    })
    if (errMiembro) { await deshacer(); return { error: 'No se pudo crear el usuario: ' + errMiembro.message } }

    return { ok: true, empresa_id: emp.id }
  }

  // ---------- Registro público (queda pendiente) ----------
  if (accion === 'registrar') {
    // Anti-spam: máximo 10 solicitudes nuevas por hora en toda la plataforma
    const haceUnaHora = new Date(Date.now() - 3600_000).toISOString()
    const { count } = await admin.from('empresas').select('id', { count: 'exact', head: true })
      .eq('estado_aprobacion', 'pendiente').gte('solicitado_at', haceUnaHora)
    if ((count ?? 0) >= 10) return responder({ error: 'Hay muchas solicitudes en este momento. Intenta en una hora.' })
    return responder(await crearEmpresa(false))
  }

  // ---------- Acciones del dueño ----------
  if (!(await esDueno())) return responder({ error: 'Solo el dueño de la plataforma puede hacer esto.' })

  if (accion === 'crear_cliente') return responder(await crearEmpresa(true))

  const empresaId = texto(body.empresa_id, 40)
  const { data: emp } = await admin.from('empresas').select('id, nombre, estado_aprobacion').eq('id', empresaId).maybeSingle()
  if (!emp) return responder({ error: 'Empresa no encontrada.' })

  if (accion === 'aprobar') {
    const { error } = await admin.from('empresas')
      .update({ activo: true, estado_aprobacion: 'aprobada', aprobado_at: new Date().toISOString() }).eq('id', empresaId)
    if (error) return responder({ error: error.message })
    await admin.from('usuarios_empresas').update({ activo: true }).eq('empresa_id', empresaId).eq('rol', 'admin')
    return responder({ ok: true })
  }

  if (accion === 'rechazar') {
    if (emp.estado_aprobacion !== 'pendiente') return responder({ error: 'Solo se pueden rechazar solicitudes pendientes.' })
    const { data: miembros } = await admin.from('usuarios_empresas').select('user_id').eq('empresa_id', empresaId)
    await admin.from('usuarios_empresas').delete().eq('empresa_id', empresaId)
    await admin.from('sedes').delete().eq('empresa_id', empresaId)
    const { error } = await admin.from('empresas').delete().eq('id', empresaId)
    if (error) return responder({ error: 'No se pudo borrar la solicitud: ' + error.message })
    for (const m of miembros || []) await admin.auth.admin.deleteUser(m.user_id)
    return responder({ ok: true })
  }

  if (accion === 'eliminar') {
    // Confirmación obligatoria: el nombre exacto de la empresa
    if (texto(body.confirmacion, 200) !== String(emp.nombre || '').trim()) {
      return responder({ error: 'El nombre escrito no coincide. No se eliminó nada.' })
    }
    const { data, error } = await admin.rpc('eliminar_empresa_completa', { p_empresa: empresaId })
    if (error) return responder({ error: 'No se pudo eliminar: ' + error.message })
    return responder({ ok: true, resumen: data })
  }

  return responder({ error: 'Acción desconocida' })
})
