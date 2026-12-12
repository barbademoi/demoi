'use client'

import { useMemo, useState } from 'react'
import Link from 'next/link'
import { metaDeTrasPraFrente } from '@/lib/bm2/dinheiro'
import { reais, primeiroNome } from '@/lib/bm2/formato'
import Icone from '@/components/bm2/Icone'

/**
 * Meta de trás pra frente: o dono diz quanto quer tirar por mês e vê o
 * faturamento que precisa, por dia, em atendimentos e por barbeiro.
 * Só faturamento — nunca comissão. Não salva nada: o dono leva o número
 * para o editor de metas se quiser.
 */
export default function TrasPraFrente({
  ticket, diasTrabalho, participacao, media, margemFinanceiro,
}: {
  ticket: number | null
  diasTrabalho: number
  participacao: { id: string; nome: string; parte: number }[]
  media: number | null
  margemFinanceiro: { valor: number; mesNome: string } | null
}) {
  const [lucroTxt, setLucroTxt] = useState('')
  const [margem, setMargem] = useState(margemFinanceiro?.valor ?? 25)
  const lucro = Number(lucroTxt.replace(/\D/g, '')) || 0

  const r = useMemo(
    () => metaDeTrasPraFrente({ lucro, margem, ticket, diasTrabalho, participacao, media }),
    [lucro, margem, ticket, diasTrabalho, participacao, media],
  )

  return (
    <div className="space-y-4">
      <label className="block">
        <span className="text-[13px] text-b2-suave">Quanto você quer tirar por mês?</span>
        <div className="mt-1.5 flex items-center gap-2 rounded-xl border border-b2-borda bg-b2-sup2 px-3 focus-within:border-b2-ouro focus-within:shadow-[0_0_0_1px_rgb(var(--b2-ouro)/0.4)]">
          <span className="text-[15px] text-b2-suave">R$</span>
          <input
            inputMode="numeric"
            placeholder="15.000"
            value={lucro ? lucro.toLocaleString('pt-BR') : lucroTxt}
            onChange={(e) => setLucroTxt(e.target.value)}
            className="b2-num h-12 w-full bg-transparent text-[20px] font-bold placeholder:text-b2-fraco focus-visible:!outline-none"
            aria-label="Quanto você quer tirar por mês, em reais"
          />
        </div>
      </label>

      <label className="block">
        <span className="flex items-baseline justify-between gap-3 text-[13px]">
          <span className="min-w-0 text-b2-suave">De cada R$ 100 que entram, quanto sobra hoje?</span>
          <span className="b2-num shrink-0 whitespace-nowrap text-[17px] font-bold">R$ {margem}</span>
        </span>
        <input
          type="range"
          min={5}
          max={60}
          step={1}
          value={margem}
          onChange={(e) => setMargem(Number(e.target.value))}
          className="mt-2 w-full accent-[rgb(var(--b2-ouro))]"
          aria-valuetext={`R$ ${margem} de cada R$ 100`}
        />
        <span className="mt-1 block text-[12px] leading-snug text-b2-fraco">
          {margemFinanceiro
            ? `Pelo seu Financeiro, em ${margemFinanceiro.mesNome} sobraram R$ ${margemFinanceiro.valor} de cada R$ 100 (depois das contas e das comissões lançadas).`
            : 'Sem o Financeiro preenchido, começamos em R$ 25. Ajuste se souber o seu número.'}
        </span>
      </label>

      {r ? (
        <div className="rounded-xl bg-b2-sup2 p-4">
          <p className="text-[13px] text-b2-suave">A barbearia precisa faturar</p>
          <p className="b2-num text-[30px] font-extrabold leading-tight text-b2-ouro-texto">{reais(r.faturamento)}</p>
          <p className="mt-1 text-[12px] text-b2-fraco">{reais(lucro)} ÷ R$ {margem} de cada R$ 100</p>

          <dl className="mt-4 grid grid-cols-2 gap-3">
            <div className="rounded-lg bg-b2-sup p-3">
              <dt className="text-[12px] text-b2-suave">Por dia de trabalho</dt>
              <dd className="b2-num text-[17px] font-bold">{reais(r.porDia)}</dd>
            </div>
            {r.atendimentosPorDia != null && (
              <div className="rounded-lg bg-b2-sup p-3">
                <dt className="text-[12px] text-b2-suave">Atendimentos por dia</dt>
                <dd className="b2-num text-[17px] font-bold">{r.atendimentosPorDia}</dd>
              </div>
            )}
          </dl>

          {r.crescimento != null && (
            <p className={`mt-3 flex items-start gap-2 text-[13px] ${r.crescimento > 0.25 ? 'text-b2-alerta-texto' : 'text-b2-suave'}`}>
              <Icone nome={r.crescimento > 0.25 ? 'alerta' : 'grafico'} tamanho={16} className="mt-0.5 shrink-0" />
              {r.crescimento <= 0
                ? 'Isso já cabe na média dos últimos meses. Dá para mirar mais alto.'
                : r.crescimento <= 0.25
                  ? `É ${Math.round(r.crescimento * 100)}% acima da média dos últimos meses. Dá para chegar em 1 ou 2 meses.`
                  : `É ${Math.round(r.crescimento * 100)}% acima da média dos últimos meses. Vale subir aos poucos: use o Bronze perto da média e o Ouro neste número.`}
            </p>
          )}
          {ticket != null && r.atendimentos != null && (
            <p className="mt-2 text-[12px] text-b2-fraco">Com o ticket de hoje ({reais(ticket)}), são {r.atendimentos} atendimentos no mês. Subir o ticket diminui esse número.</p>
          )}

          {r.barbeiros.some((b) => b.faturamento > 0) && (
            <>
              <p className="mt-4 text-[13px] font-semibold">Faturamento de cada um</p>
              <p className="text-[12px] text-b2-fraco">Pela parte de cada barbeiro no faturamento de hoje.</p>
              <ul className="mt-2 divide-y divide-b2-borda">
                {r.barbeiros.filter((b) => b.faturamento > 0).map((b) => (
                  <li key={b.id} className="flex items-center justify-between gap-3 py-2 text-[14px]">
                    <span className="min-w-0 truncate">{primeiroNome(b.nome)}</span>
                    <span className="b2-num shrink-0 font-semibold">{reais(b.faturamento)}</span>
                  </li>
                ))}
              </ul>
              {r.barbeiros.some((b) => b.faturamento <= 0) && (
                <p className="mt-1 text-[12px] text-b2-fraco">
                  Sem faturamento lançado este mês: {r.barbeiros.filter((b) => b.faturamento <= 0).map((b) => primeiroNome(b.nome)).join(', ')}. Defina a meta dessas pessoas no editor.
                </p>
              )}
            </>
          )}
          <Link href="/v2/metas/editar" className="b2-botao-2 mt-4 w-full">
            <Icone nome="lapis" tamanho={16} />Levar para as metas
          </Link>
        </div>
      ) : (
        <p className="rounded-xl bg-b2-sup2 px-3 py-3 text-[13px] text-b2-suave">Digite quanto você quer tirar por mês para ver o caminho.</p>
      )}
    </div>
  )
}
