'use client'

import FormCheckout from '@/components/comprar/FormCheckout'
import { useEscuro } from '@/components/tarefix/useEscuro'

/** Renovar (ou ligar) o Tarefix da conta logada: R$ 47, mais 1 ano. Os dados vêm da conta. */
export function BotaoRenovarTarefix({ ligar = false }: { ligar?: boolean }) {
  const escuro = useEscuro()
  return (
    <FormCheckout
      produto="tarefix"
      tema={escuro ? 'escuro' : 'claro'}
      soBotao
      extras={{ renovacao: true }}
      botao={ligar ? 'Ligar o Tarefix · R$ 47 por ano' : 'Renovar por R$ 47 · mais 1 ano'}
      fazer={ligar ? 'liberar o Tarefix' : 'renovar o Tarefix'}
      origem={ligar ? 'painel-ligar-tarefix' : 'painel-renovar'}
    />
  )
}
