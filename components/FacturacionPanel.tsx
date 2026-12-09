'use client'
import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'

const inputClass = 'w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500'

/**
 * Configuración de facturación electrónica (Nubefact) por empresa.
 * El token es secreto: se puede escribir pero la app nunca lo vuelve a leer (solo sabe si está configurado).
 */
export default function FacturacionPanel({ empresaId }: { empresaId: string }) {
  const [cfg, setCfg] = useState<any>({ ruta: '', serie_factura: 'F001', serie_boleta: 'B001', modo: 'pruebas', token_configurado: false, activo: false })
  const [token, setToken] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => { cargar() }, [])

  const cargar = async () => {
    const { data, error } = await supabase.from('facturacion_config')
      .select('ruta, token_configurado, serie_factura, serie_boleta, modo, activo, updated_at')
      .eq('empresa_id', empresaId).maybeSingle()
    if (error) { setError(error.message + ' — ¿Ejecutaste el SQL 07? (solo el administrador puede ver esta sección)'); return }
    if (data) setCfg(data)
  }

  const guardar = async () => {
    if (cfg.ruta && !/^https:\/\//i.test(cfg.ruta)) { alert('La ruta debe empezar con https://'); return }
    if (!/^F[A-Z0-9]{3}$/i.test(cfg.serie_factura || '')) { alert('Serie de factura no válida (ej. F001)'); return }
    if (!/^B[A-Z0-9]{3}$/i.test(cfg.serie_boleta || '')) { alert('Serie de boleta no válida (ej. B001)'); return }
    setGuardando(true)
    const { error } = await supabase.rpc('guardar_facturacion_config', {
      p_ruta: cfg.ruta || null, p_token: token, p_serie_factura: cfg.serie_factura,
      p_serie_boleta: cfg.serie_boleta, p_modo: cfg.modo,
    })
    setGuardando(false)
    if (error) { alert('Error: ' + error.message); return }
    setToken('')
    await cargar()
    alert('Configuración guardada')
  }

  if (error) return <p className="text-sm text-red-400">{error}</p>

  return (
    <div className="bg-gray-900 border border-gray-800 rounded-xl p-6 max-w-2xl space-y-4">
      <div>
        <h3 className="font-semibold">Facturación electrónica — Nubefact</h3>
        <p className="text-xs text-gray-400 mt-1">Cada empresa usa su propia cuenta de Nubefact. Por ahora solo se guarda la configuración; la emisión de comprobantes se activará en una siguiente etapa.</p>
      </div>
      <div>
        <label className="text-xs text-gray-400 mb-1 block">Ruta (URL de la API que te da Nubefact)</label>
        <input type="text" placeholder="https://api.nubefact.com/api/v1/..." value={cfg.ruta || ''} onChange={e => setCfg({ ...cfg, ruta: e.target.value })} className={inputClass} />
      </div>
      <div>
        <label className="text-xs text-gray-400 mb-1 block">Token {cfg.token_configurado ? <span className="text-green-400">✓ configurado (déjalo vacío para conservarlo)</span> : <span className="text-orange-300">no configurado</span>}</label>
        <input type="password" autoComplete="new-password" placeholder={cfg.token_configurado ? '••••••••' : 'Pega aquí el token de Nubefact'} value={token} onChange={e => setToken(e.target.value)} className={inputClass} />
      </div>
      <div className="grid grid-cols-3 gap-3">
        <div>
          <label className="text-xs text-gray-400 mb-1 block">Serie factura</label>
          <input type="text" maxLength={4} value={cfg.serie_factura || ''} onChange={e => setCfg({ ...cfg, serie_factura: e.target.value.toUpperCase() })} className={inputClass} />
        </div>
        <div>
          <label className="text-xs text-gray-400 mb-1 block">Serie boleta</label>
          <input type="text" maxLength={4} value={cfg.serie_boleta || ''} onChange={e => setCfg({ ...cfg, serie_boleta: e.target.value.toUpperCase() })} className={inputClass} />
        </div>
        <div>
          <label className="text-xs text-gray-400 mb-1 block">Modo</label>
          <select value={cfg.modo} onChange={e => setCfg({ ...cfg, modo: e.target.value })} className={inputClass}>
            <option value="pruebas">Pruebas (demo)</option>
            <option value="produccion">Producción</option>
          </select>
        </div>
      </div>
      <div className="flex items-center justify-between">
        <span className="text-xs text-gray-500">Estado: {cfg.activo ? 'activo' : 'preparado — emisión aún no habilitada'}</span>
        <button onClick={guardar} disabled={guardando} className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm">{guardando ? 'Guardando...' : 'Guardar'}</button>
      </div>
    </div>
  )
}
