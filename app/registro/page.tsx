'use client'
// Registro público de una nueva óptica/clínica. La cuenta queda PENDIENTE
// hasta que el dueño de la plataforma la apruebe en el Panel Admin.
import { useState } from 'react'
import { supabase } from '../../lib/supabase'

const inputClass = 'w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500'

export default function Registro() {
  const [f, setF] = useState({ empresa: '', ruc: '', ciudad: '', contacto: '', telefono: '', email: '', password: '', confirmar: '' })
  const [enviando, setEnviando] = useState(false)
  const [error, setError] = useState('')
  const [listo, setListo] = useState(false)
  const set = (k: string, v: string) => setF({ ...f, [k]: v })

  const enviar = async () => {
    setError('')
    if (!f.empresa || !f.contacto || !f.telefono || !f.email || !f.password) { setError('Completa los campos marcados con *'); return }
    if (f.password.length < 8) { setError('La contraseña debe tener al menos 8 caracteres'); return }
    if (f.password !== f.confirmar) { setError('Las contraseñas no coinciden'); return }
    if (f.ruc && !/^\d{11}$/.test(f.ruc.trim())) { setError('El RUC debe tener 11 dígitos'); return }
    setEnviando(true)
    const { confirmar, ...datos } = f
    const { data, error } = await supabase.functions.invoke('plataforma', { body: { accion: 'registrar', ...datos } })
    setEnviando(false)
    if (error || data?.error) { setError(data?.error || 'No se pudo enviar la solicitud. Intenta de nuevo.'); return }
    setListo(true)
  }

  return (
    <div className="min-h-screen bg-gray-950 flex items-center justify-center p-4">
      <div className="w-full max-w-lg">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-blue-400">👁️ OFTALMANAGER</h1>
          <p className="text-gray-400 mt-2 text-sm">Crea la cuenta de tu óptica o clínica</p>
        </div>

        <div className="bg-gray-900 border border-gray-800 rounded-xl p-6 md:p-8">
          {listo ? (
            <div className="text-center space-y-4">
              <p className="text-4xl">✅</p>
              <h2 className="text-xl font-semibold text-white">Solicitud enviada</h2>
              <p className="text-sm text-gray-300">
                Tu cuenta quedó <b>pendiente de aprobación</b>. Cuando sea aprobada podrás entrar con
                el correo <b>{f.email}</b> y la contraseña que elegiste.
              </p>
              <a href="/login" className="inline-block bg-blue-600 hover:bg-blue-700 text-white px-6 py-3 rounded-lg text-sm">Ir a iniciar sesión</a>
            </div>
          ) : (
            <>
              <h2 className="text-xl font-semibold text-white mb-6">Crear cuenta</h2>
              {error && <div className="bg-red-900 border border-red-700 rounded-lg px-4 py-3 mb-4"><p className="text-red-300 text-sm">{error}</p></div>}

              <div className="space-y-4">
                <p className="text-xs font-medium text-gray-400 uppercase tracking-wide">Tu negocio</p>
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">Nombre de la óptica o clínica *</label>
                  <input value={f.empresa} onChange={e => set('empresa', e.target.value)} className={inputClass} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-gray-400 mb-1 block">RUC</label>
                    <input value={f.ruc} onChange={e => set('ruc', e.target.value.replace(/\D/g, '').slice(0, 11))} inputMode="numeric" className={inputClass} />
                  </div>
                  <div>
                    <label className="text-xs text-gray-400 mb-1 block">Ciudad</label>
                    <input value={f.ciudad} onChange={e => set('ciudad', e.target.value)} className={inputClass} />
                  </div>
                </div>

                <p className="text-xs font-medium text-gray-400 uppercase tracking-wide pt-2">Tus datos (serás el administrador)</p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-gray-400 mb-1 block">Nombre y apellido *</label>
                    <input value={f.contacto} onChange={e => set('contacto', e.target.value)} autoComplete="name" className={inputClass} />
                  </div>
                  <div>
                    <label className="text-xs text-gray-400 mb-1 block">Teléfono / WhatsApp *</label>
                    <input value={f.telefono} onChange={e => set('telefono', e.target.value)} inputMode="tel" autoComplete="tel" className={inputClass} />
                  </div>
                </div>
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">Correo *</label>
                  <input type="email" value={f.email} onChange={e => set('email', e.target.value)} autoCapitalize="none" autoCorrect="off" autoComplete="email" className={inputClass} />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-gray-400 mb-1 block">Contraseña * (mín. 8)</label>
                    <input type="password" value={f.password} onChange={e => set('password', e.target.value)} autoComplete="new-password" className={inputClass} />
                  </div>
                  <div>
                    <label className="text-xs text-gray-400 mb-1 block">Repite la contraseña *</label>
                    <input type="password" value={f.confirmar} onChange={e => set('confirmar', e.target.value)} autoComplete="new-password" className={inputClass} />
                  </div>
                </div>
              </div>

              <button onClick={enviar} disabled={enviando}
                className={'w-full mt-6 py-4 rounded-lg font-medium text-white text-base ' + (enviando ? 'bg-gray-600' : 'bg-blue-600 hover:bg-blue-700')}>
                {enviando ? 'Enviando...' : 'Enviar solicitud'}
              </button>
              <p className="text-center text-gray-500 text-xs mt-4">
                ¿Ya tienes cuenta? <a href="/login" className="text-blue-400 hover:text-blue-300">Inicia sesión</a>
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
