'use client'
import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import { supabase } from '../../../lib/supabase'

const soles = (n: any) => 'S/ ' + (Number(n) || 0).toFixed(2)
const fechaPE = (f: any) => {
  if (!f) return '-'
  const d = new Date(String(f).length === 10 ? f + 'T12:00:00' : f)
  return isNaN(d.getTime()) ? String(f) : d.toLocaleDateString('es-PE')
}
const hoyISO = () => new Date().toISOString().split('T')[0]

const campos = ['esferico', 'cilindro', 'eje', 'av_cc', 'dip', 'altura']
const etiquetas: Record<string, string> = { esferico: 'Esf.', cilindro: 'Cil.', eje: 'Eje', av_cc: 'AV', dip: 'DIP', altura: 'Alt.' }

export default function PortalPaciente() {
  const params = useParams<{ token: string }>()
  const token = String(params?.token || '')
  const [datos, setDatos] = useState<any>(null)
  const [estado, setEstado] = useState<'cargando'|'ok'|'invalido'|'error'>('cargando')
  const [tab, setTab] = useState('citas')
  const [cita, setCita] = useState({ fecha: '', hora: '', motivo: '' })
  const [enviando, setEnviando] = useState(false)
  const [mensaje, setMensaje] = useState('')

  const cargar = async () => {
    const { data, error } = await supabase.rpc('portal_datos', { p_token: token })
    if (error) { setEstado('error'); return }
    if (!data) { setEstado('invalido'); return }
    setDatos(data); setEstado('ok')
  }

  useEffect(() => { if (token) cargar() }, [token])

  const pedirCita = async () => {
    if (!cita.fecha || !cita.hora) { setMensaje('Elige fecha y hora'); return }
    setEnviando(true); setMensaje('')
    const { error } = await supabase.rpc('portal_pedir_cita', { p_token: token, p_fecha: cita.fecha, p_hora: cita.hora, p_motivo: cita.motivo })
    setEnviando(false)
    if (error) { setMensaje('No se pudo enviar: ' + error.message); return }
    setMensaje('✓ Solicitud enviada. La clínica te confirmará la cita.')
    setCita({ fecha: '', hora: '', motivo: '' })
    cargar()
  }

  if (estado === 'cargando') return <Pantalla><p className="text-gray-400">Cargando...</p></Pantalla>
  if (estado === 'invalido') return <Pantalla><p className="text-4xl mb-3">🔒</p><p className="text-gray-300">Este enlace no es válido o ya venció.</p><p className="text-gray-500 text-sm mt-2">Pide un nuevo enlace a tu óptica o clínica.</p></Pantalla>
  if (estado === 'error') return <Pantalla><p className="text-gray-300">No pudimos cargar tu información. Intenta más tarde.</p></Pantalla>

  const { empresa, paciente, citas = [], compras = [], receta, envios = [], cuotas = [] } = datos
  const cuotasPendientes = cuotas.filter((c: any) => c.estado !== 'pagado' && c.estado !== 'pagada')
  const totalPendiente = cuotasPendientes.reduce((s: number, c: any) => s + (Number(c.monto) || 0), 0)
  const proximas = citas.filter((c: any) => c.fecha >= hoyISO())

  const tabs = [
    ['citas', '📅 Citas'], ['receta', '👓 Receta'], ['compras', '🛍 Compras'],
    ['cuotas', '💳 Cuotas'], ['envios', '📦 Envíos'],
  ]

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      <div className="max-w-2xl mx-auto px-4 py-6">
        <div className="mb-6">
          <p className="text-xs text-blue-400 font-semibold">{empresa?.nombre}</p>
          <h1 className="text-2xl font-bold">Hola, {paciente?.nombres}</h1>
          <p className="text-sm text-gray-400">Este es tu portal personal. No compartas este enlace.</p>
        </div>

        <div className="grid grid-cols-2 gap-3 mb-6">
          <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
            <p className="text-xs text-gray-400">Próxima cita</p>
            <p className="font-semibold">{proximas.length ? fechaPE(proximas[proximas.length - 1].fecha) + ' ' + String(proximas[proximas.length - 1].hora || '').slice(0, 5) : 'Sin citas'}</p>
          </div>
          <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
            <p className="text-xs text-gray-400">Por pagar</p>
            <p className={'font-semibold ' + (totalPendiente > 0 ? 'text-orange-300' : 'text-green-400')}>{soles(totalPendiente)}</p>
          </div>
        </div>

        <div className="flex gap-2 mb-4 overflow-x-auto pb-1">
          {tabs.map(([k, l]) => (
            <button key={k} onClick={() => setTab(k)} className={'px-3 py-2 rounded-lg text-xs whitespace-nowrap ' + (tab === k ? 'bg-blue-600' : 'bg-gray-900 text-gray-400')}>{l}</button>
          ))}
        </div>

        {tab === 'citas' && (
          <div className="space-y-4">
            <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
              <h2 className="font-semibold mb-3 text-sm">Pedir una cita</h2>
              <div className="grid grid-cols-2 gap-3 mb-3">
                <input type="date" min={hoyISO()} value={cita.fecha} onChange={e => setCita({ ...cita, fecha: e.target.value })} className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm" />
                <input type="time" value={cita.hora} onChange={e => setCita({ ...cita, hora: e.target.value })} className="bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm" />
              </div>
              <textarea placeholder="Motivo (opcional)" maxLength={500} value={cita.motivo} onChange={e => setCita({ ...cita, motivo: e.target.value })} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm h-16 mb-3" />
              <button onClick={pedirCita} disabled={enviando} className={'w-full py-2 rounded-lg text-sm font-medium ' + (enviando ? 'bg-gray-600' : 'bg-blue-600 hover:bg-blue-700')}>{enviando ? 'Enviando...' : 'Solicitar cita'}</button>
              {mensaje && <p className="text-xs mt-2 text-gray-300">{mensaje}</p>}
            </div>
            <Lista vacio="No tienes citas registradas." items={citas} render={(c: any) => (
              <div className="flex justify-between">
                <div><p className="text-sm">{fechaPE(c.fecha)} · {String(c.hora || '').slice(0, 5)}</p><p className="text-xs text-gray-400">{c.doctor || ''} {c.especialidad ? '· ' + c.especialidad : ''}</p></div>
                <span className="text-xs text-gray-300 capitalize">{String(c.estado || '').replace('_', ' ')}</span>
              </div>
            )} />
          </div>
        )}

        {tab === 'receta' && (
          !receta ? <p className="text-gray-400 text-sm text-center py-8">Aún no tienes una receta registrada.</p> : (
            <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
              <p className="text-sm mb-1">Última medida: <b>{fechaPE(receta.fecha)}</b></p>
              <p className="text-xs text-gray-400 mb-4">{receta.doctor || ''} {receta.tipo_prescripcion ? '· ' + receta.tipo_prescripcion : ''}</p>
              {[['Lejos', 'lejos'], ['Cerca', 'cerca'], ['Intermedia', 'inter']].map(([titulo, k]) => {
                const od = receta[k + '_od'] || {}, oi = receta[k + '_oi'] || {}
                if (!campos.some(c => od[c] || oi[c])) return null
                return (
                  <div key={k} className="mb-4 overflow-x-auto">
                    <p className="text-xs text-gray-400 mb-1">{titulo}</p>
                    <table className="w-full text-xs">
                      <thead><tr className="text-gray-500"><th className="text-left py-1"></th>{campos.map(c => <th key={c} className="py-1">{etiquetas[c]}</th>)}</tr></thead>
                      <tbody>
                        {[['OD', od], ['OI', oi]].map(([ojo, v]: any) => (
                          <tr key={ojo} className="border-t border-gray-800"><td className="py-1 font-semibold">{ojo}</td>{campos.map(c => <td key={c} className="py-1 text-center">{v[c] || '-'}</td>)}</tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              })}
              {receta.adicion && <p className="text-xs text-gray-300">Adición: {receta.adicion}</p>}
              {receta.tratamiento && <p className="text-xs text-gray-300 mt-1">Indicaciones: {receta.tratamiento}</p>}
            </div>
          )
        )}

        {tab === 'compras' && (
          <Lista vacio="No tienes compras registradas." items={compras} render={(c: any) => (
            <div className="flex justify-between gap-3">
              <div className="min-w-0"><p className="text-sm">{fechaPE(c.fecha)} · {c.tipo}</p><p className="text-xs text-gray-400 truncate">{c.detalle || ''}</p></div>
              <span className="text-sm font-medium">{soles(c.total)}</span>
            </div>
          )} />
        )}

        {tab === 'cuotas' && (
          <Lista vacio="No tienes cuotas." items={cuotas} render={(c: any) => (
            <div className="flex justify-between">
              <div><p className="text-sm">Cuota {c.numero}</p><p className="text-xs text-gray-400">Vence {fechaPE(c.vence)}</p></div>
              <div className="text-right"><p className="text-sm font-medium">{soles(c.monto)}</p><p className={'text-xs capitalize ' + (c.estado === 'pagado' || c.estado === 'pagada' ? 'text-green-400' : 'text-orange-300')}>{c.estado}</p></div>
            </div>
          )} />
        )}

        {tab === 'envios' && (
          <Lista vacio="No tienes envíos registrados." items={envios} render={(e: any) => (
            <div>
              <p className="text-sm">{fechaPE(e.fecha)} · {e.empresa_envio || 'Envío'}</p>
              <p className="text-xs text-gray-400">{[e.numero_envio && 'N° ' + e.numero_envio, e.codigo_envio && 'Código ' + e.codigo_envio, e.tema].filter(Boolean).join(' · ')}</p>
            </div>
          )} />
        )}

        <div className="text-center text-xs text-gray-600 mt-8">
          {empresa?.telefono && <p>¿Dudas? Llámanos al {empresa.telefono}</p>}
          {empresa?.direccion && <p>{empresa.direccion}</p>}
        </div>
      </div>
    </div>
  )
}

function Pantalla({ children }: { children: React.ReactNode }) {
  return <div className="min-h-screen bg-gray-950 text-white flex flex-col items-center justify-center p-6 text-center">{children}</div>
}

function Lista({ items, render, vacio }: { items: any[], render: (x: any) => React.ReactNode, vacio: string }) {
  if (!items.length) return <p className="text-gray-400 text-sm text-center py-8">{vacio}</p>
  return <div className="space-y-2">{items.map((x, i) => <div key={i} className="bg-gray-900 border border-gray-800 rounded-xl p-3">{render(x)}</div>)}</div>
}
