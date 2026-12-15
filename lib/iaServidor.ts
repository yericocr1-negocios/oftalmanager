// SOLO SERVIDOR (rutas /api/ia/*). La clave de Gemini nunca llega al navegador.
// Variables de entorno (en .env.local y en Vercel):
//   GEMINI_API_KEY  -> clave creada en https://aistudio.google.com/apikey
//   GEMINI_MODEL    -> opcional; por defecto "gemini-flash-latest" (el Flash vigente de Google)
import { createClient, SupabaseClient } from '@supabase/supabase-js'

export type Sesion = { db: SupabaseClient, userId: string, empresaId: string, rol: string }

// Identifica al usuario con el token de su sesión y crea un cliente de base de datos
// que actúa COMO ese usuario: las políticas RLS limitan todo a su empresa y a sus permisos.
export async function sesionDesdeRequest(req: Request, modulos: string[]): Promise<Sesion | { error: string, status: number }> {
  const h = req.headers.get('authorization') || ''
  const token = h.toLowerCase().startsWith('bearer ') ? h.slice(7).trim() : ''
  if (!token) return { error: 'No autorizado', status: 401 }
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${token}` } },
  })
  const { data: { user } } = await db.auth.getUser(token)
  if (!user) return { error: 'Sesión vencida, vuelve a iniciar sesión', status: 401 }
  const { data: ue } = await db.from('usuarios_empresas').select('empresa_id, rol')
    .eq('user_id', user.id).eq('activo', true).limit(1).maybeSingle()
  if (!ue?.empresa_id) return { error: 'Tu usuario no pertenece a una empresa activa', status: 403 }
  const { data: ok } = await db.rpc('puede', { p_empresa: ue.empresa_id, p_modulos: modulos })
  if (!ok) return { error: 'No tienes permiso para usar esta función', status: 403 }
  return { db, userId: user.id, empresaId: ue.empresa_id, rol: ue.rol }
}

export const MODELO_GEMINI = () => process.env.GEMINI_MODEL || 'gemini-flash-latest'

// Si el modelo principal está saturado (503/429/500), se reintenta con el modelo de respaldo
const MODELO_RESPALDO = () => process.env.GEMINI_MODEL_RESPALDO || 'gemini-flash-lite-latest'

export async function llamarGemini(body: any): Promise<any> {
  const key = process.env.GEMINI_API_KEY
  if (!key) throw new Error('Falta configurar GEMINI_API_KEY (en .env.local y en Vercel).')
  const modelos = [...new Set([MODELO_GEMINI(), MODELO_RESPALDO()])]
  let ultimoError = ''
  for (const modelo of modelos) {
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${modelo}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body),
    })
    const j = await r.json().catch(() => ({}))
    if (r.ok) return j
    ultimoError = j?.error?.message || `error ${r.status}`
    if (![429, 500, 503].includes(r.status)) break
  }
  throw new Error('Gemini: ' + ultimoError)
}

export const textoDeRespuesta = (j: any) =>
  (j?.candidates?.[0]?.content?.parts || []).filter((p: any) => typeof p.text === 'string' && !p.thought).map((p: any) => p.text).join('')
