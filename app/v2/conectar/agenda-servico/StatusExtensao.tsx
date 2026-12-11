'use client'

import Icone from '@/components/bm2/Icone'
import { useExtensaoAgenda } from '@/components/bm2/AgendaServico'

/** Mostra se a extensão está neste navegador e se já aprendeu o relatório. */
export default function StatusExtensao({ versaoAtual }: { versaoAtual: string }) {
  const e = useExtensaoAgenda()
  if (e.tipo === 'verificando') {
    return <div className="b2-cartao h-[68px] animate-pulse" aria-hidden />
  }
  if (e.tipo === 'ausente') {
    return (
      <p className="b2-cartao flex items-center gap-3 p-4 text-[14px] text-b2-suave">
        <Icone nome="alerta" tamanho={20} className="shrink-0" />
        <span><strong className="text-b2-texto">A extensão não está neste navegador.</strong> Siga o passo 1. No celular ela não funciona.</span>
      </p>
    )
  }
  const antiga = comparar(e.versao, versaoAtual) < 0
  return (
    <p className={`flex items-center gap-3 rounded-2xl p-4 text-[14px] ${e.temRelatorio && !antiga ? 'bg-b2-bom/15 text-b2-bom-texto' : 'bg-b2-alerta/15 text-b2-alerta-texto'}`}>
      <Icone nome={e.temRelatorio && !antiga ? 'ok' : 'alerta'} tamanho={20} className="shrink-0" />
      <span>
        <strong>Extensão instalada</strong> (versão {e.versao}).{' '}
        {antiga
          ? `Tem uma versão nova (${versaoAtual}): baixe e instale de novo.`
          : e.temRelatorio
            ? 'Tudo pronto: use o botão Atualizar do Agenda Serviço no Lançar.'
            : 'Falta o passo 3: usar o ícone uma vez no relatório.'}
      </span>
    </p>
  )
}

function comparar(a: string, b: string): number {
  const pa = a.split('.').map((x) => parseInt(x, 10) || 0)
  const pb = b.split('.').map((x) => parseInt(x, 10) || 0)
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d) return d
  }
  return 0
}
