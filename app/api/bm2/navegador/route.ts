import { NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { quemEhDonoBm2 } from '@/lib/bm2/servidor'
import { usuarioEhAdminFire } from '@/lib/centralVendas/adminFire'
import {
  NAVEGADOR_SO_ADMIN, ErroNavegador, navegadorConfigurado, criarContexto, abrirSessao, liberarSessao, linkAoVivo,
  irPara, voltar, digitar, lerPagina, esperarPagina, printDaTela, lerEstado, gravarEstado, conexaoGuardada,
  camposDaConexao, type Conexao, type LinhaNavegador, type PaginaLida,
} from '@/lib/bm2/navegador'
import { ajustarPeriodo, enderecoValido, paginaParaArquivo, dominioDe } from '@/lib/bm2/navegadorPagina'

/**
 * BarberMeta 2.0 · navegador na nuvem (teste, só o admin).
 *
 *   estado     o que já está configurado e se há navegador aberto
 *   abrir      abre o navegador no endereço que o dono digitou (10 min)
 *   ir/voltar  muda de página no navegador aberto
 *   digitar    escreve no campo selecionado (o teclado do celular não abre
 *              dentro do ao vivo); o texto não é gravado nem registrado
 *   tela       o link do ao vivo de novo (quando o site abre outra aba)
 *   ler        lê a página que está aberta, guarda o endereço como "o
 *              relatório" e fecha o navegador
 *   atualizar  abre o relatório guardado, já logado, com as datas do mês, lê
 *              e fecha; se pedir login, devolve o ao vivo para o dono entrar
 *   fechar     fecha o navegador
 *
 * A leitura volta como um "arquivo" (tabela HTML com o texto da página) que a
 * tela manda para /api/bm2/ler, o mesmo caminho do arquivo exportado: é lá
 * que a leitura conta no limite do dia.
 */
export const dynamic = 'force-dynamic'
export const maxDuration = 60
export const preferredRegion = 'iad1'

const MINUTOS_ABRIR = 10
const MINUTOS_ATUALIZAR = 8

type Corpo = {
  acao?: string
  url?: string
  texto?: string
  tecla?: string
  largura?: number
  altura?: number
  inicioIso?: string
  ateIso?: string
}

export async function POST(request: Request) {
  const quem = await quemEhDonoBm2()
  if (!quem.ok) return NextResponse.json({ error: quem.erro }, { status: quem.status })
  if (NAVEGADOR_SO_ADMIN) {
    const { data: { user } } = await createClient().auth.getUser()
    if (!(await usuarioEhAdminFire(user))) return NextResponse.json({ error: 'Ainda em teste.' }, { status: 403 })
  }

  let corpo: Corpo
  try {
    corpo = await request.json()
  } catch {
    return NextResponse.json({ error: 'Pedido inválido.' }, { status: 400 })
  }

  const barbeariaId = quem.barbearia.id
  const acao = String(corpo.acao ?? '')

  if (acao === 'estado') {
    const l = await lerEstado(barbeariaId)
    const aberta = conexaoGuardada(l)
    let aoVivo: string | null = null
    if (aberta) aoVivo = await linkAoVivo(aberta.sessaoId).catch(() => null)
    return NextResponse.json({
      ligado: navegadorConfigurado(),
      relatorio: l?.relatorio_url ? { titulo: l.relatorio_titulo ?? '', site: dominioDe(l.relatorio_url), em: l.relatorio_em } : null,
      endereco: l?.endereco_inicial ?? '',
      aoVivo,
    })
  }

  if (!navegadorConfigurado()) {
    return NextResponse.json({ error: 'O navegador na nuvem ainda não está ligado no servidor.' }, { status: 503 })
  }

  try {
    const l = await lerEstado(barbeariaId)

    if (acao === 'fechar') {
      await fecharSeAberta(barbeariaId, l)
      return NextResponse.json({ ok: true })
    }

    if (acao === 'abrir') {
      const url = enderecoValido(String(corpo.url ?? ''))
      if (!url) return NextResponse.json({ error: 'Confira o endereço do sistema (ex.: agendas.link).' }, { status: 400 })
      await fecharSeAberta(barbeariaId, l)
      const contexto = l?.contexto_id ?? (await criarContexto())
      const c = await abrirSessao({
        contextoId: contexto, barbeariaId, largura: Number(corpo.largura), altura: Number(corpo.altura), minutos: MINUTOS_ABRIR,
      })
      await gravarEstado(barbeariaId, { contexto_id: contexto, endereco_inicial: url, ...camposDaConexao(c) })
      await irPara(c, url)
      return NextResponse.json({ aoVivo: await linkAoVivo(c.sessaoId) })
    }

    if (acao === 'atualizar') {
      if (!l?.relatorio_url || !l.contexto_id) {
        return NextResponse.json({ error: 'Escolha o relatório primeiro.' }, { status: 400 })
      }
      await fecharSeAberta(barbeariaId, l)
      const ciclo = corpo.inicioIso && corpo.ateIso ? { inicioIso: String(corpo.inicioIso), ateIso: String(corpo.ateIso) } : null
      const url = ajustarPeriodo(l.relatorio_url, ciclo)
      const c = await abrirSessao({
        contextoId: l.contexto_id, barbeariaId, largura: Number(corpo.largura), altura: Number(corpo.altura), minutos: MINUTOS_ATUALIZAR,
      })
      await gravarEstado(barbeariaId, camposDaConexao(c))
      await irPara(c, url)
      const pagina = await esperarPagina(c)
      if (pagina.pedeLogin) {
        // Fica aberto para o dono entrar; depois ele toca em "Ler esta página".
        return NextResponse.json({ precisaLogin: true, aoVivo: await linkAoVivo(c.sessaoId) })
      }
      return NextResponse.json(await entregar(barbeariaId, c, pagina))
    }

    // Daqui para baixo: precisa do navegador aberto.
    const c = conexaoGuardada(l)
    if (!c) return NextResponse.json({ error: 'O navegador fechou. Abra de novo.', fechado: true }, { status: 409 })

    if (acao === 'ir') {
      const url = enderecoValido(String(corpo.url ?? ''))
      if (!url) return NextResponse.json({ error: 'Confira o endereço.' }, { status: 400 })
      await irPara(c, url)
      return NextResponse.json({ aoVivo: await linkAoVivo(c.sessaoId) })
    }

    if (acao === 'voltar') {
      await voltar(c)
      return NextResponse.json({ aoVivo: await linkAoVivo(c.sessaoId) })
    }

    if (acao === 'tela') {
      return NextResponse.json({ aoVivo: await linkAoVivo(c.sessaoId) })
    }

    if (acao === 'digitar') {
      const texto = String(corpo.texto ?? '').slice(0, 300)
      const tecla = corpo.tecla === 'Enter' || corpo.tecla === 'Tab' || corpo.tecla === 'Backspace' ? corpo.tecla : undefined
      if (!texto && !tecla) return NextResponse.json({ error: 'Escreva algo.' }, { status: 400 })
      const ok = await digitar(c, texto, tecla)
      if (!ok) return NextResponse.json({ error: 'Toque primeiro no campo, lá no navegador, e escreva de novo.' }, { status: 409 })
      return NextResponse.json({ ok: true })
    }

    if (acao === 'ler') {
      const pagina = await lerPagina(c)
      if (pagina.pedeLogin && pagina.valores === 0) {
        return NextResponse.json({ error: 'Esta página ainda é a de entrar. Entre no sistema e abra o relatório.' }, { status: 409 })
      }
      return NextResponse.json(await entregar(barbeariaId, c, pagina))
    }

    return NextResponse.json({ error: 'Ação desconhecida.' }, { status: 400 })
  } catch (e) {
    return erro(e)
  }
}

/** Guarda o relatório, monta o "arquivo" da página (ou o print) e fecha o navegador. */
async function entregar(barbeariaId: string, c: Conexao, pagina: PaginaLida) {
  let foto: { base64: string; tipo: 'image/png' } | null = null
  // Quase sem número na página: o relatório pode ser imagem. Vai o print junto.
  if (pagina.valores < 3) {
    const png = await printDaTela(c)
    if (png) foto = { base64: png, tipo: 'image/png' }
  }
  await gravarEstado(barbeariaId, {
    relatorio_url: pagina.url,
    relatorio_titulo: pagina.titulo.slice(0, 200),
    relatorio_em: new Date().toISOString(),
    ...camposDaConexao(null),
  })
  await liberarSessao(c.sessaoId).catch(() => {})
  const html = paginaParaArquivo(pagina.texto, pagina.titulo)
  return {
    titulo: pagina.titulo,
    site: dominioDe(pagina.url),
    valores: pagina.valores,
    arquivo: pagina.valores >= 3 ? { nome: 'pagina-do-sistema.html', base64: Buffer.from(html, 'utf8').toString('base64') } : null,
    foto,
  }
}

async function fecharSeAberta(barbeariaId: string, l: LinhaNavegador | null) {
  if (l?.sessao_id) {
    await liberarSessao(l.sessao_id).catch(() => {})
    await gravarEstado(barbeariaId, camposDaConexao(null))
  }
}

function erro(e: unknown) {
  if (e instanceof ErroNavegador) {
    if (e.motivo === 'sessao') return NextResponse.json({ error: 'O navegador fechou. Abra de novo.', fechado: true }, { status: 409 })
    if (e.motivo === 'ocupado') return NextResponse.json({ error: 'O navegador está ocupado agora. Tente de novo em 1 minuto.' }, { status: 429 })
    if (e.motivo === 'sem_chave') return NextResponse.json({ error: 'O navegador na nuvem ainda não está ligado no servidor.' }, { status: 503 })
    console.error('[bm2 navegador]', e.message)
    return NextResponse.json({ error: 'O navegador não respondeu. Tente de novo.' }, { status: 502 })
  }
  console.error('[bm2 navegador] erro:', e)
  return NextResponse.json({ error: 'Algo deu errado. Tente de novo.' }, { status: 500 })
}
