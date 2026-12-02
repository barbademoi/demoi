/**
 * Link de vídeo colado pelo admin → como mostrar na página.
 * YouTube, Vimeo, Loom e Google Drive viram player embutido; arquivo de vídeo
 * (.mp4, .webm, .mov) toca direto; o resto vira um botão "Assistir".
 */
export type Video = { tipo: 'iframe' | 'arquivo' | 'link'; src: string }

export function videoDoLink(url: string | null | undefined): Video | null {
  const u = (url ?? '').trim()
  if (!/^https?:\/\//i.test(u)) return null
  let m = /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([\w-]{6,})/i.exec(u)
  if (m) return { tipo: 'iframe', src: `https://www.youtube-nocookie.com/embed/${m[1]}?rel=0` }
  m = /vimeo\.com\/(?:video\/)?(\d+)/i.exec(u)
  if (m) return { tipo: 'iframe', src: `https://player.vimeo.com/video/${m[1]}` }
  m = /loom\.com\/(?:share|embed)\/([\w-]+)/i.exec(u)
  if (m) return { tipo: 'iframe', src: `https://www.loom.com/embed/${m[1]}` }
  m = /drive\.google\.com\/file\/d\/([\w-]+)/i.exec(u)
  if (m) return { tipo: 'iframe', src: `https://drive.google.com/file/d/${m[1]}/preview` }
  if (/\.(mp4|webm|mov|m4v)(\?|#|$)/i.test(u)) return { tipo: 'arquivo', src: u }
  return { tipo: 'link', src: u }
}
