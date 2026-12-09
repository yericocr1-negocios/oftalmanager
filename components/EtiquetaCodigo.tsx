'use client'
import { useEffect, useRef, useState } from 'react'
import { valorBarras } from '../lib/productos'

/** Muestra el código de barras y el QR de un producto (generados automáticamente) y permite imprimir la etiqueta. */
export default function EtiquetaCodigo({ producto }: { producto: any }) {
  const svgRef = useRef<SVGSVGElement>(null)
  const [qr, setQr] = useState('')
  const [error, setError] = useState('')
  const barras = valorBarras(producto)
  const codigoQr = String(producto?.codigo || barras)

  useEffect(() => {
    if (!barras) return
    ;(async () => {
      try {
        const JsBarcode = (await import('jsbarcode')).default
        if (svgRef.current) {
          JsBarcode(svgRef.current, barras, { format: 'CODE128', height: 60, fontSize: 14, margin: 8, background: '#ffffff' })
        }
        const QRCode = (await import('qrcode')).default
        setQr(await QRCode.toDataURL(codigoQr, { margin: 1, width: 160 }))
        setError('')
      } catch (e: any) {
        setError('No se pudo generar el código: ' + (e?.message || e))
      }
    })()
  }, [barras, codigoQr])

  const imprimir = () => {
    const svg = svgRef.current ? new XMLSerializer().serializeToString(svgRef.current) : ''
    const w = window.open('', '_blank', 'width=420,height=360')
    if (!w) return
    const nombre = String(producto?.nombre || '').replace(/</g, '&lt;')
    w.document.write(`<html><head><title>Etiqueta ${codigoQr}</title></head>
      <body style="font-family:sans-serif;text-align:center;margin:12px">
        <div style="font-size:13px;font-weight:bold;margin-bottom:4px">${nombre}</div>
        <div style="display:flex;align-items:center;justify-content:center;gap:12px">
          <div>${svg}</div>${qr ? `<img src="${qr}" width="110" height="110"/>` : ''}
        </div>
        <script>window.onload=function(){window.print()}</script>
      </body></html>`)
    w.document.close()
  }

  if (!barras) return <p className="text-xs text-gray-500">Este producto aún no tiene código. Ejecuta el SQL 06 o guarda el producto de nuevo.</p>

  return (
    <div className="bg-gray-800 rounded-lg p-4">
      <div className="flex flex-wrap items-center gap-4">
        <div className="bg-white rounded p-1"><svg ref={svgRef} /></div>
        {qr && <img src={qr} alt={'QR ' + codigoQr} className="w-28 h-28 bg-white rounded p-1" />}
      </div>
      {error && <p className="text-xs text-red-400 mt-2">{error}</p>}
      <button onClick={imprimir} className="mt-3 bg-gray-700 hover:bg-gray-600 text-white px-3 py-2 rounded-lg text-xs">🖨 Imprimir etiqueta</button>
    </div>
  )
}
