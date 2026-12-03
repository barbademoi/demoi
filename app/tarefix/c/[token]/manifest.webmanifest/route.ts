import { manifesto, respostaManifesto } from '@/lib/tarefix/manifesto'
import { marcaDoLink } from '@/lib/tarefix/marcaDoLink'

// perto do banco (Supabase em us-west-2), como o resto do Tarefix
export const preferredRegion = 'pdx1'

// Manifesto do colaborador: o ícone na tela inicial abre direto no link dele.
// Só consulta qual produto a empresa usa (para o nome e o ícone).
export async function GET(_: Request, { params }: { params: { token: string } }) {
  if (!/^[a-f0-9]{32,128}$/i.test(params.token)) return new Response('Not found', { status: 404 })
  const inicio = `/tarefix/c/${params.token}`
  // conta só Extrafix ou barbeiro que só vende: ícone e nome do Extrafix no celular dele
  // (abre com ?app=extrafix: assim a tela reconhece o atalho antigo, do Tarefix, e pede para trocar)
  if (await marcaDoLink(params.token) === 'extrafix') return respostaManifesto(manifesto({ nome: 'Extrafix', nomeCurto: 'Extrafix', inicio, marca: 'extrafix', abrirCom: '?app=extrafix' }))
  return respostaManifesto(manifesto({ nome: 'Tarefix — Minhas tarefas', nomeCurto: 'Tarefix', inicio }))
}
