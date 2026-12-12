import Link from 'next/link'
import { NOMES_FAIXA } from '@/lib/bm2/numeros'
import { reais, reaisCurto, primeiroNome } from '@/lib/bm2/formato'
import Cabecalho from '@/components/bm2/Cabecalho'
import BarraFaixas from '@/components/bm2/BarraFaixas'
import Icone from '@/components/bm2/Icone'
import Simulador from './Simulador'
import TrasPraFrente from './TrasPraFrente'
import type { PainelDono } from '@/lib/bm2/dono'
import MetaSugerida, { type SugestaoMetas } from '@/components/bm2/MetaSugerida'

export default function TelaMetas({ p, sugestao, tras }: { p: PainelDono; sugestao: SugestaoMetas; tras: React.ComponentProps<typeof TrasPraFrente> }) {

  const { casa, calendario } = p
  const faturamento = casa.fonte === 'faturamento'

  return (
    <main className="b2-entra">
      <Cabecalho
        titulo="Metas"
        subtitulo={p.ciclo.label}
        direita={<Link href="/v2/metas/editar" className="b2-botao-2 shrink-0"><Icone nome="lapis" tamanho={16} />{casa.situacao.temMeta ? 'Editar' : 'Cadastrar'}</Link>}
      />
      <div className="space-y-4 px-4 b2-colunas">
        <section className="b2-cartao p-5" aria-labelledby="t-meta-casa">
          <h2 id="t-meta-casa" className="text-[13px] font-semibold text-b2-suave">Meta da casa</h2>
          <p className="b2-num mt-1 text-[30px] font-extrabold leading-none">{reais(casa.valor)}</p>
          {casa.situacao.temMeta ? (
            <div className="mt-4"><BarraFaixas valor={casa.valor} situacao={casa.situacao} /></div>
          ) : (
            <div className="mt-3">
              <p className="text-[14px] text-b2-suave">Ainda sem meta para este mês.</p>
              <Link href="/v2/metas/editar" className="b2-botao mt-3 w-full">Cadastrar as metas do mês</Link>
            </div>
          )}
        </section>

        <section className="b2-cartao p-4" aria-labelledby="t-simulador">
          <h2 id="t-simulador" className="b2-titulo text-[17px] font-bold">E se…?</h2>
          <p className="mb-3 text-[13px] text-b2-suave">Mexa no faturamento por dia e veja onde o mês fecha. É uma conta simples, só de faturamento.</p>
          {faturamento && casa.situacao.temMeta ? (
            <Simulador
              atual={casa.valor}
              feitos={calendario.trabalho.feitos}
              restantes={calendario.trabalho.restantes}
              faixas={casa.situacao.lista}
              atendimentos={casa.atendimentos}
            />
          ) : (
            <p className="flex items-start gap-2 rounded-xl bg-b2-sup2 px-3 py-3 text-[13px] text-b2-suave">
              <Icone nome="alerta" tamanho={16} className="mt-0.5 shrink-0" />
              {casa.situacao.temMeta
                ? 'O simulador usa o faturamento da casa. Lance o faturamento da barbearia (em Lançar) para ele aparecer.'
                : 'Cadastre a meta do mês para usar o simulador.'}
            </p>
          )}
        </section>

        <section className="b2-cartao p-4" aria-labelledby="t-tras">
          <h2 id="t-tras" className="b2-titulo text-[17px] font-bold">Meta de trás pra frente</h2>
          <p className="mb-3 text-[13px] text-b2-suave">Comece pelo que você quer tirar no mês. O BarberMeta mostra quanto a barbearia precisa faturar para isso.</p>
          <TrasPraFrente {...tras} />
        </section>

        <section className="b2-cartao p-4" aria-labelledby="t-metas-ind">
          <h2 id="t-metas-ind" className="b2-titulo text-[17px] font-bold">Metas de cada um</h2>
          <p className="mb-3 text-[13px] text-b2-suave">Por {p.modo.rotuloBase}. ✓ = já bateu.</p>
          <ul className="divide-y divide-b2-borda">
            {p.equipe.map((b) => (
              <li key={b.id} className="flex items-center gap-3 py-2.5">
                <Link href={`/v2/equipe/${b.id}`} className="min-w-0 flex-1 truncate text-[14px] font-semibold">{primeiroNome(b.nome)}</Link>
                {b.situacao.temMeta ? (
                  <div className="flex shrink-0 gap-1.5">
                    {b.situacao.lista.map((f) => {
                      const bateu = b.valor >= f.alvo
                      return (
                        <span
                          key={f.nome}
                          title={`${NOMES_FAIXA[f.nome]}: ${reais(f.alvo)}`}
                          className={`b2-num rounded-lg px-2 py-1 text-[12px] ${bateu ? 'bg-b2-bom/15 font-semibold text-b2-bom-texto' : 'bg-b2-sup2 text-b2-suave'}`}
                        >
                          {NOMES_FAIXA[f.nome][0]} {reaisCurto(f.alvo).replace('R$ ', '')}{bateu ? ' ✓' : ''}
                        </span>
                      )
                    })}
                  </div>
                ) : (
                  <span className="text-[12px] text-b2-fraco">sem meta</span>
                )}
              </li>
            ))}
          </ul>
        </section>

        <MetaSugerida x={sugestao} rotulo={p.modo.rotuloBase} />
      </div>
    </main>
  )
}
