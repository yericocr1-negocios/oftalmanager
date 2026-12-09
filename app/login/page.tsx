'use client'
import { useState, useEffect } from 'react'
import { supabase, isPlatformAdmin, getEmpresaId } from '../../lib/supabase'

// Mensajes cuando la cuenta todavía no puede entrar
const MENSAJES_ESTADO: Record<string, string> = {
  pendiente: 'Tu cuenta está pendiente de aprobación. Te avisaremos cuando esté activa.',
  rechazada: 'Tu solicitud no fue aprobada. Contacta a OFTALMANAGER.',
  empresa_inactiva: 'La cuenta de tu empresa está desactivada. Contacta a OFTALMANAGER.',
  usuario_inactivo: 'Tu usuario está desactivado. Habla con el administrador de tu empresa.',
  sin_empresa: 'Tu usuario no pertenece a ninguna empresa. Habla con el administrador.',
}

export default function Login() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [cargando, setCargando] = useState(false)
  const [error, setError] = useState('')

  // Si el AuthGuard nos mandó aquí por una cuenta pendiente/inactiva, mostrar el motivo
  useEffect(() => {
    const estado = new URLSearchParams(window.location.search).get('estado')
    if (estado && MENSAJES_ESTADO[estado]) setError(MENSAJES_ESTADO[estado])
  }, [])

  const iniciarSesion = async () => {
    if (!email || !password) { setError('Completa todos los campos'); return }
    setCargando(true)
    setError('')

    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password: password.trim()
      })

      if (error) {
        setError('Email o contraseña incorrectos')
        setCargando(false)
        return
      }

      if (data.session) {
        // El dueño de la plataforma sin empresa propia va directo al Panel Admin
        const esDueno = await isPlatformAdmin()
        if (esDueno) {
          const eid = await getEmpresaId()
          window.location.href = eid ? '/' : '/admin'
          return
        }
        // Cuentas pendientes de aprobación o desactivadas no entran
        const { data: est } = await supabase.rpc('mi_estado_cuenta')
        if (est?.estado && est.estado !== 'activo') {
          await supabase.auth.signOut()
          setError(MENSAJES_ESTADO[est.estado] || 'Tu cuenta no está activa.')
          setCargando(false)
          return
        }
        window.location.href = '/'
      }
    } catch (e) {
      setError('Error de conexion. Intenta de nuevo.')
      setCargando(false)
    }
  }

  return (
    <div className="min-h-screen bg-gray-950 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold text-blue-400">👁️ OFTALMANAGER</h1>
          <p className="text-gray-400 mt-2 text-sm">Sistema de gestion clinica</p>
        </div>

        <div className="bg-gray-900 border border-gray-800 rounded-xl p-6 md:p-8">
          <h2 className="text-xl font-semibold text-white mb-6">Iniciar sesion</h2>

          {error && (
            <div className="bg-red-900 border border-red-700 rounded-lg px-4 py-3 mb-4">
              <p className="text-red-400 text-sm">{error}</p>
            </div>
          )}

          <div className="space-y-4">
            <div>
              <label className="text-xs text-gray-400 mb-1 block">Email</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="tu@email.com"
                autoCapitalize="none"
                autoCorrect="off"
                autoComplete="email"
                className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
              />
            </div>
            <div>
              <label className="text-xs text-gray-400 mb-1 block">Contraseña</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                autoComplete="current-password"
                onKeyDown={(e) => e.key === 'Enter' && iniciarSesion()}
                className="w-full bg-gray-800 border border-gray-700 rounded-lg px-4 py-3 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          <button
            onClick={iniciarSesion}
            disabled={cargando}
            className={'w-full mt-6 py-4 rounded-lg font-medium text-white text-base transition-all ' + (cargando ? 'bg-gray-600' : 'bg-blue-600 hover:bg-blue-700 active:bg-blue-800')}
          >
            {cargando ? 'Iniciando sesion...' : 'Entrar'}
          </button>

          <p className="text-center text-gray-500 text-xs mt-4">
            Si olvidaste tu contraseña contacta al administrador
          </p>
          <div className="border-t border-gray-800 mt-6 pt-5 text-center">
            <p className="text-sm text-gray-400">¿Tu óptica o clínica aún no tiene cuenta?</p>
            <a href="/registro" className="inline-block mt-3 w-full py-3 rounded-lg border border-blue-600 text-blue-400 hover:bg-blue-950 text-sm font-medium">
              Crear cuenta
            </a>
          </div>
        </div>

        <p className="text-center text-gray-600 text-xs mt-6">
          OFTALMANAGER v1.0
        </p>
      </div>
    </div>
  )
}