// Lado navegador: prepara la foto/PDF y llama a las rutas /api/ia/* con la sesión del usuario.
import { supabase } from './supabase'

export type ArchivoIA = { mimeType: string, data: string }

const LIMITE_PDF = 3.2 * 1024 * 1024 // Vercel acepta hasta 4.5 MB por petición (base64 crece ~33%)

const leerBase64 = (blob: Blob) => new Promise<string>((ok, mal) => {
  const r = new FileReader()
  r.onload = () => ok(String(r.result).split(',')[1] || '')
  r.onerror = () => mal(new Error('No se pudo leer el archivo'))
  r.readAsDataURL(blob)
})

// Las fotos del celular pesan mucho: se reducen a 2000 px y JPEG antes de enviarlas
export async function prepararArchivo(file: File): Promise<ArchivoIA> {
  if (file.type === 'application/pdf') {
    if (file.size > LIMITE_PDF) throw new Error('El PDF pesa más de 3 MB. Sube una foto o un PDF más liviano.')
    return { mimeType: 'application/pdf', data: await leerBase64(file) }
  }
  if (!file.type.startsWith('image/')) throw new Error('Sube una imagen o un PDF')
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((ok, mal) => {
      const i = new Image(); i.onload = () => ok(i); i.onerror = () => mal(new Error('No se pudo abrir la imagen (si es HEIC, conviértela a JPG)')); i.src = url
    })
    const max = 2000
    const escala = Math.min(1, max / Math.max(img.width, img.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(img.width * escala); canvas.height = Math.round(img.height * escala)
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob>((ok) => canvas.toBlob(b => ok(b!), 'image/jpeg', 0.85))
    return { mimeType: 'image/jpeg', data: await leerBase64(blob) }
  } finally {
    URL.revokeObjectURL(url)
  }
}

export async function llamarIA<T = any>(ruta: string, body: any): Promise<T> {
  const { data: { session } } = await supabase.auth.getSession()
  if (!session) throw new Error('Tu sesión venció. Vuelve a iniciar sesión.')
  const r = await fetch(ruta, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify(body),
  })
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j?.error || `Error ${r.status}`)
  return j
}
