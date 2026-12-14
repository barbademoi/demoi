import { NextResponse } from 'next/server'
import { quemEhDonoBm2 } from '@/lib/bm2/servidor'
import { lerPlanilhaCrua } from '@/lib/bm2/arquivoSistema'
import { lerContatosDaPlanilha } from '@/lib/bm2/contatos'
import { salvarContatos } from '@/lib/bm2/disparosServidor'
import { createAdminClient } from '@/lib/supabase/admin'

/**
 * BarberMeta 2.0 · Mensagens: lê a lista de clientes com telefone exportada
 * do sistema de gestão (Excel, CSV ou PDF) e guarda os telefones da
 * barbearia. Sem IA. O mesmo telefone atualiza; quem pediu para sair
 * continua fora das listas.
 */
export const dynamic = 'force-dynamic'
export const maxDuration = 60
export const preferredRegion = 'pdx1'

const MAX_BYTES = 4_400_000
/** Lista grande de clientes: com folga para uma barbearia de rede. */
const MAX_CONTATOS = 20_000

export async function POST(request: Request) {
  const quem = await quemEhDonoBm2()
  if (!quem.ok) return NextResponse.json({ error: quem.erro }, { status: quem.status })
  if (Number(request.headers.get('content-length') ?? 0) > MAX_BYTES) {
    return NextResponse.json({ error: 'O arquivo passa de 4 MB. Exporte em CSV (fica bem menor).' }, { status: 413 })
  }
  const buf = Buffer.from(await request.arrayBuffer())
  if (buf.length === 0) return NextResponse.json({ error: 'Faltou o arquivo.' }, { status: 400 })
  if (buf.length > MAX_BYTES) return NextResponse.json({ error: 'O arquivo passa de 4 MB. Exporte em CSV (fica bem menor).' }, { status: 413 })

  const planilha = await lerPlanilhaCrua(buf)
  if ('erro' in planilha) return NextResponse.json({ error: planilha.erro }, { status: 400 })
  const lido = lerContatosDaPlanilha(planilha.abas)
  if ('erro' in lido) return NextResponse.json({ error: lido.erro }, { status: 422 })
  if (lido.contatos.length > MAX_CONTATOS) {
    return NextResponse.json({ error: `A lista tem ${lido.contatos.length} clientes, passa do limite de ${MAX_CONTATOS}.` }, { status: 422 })
  }

  try {
    const r = await salvarContatos(createAdminClient(), quem.barbearia.id, lido.contatos)
    return NextResponse.json({
      contatos: lido.contatos.length,
      novos: r.novos,
      atualizados: r.atualizados,
      semTelefone: lido.semTelefone,
      repetidos: lido.repetidos,
    })
  } catch {
    return NextResponse.json({ error: 'Não deu para guardar os telefones agora. Tente de novo.' }, { status: 500 })
  }
}
