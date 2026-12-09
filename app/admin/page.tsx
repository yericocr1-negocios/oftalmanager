'use client'
// Panel del dueño de la plataforma: clientes (empresas), solicitudes de registro
// pendientes de aprobación y alta automática de empresas y usuarios.
// Las cuentas se crean con las Edge Functions "plataforma" y "colaboradores" (sin SQL manual).
import { useState, useEffect } from 'react'
import { supabase, isPlatformAdmin } from '../../lib/supabase'
import Sidebar from '../../components/Sidebar'

const inputClass = 'w-full bg-gray-800 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white focus:outline-none focus:border-blue-500'
const roles = ['admin', 'doctor', 'vendedor', 'recepcion']
const fecha = (f: any) => f ? new Date(f).toLocaleString('es-PE', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'
const nuevoVacio = { empresa: '', email: '', password: '', contacto: '', telefono: '', ciudad: '', ruc: '' }
const usuarioVacio = { email: '', password: '', nombres: '', apellidos: '', rol: 'vendedor' }

export default function Admin() {
  const [menuAbierto, setMenuAbierto] = useState(false)
  const [clientes, setClientes] = useState<any[]>([])
  const [cargando, setCargando] = useState(true)
  const [esAdmin, setEsAdmin] = useState(false)
  const [ocupado, setOcupado] = useState('')

  const [mostrarNuevo, setMostrarNuevo] = useState(false)
  const [nuevo, setNuevo] = useState(nuevoVacio)
  const [resultado, setResultado] = useState<any>(null)

  const [usuarioPara, setUsuarioPara] = useState<any>(null) // empresa a la que se agrega usuario
  const [nuevoUsuario, setNuevoUsuario] = useState(usuarioVacio)
  const [resultadoUsuario, setResultadoUsuario] = useState<any>(null)

  // Eliminar cliente: confirmación escribiendo el nombre exacto
  const [eliminarPara, setEliminarPara] = useState<any>(null)
  const [resumenEliminar, setResumenEliminar] = useState<any>(null)
  const [confirmacion, setConfirmacion] = useState('')

  useEffect(() => { verificarAdmin() }, [])

  const verificarAdmin = async () => {
    const admin = await isPlatformAdmin()
    setEsAdmin(admin)
    if (admin) cargarClientes()
    else setCargando(false)
  }

  const cargarClientes = async () => {
    setCargando(true)
    const { data } = await supabase
      .from('empresas')
      .select('*, sedes(*), usuarios_empresas(*)')
      .order('created_at', { ascending: false })
    setClientes(data || [])
    setCargando(false)
  }

  const llamar = async (fn: string, body: any) => {
    const { data, error } = await supabase.functions.invoke(fn, { body })
    if (error || data?.error) { alert(data?.error || 'No se pudo completar. Intenta de nuevo.'); return null }
    return data
  }

  const crearCliente = async () => {
    if (!nuevo.empresa || !nuevo.email || !nuevo.password) { alert('Nombre de la empresa, correo y contraseña son obligatorios'); return }
    if (nuevo.password.length < 8) { alert('La contraseña debe tener al menos 8 caracteres'); return }
    setOcupado('nuevo')
    const r = await llamar('plataforma', { accion: 'crear_cliente', ...nuevo })
    setOcupado('')
    if (!r) return
    setResultado({ ...nuevo })
    setNuevo(nuevoVacio)
    cargarClientes()
  }

  const aprobar = async (c: any) => {
    if (!confirm(`¿Aprobar a "${c.nombre}"? Podrá entrar a OFTALMANAGER desde ahora.`)) return
    setOcupado(c.id)
    const r = await llamar('plataforma', { accion: 'aprobar', empresa_id: c.id })
    setOcupado('')
    if (r) cargarClientes()
  }

  const rechazar = async (c: any) => {
    if (!confirm(`¿Rechazar la solicitud de "${c.nombre}"? Se borrará la solicitud y su usuario.`)) return
    setOcupado(c.id)
    const r = await llamar('plataforma', { accion: 'rechazar', empresa_id: c.id })
    setOcupado('')
    if (r) cargarClientes()
  }

  const crearUsuario = async () => {
    if (!nuevoUsuario.email || !nuevoUsuario.nombres) { alert('Correo y nombres son obligatorios'); return }
    if (nuevoUsuario.password.length < 6) { alert('La contraseña debe tener al menos 6 caracteres'); return }
    setOcupado('usuario')
    const r = await llamar('colaboradores', { accion: 'crear', empresa_id: usuarioPara.id, ...nuevoUsuario })
    setOcupado('')
    if (!r) return
    setResultadoUsuario({ ...nuevoUsuario, empresa: usuarioPara.nombre })
    setNuevoUsuario(usuarioVacio)
    cargarClientes()
  }

  const abrirEliminar = async (c: any) => {
    setEliminarPara(c); setConfirmacion(''); setResumenEliminar(null)
    const { data } = await supabase.rpc('plataforma_resumen', { p_desde: null, p_hasta: null, p_empresa: c.id })
    setResumenEliminar(data?.kpis || {})
  }

  const eliminarCliente = async () => {
    if (confirmacion.trim() !== String(eliminarPara.nombre || '').trim()) { alert('El nombre no coincide'); return }
    setOcupado('eliminar')
    const r = await llamar('plataforma', { accion: 'eliminar', empresa_id: eliminarPara.id, confirmacion: confirmacion.trim() })
    setOcupado('')
    if (!r) return
    alert(`"${eliminarPara.nombre}" y toda su información fueron eliminados. Cuentas de acceso borradas: ${r.resumen?.cuentas_borradas ?? 0}.`)
    setEliminarPara(null)
    cargarClientes()
  }

  const cerrarUsuario = () => { setUsuarioPara(null); setResultadoUsuario(null); setNuevoUsuario(usuarioVacio) }

  if (!esAdmin && !cargando) {
    return (
      <div className="flex h-screen bg-gray-950 text-white items-center justify-center">
        <div className="text-center">
          <p className="text-4xl mb-4">🔒</p>
          <p className="text-lg font-semibold mb-2">Acceso restringido</p>
          <p className="text-gray-400 text-sm">Solo el administrador puede acceder</p>
          <a href="/" className="mt-4 inline-block bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm">Volver</a>
        </div>
      </div>
    )
  }

  const pendientes = clientes.filter(c => c.estado_aprobacion === 'pendiente')
  const registrados = clientes.filter(c => c.estado_aprobacion !== 'pendiente')
  const origen = typeof window !== 'undefined' ? window.location.origin : ''

  return (
    <div className="flex h-screen bg-gray-950 text-white">
      <Sidebar menuAbierto={menuAbierto} setMenuAbierto={setMenuAbierto} />
      <div className="flex-1 overflow-auto">
        <div className="border-b border-gray-800 px-4 md:px-8 py-4 flex justify-between items-center">
          <div className="flex items-center gap-3">
            <button onClick={() => setMenuAbierto(!menuAbierto)} className="md:hidden text-gray-400 hover:text-white text-xl">☰</button>
            <div>
              <h2 className="text-base md:text-lg font-semibold">Panel Admin</h2>
              <p className="text-xs md:text-sm text-gray-400">Gestión de clientes OFTALMANAGER</p>
            </div>
          </div>
          <button onClick={() => setMostrarNuevo(true)} className="bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-lg text-sm">+ Nuevo cliente</button>
        </div>

        <div className="p-4 md:p-8 space-y-6">
          <div className="bg-blue-950 border border-blue-800 rounded-xl p-4 text-sm text-blue-200 space-y-1">
            <p>• <b>"+ Nuevo cliente"</b> crea la empresa, su sede y la cuenta del administrador al instante.</p>
            <p>• Las ópticas también pueden registrarse solas en <b>{origen}/registro</b> (botón "Crear cuenta" del login). Aparecen abajo como <b>pendientes</b> hasta que las apruebes.</p>
            <p>• <b>"+ Usuario"</b> agrega doctores, vendedores o recepción a una empresa.</p>
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
              <p className="text-xs text-gray-400 mb-1">Clientes</p>
              <p className="text-2xl font-bold">{registrados.length}</p>
            </div>
            <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
              <p className="text-xs text-gray-400 mb-1">Activos</p>
              <p className="text-2xl font-bold">{registrados.filter(c => c.activo).length}</p>
            </div>
            <div className="bg-gray-900 border border-gray-800 rounded-xl p-4">
              <p className="text-xs text-gray-400 mb-1">Sedes</p>
              <p className="text-2xl font-bold">{registrados.reduce((s, c) => s + (c.sedes?.length || 0), 0)}</p>
            </div>
            <div className={'border rounded-xl p-4 ' + (pendientes.length ? 'bg-yellow-950 border-yellow-700' : 'bg-gray-900 border-gray-800')}>
              <p className="text-xs text-gray-400 mb-1">Solicitudes pendientes</p>
              <p className="text-2xl font-bold">{pendientes.length}</p>
            </div>
          </div>

          {/* Solicitudes pendientes */}
          {pendientes.length > 0 && (
            <div className="bg-gray-900 border border-yellow-700 rounded-xl overflow-hidden">
              <div className="px-6 py-4 border-b border-gray-800">
                <h3 className="font-medium">⏳ Solicitudes pendientes de aprobación</h3>
              </div>
              <div className="divide-y divide-gray-800">
                {pendientes.map(c => (
                  <div key={c.id} className="p-4 md:px-6 flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="text-sm">
                      <p className="font-medium">{c.nombre} {c.ruc && <span className="text-gray-400 font-normal">· RUC {c.ruc}</span>}</p>
                      <p className="text-gray-400 text-xs mt-1">
                        {c.contacto_nombre || 'Sin nombre'} · {c.contacto_telefono || 'sin teléfono'} · {c.email} · {c.ciudad || 'Sin ciudad'}
                      </p>
                      <p className="text-gray-500 text-xs">Solicitado: {fecha(c.solicitado_at || c.created_at)}</p>
                    </div>
                    <div className="flex gap-2 flex-shrink-0">
                      <button onClick={() => rechazar(c)} disabled={ocupado === c.id} className="bg-gray-800 hover:bg-gray-700 text-red-300 px-4 py-2 rounded-lg text-sm disabled:opacity-50">Rechazar</button>
                      <button onClick={() => aprobar(c)} disabled={ocupado === c.id} className="bg-green-700 hover:bg-green-600 text-white px-4 py-2 rounded-lg text-sm disabled:opacity-50">
                        {ocupado === c.id ? '...' : '✓ Aprobar'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Clientes registrados */}
          <div className="bg-gray-900 border border-gray-800 rounded-xl overflow-hidden">
            <div className="px-6 py-4 border-b border-gray-800">
              <h3 className="font-medium">Clientes registrados</h3>
            </div>
            {cargando ? (
              <div className="text-center text-gray-400 py-12">Cargando...</div>
            ) : registrados.length === 0 ? (
              <div className="text-center text-gray-400 py-12"><p className="text-sm">No hay clientes registrados</p></div>
            ) : (
              <div className="divide-y divide-gray-800">
                {registrados.map(c => (
                  <div key={c.id} className="p-4 md:px-6">
                    <div className="flex justify-between items-start gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-full bg-purple-600 flex items-center justify-center text-sm font-bold flex-shrink-0">{c.nombre?.[0] || '?'}</div>
                        <div className="min-w-0">
                          <p className="text-sm font-medium">{c.nombre}</p>
                          <p className="text-xs text-gray-400 truncate">{c.email || 'Sin correo'} · {c.ciudad || 'Sin ciudad'}</p>
                          <p className="text-xs text-gray-500">
                            {c.sedes?.length || 0} sede(s) · {c.usuarios_empresas?.length || 0} usuario(s)
                            {c.usuarios_empresas?.length ? ': ' + c.usuarios_empresas.map((u: any) => `${u.email || u.nombres || 'usuario'} (${u.rol})`).join(', ') : ''}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 flex-shrink-0">
                        <span className={'text-xs px-2 py-1 rounded-full ' + (c.activo ? 'bg-green-900 text-green-400' : 'bg-gray-800 text-gray-400')}>
                          {c.activo ? 'Activo' : 'Inactivo'}
                        </span>
                        <button onClick={() => setUsuarioPara(c)} className="bg-gray-700 hover:bg-gray-600 text-white text-xs px-2 py-1 rounded-lg">+ Usuario</button>
                        <button onClick={() => abrirEliminar(c)} className="bg-red-950 hover:bg-red-900 text-red-300 text-xs px-2 py-1 rounded-lg">Eliminar</button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Modal: nuevo cliente */}
      {mostrarNuevo && (
        <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-700 rounded-xl p-6 w-full max-w-lg max-h-screen overflow-y-auto">
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-lg font-semibold">Nuevo cliente</h3>
              <button onClick={() => { setMostrarNuevo(false); setResultado(null) }} className="text-gray-400 hover:text-white text-xl">✕</button>
            </div>
            {resultado ? (
              <div className="space-y-4">
                <div className="bg-green-900 border border-green-700 rounded-xl p-4">
                  <p className="text-green-300 font-semibold">✅ Cliente creado y activo</p>
                  <p className="text-sm text-green-200 mt-1">{resultado.empresa}</p>
                </div>
                <div className="bg-blue-900 border border-blue-700 rounded-xl p-4 text-sm text-blue-200 space-y-1">
                  <p className="font-semibold text-blue-300 mb-1">Entrégale estos datos:</p>
                  <p>Página: <b>{origen}/login</b></p>
                  <p>Correo: <b>{resultado.email}</b></p>
                  <p>Contraseña: <b>{resultado.password}</b></p>
                </div>
                <button onClick={() => { setResultado(null); setMostrarNuevo(false) }} className="w-full bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-lg text-sm">Cerrar</button>
              </div>
            ) : (
              <div className="space-y-4">
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">Nombre de la óptica o clínica *</label>
                  <input value={nuevo.empresa} onChange={e => setNuevo({ ...nuevo, empresa: e.target.value })} className={inputClass} />
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs text-gray-400 mb-1 block">Correo del administrador *</label>
                    <input type="email" value={nuevo.email} onChange={e => setNuevo({ ...nuevo, email: e.target.value })} autoCapitalize="none" autoCorrect="off" className={inputClass} />
                  </div>
                  <div>
                    <label className="text-xs text-gray-400 mb-1 block">Contraseña * (mín. 8)</label>
                    <input type="text" value={nuevo.password} onChange={e => setNuevo({ ...nuevo, password: e.target.value })} className={inputClass} />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs text-gray-400 mb-1 block">Nombre del administrador</label>
                    <input value={nuevo.contacto} onChange={e => setNuevo({ ...nuevo, contacto: e.target.value })} className={inputClass} />
                  </div>
                  <div>
                    <label className="text-xs text-gray-400 mb-1 block">Teléfono</label>
                    <input value={nuevo.telefono} onChange={e => setNuevo({ ...nuevo, telefono: e.target.value })} className={inputClass} />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs text-gray-400 mb-1 block">Ciudad</label>
                    <input value={nuevo.ciudad} onChange={e => setNuevo({ ...nuevo, ciudad: e.target.value })} className={inputClass} />
                  </div>
                  <div>
                    <label className="text-xs text-gray-400 mb-1 block">RUC (opcional)</label>
                    <input value={nuevo.ruc} onChange={e => setNuevo({ ...nuevo, ruc: e.target.value.replace(/\D/g, '').slice(0, 11) })} className={inputClass} />
                  </div>
                </div>
                <div className="flex gap-3 mt-6">
                  <button onClick={() => setMostrarNuevo(false)} className="flex-1 bg-gray-800 hover:bg-gray-700 text-white py-2 rounded-lg text-sm">Cancelar</button>
                  <button onClick={crearCliente} disabled={ocupado === 'nuevo'} className="flex-1 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-600 text-white py-2 rounded-lg text-sm font-medium">
                    {ocupado === 'nuevo' ? 'Creando...' : 'Crear cliente'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: eliminar cliente */}
      {eliminarPara && (
        <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-red-800 rounded-xl p-6 w-full max-w-lg max-h-screen overflow-y-auto">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-lg font-semibold text-red-300">Eliminar cliente</h3>
              <button onClick={() => setEliminarPara(null)} className="text-gray-400 hover:text-white text-xl">✕</button>
            </div>
            <div className="bg-red-950 border border-red-800 rounded-xl p-4 text-sm text-red-200 space-y-2">
              <p>Vas a eliminar <b>{eliminarPara.nombre}</b> y <b>TODA su información</b>. Esto <b>no se puede deshacer</b>.</p>
              {!resumenEliminar ? <p className="text-red-300">Calculando qué se borrará...</p> : (
                <ul className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-red-100">
                  <li>Clientes: <b>{resumenEliminar.clientes ?? 0}</b></li>
                  <li>Ventas: <b>{resumenEliminar.num_ventas ?? 0}</b></li>
                  <li>Consultas: <b>{resumenEliminar.consultas ?? 0}</b></li>
                  <li>Citas: <b>{resumenEliminar.citas ?? 0}</b></li>
                  <li>Productos: <b>{resumenEliminar.productos ?? 0}</b></li>
                  <li>Sedes: <b>{resumenEliminar.sedes ?? 0}</b></li>
                  <li>Usuarios: <b>{eliminarPara.usuarios_empresas?.length ?? 0}</b> (se borran sus cuentas)</li>
                  <li>Facturado: <b>S/ {Number(resumenEliminar.facturado || 0).toLocaleString('es-PE')}</b></li>
                </ul>
              )}
              <p className="text-xs text-red-300">También se borran caja, cuotas, contabilidad, envíos, recordatorios, historias clínicas y configuración.</p>
            </div>
            <label className="text-xs text-gray-400 mt-4 mb-1 block">Para confirmar, escribe el nombre exacto: <b className="text-white">{eliminarPara.nombre}</b></label>
            <input value={confirmacion} onChange={e => setConfirmacion(e.target.value)} autoComplete="off" className={inputClass} />
            <div className="flex gap-3 mt-6">
              <button onClick={() => setEliminarPara(null)} className="flex-1 bg-gray-800 hover:bg-gray-700 text-white py-2 rounded-lg text-sm">Cancelar</button>
              <button onClick={eliminarCliente}
                disabled={ocupado === 'eliminar' || confirmacion.trim() !== String(eliminarPara.nombre || '').trim()}
                className="flex-1 bg-red-700 hover:bg-red-600 disabled:bg-gray-700 disabled:text-gray-400 text-white py-2 rounded-lg text-sm font-medium">
                {ocupado === 'eliminar' ? 'Eliminando...' : 'Eliminar definitivamente'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: + usuario en una empresa */}
      {usuarioPara && (
        <div className="fixed inset-0 bg-black bg-opacity-70 flex items-center justify-center z-50 p-4">
          <div className="bg-gray-900 border border-gray-700 rounded-xl p-6 w-full max-w-lg max-h-screen overflow-y-auto">
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-lg font-semibold">Nuevo usuario · {usuarioPara.nombre}</h3>
              <button onClick={cerrarUsuario} className="text-gray-400 hover:text-white text-xl">✕</button>
            </div>
            {resultadoUsuario ? (
              <div className="space-y-4">
                <div className="bg-green-900 border border-green-700 rounded-xl p-4 text-sm text-green-200">
                  <p className="font-semibold text-green-300">✅ Usuario creado</p>
                  <p className="mt-1">{resultadoUsuario.nombres} {resultadoUsuario.apellidos} — {resultadoUsuario.rol} en {resultadoUsuario.empresa}</p>
                </div>
                <div className="bg-blue-900 border border-blue-700 rounded-xl p-4 text-sm text-blue-200 space-y-1">
                  <p>Página: <b>{origen}/login</b></p>
                  <p>Correo: <b>{resultadoUsuario.email}</b></p>
                  <p>Contraseña: <b>{resultadoUsuario.password}</b></p>
                </div>
                <button onClick={cerrarUsuario} className="w-full bg-blue-600 hover:bg-blue-700 text-white py-2 rounded-lg text-sm">Cerrar</button>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs text-gray-400 mb-1 block">Nombres *</label>
                    <input value={nuevoUsuario.nombres} onChange={e => setNuevoUsuario({ ...nuevoUsuario, nombres: e.target.value })} className={inputClass} />
                  </div>
                  <div>
                    <label className="text-xs text-gray-400 mb-1 block">Apellidos</label>
                    <input value={nuevoUsuario.apellidos} onChange={e => setNuevoUsuario({ ...nuevoUsuario, apellidos: e.target.value })} className={inputClass} />
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs text-gray-400 mb-1 block">Correo *</label>
                    <input type="email" value={nuevoUsuario.email} onChange={e => setNuevoUsuario({ ...nuevoUsuario, email: e.target.value })} autoCapitalize="none" autoCorrect="off" className={inputClass} />
                  </div>
                  <div>
                    <label className="text-xs text-gray-400 mb-1 block">Contraseña * (mín. 6)</label>
                    <input type="text" value={nuevoUsuario.password} onChange={e => setNuevoUsuario({ ...nuevoUsuario, password: e.target.value })} className={inputClass} />
                  </div>
                </div>
                <div>
                  <label className="text-xs text-gray-400 mb-1 block">Rol</label>
                  <select value={nuevoUsuario.rol} onChange={e => setNuevoUsuario({ ...nuevoUsuario, rol: e.target.value })} className={inputClass}>
                    {roles.map(r => <option key={r} value={r}>{r}</option>)}
                  </select>
                </div>
                <div className="flex gap-3 mt-6">
                  <button onClick={cerrarUsuario} className="flex-1 bg-gray-800 hover:bg-gray-700 text-white py-2 rounded-lg text-sm">Cancelar</button>
                  <button onClick={crearUsuario} disabled={ocupado === 'usuario'} className="flex-1 bg-blue-600 hover:bg-blue-700 disabled:bg-gray-600 text-white py-2 rounded-lg text-sm font-medium">
                    {ocupado === 'usuario' ? 'Creando...' : 'Crear usuario'}
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
