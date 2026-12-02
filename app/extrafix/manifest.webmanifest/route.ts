import { manifesto, respostaManifesto } from '@/lib/tarefix/manifesto'

// Manifesto do dono do Extrafix: o ícone na tela inicial abre o login (que leva ao painel).
export function GET() {
  return respostaManifesto(manifesto({ nome: 'Extrafix', nomeCurto: 'Extrafix', inicio: '/extrafix/entrar', marca: 'extrafix' }))
}
