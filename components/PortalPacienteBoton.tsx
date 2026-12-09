'use client'
import { useState } from 'react'
import { supabase } from '../lib/supabase'

/** Genera / muestra el enlace único del portal del paciente y permite compartirlo o revocarlo. */
export default function PortalPacienteBoton({ paciente, empresaId }: { paciente: any, empresaId: string|null }) {
  const [abierto, setAbierto] = useState(false)
  const [link, setLink] = useState('')
  const [cargando, setCargando] = useState(false)

  const url = (token: string) => window.location.origin + '/portal/' + token

  const obtener = async (forzarNuevo = false) => {
    if (!empresaId) { alert('No se encontró la empresa'); return }
    setCargando(true)
    if (forzarNuevo) {
      const { error } = await supabase.from('paciente_tokens').update({ activo: false })
        .eq('paciente_id', paciente.id).eq('empresa_id', empresaId).eq('activo', true)
      if (error) { setCargando(false); alert('Error: ' + error.message); return }
    } else {
      const { data, error } = await supabase.from('paciente_tokens').select('token')
        .eq('paciente_id', paciente.id).eq('empresa_id', empresaId).eq('activo', true)
        .order('created_at', { ascending: false }).limit(1).maybeSingle()
      if (error) { setCargando(false); alert('Error: ' + error.message + '\n\n¿Ejecutaste el SQL 07?'); return }
      if (data?.token) { setLink(url(data.token)); setCargando(false); setAbierto(true); return }
    }
    const { data, error } = await supabase.from('paciente_tokens')
      .insert([{ empresa_id: empresaId, paciente_id: paciente.id }]).select('token').single()
    setCargando(false)
    if (error) { alert('Error: ' + error.message); return }
    setLink(url(data.token))
    setAbierto(true)
  }

  const telefonoWa = String(paciente?.telefono || '').replace(/\D/g, '')
  const numeroWa = telefonoWa.length === 9 ? '51' + telefonoWa : telefonoWa
  const textoWa = encodeURIComponent(`Hola ${paciente?.nombres || ''}, este es tu portal personal donde puedes ver tus citas, receta, compras y cuotas, y pedir una cita: ${link}`)

  return (
    <>
      <button onClick={() => obtener(false)} disabled={cargando} className="bg-gray-800 hover:bg-gray-700 text-white px-3 py-2 rounded-lg text-xs whitespace-nowrap">
        {cargando ? '...' : '🔗 Portal del paciente'}
      </button>
      {abierto && (
        <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-700 rounded-xl p-6 w-full max-w-lg">
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-semibold">Portal de {paciente?.nombres}</h3>
              <button onClick={() => setAbierto(false)} className="text-gray-400 hover:text-white text-xl">✕</button>
            </div>
            <p className="text-xs text-gray-400 mb-2">Enlace privado: cualquiera que lo tenga verá los datos de este paciente. Compártelo solo con él.</p>
            <input readOnly value={link} onFocus={e => e.target.select()} className="w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-xs mb-4" />
            <div className="flex flex-wrap gap-2">
              <button onClick={() => { navigator.clipboard.writeText(link); alert('Enlace copiado') }} className="bg-blue-600 hover:bg-blue-700 px-3 py-2 rounded-lg text-xs">Copiar</button>
              {numeroWa && <a href={`https://wa.me/${numeroWa}?text=${textoWa}`} target="_blank" rel="noopener noreferrer" className="bg-green-600 hover:bg-green-700 px-3 py-2 rounded-lg text-xs">Enviar por WhatsApp</a>}
              <a href={link} target="_blank" rel="noopener noreferrer" className="bg-gray-700 hover:bg-gray-600 px-3 py-2 rounded-lg text-xs">Abrir</a>
              <button onClick={() => { if (confirm('El enlace actual dejará de funcionar. ¿Generar uno nuevo?')) obtener(true) }} className="bg-gray-800 hover:bg-gray-700 text-red-300 px-3 py-2 rounded-lg text-xs">Revocar y generar nuevo</button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
