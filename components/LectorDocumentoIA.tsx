'use client'
// Botones "Subir imagen" y "Tomar foto": la IA (Gemini) lee el documento y devuelve los datos.
// Los datos solo rellenan el formulario; el usuario los revisa y edita antes de guardar.
import { useRef, useState } from 'react'
import { prepararArchivo, llamarIA } from '../lib/ia'

export default function LectorDocumentoIA({ tipo, onDatos, titulo }: {
  tipo: 'envio' | 'venta', onDatos: (datos: any) => void, titulo?: string
}) {
  const subirRef = useRef<HTMLInputElement>(null)
  const camaraRef = useRef<HTMLInputElement>(null)
  const [leyendo, setLeyendo] = useState(false)
  const [error, setError] = useState('')
  const [preview, setPreview] = useState<string | null>(null)
  const [listo, setListo] = useState(false)

  const procesar = async (file?: File | null) => {
    if (!file) return
    setError(''); setListo(false); setLeyendo(true)
    setPreview(file.type.startsWith('image/') ? URL.createObjectURL(file) : null)
    try {
      const archivo = await prepararArchivo(file)
      const { datos } = await llamarIA<{ datos: any }>('/api/ia/extraer', { tipo, archivo })
      onDatos(datos || {})
      setListo(true)
    } catch (e: any) {
      setError(e?.message || 'No se pudo leer el documento')
    } finally {
      setLeyendo(false)
      if (subirRef.current) subirRef.current.value = ''
      if (camaraRef.current) camaraRef.current.value = ''
    }
  }

  return (
    <div className="bg-gradient-to-r from-indigo-950 to-purple-950 border border-indigo-800 rounded-xl p-3">
      <div className="flex flex-wrap items-center gap-3">
        {preview && <img src={preview} alt="documento" className="w-12 h-12 object-cover rounded-lg border border-indigo-700" />}
        <div className="flex-1 min-w-48">
          <p className="text-sm font-semibold text-indigo-200">✨ {titulo || 'Rellenar con IA'}</p>
          <p className="text-[11px] text-indigo-300/80">
            {leyendo ? 'Leyendo el documento con Gemini…' : listo ? '✓ Datos cargados. Revísalos y corrige lo que haga falta antes de guardar.' : 'Sube una imagen o toma una foto del documento y la IA llena los campos.'}
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" disabled={leyendo} onClick={() => subirRef.current?.click()} className="bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 text-white px-3 py-2 rounded-lg text-xs">📎 Subir imagen</button>
          <button type="button" disabled={leyendo} onClick={() => camaraRef.current?.click()} className="bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white px-3 py-2 rounded-lg text-xs">📷 Tomar foto</button>
        </div>
      </div>
      {leyendo && <div className="mt-2 h-1 rounded bg-indigo-900 overflow-hidden"><div className="h-full w-1/3 bg-indigo-400 animate-pulse" /></div>}
      {error && <p className="mt-2 text-xs text-red-300">⚠ {error}</p>}
      <input ref={subirRef} type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => procesar(e.target.files?.[0])} />
      <input ref={camaraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => procesar(e.target.files?.[0])} />
    </div>
  )
}
