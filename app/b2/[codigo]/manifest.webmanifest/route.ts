import { respostaManifesto } from '@/lib/bm2/manifesto'

/** Manifesto do link do barbeiro no 2.0: o ícone abre direto a tela dele. */
export function GET(_req: Request, { params }: { params: { codigo: string } }) {
  const codigo = String(params.codigo ?? '').slice(0, 80)
  const inicio = `/b2/${encodeURIComponent(codigo)}`
  return respostaManifesto({ nome: 'BarberMeta', inicio, escopo: inicio })
}
