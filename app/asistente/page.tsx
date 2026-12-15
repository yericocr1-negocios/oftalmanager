'use client'
// ASISTENTE VIRTUAL: chatbot que responde preguntas sobre la empresa usando sus datos reales.
import { useEffect, useRef, useState } from 'react'
import Sidebar from '../../components/Sidebar'
import { llamarIA } from '../../lib/ia'

type Msg = { role: 'user' | 'model', text: string, error?: boolean }

const SUGERENCIAS = [
  '¿Cuándo fue la última vez que compró el cliente …?',
  '¿Cuántas cuotas por cobrar le faltan a …?',
  '¿Cuánto vendió cada vendedor este mes?',
  '¿Cuánto facturamos por sucursal en lo que va del año?',
  '¿Qué cuotas están atrasadas?',
  '¿Qué gastos tengo que pagar esta semana?',
  '¿Cuáles fueron los 10 productos más vendidos el mes pasado?',
  '¿Cuánto entró y salió de caja hoy?',
]

const CLAVE = 'oftal-asistente-chat'

// Markdown sencillo: **negrita**, listas, tablas y saltos de línea
function Markdown({ texto }: { texto: string }) {
  const lineas = texto.split('\n')
  const bloques: React.ReactNode[] = []
  const inline = (s: string, k: number) => (
    <span key={k}>{s.split(/(\*\*[^*]+\*\*)/g).map((p, i) => p.startsWith('**') && p.endsWith('**') ? <b key={i} className="text-white">{p.slice(2, -2)}</b> : p)}</span>
  )
  for (let i = 0; i < lineas.length; i++) {
    const l = lineas[i]
    if (/^\s*\|.*\|\s*$/.test(l)) {
      const filas: string[][] = []
      while (i < lineas.length && /^\s*\|.*\|\s*$/.test(lineas[i])) {
        if (!/^\s*\|[\s:|-]+\|\s*$/.test(lineas[i])) filas.push(lineas[i].trim().slice(1, -1).split('|').map(c => c.trim()))
        i++
      }
      i--
      bloques.push(
        <div key={'t' + i} className="overflow-x-auto my-2">
          <table className="text-xs border-collapse">
            <tbody>{filas.map((f, r) => <tr key={r} className={r === 0 ? 'bg-gray-700/60 font-semibold' : 'border-t border-gray-700'}>{f.map((c, j) => <td key={j} className="px-2 py-1 whitespace-nowrap">{inline(c, j)}</td>)}</tr>)}</tbody>
          </table>
        </div>
      )
    } else if (/^\s*([-*•]|\d+\.)\s+/.test(l)) {
      bloques.push(<div key={i} className="flex gap-2 pl-1"><span className="text-blue-400">•</span><span>{inline(l.replace(/^\s*([-*•]|\d+\.)\s+/, ''), 0)}</span></div>)
    } else if (/^#{1,4}\s/.test(l)) {
      bloques.push(<p key={i} className="font-semibold text-white mt-2">{l.replace(/^#+\s/, '')}</p>)
    } else if (l.trim() === '') {
      bloques.push(<div key={i} className="h-2" />)
    } else {
      bloques.push(<p key={i}>{inline(l, 0)}</p>)
    }
  }
  return <div className="space-y-0.5">{bloques}</div>
}

export default function Asistente() {
  const [menuAbierto, setMenuAbierto] = useState(false)
  const [mensajes, setMensajes] = useState<Msg[]>([])
  const [texto, setTexto] = useState('')
  const [pensando, setPensando] = useState(false)
  const finRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    try { const g = sessionStorage.getItem(CLAVE); if (g) setMensajes(JSON.parse(g)) } catch {}
  }, [])
  useEffect(() => {
    try { sessionStorage.setItem(CLAVE, JSON.stringify(mensajes.slice(-40))) } catch {}
    finRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [mensajes, pensando])

  const enviar = async (pregunta?: string) => {
    const q = (pregunta ?? texto).trim()
    if (!q || pensando) return
    const historial: Msg[] = [...mensajes.filter(m => !m.error), { role: 'user', text: q }]
    setMensajes([...mensajes, { role: 'user', text: q }])
    setTexto('')
    setPensando(true)
    try {
      const { respuesta } = await llamarIA<{ respuesta: string }>('/api/ia/asistente', { mensajes: historial.map(m => ({ role: m.role, text: m.text })) })
      setMensajes(prev => [...prev, { role: 'model', text: respuesta }])
    } catch (e: any) {
      setMensajes(prev => [...prev, { role: 'model', text: '⚠ ' + (e?.message || 'No pude responder'), error: true }])
    } finally {
      setPensando(false)
      inputRef.current?.focus()
    }
  }

  return (
    <div className="flex h-screen bg-gray-950 text-white">
      <Sidebar menuAbierto={menuAbierto} setMenuAbierto={setMenuAbierto} />
      <div className="flex-1 flex flex-col min-w-0">
        <div className="border-b border-gray-800 px-4 md:px-8 py-4 flex justify-between items-center">
          <div className="flex items-center gap-3">
            <button onClick={() => setMenuAbierto(!menuAbierto)} className="md:hidden text-gray-400 hover:text-white text-xl">☰</button>
            <div className="w-10 h-10 rounded-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center text-xl">🤖</div>
            <div>
              <h2 className="text-lg font-semibold">Asistente virtual</h2>
              <p className="text-xs text-gray-400">Pregúntale sobre tus clientes, ventas, cobranzas, gastos e inventario</p>
            </div>
          </div>
          {mensajes.length > 0 && <button onClick={() => setMensajes([])} className="text-xs text-gray-400 hover:text-white bg-gray-800 px-3 py-1.5 rounded-lg">🗑 Nueva conversación</button>}
        </div>

        <div className="flex-1 overflow-y-auto px-4 md:px-8 py-6">
          <div className="max-w-3xl mx-auto space-y-4">
            {mensajes.length === 0 && (
              <div className="text-center py-8">
                <p className="text-5xl mb-3">👋</p>
                <p className="text-lg font-semibold">¡Hola! Soy tu asistente.</p>
                <p className="text-sm text-gray-400 mb-6">Consulto la información de tu empresa en tiempo real. Prueba con:</p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-left">
                  {SUGERENCIAS.map(s => (
                    <button key={s} onClick={() => s.includes('…') ? (setTexto(s.replace('…', '').replace('?', '').trim() + ' '), inputRef.current?.focus()) : enviar(s)} className="bg-gray-900 border border-gray-800 hover:border-blue-600 rounded-xl px-4 py-3 text-sm text-gray-300 transition-colors">{s}</button>
                  ))}
                </div>
              </div>
            )}
            {mensajes.map((m, i) => (
              <div key={i} className={'flex ' + (m.role === 'user' ? 'justify-end' : 'justify-start')}>
                {m.role === 'model' && <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center text-sm mr-2 flex-shrink-0">🤖</div>}
                <div className={'max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ' + (m.role === 'user' ? 'bg-blue-600 text-white rounded-br-md whitespace-pre-wrap' : m.error ? 'bg-red-950 border border-red-800 text-red-200 rounded-bl-md' : 'bg-gray-900 border border-gray-800 text-gray-200 rounded-bl-md')}>
                  {m.role === 'user' ? m.text : <Markdown texto={m.text} />}
                </div>
              </div>
            ))}
            {pensando && (
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-500 to-purple-600 flex items-center justify-center text-sm">🤖</div>
                <div className="bg-gray-900 border border-gray-800 rounded-2xl px-4 py-3 flex gap-1">
                  {[0, 1, 2].map(i => <span key={i} className="w-2 h-2 bg-gray-400 rounded-full animate-bounce" style={{ animationDelay: i * 0.15 + 's' }} />)}
                </div>
              </div>
            )}
            <div ref={finRef} />
          </div>
        </div>

        <div className="border-t border-gray-800 px-4 md:px-8 py-3">
          <div className="max-w-3xl mx-auto flex gap-2 items-end">
            <textarea ref={inputRef} value={texto} rows={1} placeholder="Escribe tu pregunta... (Enter para enviar)"
              onChange={e => setTexto(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); enviar() } }}
              className="flex-1 resize-none bg-gray-900 border border-gray-700 rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-blue-500 max-h-40" />
            <button onClick={() => enviar()} disabled={pensando || !texto.trim()} className="bg-blue-600 hover:bg-blue-700 disabled:opacity-40 px-4 py-3 rounded-xl text-sm font-medium">Enviar ➤</button>
          </div>
          <p className="max-w-3xl mx-auto text-[10px] text-gray-600 mt-1">Responde con Gemini usando solo los datos que tu usuario tiene permiso de ver. Verifica las cifras importantes.</p>
        </div>
      </div>
    </div>
  )
}
