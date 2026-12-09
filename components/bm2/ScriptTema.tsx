/**
 * Aplica o tema salvo do 2.0 ANTES da primeira pintura (evita piscar).
 * Escuro é o padrão; o claro é escolha da pessoa (Mais → Aparência).
 * Atributo próprio (data-b2-tema) para não mexer no 1.0 nem no Tarefix.
 */
export const CHAVE_TEMA_B2 = 'bm2-tema'

export function ScriptTema() {
  const js = `try{var t=localStorage.getItem('${CHAVE_TEMA_B2}');if(t==='claro')document.documentElement.setAttribute('data-b2-tema','claro')}catch(e){}`
  return <script dangerouslySetInnerHTML={{ __html: js }} />
}
