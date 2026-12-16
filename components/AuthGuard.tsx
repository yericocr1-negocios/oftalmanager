'use client'
import { useEffect, useState } from 'react'
import { supabase, getEmpresaId, getRol, isPlatformAdmin } from '../lib/supabase'

const ROUTE_MODULE_MAP: Record<string, string> = {
  '/pacientes': 'pacientes',
  '/agenda': 'agenda',
  '/ventas': 'ventas',
  '/venta-especializada': 'venta_especializada',
  '/control-ventas': 'control_ventas',
  '/cobranzas': 'cobranzas',
  '/control-gastos': 'control_gastos',
  '/documentos': 'documentos',
  '/asistente': 'asistente',
  '/inventario': 'inventario',
  '/finanzas': 'finanzas',
  '/reportes': 'reportes',
  '/contabilidad': 'contabilidad',
  '/envios': 'envios',
  '/tributario': 'tributario',
  '/configuracion': 'configuracion',
}

const PERMISOS_DEFAULT: Record<string, string[]> = {
  admin: ['dashboard','pacientes','agenda','ventas','venta_especializada','control_ventas','cobranzas','inventario','finanzas','control_gastos','documentos','reportes','contabilidad','envios','asistente','tributario','configuracion'],
  doctor: ['dashboard','pacientes','agenda','cobranzas','control_gastos','documentos','asistente'],
  vendedor: ['dashboard','pacientes','ventas','venta_especializada','control_ventas','inventario','cobranzas','control_gastos','documentos','asistente'],
  recepcion: ['dashboard','pacientes','agenda','cobranzas','control_gastos','documentos','asistente'],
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

    if (!(await getEmpresaId())) {
      // El dueño de la plataforma sin empresa propia solo usa el Panel Admin
      if (await isPlatformAdmin()) {
        if (!pathname.startsWith('/admin')) { window.location.href = '/admin'; return }
      } else {
        // Cuenta pendiente de aprobación, desactivada o sin empresa: fuera
        const { data: est } = await supabase.rpc('mi_estado_cuenta')
        if (est?.estado && est.estado !== 'activo') {
          await supabase.auth.signOut()
          window.location.href = '/login?estado=' + est.estado
          return
        }
      }
    }

    const moduloRequerido = Object.entries(ROUTE_MODULE_MAP).find(([route]) => pathname.startsWith(route))?.[1]

    if (moduloRequerido) {
      // El dueño (admin) siempre tiene acceso a todos los módulos de su empresa
      const rol = await getRol()
      const eid = await getEmpresaId()

      let permisosRol = PERMISOS_DEFAULT[rol || 'vendedor'] || PERMISOS_DEFAULT.vendedor

      if (eid) {
        const { data: emp } = await supabase.from('empresas').select('permisos').eq('id', eid).single()
        if (emp?.permisos?.[rol as string]) permisosRol = emp.permisos[rol as string]
      }

      if (rol !== 'admin' && !permisosRol.includes(moduloRequerido)) {
        window.location.href = '/'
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
