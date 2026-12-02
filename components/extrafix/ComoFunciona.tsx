/**
 * EXTRAFIX · os 4 passos e o vídeo do celular, iguais aos da calculadora
 * (barbermeta.com.br/extra). Telas de exemplo, com nomes e valores de exemplo.
 */

const titulo = 'font-[family-name:var(--xf-titulo)] font-extrabold tracking-[-0.02em]'
const vis = 'grid min-h-[150px] content-center gap-2 rounded-2xl bg-gradient-to-b from-[#1a1730] to-[#0e0d18] p-3 lg:min-h-[226px]'

function Mais({ tamanho = 26 }: { tamanho?: number }) {
  return (
    <svg viewBox="0 0 100 100" width={tamanho} height={tamanho} aria-hidden>
      <rect x="41" y="18" width="18" height="64" rx="9" fill="#39ff14" />
      <rect x="18" y="41" width="64" height="18" rx="9" fill="#39ff14" />
    </svg>
  )
}

function Notificacao({ titulo: t, texto }: { titulo: string; texto: string }) {
  return (
    <div className="grid grid-cols-[30px_minmax(0,1fr)] items-center gap-2.5 rounded-[14px] bg-[#d9d9e0] px-2.5 py-2 text-[#16161a]">
      <span className="grid h-[30px] w-[30px] place-items-center rounded-lg bg-[#0b0b0c]">
        <Mais tamanho={22} />
      </span>
      <div>
        <b className="block text-sm leading-tight">{t}</b>
        <span className="text-[13px] leading-snug text-[#3b3b44]">{texto}</span>
      </div>
    </div>
  )
}

const PASSOS: [string, string, React.ReactNode][] = [
  [
    'O dono monta o plano junto com o barbeiro',
    'Quais extras ele vai oferecer no mês e quanto quer ganhar com eles. Cada barbeiro tem o seu, do tamanho da agenda dele.',
    <div key="p" className="rounded-[14px] bg-[#d9d9e0] px-3 py-2.5 text-sm text-[#16161a]">
      <b className="mb-1.5 block">Plano de dezembro · Rafa</b>
      {[
        ['Depilação nasal', '22'],
        ['Lanbena', '12'],
        ['Hidratação', '9'],
        ['Selagem', '2'],
      ].map(([n, q]) => (
        <div key={n} className="flex justify-between gap-2 border-t border-[#c4c4cc] py-[3px]">
          <span>{n}</span>
          <span className="font-bold">{q}</span>
        </div>
      ))}
      <div className="flex justify-between gap-2 border-t border-[#c4c4cc] py-[3px] text-[#127a12]">
        <span>No bolso dele</span>
        <span className="font-bold">≈ R$ 362</span>
      </div>
    </div>,
  ],
  [
    'De hora em hora, o celular lembra',
    'Qual extra oferecer agora e a frase pronta pra falar com o cliente. O barbeiro não precisa decorar nada.',
    <Notificacao key="n" titulo="Ofereça: Hidratação (faltam 6 no mês)" texto='Na lavagem: "Seu cabelo tá ressecado. Faço uma hidratação agora? Fica macio e é só R$ 20."' />,
  ],
  [
    'Vendeu? Aperta "+1 vendi"',
    'Na hora chega a notificação de venda aprovada, igual de quem vende pela internet. É o gostinho que faz ele querer a próxima.',
    <div key="v" className="grid gap-2">
      <span className="justify-self-start rounded-xl bg-[#14833b] px-4 py-3 text-base font-extrabold leading-none text-white">+1 vendi</span>
      <Notificacao titulo="Venda aprovada!" texto="Hidratação · R$ 9,50" />
    </div>,
  ],
  [
    'Os dois enxergam tudo',
    'O barbeiro vê quanto já ganhou, quanto falta e quantas vendas por dia. O dono recebe cada venda no celular, sem perguntar nada pra ninguém.',
    <div key="m" className="rounded-[14px] bg-white px-3 py-2.5 text-[13px] text-[#16161a]">
      <small className="block font-semibold tracking-[0.02em] text-[#6b6b75]">SEUS EXTRAS ESTE MÊS</small>
      <strong className={`${titulo} block text-[22px] leading-tight text-[#127a12]`}>≈ R$ 183</strong>
      de ≈ R$ 425 do plano
      <div className="my-1.5 h-2 rounded-lg bg-[#e4e4ea]">
        <i className="block h-full w-[43%] rounded-lg bg-[#127a12]" />
      </div>
      Faltam 22 vendas: cerca de 1,6 por dia.
    </div>,
  ],
]

export function PassosExtrafix() {
  return (
    <section aria-labelledby="como-t">
      <h2 id="como-t" className={`${titulo} text-[clamp(26px,3.4vw,38px)] leading-[1.08]`}>
        Como o Extrafix faz o extra sair
      </h2>
      <p className="mb-6 mt-2 text-[17px] text-[#9a9aa2]">Sem baixar aplicativo. É um link no celular de cada barbeiro.</p>
      <ol className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        {PASSOS.map(([t, x, visual], i) => (
          <li key={t} className="grid grid-rows-[auto_auto_1fr] gap-3 rounded-[20px] border border-[#26262a] bg-[#151517] p-4">
            <div className={vis}>{visual}</div>
            <h3 className={`${titulo} flex items-baseline gap-2.5 text-[19px] leading-tight`}>
              <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#39ff14] text-[15px] text-[#0b0b0c]">{i + 1}</span>
              {t}
            </h3>
            <p className="text-[15.5px] text-[#cfcfd6]">{x}</p>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-[13px] text-[#9a9aa2]">Telas de exemplo, com nomes e valores de exemplo.</p>
    </section>
  )
}

export function VideoCelular() {
  return (
    <div className="mx-auto aspect-[432/938] w-[min(258px,70vw)] overflow-hidden rounded-[34px] border-[6px] border-[#26262a] bg-black">
      <video
        src="/extra/extrafix-celular.mp4"
        poster="/extra/extrafix-celular.jpg"
        autoPlay
        muted
        loop
        playsInline
        preload="metadata"
        aria-label="Gravação da tela de bloqueio cheia de notificações de venda aprovada"
        className="block h-full w-full object-cover"
      />
    </div>
  )
}

export function MeuCelularHoje() {
  return (
    <section aria-labelledby="real-t" className="grid items-center gap-[clamp(24px,4vw,56px)] rounded-[28px] border border-[#2a2840] bg-gradient-to-b from-[#1a1730] to-[#0e0d18] p-[clamp(22px,3.5vw,44px)] md:grid-cols-[minmax(0,1fr)_auto]">
      <div>
        <h2 id="real-t" className={`${titulo} mb-3 text-[clamp(26px,3.4vw,38px)] leading-[1.08]`}>
          Isso é o meu celular hoje
        </h2>
        <p className="mb-2.5 max-w-[44ch] text-[17px] text-[#d6d5e2]">Gravação real da minha tela de bloqueio, numa terça, 1º de dezembro. Cada &quot;Venda aprovada!&quot; é um extra vendido na Demôi.</p>
        <p className="mb-2.5 max-w-[44ch] text-[17px] text-[#d6d5e2]">Eu não perguntei nada pra ninguém. O celular me contou.</p>
        <p className="mt-3.5 text-[13px] text-[#9a9aa2]">Ainda aparece &quot;Tarefix&quot; na notificação, o nome de quando ele nasceu.</p>
      </div>
      <VideoCelular />
    </section>
  )
}
