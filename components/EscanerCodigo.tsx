'use client'
import { useEffect, useRef, useState } from 'react'

/**
 * Campo para agregar productos por código.
 * - Lector USB: funciona como un teclado que escribe el código y presiona Enter.
 * - Digitar a mano: escribir el código y presionar Enter.
 * - Cámara: botón 📷 que abre la cámara y lee código de barras o QR.
 * onCodigo debe devolver true si encontró el producto (para mostrar el aviso si no).
 */
export default function EscanerCodigo({ onCodigo, placeholder = 'Escanea o escribe el código y presiona Enter' }: {
  onCodigo: (codigo: string) => boolean
  placeholder?: string
}) {
  const [texto, setTexto] = useState('')
  const [aviso, setAviso] = useState('')
  const [camara, setCamara] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const procesar = (codigo: string) => {
    const c = codigo.trim()
    if (!c) return
    const ok = onCodigo(c)
    setAviso(ok ? '' : `No se encontró ningún producto con el código "${c}"`)
    setTexto('')
    inputRef.current?.focus()
  }

  return (
    <div>
      <div className="flex gap-2">
        <input
          ref={inputRef}
          type="text"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); procesar(texto) } }}
          placeholder={placeholder}
          className="flex-1 bg-gray-900 border border-gray-700 rounded-lg px-3 py-2 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500"
        />
        <button type="button" onClick={() => procesar(texto)} className="bg-gray-700 hover:bg-gray-600 text-white px-3 py-2 rounded-lg text-xs">Agregar</button>
        <button type="button" onClick={() => setCamara(true)} title="Escanear con cámara" className="bg-blue-600 hover:bg-blue-700 text-white px-3 py-2 rounded-lg text-sm">📷</button>
      </div>
      {aviso && <p className="text-xs text-red-400 mt-1">{aviso}</p>}
      {camara && <CamaraModal onLeido={(c) => { setCamara(false); procesar(c) }} onCerrar={() => setCamara(false)} />}
    </div>
  )
}

function CamaraModal({ onLeido, onCerrar }: { onLeido: (c: string) => void, onCerrar: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let controls: any = null
    let terminado = false
    ;(async () => {
      try {
        const { BrowserMultiFormatReader } = await import('@zxing/browser')
        const reader = new BrowserMultiFormatReader()
        controls = await reader.decodeFromConstraints(
          { video: { facingMode: 'environment' } },
          videoRef.current!,
          (result) => {
            if (result && !terminado) {
              terminado = true
              controls?.stop()
              onLeido(result.getText())
            }
          }
        )
        if (terminado) controls.stop()
      } catch (e: any) {
        setError(e?.name === 'NotAllowedError'
          ? 'No se dio permiso para usar la cámara.'
          : 'No se pudo abrir la cámara: ' + (e?.message || e))
      }
    })()
    return () => { terminado = true; controls?.stop() }
  }, [])

  return (
    <div className="fixed inset-0 bg-black bg-opacity-80 flex items-center justify-center z-[60] p-4">
      <div className="bg-gray-900 border border-gray-700 rounded-xl p-4 w-full max-w-md">
        <div className="flex justify-between items-center mb-3">
          <h3 className="font-semibold text-sm">Apunta al código de barras o QR</h3>
          <button onClick={onCerrar} className="text-gray-400 hover:text-white text-xl">✕</button>
        </div>
        {error
          ? <p className="text-sm text-red-400 py-8 text-center">{error}</p>
          : <video ref={videoRef} className="w-full rounded-lg bg-black aspect-video object-cover" muted playsInline />}
      </div>
    </div>
  )
}
