'use client'
import { useEffect, useState } from 'react'
import { supabase, getEmpresaId, getRol } from '../lib/supabase'

const ROUTE_MODULE_MAP: Record<string, string> = {
  '/pacientes': 'pacientes',
  '/agenda': 'agenda',
  '/ventas': 'ventas',
  '/control-ventas': 'control_ventas',
  '/inventario': 'inventario',
  '/finanzas': 'finanzas',
  '/reportes': 'reportes',
  '/contabilidad': 'contabilidad',
  '/envios': 'envios',
  '/tributario': 'tributario',
  '/configuracion': 'configuracion',
}

const PERMISOS_DEFAULT: Record<string, string[]> = {
  admin: ['dashboard','pacientes','agenda','ventas','control_ventas','inventario','finanzas','reportes','contabilidad','envios','tributario','configuracion'],
  doctor: ['dashboard','pacientes','agenda'],
  vendedor: ['dashboard','pacientes','ventas','control_ventas','inventario'],
  recepcion: ['dashboard','pacientes','agenda'],
}

export default function AuthGuard({ children }: { children: React.ReactNode }) {
  const [verificando, setVerificando] = useState(true)
  const [autenticado, setAutenticado] = useState(false)

  useEffect(() => {
    verificarSesion()

    const { data: listener } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT' || !session) {
        setAutenticado(false)
        window.location.href = '/login'
      } else if (session) {
        setAutenticado(true)
      }
    })

    return () => listener.subscription.unsubscribe()
  }, [])

  const verificarSesion = async () => {
    const { data: { session } } = await supabase.auth.getSession()
    if (!session) {
      window.location.href = '/login'
      return
    }

    const pathname = window.location.pathname
    const moduloRequerido = Object.entries(ROUTE_MODULE_MAP).find(([route]) => pathname.startsWith(route))?.[1]

    if (moduloRequerido) {
      const rol = await getRol()
      const eid = await getEmpresaId()

      let permisosRol = PERMISOS_DEFAULT[rol || 'vendedor'] || PERMISOS_DEFAULT.vendedor

      if (eid) {
        const { data: emp } = await supabase.from('empresas').select('permisos').eq('id', eid).single()
        if (emp?.permisos?.[rol as string]) permisosRol = emp.permisos[rol as string]
      }

      if (!permisosRol.includes(moduloRequerido)) {
        window.location.href = '/dashboard'
        return
      }
    }

    setAutenticado(true)
    setVerificando(false)
  }

  if (verificando) {
    return (
      <div className="flex h-screen bg-gray-950 items-center justify-center">
        <div className="text-center">
          <p className="text-3xl mb-4">👁️</p>
          <p className="text-gray-400 text-sm">Cargando...</p>
        </div>
      </div>
    )
  }

  if (!autenticado) return null

  return <>{children}</>
}
