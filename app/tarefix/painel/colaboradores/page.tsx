import { exigirDono } from '@/lib/tarefix/dono'
import { tarefixLiberado } from '@/lib/tarefix/extrafix'
import { ListaColaboradores } from './ListaColaboradores'

export const metadata = { title: 'Equipe' }

export default async function Colaboradores() {
  const { db, empresa } = await exigirDono()
  const [{ data: colaboradores }, { data: funcoes }] = await Promise.all([
    // nunca mandar pin_hash/token para o navegador sem necessidade
    db.from('colaboradores').select('id, nome, foto_url, funcao_id, ativo').eq('eh_dono', false).order('ativo', { ascending: false }).order('nome'),
    db.from('funcoes').select('id, nome, ativo').order('nome'),
  ])
  // só Extrafix: sem funções (são das tarefas)
  return <ListaColaboradores colaboradores={colaboradores ?? []} funcoes={funcoes ?? []} comFuncoes={tarefixLiberado(empresa)} />
}
