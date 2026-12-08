// API para OptiChatBot (u otro bot de WhatsApp/email).
// Autenticación: cabecera "Authorization: Bearer <clave>" generada en Configuración > Recordatorios.
// La clave se valida en la base (solo se guarda su hash) y cada empresa solo ve sus propios recordatorios.
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'

export const dynamic = 'force-dynamic'

const db = () => createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
  auth: { persistSession: false, autoRefreshToken: false },
})

const clave = (req: NextRequest) => {
  const h = req.headers.get('authorization') || ''
  return h.toLowerCase().startsWith('bearer ') ? h.slice(7).trim() : ''
}

const noAutorizado = () => NextResponse.json({ error: 'No autorizado' }, { status: 401 })

// GET /api/recordatorios?limite=50 -> recordatorios pendientes con el mensaje listo para enviar
export async function GET(req: NextRequest) {
  const key = clave(req)
  if (!key) return noAutorizado()
  const limite = Math.min(Math.max(Number(req.nextUrl.searchParams.get('limite')) || 50, 1), 200)
  const { data, error } = await db().rpc('bot_recordatorios_pendientes', { p_api_key: key, p_limite: limite })
  if (error) {
    return error.message.includes('API key') ? noAutorizado() : NextResponse.json({ error: 'Error interno' }, { status: 500 })
  }
  const origin = req.nextUrl.origin
  const items = (data || []).map((r: any) => ({
    id: r.id, tipo: r.tipo, canal: r.canal, destino: r.destino,
    mensaje: String(r.mensaje || '').replaceAll('{portal}', r.portal_token ? `${origin}/portal/${r.portal_token}` : ''),
    programado_para: r.programado_para,
  }))
  return NextResponse.json({ recordatorios: items })
}

// POST /api/recordatorios  body: { id, estado: 'enviado' | 'error', error?: string }
export async function POST(req: NextRequest) {
  const key = clave(req)
  if (!key) return noAutorizado()
  let body: any
  try { body = await req.json() } catch { return NextResponse.json({ error: 'JSON inválido' }, { status: 400 }) }
  if (!body?.id || !['enviado', 'error'].includes(body?.estado)) {
    return NextResponse.json({ error: 'Se requiere id y estado (enviado | error)' }, { status: 400 })
  }
  const { data, error } = await db().rpc('bot_marcar_recordatorio', {
    p_api_key: key, p_id: body.id, p_estado: body.estado, p_error: body.error ? String(body.error) : null,
  })
  if (error) {
    return error.message.includes('API key') ? noAutorizado() : NextResponse.json({ error: error.message }, { status: 400 })
  }
  if (!data) return NextResponse.json({ error: 'Recordatorio no encontrado' }, { status: 404 })
  return NextResponse.json({ ok: true })
}
