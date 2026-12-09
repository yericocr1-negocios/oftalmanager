'use client'
import { useState, useEffect } from 'react'
import { useParams } from 'next/navigation'
import { supabase } from '../../../lib/supabase'

export default function AgendarCita() {
  const params = useParams<{ codigo: string }>()
  const codigo = String(params?.codigo || '')
  const [doctores, setDoctores] = useState<any[]>([])
  const [empresa, setEmpresa] = useState<any>(null)
  const [estado, setEstado] = useState<'cargando'|'ok'|'invalido'>('cargando')
  const [enviando, setEnviando] = useState(false)
  const [enviado, setEnviado] = useState(false)
  const [form, setForm] = useState({
    nombre: '', telefono: '', email: '',
    doctor: '', fecha: '', hora: '',
    comentarios: ''
  })

  useEffect(() => { if (codigo) cargarInfo() }, [codigo])

  // Solo datos públicos de ESTA empresa (nombre y doctores), vía función segura en la base
  const cargarInfo = async () => {
    const { data, error } = await supabase.rpc('citas_publicas_info', { p_codigo: codigo })
    if (error || !data) { setEstado('invalido'); return }
    setEmpresa(data.empresa)
    setDoctores(data.doctores || [])
    setEstado('ok')
  }

  const hoy = new Date().toISOString().split('T')[0]

  const enviar = async () => {
    if (!form.nombre) { alert('Ingresa tu nombre'); return }
    if (!form.fecha) { alert('Selecciona una fecha'); return }
    if (!form.hora) { alert('Selecciona una hora'); return }
    if (!form.telefono && !form.email) { alert('Ingresa un teléfono o email para confirmarte la cita'); return }

    setEnviando(true)
    const { error } = await supabase.rpc('citas_publicas_crear', {
      p_codigo: codigo, p_nombre: form.nombre, p_telefono: form.telefono, p_email: form.email,
      p_doctor: form.doctor, p_fecha: form.fecha, p_hora: form.hora, p_comentarios: form.comentarios,
    })

    setEnviando(false)
    if (error) { alert('No se pudo enviar: ' + error.message); return }
    setEnviado(true)
  }

  if (estado === 'cargando') {
    return <div className="min-h-screen bg-gray-950 flex items-center justify-center text-gray-400">Cargando...</div>
  }

  if (estado === 'invalido') {
    return (
      <div className="min-h-screen bg-gray-950 flex items-center justify-center p-4 text-center">
        <div>
          <p className="text-4xl mb-3">🔗</p>
          <p className="text-gray-300">Este enlace de citas no es válido.</p>
          <p className="text-gray-500 text-sm mt-2">Pide el enlace actualizado a tu óptica o clínica.</p>
        </div>
      </div>
    )
  }

  if (enviado) {
    return (
      <div className="min-h-screen bg-gray-950 flex items-center justify-center p-4">
        <div className="bg-gray-900 border border-gray-800 rounded-xl p-8 w-full max-w-md text-center">
          <p className="text-5xl mb-4">✅</p>
          <h2 className="text-2xl font-bold text-white mb-2">¡Cita registrada!</h2>
          <p className="text-gray-400 mb-2">Tu solicitud fue enviada correctamente.</p>
          <p className="text-gray-400 text-sm mb-6">Nos comunicaremos contigo para confirmar tu cita.</p>
          <button onClick={() => { setEnviado(false); setForm({ nombre: '', telefono: '', email: '', doctor: '', fecha: '', hora: '', comentarios: '' }) }} className="bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 rounded-lg font-medium">
            Agendar otra cita
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-gray-950 text-white">
      <div className="max-w-lg mx-auto px-4 py-8">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-blue-400 mb-2">👁️ {empresa?.nombre || 'OFTALMANAGER'}</h1>
          <h2 className="text-xl font-semibold text-white mb-1">Agendar una cita</h2>
          <p className="text-gray-400 text-sm">Completa el formulario y te confirmaremos tu cita</p>
        </div>

        <div className="bg-gray-900 border border-gray-800 rounded-xl p-6 space-y-4">
          <div>
            <label className="text-xs text-gray-400 mb-1 block">Nombre completo *</label>
            <input type="text" value={form.nombre} onChange={(e) => setForm({...form, nombre: e.target.value})} placeholder="Tu nombre y apellido" className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500" />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-gray-400 mb-1 block">Telefono *</label>
              <input type="tel" value={form.telefono} onChange={(e) => setForm({...form, telefono: e.target.value})} placeholder="999 999 999" className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="text-xs text-gray-400 mb-1 block">Email</label>
              <input type="email" value={form.email} onChange={(e) => setForm({...form, email: e.target.value})} placeholder="tu@email.com" autoCapitalize="none" className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500" />
            </div>
          </div>

          <div>
            <label className="text-xs text-gray-400 mb-1 block">Doctor / Especialista</label>
            {doctores.length > 0 ? (
              <select value={form.doctor} onChange={(e) => setForm({...form, doctor: e.target.value})} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-3 text-sm text-white focus:outline-none focus:border-blue-500">
                <option value="">Seleccionar doctor (opcional)</option>
                {doctores.map((d, i) => (
                  <option key={i} value={d.nombre}>
                    {d.nombre} {d.especialidad ? '— ' + d.especialidad : ''}
                  </option>
                ))}
              </select>
            ) : (
              <p className="text-sm text-gray-500">La clínica asignará al especialista.</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="text-xs text-gray-400 mb-1 block">Fecha *</label>
              <input type="date" value={form.fecha} min={hoy} onChange={(e) => setForm({...form, fecha: e.target.value})} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-3 text-sm text-white focus:outline-none focus:border-blue-500" />
            </div>
            <div>
              <label className="text-xs text-gray-400 mb-1 block">Hora *</label>
              <input type="time" value={form.hora} onChange={(e) => setForm({...form, hora: e.target.value})} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-3 text-sm text-white focus:outline-none focus:border-blue-500" />
            </div>
          </div>

          <div>
            <label className="text-xs text-gray-400 mb-1 block">Comentarios</label>
            <textarea value={form.comentarios} onChange={(e) => setForm({...form, comentarios: e.target.value})} placeholder="Motivo de consulta, sintomas, observaciones..." rows={3} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 resize-none" />
          </div>

          <button onClick={enviar} disabled={enviando} className={'w-full py-4 rounded-lg font-medium text-white text-base transition-all ' + (enviando ? 'bg-gray-600' : 'bg-blue-600 hover:bg-blue-700 active:bg-blue-800')}>
            {enviando ? 'Enviando...' : '📅 Agendar cita'}
          </button>
        </div>

        <p className="text-center text-gray-600 text-xs mt-6">{empresa?.telefono ? 'Consultas: ' + empresa.telefono + ' · ' : ''}OFTALMANAGER</p>
      </div>
    </div>
  )
}