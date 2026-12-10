import Icone from '@/components/bm2/Icone'

/** Linha de resultado depois de salvar: erro em laranja, ok em verde. */
export default function Recado({ erro, ok }: { erro: string | null; ok: string | null }) {
  if (erro) return <p className="text-[13px] font-semibold text-b2-alerta-texto" role="alert">{erro}</p>
  if (ok) return <p className="flex items-center gap-1.5 text-[13px] font-semibold text-b2-bom-texto" role="status"><Icone nome="ok" tamanho={16} />{ok}</p>
  return null
}
