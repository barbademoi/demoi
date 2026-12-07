import { exigirDono } from '@/lib/tarefix/dono'
import { Titulo } from '@/components/tarefix/ui'
import { BotaoSair } from '@/components/tarefix/BotaoSair'
import { FormEmpresa } from './FormEmpresa'
import { FormBonus } from './FormBonus'
import { SeletorTema } from '@/components/tarefix/Tema'
import { FormPush, type AparelhoDono } from './FormPush'
import { createTarefixAdmin } from '@/lib/tarefix/supabase/admin'
import { estaMudo, TIPOS_PUSH, tiposLigados } from '@/lib/tarefix/push'
import { niveisOrdenados } from '@/lib/tarefix/bonus'
import { ehAdmin } from '@/lib/tarefix/acessos'
import Link from 'next/link'
import { situacaoDoTarefix, tarefixLiberado } from '@/lib/tarefix/extrafix'
import { dataDaUnidade } from '@/lib/tarefix/unidades'
import { TrocarSenha } from './TrocarSenha'
import { FormPessoal } from './FormPessoal'
import { configPessoal } from '@/lib/tarefix/meuDia'

export const metadata = { title: 'Ajustes' }

const quando = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

/** Os celulares do dono e se cada um está confirmando os avisos. */
async function aparelhosDoDono(empresaId: string, donoId: string, soExtrafix = false): Promise<AparelhoDono[]> {
  const { data } = await createTarefixAdmin().from('push_inscricoes').select('id, endpoint, app, ultimo_enviado_em, ultimo_recebido_em').eq('empresa_id', empresaId).eq('dono_id', donoId)
  return (data ?? []).map((i) => {
    const tipo = String(i.endpoint).includes('apple') ? 'iPhone' : /fcm|google/.test(String(i.endpoint)) ? 'Android/Chrome' : 'Navegador'
    const mudo = estaMudo(i)
    const status = mudo
      ? `⚠️ Não confirmou o último aviso (${quando.format(new Date(i.ultimo_enviado_em as string))}). Abra este app uma vez e confira se as notificações dele estão ligadas nos ajustes do celular.`
      : i.ultimo_recebido_em
        ? `✓ Recebendo. Último aviso confirmado: ${quando.format(new Date(i.ultimo_recebido_em))}`
        : i.ultimo_enviado_em
          ? 'Aguardando a primeira confirmação (abra este app uma vez).'
          : 'Ainda não recebeu nenhum aviso.'
    return { id: i.id, nome: `${tipo} · app ${i.app === 'extrafix' || soExtrafix ? 'Extrafix' : 'Tarefix'}`, status, mudo }
  })
}

export default async function Configuracoes() {
  const { db, empresa, dono, userId } = await exigirDono()
  // conta só Extrafix: sem bônus das tarefas nem lembretes do Meu dia
  const soExtrafix = empresa.tarefix === false
  const admin = await ehAdmin(userId)
  const { data: bonus } = await db.from('bonus_config').select('*').maybeSingle()
  const tf = situacaoDoTarefix(empresa)
  const validade =
    tf.estado === 'em-dia' || tf.estado === 'renovar'
      ? `Vale até ${dataDaUnidade(tf.ate)}.`
      : tf.estado === 'tolerancia'
        ? `Venceu em ${dataDaUnidade(tf.ate)}. Funciona até ${dataDaUnidade(tf.ultimoDia)}.`
        : tf.estado === 'pausado'
          ? `Pausado desde ${dataDaUnidade(tf.ultimoDia)}: as tarefas da equipe pararam.`
          : null
  return (
    <div className="space-y-5">
      <Titulo>Ajustes</Titulo>
      <section className="tf-cartao p-5">
        <h2 className="mb-4 text-lg font-extrabold">Empresa</h2>
        <FormEmpresa empresa={empresa} soExtrafix={soExtrafix} />
      </section>
      {validade && (
        <section className="tf-cartao flex flex-wrap items-center justify-between gap-3 p-5">
          <div>
            <h2 className="text-lg font-extrabold">Tarefix · plano anual</h2>
            <p className="text-sm text-tf-suave">{validade} R$ 47 por ano, sem mensalidade.</p>
          </div>
          <Link href="/tarefix/painel/renovar" className={tf.estado === 'em-dia' ? 'tf-botao2' : 'tf-botao'}>
            {tf.estado === 'em-dia' ? 'Ver validade' : 'Renovar'}
          </Link>
        </section>
      )}
      {soExtrafix ? null : (
      <>
      <section className="tf-cartao p-5">
        <h2 className="mb-4 text-lg font-extrabold">Bônus</h2>
        <FormBonus ativo={bonus?.ativo ?? false} mostrar={bonus?.mostrar_para_colaborador ?? true} niveis={niveisOrdenados(bonus?.niveis)} />
      </section>
      <section className="tf-cartao p-5">
        <h2 className="mb-1 text-lg font-extrabold">Meu dia: lembretes</h2>
        <p className="mb-4 text-sm text-tf-suave">Para as suas tarefas pessoais. Chegam no celular onde você ativou as notificações (abaixo).</p>
        <FormPessoal inicial={configPessoal(empresa)} />
      </section>
      </>
      )}
      <section className="tf-cartao p-5">
        <h2 className="mb-4 text-lg font-extrabold">Notificações no celular</h2>
        <FormPush tipos={tiposLigados(empresa.push_tipos)} lista={TIPOS_PUSH} aparelhos={await aparelhosDoDono(empresa.id, dono.id, !tarefixLiberado(empresa))} />
      </section>
      <section className="tf-cartao space-y-3 p-5">
        <h2 className="text-lg font-extrabold">Aparência</h2>
        <p className="text-sm text-tf-suave">Vale para este aparelho. &quot;Sistema&quot; segue o modo claro/escuro do celular ou computador.</p>
        <SeletorTema />
      </section>
      {admin && (
        <section className="tf-cartao space-y-3 p-5">
          <h2 className="text-lg font-extrabold">Mentorados</h2>
          <p className="text-sm text-tf-suave">Os acessos dos mentorados (BarberMeta, Tarefix e Extrafix) ficam na Demôi Fire, a central do admin.</p>
          <Link href="/admin/vendas/acessos" className="tf-botao w-full">
            Abrir a Demôi Fire
          </Link>
        </section>
      )}
      <section className="tf-cartao space-y-3 p-5">
        <h2 className="text-lg font-extrabold">Conta</h2>
        <p className="text-tf-suave">
          {dono.nome} · {dono.email}
        </p>
        <p className="text-sm text-tf-suave">É a mesma conta do BarberMeta: sair aqui sai dos dois.</p>
        <TrocarSenha />
        <BotaoSair className="tf-botao2 w-full" />
      </section>
    </div>
  )
}
