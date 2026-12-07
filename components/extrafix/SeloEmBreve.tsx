/** Selo "EM BREVE" (aulas de como usar, até o admin colar o link da aula em Acessos). */
export function SeloEmBreve({ className = '' }: { className?: string }) {
  return <span className={`inline-flex h-fit shrink-0 items-center rounded-full bg-[#39FF14] px-2.5 py-1 text-[11px] font-black uppercase leading-none tracking-wide text-[#0B0B0C] ${className}`}>Em breve</span>
}
