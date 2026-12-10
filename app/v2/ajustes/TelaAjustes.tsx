'use client'

/* eslint-disable @next/next/no-img-element */
import EscolherMetal from '@/components/bm2/EscolherMetal'
import type { Metal } from '@/lib/bm2/metal'
import { useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import Cabecalho from '@/components/bm2/Cabecalho'
import Icone, { type NomeIcone } from '@/components/bm2/Icone'
import { logout } from '@/app/login/actions'
import { salvarBarbeariaV2, trocarSenhaV2 } from './acoes'
import AbaOperacao from './AbaOperacao'
import AbaEquipe from './AbaEquipe'
import Recado from './Recado'

export type AbaAjustes = 'barbearia' | 'operacao' | 'equipe' | 'conta'

export interface BarbeariaAjustes {
  nome: string
  cidade: string
  logoUrl: string | null
  cor: string
  metal: Metal
  diasTrabalhados: { dia: string; ativo: boolean }[] | null
  fechados: string[]
  abertos: string[]
  abertura: string
  fechamento: string
  modalidade: 'sozinho' | 'equipe'
  temAssinatura: boolean
  visibilidade: 'completo' | 'posicoes' | 'proprio'
  diaFechamento: number
  mostrarTicket: boolean
  mostrarFaturamento: boolean
  diasPadrao: string
  evolucaoMinimo: string
}

export interface ProfissionalAjustes {
  id: string
  nome: string
  foto: string | null
  recepcao: boolean
  ativo: boolean
  link: string | null
  dias: string
}

const ABAS: { id: AbaAjustes; rotulo: string; icone: NomeIcone }[] = [
  { id: 'barbearia', rotulo: 'Barbearia', icone: 'loja' },
  { id: 'operacao', rotulo: 'Operação', icone: 'calendario' },
  { id: 'equipe', rotulo: 'Equipe', icone: 'equipe' },
  { id: 'conta', rotulo: 'Conta', icone: 'ajustes' },
]

export default function TelaAjustes({ abaInicial, barbearia, equipe, email }: { abaInicial: AbaAjustes; barbearia: BarbeariaAjustes; equipe: ProfissionalAjustes[]; email: string }) {
  const [aba, setAba] = useState<AbaAjustes>(abaInicial)
  const trocar = (a: AbaAjustes) => {
    setAba(a)
    // Guarda a aba na URL (voltar e recarregar caem no mesmo lugar).
    window.history.replaceState(null, '', `/v2/ajustes?aba=${a}`)
  }
  return (
    <main className="b2-entra b2-leitura">
      <Cabecalho titulo="Configurações" subtitulo={barbearia.nome} voltar="/v2/mais" />
      <div className="space-y-4 px-4">
        <div role="tablist" aria-label="Configurações" className="grid grid-cols-4 gap-1 rounded-2xl bg-b2-sup2 p-1">
          {ABAS.map((a) => (
            <button
              key={a.id}
              role="tab"
              type="button"
              aria-selected={aba === a.id}
              onClick={() => trocar(a.id)}
              className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-[12px] font-semibold sm:flex-row sm:gap-2 sm:text-[14px] ${
                aba === a.id ? 'bg-b2-sup text-b2-ouro-texto shadow-sm ring-1 ring-b2-borda' : 'text-b2-suave'
              }`}
            >
              <Icone nome={a.icone} tamanho={18} />
              {a.rotulo}
            </button>
          ))}
        </div>

        {aba === 'barbearia' && <AbaBarbearia b={barbearia} />}
        {aba === 'operacao' && <AbaOperacao b={barbearia} />}
        {aba === 'equipe' && <AbaEquipe equipe={equipe} sozinho={barbearia.modalidade === 'sozinho'} />}
        {aba === 'conta' && <AbaConta email={email} />}
      </div>
    </main>
  )
}

function AbaBarbearia({ b }: { b: BarbeariaAjustes }) {
  const router = useRouter()
  const [pendente, iniciar] = useTransition()
  const [preview, setPreview] = useState<string | null>(b.logoUrl)
  const [erro, setErro] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  const arquivo = useRef<HTMLInputElement>(null)

  function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setErro(null)
    setOk(null)
    const fd = new FormData(e.currentTarget)
    const logo = fd.get('logo') as File | null
    if (logo && logo.size > 4 * 1024 * 1024) { setErro('A logo pode ter até 4 MB.'); return }
    iniciar(async () => {
      const r = await salvarBarbeariaV2(fd)
      if ('error' in r) { setErro(r.error); return }
      setOk('Dados salvos.')
      router.refresh()
    })
  }

  return (
    <form onSubmit={enviar} className="b2-cartao space-y-4 p-4">
      <div>
        <h2 className="text-[15px] font-bold">Dados da barbearia</h2>
        <p className="text-[13px] text-b2-suave">Aparecem no topo das telas, nos links dos barbeiros e nas imagens dos stories.</p>
      </div>
      <div className="flex items-center gap-4">
        <button type="button" onClick={() => arquivo.current?.click()} className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-2xl border border-dashed border-b2-borda bg-b2-sup2" aria-label="Trocar a logo">
          {preview ? <img src={preview} alt="Logo da barbearia" className="h-full w-full object-cover" /> : <Icone nome="imagem" tamanho={26} className="text-b2-fraco" />}
        </button>
        <div className="min-w-0 text-[13px] text-b2-suave">
          <p className="font-semibold text-b2-texto">Logo</p>
          <p>Toque no quadrado para escolher. Quadrada fica melhor (JPG ou PNG, até 4 MB).</p>
        </div>
        <input
          ref={arquivo}
          name="logo"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) setPreview(URL.createObjectURL(f))
          }}
        />
      </div>
      <label className="block">
        <span className="mb-1 block text-[13px] font-semibold">Nome</span>
        <input name="nome" required maxLength={60} defaultValue={b.nome} className="b2-campo" />
      </label>
      <label className="block">
        <span className="mb-1 block text-[13px] font-semibold">Cidade</span>
        <input name="cidade" required maxLength={60} defaultValue={b.cidade} className="b2-campo" />
      </label>
      <label className="flex items-center gap-3">
        <input name="cor_principal" type="color" defaultValue={b.cor} className="h-11 w-14 shrink-0 cursor-pointer rounded-lg border border-b2-borda bg-b2-sup2 p-1" />
        <span className="text-[13px]">
          <span className="block font-semibold">Cor da marca</span>
          <span className="text-b2-suave">Usada nos cards e no painel de sempre. No 2.0, a cor é o metal escolhido abaixo.</span>
        </span>
      </label>
      <Recado erro={erro} ok={ok} />
      <button type="submit" disabled={pendente} className="b2-botao w-full">{pendente ? 'Salvando…' : 'Salvar dados'}</button>
      <div className="border-t border-b2-borda pt-4">
        <p className="mb-1 text-[13px] font-semibold">Metal do visual</p>
        <p className="mb-3 text-[13px] text-b2-suave">A cor dos anéis, dos números grandes e dos botões. Troca na hora, sem precisar salvar.</p>
        <EscolherMetal atual={b.metal} />
      </div>
    </form>
  )
}

function AbaConta({ email }: { email: string }) {
  const [pendente, iniciar] = useTransition()
  const [erro, setErro] = useState<string | null>(null)
  const [ok, setOk] = useState<string | null>(null)
  function enviar(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setErro(null)
    setOk(null)
    const form = e.currentTarget
    const fd = new FormData(form)
    iniciar(async () => {
      const r = await trocarSenhaV2(fd)
      if ('error' in r) { setErro(r.error); return }
      setOk('Senha trocada. Use a nova no próximo acesso.')
      form.reset()
    })
  }
  return (
    <div className="space-y-4">
      <section className="b2-cartao p-4">
        <h2 className="text-[15px] font-bold">Login do 2.0</h2>
        <p className="mt-1 break-all rounded-xl bg-b2-sup2 px-3 py-3 text-[14px]">{email}</p>
        <p className="mt-2 text-[12px] text-b2-suave">Este login abre o 2.0. O login de sempre continua abrindo o painel de sempre, com os mesmos números.</p>
      </section>
      <form onSubmit={enviar} className="b2-cartao space-y-3 p-4">
        <h2 className="text-[15px] font-bold">Trocar a senha</h2>
        <label className="block">
          <span className="mb-1 block text-[13px] font-semibold">Nova senha</span>
          <input name="senha" type="password" autoComplete="new-password" required minLength={6} placeholder="Pelo menos 6 caracteres" className="b2-campo" />
        </label>
        <label className="block">
          <span className="mb-1 block text-[13px] font-semibold">Repita a nova senha</span>
          <input name="confirmacao" type="password" autoComplete="new-password" required minLength={6} className="b2-campo" />
        </label>
        <Recado erro={erro} ok={ok} />
        <button type="submit" disabled={pendente} className="b2-botao w-full">{pendente ? 'Salvando…' : 'Salvar nova senha'}</button>
      </form>
      <form action={logout}>
        <button type="submit" className="b2-botao-2 w-full"><Icone nome="sair" tamanho={18} />Sair desta conta</button>
      </form>
    </div>
  )
}
