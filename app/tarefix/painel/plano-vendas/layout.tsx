import { metadataVendas } from '@/lib/tarefix/metadataExtrafix'

// quem tem os dois apps: salvar na tela inicial daqui cria o app Extrafix
export const generateMetadata = metadataVendas

export default function Layout({ children }: { children: React.ReactNode }) {
  return children
}
