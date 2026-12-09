/* eslint-disable @next/next/no-img-element */

/** Foto do barbeiro, ou as iniciais num círculo quando não há foto. */
export default function Avatar({ nome, foto, tamanho = 40 }: { nome: string; foto?: string | null; tamanho?: number }) {
  const iniciais = (nome ?? '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('')
  if (foto) {
    return (
      <img
        src={foto}
        alt=""
        width={tamanho}
        height={tamanho}
        className="shrink-0 rounded-full object-cover ring-1 ring-b2-borda"
        style={{ width: tamanho, height: tamanho }}
      />
    )
  }
  return (
    <span
      aria-hidden
      className="b2-titulo grid shrink-0 place-items-center rounded-full bg-b2-sup3 font-bold text-b2-suave ring-1 ring-b2-borda"
      style={{ width: tamanho, height: tamanho, fontSize: Math.round(tamanho * 0.38) }}
    >
      {iniciais || '?'}
    </span>
  )
}
