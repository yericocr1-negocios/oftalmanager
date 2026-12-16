// Tipos de gasto/deuda predeterminados para Control de gastos y los datos que pide cada uno.
// Lo común (acreedor, monto, vencimiento, mes, sucursal, encargado) va en columnas de cuentas_pagar;
// lo específico de cada tipo se guarda en cuentas_pagar.detalle (JSON).

export type CampoGasto = {
  key: string
  label: string
  tipo?: 'text' | 'number' | 'date' | 'month' | 'percent' | 'select'
  opciones?: string[]
  sugerencias?: string[]
  ayuda?: string
}

export type CategoriaGasto = {
  key: string
  label: string
  icono: string
  color: string          // clase tailwind del acento
  acreedor: string       // cómo se llama "a quién se le debe" en este tipo
  sugerencias?: string[] // acreedores frecuentes en Perú
  descripcion?: string   // placeholder de la descripción
  campos: CampoGasto[]
  recurrente?: boolean   // suele repetirse cada mes
}

const MES: CampoGasto = { key: 'mes_servicio', label: 'Mes del servicio', tipo: 'month' }

export const CATEGORIAS_GASTO: CategoriaGasto[] = [
  {
    key: 'luz', label: 'Luz', icono: '⚡', color: 'yellow', acreedor: 'Compañía eléctrica', recurrente: true,
    sugerencias: ['Luz del Sur', 'Enel', 'Hidrandina', 'Electrocentro', 'Electronoroeste', 'Electronorte', 'Seal', 'Electro Sur Este', 'Electrosur', 'Electro Oriente', 'Electro Ucayali'],
    campos: [MES, { key: 'suministro', label: 'N° de suministro' }, { key: 'consumo_kwh', label: 'Consumo (kWh)', tipo: 'number' }],
  },
  {
    key: 'agua', label: 'Agua', icono: '💧', color: 'sky', acreedor: 'Empresa de agua', recurrente: true,
    sugerencias: ['Sedapal', 'Sedalib', 'Sedapar', 'Epsel', 'EPS Grau', 'Seda Chimbote', 'EPS Tacna', 'Sedacusco', 'Sedam Huancayo'],
    campos: [MES, { key: 'suministro', label: 'N° de suministro' }, { key: 'consumo_m3', label: 'Consumo (m³)', tipo: 'number' }],
  },
  {
    key: 'alquiler', label: 'Alquiler', icono: '🏠', color: 'orange', acreedor: 'Arrendador (dueño)', recurrente: true,
    campos: [MES, { key: 'local', label: 'Local / dirección' }, { key: 'contrato_hasta', label: 'Contrato vence', tipo: 'date' }, { key: 'garantia', label: 'Garantía (S/)', tipo: 'number' }, { key: 'telefono_arrendador', label: 'Teléfono del arrendador' }],
  },
  {
    key: 'internet', label: 'Internet', icono: '🌐', color: 'indigo', acreedor: 'Compañía', recurrente: true,
    sugerencias: ['Movistar', 'Claro', 'Entel', 'Win', 'Bitel', 'Fiberlux', 'Mi Fibra'],
    campos: [MES, { key: 'plan', label: 'Plan / velocidad' }, { key: 'codigo_cliente', label: 'Código de cliente / contrato' }],
  },
  {
    key: 'telefono', label: 'Teléfono / celular', icono: '📱', color: 'violet', acreedor: 'Compañía', recurrente: true,
    sugerencias: ['Movistar', 'Claro', 'Entel', 'Bitel'],
    campos: [MES, { key: 'numero_linea', label: 'N° de línea' }, { key: 'plan', label: 'Plan' }],
  },
  {
    key: 'personal', label: 'Personal / sueldos', icono: '👥', color: 'emerald', acreedor: 'Trabajador', recurrente: true,
    descripcion: 'Ej. Sueldo de diciembre',
    campos: [
      { key: 'cargo', label: 'Cargo' }, { key: 'dni', label: 'DNI' }, { key: 'periodo', label: 'Periodo', tipo: 'month' },
      { key: 'sueldo_base', label: 'Sueldo base (S/)', tipo: 'number' }, { key: 'bonos', label: 'Bonos / comisiones (S/)', tipo: 'number' },
      { key: 'descuentos', label: 'Descuentos / adelantos (S/)', tipo: 'number' },
      { key: 'pension', label: 'AFP / ONP', tipo: 'select', opciones: ['ONP', 'AFP Integra', 'AFP Prima', 'AFP Profuturo', 'AFP Habitat', 'Ninguno'] },
      { key: 'cuenta_bancaria', label: 'Cuenta para depósito' },
    ],
  },
  {
    key: 'banco', label: 'Banco / préstamo', icono: '🏦', color: 'blue', acreedor: 'Banco / entidad',
    sugerencias: ['BCP', 'BBVA', 'Interbank', 'Scotiabank', 'BanBif', 'Banco Pichincha', 'Mibanco', 'Caja Arequipa', 'Caja Huancayo', 'Caja Piura', 'Caja Cusco', 'Caja Trujillo', 'Banco de la Nación', 'Financiera Confianza', 'Compartamos'],
    descripcion: 'Ej. Préstamo capital de trabajo',
    campos: [
      { key: 'tipo_credito', label: 'Tipo de crédito', tipo: 'select', opciones: ['Capital de trabajo', 'Activo fijo', 'Tarjeta de crédito', 'Leasing', 'Hipotecario', 'Vehicular', 'Personal', 'Otro'] },
      { key: 'numero_credito', label: 'N° de crédito / cuenta' },
      { key: 'monto_prestamo', label: 'Monto del préstamo (S/)', tipo: 'number' },
      { key: 'cuota_mensual', label: 'Cuota mensual (S/)', tipo: 'number' },
      { key: 'interes_total', label: 'Interés total (S/)', tipo: 'number' },
      { key: 'interes_mes', label: 'Interés de este mes (S/)', tipo: 'number', ayuda: 'Varía cada mes: se puede editar en cada cuota' },
      { key: 'monto_total', label: 'Monto total a pagar (S/)', tipo: 'number' },
      { key: 'tcea', label: 'TCEA (%)', tipo: 'percent' }, { key: 'tea', label: 'TEA (%)', tipo: 'percent' },
      { key: 'fecha_desembolso', label: 'Fecha en que se sacó el préstamo', tipo: 'date' },
      { key: 'fecha_fin', label: 'Fecha en que acaba el préstamo', tipo: 'date' },
      { key: 'numero_cuotas', label: 'N° total de cuotas', tipo: 'number' },
      { key: 'asesor', label: 'Asesor (nombre)' }, { key: 'asesor_telefono', label: 'Teléfono del asesor' },
    ],
  },
  {
    key: 'seguridad', label: 'Seguridad / vigilancia', icono: '🛡️', color: 'slate', acreedor: 'Empresa de seguridad', recurrente: true,
    sugerencias: ['Prosegur', 'Liderman', 'G4S', 'Verisure', 'Securitas'],
    campos: [MES, { key: 'servicio', label: 'Servicio (alarma, vigilante, cámaras)' }, { key: 'contrato', label: 'N° de contrato' }],
  },
  {
    key: 'limpieza', label: 'Limpieza', icono: '🧹', color: 'teal', acreedor: 'Empresa / persona', recurrente: true,
    campos: [MES, { key: 'frecuencia', label: 'Frecuencia', tipo: 'select', opciones: ['Diaria', 'Semanal', 'Quincenal', 'Mensual', 'Eventual'] }],
  },
  {
    key: 'impuestos', label: 'Impuestos (SUNAT)', icono: '🧾', color: 'red', acreedor: 'Entidad',
    sugerencias: ['SUNAT', 'Municipalidad', 'SAT'],
    campos: [
      { key: 'tributo', label: 'Tributo', tipo: 'select', opciones: ['IGV', 'Renta mensual', 'Renta anual', 'EsSalud', 'ONP', 'ITF', 'Fraccionamiento', 'Multa', 'Otro'] },
      { key: 'periodo', label: 'Periodo tributario', tipo: 'month' }, { key: 'formulario', label: 'Formulario / N° de orden' },
    ],
  },
  {
    key: 'municipalidad', label: 'Municipio / licencias', icono: '🏛️', color: 'stone', acreedor: 'Municipalidad',
    campos: [{ key: 'concepto', label: 'Concepto', tipo: 'select', opciones: ['Arbitrios', 'Predial', 'Licencia de funcionamiento', 'Defensa Civil (ITSE)', 'Anuncio publicitario', 'Otro'] }, { key: 'periodo', label: 'Periodo' }],
  },
  {
    key: 'proveedores', label: 'Proveedores / laboratorio', icono: '🔬', color: 'cyan', acreedor: 'Proveedor',
    descripcion: 'Ej. Lunas, monturas, insumos',
    campos: [{ key: 'factura', label: 'N° de factura' }, { key: 'productos', label: 'Productos / servicio' }, { key: 'contacto', label: 'Contacto' }],
  },
  {
    key: 'contador', label: 'Contador / asesoría', icono: '📒', color: 'lime', acreedor: 'Contador / estudio', recurrente: true,
    campos: [MES, { key: 'servicio', label: 'Servicio' }],
  },
  {
    key: 'seguros', label: 'Seguros', icono: '☂️', color: 'pink', acreedor: 'Aseguradora',
    sugerencias: ['Rímac', 'Pacífico', 'La Positiva', 'Mapfre', 'Interseguro', 'Chubb'],
    campos: [{ key: 'tipo_seguro', label: 'Tipo de seguro' }, { key: 'poliza', label: 'N° de póliza' }, { key: 'vigencia_hasta', label: 'Vigente hasta', tipo: 'date' }],
  },
  {
    key: 'mantenimiento', label: 'Mantenimiento / reparación', icono: '🔧', color: 'amber', acreedor: 'Técnico / empresa',
    campos: [{ key: 'equipo', label: 'Equipo / área' }, { key: 'trabajo', label: 'Trabajo realizado' }],
  },
  {
    key: 'marketing', label: 'Marketing / publicidad', icono: '📣', color: 'fuchsia', acreedor: 'Plataforma / agencia',
    sugerencias: ['Meta (Facebook/Instagram)', 'Google Ads', 'TikTok', 'Imprenta', 'Agencia'],
    campos: [MES, { key: 'campania', label: 'Campaña' }],
  },
  {
    key: 'software', label: 'Software / suscripciones', icono: '💻', color: 'purple', acreedor: 'Servicio', recurrente: true,
    campos: [MES, { key: 'plan', label: 'Plan' }, { key: 'usuarios', label: 'N° de usuarios', tipo: 'number' }],
  },
  {
    key: 'transporte', label: 'Transporte / combustible', icono: '🚚', color: 'rose', acreedor: 'Proveedor',
    campos: [{ key: 'vehiculo', label: 'Vehículo / placa' }, { key: 'ruta', label: 'Ruta / motivo' }],
  },
  {
    key: 'otro', label: 'Personalizado', icono: '✨', color: 'gray', acreedor: 'A quién se le debe',
    descripcion: 'Describe el gasto',
    campos: [],
  },
]

export const categoriaPorKey = (k?: string | null) =>
  CATEGORIAS_GASTO.find(c => c.key === k) || CATEGORIAS_GASTO[CATEGORIAS_GASTO.length - 1]

// Clases de color (escritas completas para que Tailwind las incluya)
export const ACENTO: Record<string, { borde: string, fondo: string, texto: string }> = {
  yellow: { borde: 'border-yellow-600', fondo: 'bg-yellow-500/15', texto: 'text-yellow-300' },
  sky: { borde: 'border-sky-600', fondo: 'bg-sky-500/15', texto: 'text-sky-300' },
  orange: { borde: 'border-orange-600', fondo: 'bg-orange-500/15', texto: 'text-orange-300' },
  indigo: { borde: 'border-indigo-600', fondo: 'bg-indigo-500/15', texto: 'text-indigo-300' },
  violet: { borde: 'border-violet-600', fondo: 'bg-violet-500/15', texto: 'text-violet-300' },
  emerald: { borde: 'border-emerald-600', fondo: 'bg-emerald-500/15', texto: 'text-emerald-300' },
  blue: { borde: 'border-blue-600', fondo: 'bg-blue-500/15', texto: 'text-blue-300' },
  slate: { borde: 'border-slate-500', fondo: 'bg-slate-500/15', texto: 'text-slate-300' },
  teal: { borde: 'border-teal-600', fondo: 'bg-teal-500/15', texto: 'text-teal-300' },
  red: { borde: 'border-red-600', fondo: 'bg-red-500/15', texto: 'text-red-300' },
  stone: { borde: 'border-stone-500', fondo: 'bg-stone-500/15', texto: 'text-stone-300' },
  cyan: { borde: 'border-cyan-600', fondo: 'bg-cyan-500/15', texto: 'text-cyan-300' },
  lime: { borde: 'border-lime-600', fondo: 'bg-lime-500/15', texto: 'text-lime-300' },
  pink: { borde: 'border-pink-600', fondo: 'bg-pink-500/15', texto: 'text-pink-300' },
  amber: { borde: 'border-amber-600', fondo: 'bg-amber-500/15', texto: 'text-amber-300' },
  fuchsia: { borde: 'border-fuchsia-600', fondo: 'bg-fuchsia-500/15', texto: 'text-fuchsia-300' },
  purple: { borde: 'border-purple-600', fondo: 'bg-purple-500/15', texto: 'text-purple-300' },
  rose: { borde: 'border-rose-600', fondo: 'bg-rose-500/15', texto: 'text-rose-300' },
  gray: { borde: 'border-gray-600', fondo: 'bg-gray-500/15', texto: 'text-gray-300' },
}

// ---------------- Utilidades compartidas por las vistas de Control de gastos ----------------
export const r2g = (n: number) => Math.round((Number(n) || 0) * 100) / 100
export const totalGasto = (g: any) => Number(g.total) || 0
export const pagadoGasto = (g: any) => Number(g.pagado) || 0
export const saldoGasto = (g: any) => r2g(totalGasto(g) - pagadoGasto(g))
export const estaPagadoGasto = (g: any) => g.estado === 'pagado' || (totalGasto(g) > 0 && saldoGasto(g) <= 0.009)
// Nombre que se muestra del tipo (personalizados usan su propio nombre)
export const etiquetaGasto = (g: any) => g.categoria === 'otro'
  ? (g.detalle?.nombre_categoria || g.tipo || 'Personalizado')
  : (g.categoria ? categoriaPorKey(g.categoria).label : (g.tipo || 'Cuenta por pagar'))

export const sumarMesesISO = (iso: string, m: number) => {
  // Mantiene el día (31 -> último día del mes si no existe)
  const [y, mo, d] = iso.split('-').map(Number)
  const base = new Date(y, mo - 1 + m, 1, 12)
  const ultimo = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate()
  base.setDate(Math.min(d, ultimo))
  return `${base.getFullYear()}-${String(base.getMonth() + 1).padStart(2, '0')}-${String(base.getDate()).padStart(2, '0')}`
}
export const mesSiguiente = (ym: string, n = 1) => sumarMesesISO(ym + '-01', n).slice(0, 7)

// ---------------- Préstamos ----------------
// Interés simple sobre el préstamo (como lo informa el banco: "pides 60,000 y pagas 66,000").
// Todo es editable; estas funciones solo dan los valores por defecto.
export type CuotaPrestamo = { fecha: string, monto: number, interes: number, pagada?: boolean }

export function cronogramaPrestamo(total: number, n: number, primeraFecha: string, interesTotal: number, cuotaFija?: number): CuotaPrestamo[] {
  const cant = Math.max(1, Math.min(120, Math.floor(n) || 1))
  if (!primeraFecha || !(total > 0)) return []
  const base = cuotaFija && cuotaFija > 0 ? r2g(cuotaFija) : Math.floor((total / cant) * 100) / 100
  const intBase = Math.floor(((interesTotal || 0) / cant) * 100) / 100
  return Array.from({ length: cant }, (_, i) => ({
    fecha: sumarMesesISO(primeraFecha, i),
    // La última cuota absorbe los céntimos para que cuadre con el total
    monto: i === cant - 1 && !(cuotaFija && cuotaFija > 0) ? r2g(total - base * (cant - 1)) : base,
    interes: i === cant - 1 ? r2g((interesTotal || 0) - intBase * (cant - 1)) : intBase,
  })).map(c => ({ ...c, pagada: c.fecha < hoyLocal() })) // si el préstamo empezó antes, las cuotas pasadas ya se pagaron
}
const hoyLocal = () => { const d = new Date(); return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10) }
