import Link from 'next/link'

/** Cadeado (usado no menu e no aviso). */
export function IconeCadeado({ className = 'h-6 w-6' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <rect x="4" y="11" width="16" height="10" rx="2" />
      <path d="M8 11V7a4 4 0 018 0v4" />
    </svg>
  )
}

/** Aviso para quem não tem o EXTRAFIX liberado (ou cuja assinatura venceu: `vencidoEm`). */
export function ExtrafixBloqueado({ vencidoEm = null }: { vencidoEm?: string | null }) {
  return (
    <div className="mx-auto max-w-md py-4">
      <section className="rounded-3xl px-6 py-8 text-center text-white" style={{ background: 'radial-gradient(circle at 50% 20%, #12451a 0%, #0a2410 55%, #06120a 100%)' }}>
        <span className="mx-auto flex h-20 w-20 items-center justify-center rounded-full border-2 border-[#39FF14]/50 text-[#39FF14]" style={{ boxShadow: '0 0 30px rgba(57,255,20,0.35)' }}>
          <IconeCadeado className="h-10 w-10" />
        </span>
        <p className="mt-5 text-3xl font-black tracking-[0.12em]" style={{ color: '#39FF14', textShadow: '0 0 16px rgba(57,255,20,0.5)' }}>
          EXTRAFIX
        </p>
        <span className="mt-2 inline-block rounded-full bg-white/10 px-3 py-1 text-xs font-black uppercase tracking-[0.2em] text-[#b9ffb0]">{vencidoEm ? 'Assinatura vencida' : 'Preço de cliente'}</span>
        <p className="mt-4 text-lg font-extrabold">{vencidoEm ? `Sua assinatura venceu em ${vencidoEm.split('-').reverse().join('/')}.` : 'Libere o Extrafix na sua conta.'}</p>
        <p className="mt-2 text-sm text-white/75">{vencidoEm ? 'Seus planos e vendas estão guardados. Renove para os barbeiros voltarem a receber as metas e os lembretes:' : 'O plano de vendas de serviços extras da sua equipe:'}</p>
        <ul className="mx-auto mt-3 max-w-xs space-y-1.5 text-left text-sm text-white/85">
          <li>💈 Metas de extras para cada colaborador</li>
          <li>⏰ Lembrete de hora em hora com frase pronta para oferecer</li>
          <li>💰 Aviso no celular a cada venda, com o valor</li>
          <li>📊 Vendas do dia e do mês, com ranking</li>
        </ul>
        {/* cliente paga sempre o preço de cliente (R$ 67 por ano), na loja de apps */}
        <a href={`/comprar/apps?apps=extrafix&o=${vencidoEm ? 'extrafix-vencido' : 'extrafix-bloqueado'}`} className="mt-6 flex min-h-[52px] items-center justify-center rounded-xl bg-[#39FF14] px-5 font-bold text-[#0B0B0C]">
          {vencidoEm ? 'Renovar o Extrafix · R$ 67 por ano' : 'Liberar o Extrafix · R$ 67 por ano'}
        </a>
      </section>
      <Link href="/tarefix/painel" className="tf-botao2 mt-4 w-full">
        Voltar para o início
      </Link>
    </div>
  )
}
