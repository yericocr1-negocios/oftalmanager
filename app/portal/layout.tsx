import type { Metadata } from 'next'

// Páginas privadas por enlace: que no las indexen buscadores ni se filtre el token como "referer".
export const metadata: Metadata = {
  title: 'Mi portal',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
}

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return children
}
