import ParearTv from './ParearTv'

/**
 * barbermeta.com.br/tv: o endereço curto que se digita no navegador da TV.
 * Mostra um código; o dono digita no celular e a TV abre o ranking sozinha.
 * Da segunda vez em diante a TV já lembra e abre direto.
 */
export default function PaginaParearTv({ searchParams }: { searchParams: { novo?: string } }) {
  return <ParearTv novo={searchParams.novo === '1'} />
}
