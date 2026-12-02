'use client'

import { useState } from 'react'
import { AtivarNotificacoes } from '@/components/tarefix/AtivarNotificacoes'
import { Erro, Interruptor, useAcao, useAviso } from '@/components/tarefix/ui'
import type { TipoPush } from '@/lib/tarefix/push'
import { ativarPushDono, chavePushDono, desativarPushDono, salvarTiposPush, testarPushDono } from '../acoesPush'
import { appDoAparelho } from '@/lib/tarefix/appDoAparelho'

export type AparelhoDono = { id: string; nome: string; status: string; mudo: boolean }

type Props = {
  tipos: Record<TipoPush, boolean>
  lista: { tipo: TipoPush; rotulo: string; para: 'colaborador' | 'dono' }[]
  aparelhos?: AparelhoDono[]
}

export function FormPush({ tipos: inicial, lista, aparelhos = [] }: Props) {
  const [tipos, setTipos] = useState(inicial)
  const salvar = useAcao()
  const teste = useAcao()
  const aviso = useAviso()

  function mudar(t: TipoPush, v: boolean) {
    const novo = { ...tipos, [t]: v }
    setTipos(novo)
    salvar.rodar(() => salvarTiposPush(novo), () => aviso.mostrar('Notificações salvas'))
  }

  return (
    <div className="space-y-5">
      <AtivarNotificacoes
        obterChave={chavePushDono}
        ativar={(s, n) => ativarPushDono(s, n, appDoAparelho())}
        desativar={desativarPushDono}
        texto="Receba no seu celular o resumo do fechamento e as extras para aprovar, mesmo com o app fechado."
      />

      {(['colaborador', 'dono'] as const).map((para) => (
        <div key={para}>
          <p className="tf-rotulo">{para === 'colaborador' ? 'Para a equipe' : 'Para você'}</p>
          <div className="divide-y divide-tf-borda">
            {lista
              .filter((l) => l.para === para)
              .map((l) => (
                <Interruptor key={l.tipo} rotulo={l.rotulo} ligado={tipos[l.tipo]} desabilitado={salvar.pendente} aoMudar={(v) => mudar(l.tipo, v)} />
              ))}
          </div>
        </div>
      ))}
      <p className="text-sm text-tf-suave">
        Cada colaborador ativa no próprio celular, pelo link dele. No iPhone é preciso adicionar o Tarefix à tela inicial primeiro.
      </p>
      <Erro texto={salvar.erro} />

      {aparelhos.length > 0 && (
        <div>
          <p className="tf-rotulo">Seus aparelhos</p>
          <ul className="divide-y divide-tf-borda rounded-2xl border border-tf-borda">
            {aparelhos.map((a) => (
              <li key={a.id} className="px-4 py-3">
                <p className="font-bold">{a.nome}</p>
                <p className={`text-sm ${a.mudo ? 'font-bold text-[#B54708]' : 'text-tf-suave'}`}>{a.status}</p>
              </li>
            ))}
          </ul>
        </div>
      )}

      <button
        type="button"
        className="tf-botao2 w-full"
        disabled={teste.pendente}
        onClick={() =>
          teste.rodar(async () => {
            const r = await testarPushDono()
            if (r.ok) aviso.mostrar(r.enviados === r.total ? 'Notificação de teste enviada' : `Enviada para ${r.enviados} de ${r.total} aparelhos`)
            return r
          })
        }
      >
        {teste.pendente ? 'Enviando…' : 'Enviar notificação de teste para mim'}
      </button>
      <Erro texto={teste.erro} />
      {aviso.elemento}
    </div>
  )
}
