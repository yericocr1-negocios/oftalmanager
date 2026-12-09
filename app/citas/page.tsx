// Enlace antiguo sin empresa: cada óptica/clínica ahora tiene su propio enlace (/citas/<codigo>).
export default function CitasSinEmpresa() {
  return (
    <div className="min-h-screen bg-gray-950 flex items-center justify-center p-4 text-center">
      <div>
        <p className="text-4xl mb-3">📅</p>
        <p className="text-gray-300">Para agendar una cita usa el enlace que te compartió tu óptica o clínica.</p>
        <p className="text-gray-500 text-sm mt-2">Este enlace general ya no está disponible.</p>
      </div>
    </div>
  )
}
