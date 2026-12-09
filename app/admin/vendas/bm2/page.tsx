import type { Metadata } from 'next'
import { exigirAdminCentral } from '@/lib/centralVendas/acesso'
import { createAdminClient } from '@/lib/supabase/admin'
import { ORIGEM_ADMIN2, emailSugeridoAdmin2 } from '@/lib/bm2/acesso'
import { SITE } from '@/lib/tarefix/extrafixEntrega'
import { Titulo } from '../pecas'
import { BotaoCopiar } from '../links/FormLink'
import { CriarAdmin2, TrocarSenhaAdmin2 } from './FormsAdmin2'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'BarberMeta 2.0' }

function quando(iso: string | null | undefined): string {
  if (!iso) return 'nunca'
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))
}

/**
 * DEMÔI FIRE · BarberMeta 2.0 (/admin/vendas/bm2). Cria o "admin 2": um
 * segundo login na MESMA barbearia do admin, que abre direto no 2.0 com os
 * números de verdade. O login de sempre segue no 1.0.
 */
export default async function Page() {
  const eu = await exigirAdminCentral()
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const db: any = createAdminClient()
  const { data: meu } = await db.from('usuarios').select('barbearia_id, barbearias(nome)').eq('id', eu.id).maybeSingle()
  const barbeariaId: string | null = meu?.barbearia_id ?? null
  const nomeBarbearia: string = meu?.barbearias?.nome ?? 'sua barbearia'

  const [{ data: admin2 }, { data: barbeiros }] = await Promise.all([
    barbeariaId
      ? db.from('usuarios').select('id, email, created_at').eq('barbearia_id', barbeariaId).eq('origem', ORIGEM_ADMIN2).maybeSingle()
      : Promise.resolve({ data: null }),
    barbeariaId
      ? db.from('barbeiros').select('id, nome, link_codigo, tipo').eq('barbearia_id', barbeariaId).eq('ativo', true).order('nome')
      : Promise.resolve({ data: [] }),
  ])
  let ultimoAcesso: string | null = null
  if (admin2?.id) {
    const { data } = await db.auth.admin.getUserById(admin2.id)
    ultimoAcesso = data?.user?.last_sign_in_at ?? null
  }
  const listaBarbeiros = ((barbeiros ?? []) as { id: string; nome: string; link_codigo: string; tipo: string }[])
    .filter((b) => b.tipo !== 'recepcionista')

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Titulo titulo="BarberMeta 2.0">
        <p className="text-sm text-fire-suave">
          O 2.0 roda num login separado, o <strong className="text-fire-texto">admin 2</strong>, ligado à {nomeBarbearia}. Ele mostra os mesmos números do seu login de sempre, com as telas novas. O seu login continua no 1.0, sem mudança nenhuma.
        </p>
      </Titulo>

      <section className="fire-painel space-y-4 p-5">
        <div>
          <h2 className="text-base font-bold text-fire-texto">Admin 2</h2>
          {admin2 ? (
            <dl className="mt-2 grid gap-2 text-sm sm:grid-cols-3">
              <div><dt className="text-xs text-fire-suave">E-mail</dt><dd className="break-all text-fire-texto">{admin2.email}</dd></div>
              <div><dt className="text-xs text-fire-suave">Criado em</dt><dd className="text-fire-texto">{quando(admin2.created_at)}</dd></div>
              <div><dt className="text-xs text-fire-suave">Último acesso</dt><dd className="text-fire-texto">{quando(ultimoAcesso)}</dd></div>
            </dl>
          ) : (
            <p className="mt-1 text-sm text-fire-suave">Ainda não existe. Escolha o e-mail e a senha: só você vai saber a senha.</p>
          )}
        </div>
        {admin2 ? (
          <div className="space-y-2 border-t border-fire-borda pt-4">
            <p className="text-sm font-semibold text-fire-texto">Trocar a senha</p>
            <TrocarSenhaAdmin2 />
          </div>
        ) : (
          <CriarAdmin2 emailSugerido={emailSugeridoAdmin2(eu.email)} />
        )}
      </section>

      <section className="fire-painel space-y-2 p-5">
        <h2 className="text-base font-bold text-fire-texto">Como entrar</h2>
        <ol className="list-decimal space-y-1.5 pl-5 text-sm text-fire-suave">
          <li>No celular, abra o BarberMeta e toque em <strong className="text-fire-texto">Sair</strong> (ou use outro navegador e fique com os dois).</li>
          <li>Entre com o e-mail e a senha do admin 2. Ele abre direto no 2.0.</li>
          <li>O que ainda não chegou ao 2.0 (metas, campanha, feedback, Brindoleta) abre pelo menu <strong className="text-fire-texto">Mais</strong>, nas telas de sempre.</li>
        </ol>
      </section>

      {admin2 && listaBarbeiros.length > 0 && (
        <section className="fire-painel space-y-3 p-5">
          <div>
            <h2 className="text-base font-bold text-fire-texto">Tela 2.0 dos barbeiros</h2>
            <p className="mt-1 text-sm text-fire-suave">Cada barbeiro tem um link novo. O link antigo continua igual: só quem receber o novo vê o 2.0.</p>
          </div>
          <ul className="divide-y divide-fire-borda">
            {listaBarbeiros.map((b) => {
              const link = `${SITE}/b2/${b.link_codigo}`
              return (
                <li key={b.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-fire-texto">{b.nome}</span>
                    <a href={`/b2/${b.link_codigo}`} target="_blank" rel="noreferrer" className="block truncate text-xs text-fire-suave hover:text-fire-texto">{link.replace('https://', '')}</a>
                  </span>
                  <BotaoCopiar texto={link} />
                </li>
              )
            })}
          </ul>
        </section>
      )}
    </div>
  )
}
