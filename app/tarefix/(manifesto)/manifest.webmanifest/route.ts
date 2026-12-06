// Mora no grupo (manifesto), e não direto na pasta do app, de propósito: o Next
// confunde a pasta manifest.webmanifest com o manifesto do site e põe o do
// BarberMeta (/manifest.webmanifest, abre o /dashboard) por cima do manifest
// dos layouts. O endereço continua o mesmo.
import { manifesto, respostaManifesto } from '@/lib/tarefix/manifesto'

// perto do banco (Supabase em us-west-2), como o resto do Tarefix
export const preferredRegion = 'pdx1'

// Manifesto do painel do dono.
export function GET() {
  return respostaManifesto(manifesto({ nome: 'Tarefix — Painel', nomeCurto: 'Tarefix', inicio: '/tarefix/painel' }))
}
