import Link from 'next/link'
import { exigirDono } from '@/lib/tarefix/dono'
import { hojeSP } from '@/lib/tarefix/datas'
import { CONFIG_PADRAO, lerConfig, lerItens, lerRegistrosMes } from '@/lib/tarefix/planoVendas'
import { semMeta } from '@/lib/tarefix/planoVendasRegras'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { CabecalhoVendas } from '../vendas/Partes'
import { ExtrafixBloqueado } from '../vendas/Bloqueado'
import { extrafixLiberado, extrafixVencido, tarefixLiberado } from '@/lib/tarefix/extrafix'
import { EditorPlano } from './EditorPlano'
import { BonusVendas } from './BonusVendas'
import { niveisBonusVendas } from '@/lib/tarefix/planoVendasRegras'
import { clubeDaEmpresa, comCatalogo, type ItemCatalogo } from '@/lib/tarefix/catalogoRegras'

export const metadata = { title: 'EXTRAFIX · Planos' }
export const dynamic = 'force-dynamic'

export default async function PlanoVendasPage({ searchParams }: { searchParams: { c?: string } }) {
  const { db, empresa } = await exigirDono()
  if (!extrafixLiberado(empresa)) return <ExtrafixBloqueado vencidoEm={extrafixVencido(empresa) ? empresa.extrafix_ate : null} />
  const { data: colabs } = await db.from('colaboradores').select('id, nome, sem_bonus').eq('empresa_id', empresa.id).eq('ativo', true).eq('eh_dono', false).order('nome')
  const lista = colabs ?? []
  const atual = lista.find((c) => c.id === searchParams.c) ?? lista[0] ?? null
  const hoje = hojeSP()
  const admin = createTarefixAdmin()
  const [todosItens, cfg, regs] = atual ? await Promise.all([lerItens(atual.id, admin), lerConfig(atual.id, admin), lerRegistrosMes(atual.id, hoje, admin)]) : [[], null, []]
  // produtos sem meta (o barbeiro lança quando vende) não entram no plano com meta
  const itens = todosItens.filter((i) => !semMeta(i))
  const { data: catalogo } = await db.from('extrafix_catalogo').select('*').eq('empresa_id', empresa.id).eq('ativo', true).order('ordem').order('nome')

  return (
    <>
      <CabecalhoVendas aba="planos" />
      <p className="-mt-1 mb-5 text-tf-suave">
        O que cada colaborador deve oferecer. Ele marca na tela dele quando vender, e o celular lembra de hora em hora.
      </p>
      {lista.length === 0 ? (
        <div className="tf-cartao p-6 text-center text-tf-suave">
          Cadastre a equipe primeiro em{' '}
          <Link href="/tarefix/painel/colaboradores" className="font-bold text-tf-marca-texto underline">
            Equipe
          </Link>
          .
        </div>
      ) : (
        <>
          <div className="mb-5 flex flex-wrap gap-2">
            {lista.map((c) => (
              <Link
                key={c.id}
                href={`/tarefix/painel/plano-vendas?c=${c.id}`}
                className={`min-h-[40px] rounded-full border px-4 py-2 text-sm font-bold ${c.id === atual?.id ? 'border-tf-marca bg-tf-marca text-white' : 'border-tf-borda text-tf-suave'}`}
              >
                {c.nome.split(' ')[0]}
              </Link>
            ))}
          </div>
          {atual && (
            <EditorPlano
              key={atual.id}
              colaborador={atual}
              itens={comCatalogo(itens, (catalogo ?? []) as ItemCatalogo[])}
              config={cfg ? { ...cfg, hora_inicio: cfg.hora_inicio.slice(0, 5), hora_fim: cfg.hora_fim.slice(0, 5) } : { colaborador_id: atual.id, empresa_id: empresa.id, ...CONFIG_PADRAO }}
              registros={regs.map((r) => ({ item_id: r.item_id, data: r.data }))}
              hoje={hoje}
              catalogo={(catalogo ?? []) as ItemCatalogo[]}
              clube={clubeDaEmpresa(empresa)}
              comTarefas={tarefixLiberado(empresa)}
            />
          )}
          <div className="mt-5">
            <BonusVendas ativo={empresa.extrafix_bonus_ativo === true} niveis={niveisBonusVendas(empresa.extrafix_bonus_niveis)} />
          </div>
        </>
      )}
    </>
  )
}
