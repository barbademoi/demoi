import { exigirDono } from '@/lib/tarefix/dono'
import { extrafixLiberado, extrafixVencido } from '@/lib/tarefix/extrafix'
import { clubeDaEmpresa, type ItemCatalogo } from '@/lib/tarefix/catalogoRegras'
import { CabecalhoVendas } from '../Partes'
import { ExtrafixBloqueado } from '../Bloqueado'
import { EditorCatalogo } from './EditorCatalogo'
import { ClubeCatalogo } from './ClubeCatalogo'

export const metadata = { title: 'EXTRAFIX · Catálogo' }
export const dynamic = 'force-dynamic'

export default async function Catalogo() {
  const { db, empresa } = await exigirDono()
  if (!extrafixLiberado(empresa)) return <ExtrafixBloqueado vencidoEm={extrafixVencido(empresa) ? empresa.extrafix_ate : null} />
  const [{ data: itens }, { data: usados }] = await Promise.all([
    db.from('extrafix_catalogo').select('*').eq('empresa_id', empresa.id).order('ordem').order('nome'),
    db.from('plano_vendas_itens').select('catalogo_id').eq('empresa_id', empresa.id).not('catalogo_id', 'is', null),
  ])
  const usos: Record<string, number> = {}
  for (const u of usados ?? []) if (u.catalogo_id) usos[u.catalogo_id] = (usos[u.catalogo_id] ?? 0) + 1
  return (
    <>
      <CabecalhoVendas aba="catalogo" />
      <p className="-mt-1 mb-5 text-tf-suave">Cadastre cada serviço extra e produto com o preço e a comissão do barbeiro. Os planos e as frases de venda usam estes valores. Item novo entra sozinho no plano dos barbeiros que já têm plano (meta de 1 no mês); para tirar de alguém, vá em Planos.</p>
      <ClubeCatalogo clube={clubeDaEmpresa(empresa)} catalogo={(itens ?? []) as ItemCatalogo[]} />
      <EditorCatalogo itens={(itens ?? []) as ItemCatalogo[]} usos={usos} />
    </>
  )
}
