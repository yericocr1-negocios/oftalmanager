'use client'
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

const inputClass = 'w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500'

/** Reemplaza {portal} por el link real del portal del paciente. */
export const mensajeFinal = (r: any, origin: string) =>
  String(r.mensaje || '').replaceAll('{portal}', r.portal_token ? `${origin}/portal/${r.portal_token}` : '')

const numeroWhatsapp = (tel: string) => {
  const d = String(tel || '').replace(/\D/g, '')
  return d.length === 9 ? '51' + d : d
}

export default function RecordatoriosPanel({ empresaId }: { empresaId: string }) {
  const [config, setConfig] = useState<any>(null)
  const [lista, setLista] = useState<any[]>([])
  const [filtro, setFiltro] = useState('pendiente')
  const [bot, setBot] = useState<any>(null)
  const [nuevaKey, setNuevaKey] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [errorSql, setErrorSql] = useState('')

  useEffect(() => { cargar() }, [filtro])

  const cargar = async () => {
    const [cfg, recs, b] = await Promise.all([
      supabase.from('empresas').select('recordatorios_activos, recordatorio_dias_cita, meses_graduacion, plantilla_cita, plantilla_graduacion').eq('id', empresaId).maybeSingle(),
      supabase.from('recordatorios').select('*, pacientes(nombres, apellidos)').eq('empresa_id', empresaId).eq('estado', filtro).order('programado_para', { ascending: true }).limit(200),
      supabase.from('integraciones_bot').select('api_key_hint, activo, created_at').eq('empresa_id', empresaId).maybeSingle(),
    ])
    if (cfg.error || recs.error) { setErrorSql((cfg.error || recs.error)!.message + ' — ¿Ejecutaste el SQL 07?'); return }
    setErrorSql('')
    setConfig(cfg.data); setLista(recs.data || []); setBot(b.data)
  }

  const guardarConfig = async () => {
    setOcupado(true)
    const { error } = await supabase.from('empresas').update({
      recordatorios_activos: !!config.recordatorios_activos,
      recordatorio_dias_cita: Number(config.recordatorio_dias_cita) || 1,
      meses_graduacion: Number(config.meses_graduacion) || 12,
      plantilla_cita: config.plantilla_cita, plantilla_graduacion: config.plantilla_graduacion,
    }).eq('id', empresaId)
    setOcupado(false)
    alert(error ? 'Error: ' + error.message : 'Configuración guardada')
  }

  const generarAhora = async () => {
    setOcupado(true)
    const { data, error } = await supabase.rpc('generar_mis_recordatorios')
    setOcupado(false)
    if (error) { alert('Error: ' + error.message); return }
    alert(`Se crearon ${data || 0} recordatorios nuevos`)
    setFiltro('pendiente'); cargar()
  }

  const marcar = async (id: string, estado: 'enviado'|'cancelado') => {
    const { error } = await supabase.from('recordatorios')
      .update({ estado, enviado_at: estado === 'enviado' ? new Date().toISOString() : null })
      .eq('id', id).eq('empresa_id', empresaId)
    if (error) { alert('Error: ' + error.message); return }
    setLista(lista.filter(r => r.id !== id))
  }

  const enviarManual = (r: any) => {
    const texto = encodeURIComponent(mensajeFinal(r, window.location.origin))
    const url = r.canal === 'whatsapp'
      ? `https://wa.me/${numeroWhatsapp(r.destino)}?text=${texto}`
      : `mailto:${r.destino}?subject=${encodeURIComponent('Recordatorio')}&body=${texto}`
    window.open(url, '_blank', 'noopener')
    if (confirm('¿Se envió el mensaje? Se marcará como enviado.')) marcar(r.id, 'enviado')
  }

  const generarKey = async () => {
    if (bot && !confirm('La clave actual dejará de funcionar. ¿Generar una nueva?')) return
    const { data, error } = await supabase.rpc('generar_api_key_bot')
    if (error) { alert('Error: ' + error.message); return }
    setNuevaKey(data); cargar()
  }

  if (errorSql) return <p className="text-sm text-red-400">{errorSql}</p>
  if (!config) return <p className="text-sm text-gray-400">Cargando...</p>

  return (
    <div className="space-y-4 max-w-4xl">
      <div className="bg-gray-900 border border-gray-800 rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">Recordatorios automáticos</h3>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={!!config.recordatorios_activos} onChange={e => setConfig({ ...config, recordatorios_activos: e.target.checked })} className="w-4 h-4" />
            Activos (generación diaria)
          </label>
        </div>
        <p className="text-xs text-gray-400">
          Si están activos, el sistema los genera solo todos los días a las 7:00 a.m. (hora de Perú).
          El botón &quot;Generar recordatorios ahora&quot; sirve para no esperar al día siguiente.
        </p>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="text-xs text-gray-400 mb-1 block">Avisar citas con cuántos días de anticipación</label>
            <input type="number" min={0} max={7} value={config.recordatorio_dias_cita ?? 1} onChange={e => setConfig({ ...config, recordatorio_dias_cita: e.target.value })} className={inputClass} />
          </div>
          <div>
            <label className="text-xs text-gray-400 mb-1 block">Graduación vencida después de (meses)</label>
            <input type="number" min={1} max={36} value={config.meses_graduacion ?? 12} onChange={e => setConfig({ ...config, meses_graduacion: e.target.value })} className={inputClass} />
          </div>
        </div>
        <div>
          <label className="text-xs text-gray-400 mb-1 block">Mensaje de cita próxima — variables: {'{nombre} {empresa} {fecha} {hora} {doctor} {portal}'}</label>
          <textarea value={config.plantilla_cita || ''} onChange={e => setConfig({ ...config, plantilla_cita: e.target.value })} className={inputClass + ' h-20'} />
        </div>
        <div>
          <label className="text-xs text-gray-400 mb-1 block">Mensaje de graduación vencida — variables: {'{nombre} {empresa} {ultima} {portal}'}</label>
          <textarea value={config.plantilla_graduacion || ''} onChange={e => setConfig({ ...config, plantilla_graduacion: e.target.value })} className={inputClass + ' h-20'} />
        </div>
        <div className="flex gap-2">
          <button onClick={guardarConfig} disabled={ocupado} className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm">Guardar</button>
          <button onClick={generarAhora} disabled={ocupado} className="bg-gray-700 hover:bg-gray-600 text-white px-4 py-2 rounded-lg text-sm">Generar recordatorios ahora</button>
        </div>
      </div>

      <div className="bg-gray-900 border border-gray-800 rounded-xl p-6">
        <div className="flex justify-between items-center mb-4">
          <h3 className="font-semibold">Cola de mensajes</h3>
          <div className="flex gap-1">
            {['pendiente', 'enviado', 'error', 'cancelado'].map(e => (
              <button key={e} onClick={() => setFiltro(e)} className={'px-3 py-1 rounded-lg text-xs capitalize ' + (filtro === e ? 'bg-blue-600' : 'bg-gray-800 text-gray-400')}>{e}</button>
            ))}
          </div>
        </div>
        {lista.length === 0 ? <p className="text-sm text-gray-500 text-center py-6">No hay recordatorios en este estado.</p> : (
          <div className="space-y-2">
            {lista.map(r => (
              <div key={r.id} className="bg-gray-800 rounded-lg p-3 flex flex-col md:flex-row md:items-center gap-3">
                <div className="flex-1 min-w-0">
                  <p className="text-sm">
                    <span className={'text-xs px-2 py-0.5 rounded-full mr-2 ' + (r.tipo === 'cita_proxima' ? 'bg-blue-900 text-blue-300' : 'bg-purple-900 text-purple-300')}>{r.tipo === 'cita_proxima' ? 'Cita' : 'Graduación'}</span>
                    {r.pacientes ? `${r.pacientes.nombres} ${r.pacientes.apellidos}` : ''} · <span className="text-gray-400">{r.canal === 'whatsapp' ? '📱' : '✉️'} {r.destino}</span>
                  </p>
                  <p className="text-xs text-gray-400 mt-1 line-clamp-2">{r.mensaje}</p>
                  {r.error && <p className="text-xs text-red-400 mt-1">{r.error}</p>}
                </div>
                {filtro === 'pendiente' && (
                  <div className="flex gap-2 flex-shrink-0">
                    <button onClick={() => enviarManual(r)} className="bg-green-600 hover:bg-green-700 px-3 py-1.5 rounded-lg text-xs">{r.canal === 'whatsapp' ? 'Enviar WhatsApp' : 'Enviar email'}</button>
                    <button onClick={() => marcar(r.id, 'cancelado')} className="bg-gray-700 hover:bg-gray-600 px-3 py-1.5 rounded-lg text-xs">Cancelar</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="bg-gray-900 border border-gray-800 rounded-xl p-6 space-y-3">
        <h3 className="font-semibold">Conexión con OptiChatBot (envío automático)</h3>
        <p className="text-xs text-gray-400">El bot consulta los mensajes pendientes y avisa cuando los envía. Endpoint:</p>
        <code className="block bg-gray-800 rounded px-3 py-2 text-xs break-all">{typeof window !== 'undefined' ? window.location.origin : ''}/api/recordatorios</code>
        <p className="text-xs text-gray-400">
          GET con cabecera <code>Authorization: Bearer &lt;clave&gt;</code> → lista de pendientes.
          POST con <code>{'{ "id": "...", "estado": "enviado" | "error", "error": "..." }'}</code> → marca el resultado.
        </p>
        <p className="text-sm">{bot ? <>Clave configurada: <b>••••{bot.api_key_hint}</b> {bot.activo ? '' : '(inactiva)'}</> : 'Aún no hay clave.'}</p>
        {nuevaKey && (
          <div className="bg-yellow-950 border border-yellow-700 rounded-lg p-3">
            <p className="text-xs text-yellow-300 mb-1">Copia esta clave ahora y pégala en OptiChatBot. No se volverá a mostrar:</p>
            <input readOnly value={nuevaKey} onFocus={e => e.target.select()} className="w-full bg-gray-900 rounded px-2 py-1 text-xs" />
          </div>
        )}
        <button onClick={generarKey} className="bg-gray-700 hover:bg-gray-600 text-white px-4 py-2 rounded-lg text-sm">{bot ? 'Rotar clave' : 'Generar clave'}</button>
      </div>
    </div>
  )
}
