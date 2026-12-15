'use client'
// Confeti + mensaje cuando se paga una deuda o se cobra una cuota. Sin librerías externas.
import { useEffect, useState } from 'react'

const COLORES = ['#22c55e', '#4ade80', '#facc15', '#38bdf8', '#a78bfa', '#f472b6', '#fb923c']

export default function Celebracion({ mensaje, detalle, onFin }: { mensaje: string, detalle?: string, onFin: () => void }) {
  useEffect(() => { const t = setTimeout(onFin, 2800); return () => clearTimeout(t) }, [onFin])

  const [piezas] = useState(() => Array.from({ length: 90 }, (_, i) => ({
    left: Math.random() * 100,
    delay: Math.random() * 0.5,
    dur: 1.6 + Math.random() * 1.2,
    color: COLORES[i % COLORES.length],
    size: 6 + Math.random() * 8,
    giro: Math.random() * 720 - 360,
    deriva: Math.random() * 160 - 80,
    redondo: Math.random() > 0.6,
  })))

  return (
    <div className="fixed inset-0 z-[60] pointer-events-none overflow-hidden">
      <style>{`
        @keyframes caer { 0% { transform: translate3d(0,-10vh,0) rotate(0deg); opacity: 1 } 100% { transform: translate3d(var(--dx),105vh,0) rotate(var(--giro)); opacity: .9 } }
        @keyframes aparecer { 0% { transform: scale(.4); opacity: 0 } 55% { transform: scale(1.12); opacity: 1 } 100% { transform: scale(1); opacity: 1 } }
        @keyframes brillo { 0%,100% { box-shadow: 0 0 0 0 rgba(34,197,94,.55) } 50% { box-shadow: 0 0 60px 18px rgba(34,197,94,.35) } }
      `}</style>
      {piezas.map((p, i) => (
        <span key={i} style={{
          position: 'absolute', top: 0, left: p.left + '%', width: p.size, height: p.redondo ? p.size : p.size * 0.45,
          background: p.color, borderRadius: p.redondo ? '50%' : 2,
          animation: `caer ${p.dur}s ${p.delay}s cubic-bezier(.25,.6,.45,1) forwards`,
          ['--dx' as any]: p.deriva + 'px', ['--giro' as any]: p.giro + 'deg',
        }} />
      ))}
      <div className="absolute inset-0 flex items-center justify-center">
        <div className="bg-gray-900/95 border border-green-500 rounded-2xl px-8 py-6 text-center" style={{ animation: 'aparecer .5s ease-out forwards, brillo 1.4s ease-in-out 2' }}>
          <p className="text-5xl mb-2">🎉</p>
          <p className="text-xl font-bold text-green-400">{mensaje}</p>
          {detalle && <p className="text-sm text-gray-300 mt-1">{detalle}</p>}
        </div>
      </div>
    </div>
  )
}
