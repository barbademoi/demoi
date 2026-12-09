import { respostaManifesto } from '@/lib/bm2/manifesto'

/** Manifesto do painel do 2.0 (público no middleware: o Safari busca sem sessão). */
export function GET() {
  return respostaManifesto({ nome: 'BarberMeta 2.0', inicio: '/v2', escopo: '/v2' })
}
