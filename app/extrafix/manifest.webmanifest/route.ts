import { manifesto, respostaManifesto } from '@/lib/tarefix/manifesto'

// Manifesto do dono do Extrafix: o ícone na tela inicial abre o login (que leva ao painel).
// ?inicio=app: o app Extrafix de quem também usa o Tarefix (abre /extrafix/app).
export function GET(req: Request) {
  const app = new URL(req.url).searchParams.get('inicio') === 'app'
  return respostaManifesto(manifesto({ nome: 'Extrafix', nomeCurto: 'Extrafix', inicio: app ? '/extrafix/app' : '/extrafix/entrar', marca: 'extrafix' }))
}
