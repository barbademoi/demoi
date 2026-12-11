# Publicar a extensão "BarberMeta: Agenda Serviço" na Chrome Web Store

Tudo o que a loja pede, pronto para copiar. O pacote é o
`public/extensao/barbermeta-agenda-servico.zip` (também em
https://barbermeta.com.br/extensao/barbermeta-agenda-servico.zip depois do deploy).

## 1. Conta de desenvolvedor (uma vez)

1. Entre em https://chrome.google.com/webstore/devconsole com a conta Google da empresa.
2. Aceite o contrato e pague a taxa única de cadastro (US$ 5).
3. A conta precisa de verificação em duas etapas ligada.
4. Em **Conta**, preencha o e-mail de contato e confirme.

## 2. Enviar o pacote

**Novo item** → enviar o zip.

## 3. Aba "Página na loja"

- **Nome:** BarberMeta: Agenda Serviço (vem do pacote)
- **Resumo:** Leva o faturamento e a comissão de cada barbeiro do Agenda Serviço para o BarberMeta, com um clique. Sem senha.
- **Categoria:** Ferramentas (ou Fluxo de trabalho e planejamento)
- **Idioma:** Português (Brasil)
- **Descrição:**

```
Para donos de barbearia que usam o Agenda Serviço e o BarberMeta.

A extensão leva os números do relatório de faturamento do Agenda Serviço para o BarberMeta, o app de metas e ranking da barbearia. Assim você não precisa digitar o faturamento, a comissão e os atendimentos de cada barbeiro todo dia.

Como funciona
1. Abra o relatório de faturamento no Agenda Serviço, logado.
2. Toque no ícone do BarberMeta e em "Atualizar infos". A extensão aprende onde fica o relatório.
3. Das próximas vezes, toque em "Atualizar do Agenda Serviço" dentro do BarberMeta: a extensão abre o relatório, lê os números e você confere antes de salvar.

Sem senha
A extensão usa o login que já está aberto no seu navegador. Ela nunca pede, lê ou guarda a sua senha do Agenda Serviço nem a do BarberMeta.

O que ela lê e envia
Só os totais de cada profissional (serviços, produtos, assinaturas, comissão e atendimentos) e o período do relatório. Nomes e telefones de clientes não saem do Agenda Serviço. Ela não muda nada no Agenda Serviço.

Precisa de uma conta no BarberMeta (barbermeta.com.br).
Esta extensão não é feita nem mantida pelo Agenda Serviço.
```

- **Ícone:** `docs/extensao/loja-icone-128.png`
- **Capturas de tela (1280x800):** `docs/extensao/loja-print-1.png` e `docs/extensao/loja-print-2.png`
- **Bloco promocional pequeno (440x280):** `docs/extensao/loja-bloco-440x280.png`
- **Site oficial:** https://barbermeta.com.br/extensao

## 4. Aba "Práticas de privacidade"

**Finalidade única:**

```
Levar os totais do relatório de faturamento do Agenda Serviço (faturamento, comissão e atendimentos de cada profissional) para a conta do próprio usuário no BarberMeta, quando ele pede.
```

**Justificativa de cada permissão:**

| Permissão | Texto |
|---|---|
| activeTab | Ler o relatório de faturamento na aba do Agenda Serviço quando o usuário clica no ícone da extensão. |
| scripting | Rodar o leitor do relatório dentro da aba do Agenda Serviço para pegar os totais de cada profissional. |
| storage | Guardar no computador do usuário o endereço do relatório, para abrir o mesmo relatório nas próximas atualizações. |
| clipboardWrite | Copiar um diagnóstico da tela para o usuário mandar ao suporte, só quando ele toca em "Copiar diagnóstico". |
| Permissão de host (agendas.link) | Abrir e ler o relatório de faturamento do Agenda Serviço quando o usuário pede a atualização dentro do BarberMeta. |
| Permissão de host (barbermeta.com.br) | Enviar os totais para a conta do usuário no BarberMeta e receber, da página do BarberMeta, o pedido de atualização. |

**Código remoto:** Não, não uso código remoto.

**Uso de dados** (marcar):

- Informações financeiras e de pagamento (totais de faturamento da barbearia)
- Informações de identificação pessoal (nomes dos profissionais da barbearia)
- Conteúdo do site (os números do relatório)

E marcar as três declarações:

- Não vendo nem transfiro dados de usuários a terceiros, fora dos casos de uso aprovados.
- Não uso nem transfiro dados de usuários para fins não relacionados à finalidade única do item.
- Não uso nem transfiro dados de usuários para determinar a capacidade de crédito ou para fins de empréstimo.

**Política de privacidade:** https://barbermeta.com.br/extensao#privacidade

## 5. Aba "Distribuição"

- **Visibilidade:** **Não listado**. Só quem tem o link encontra a extensão, o que serve para os compradores do BarberMeta e costuma passar mais rápido na revisão.
- **Regiões:** Brasil (ou todas).
- **Preço:** gratuito.

Depois, **Enviar para revisão**. Leva de algumas horas a alguns dias.

## 6. Depois de aprovada

Copie o link da extensão na loja e coloque na Vercel, na variável
`EXTENSAO_AGENDA_LOJA_URL` (Produção). A página Conectar o Agenda Serviço passa a
mostrar o botão "Instalar na Chrome Web Store" no lugar do zip.

## Versão nova

1. Suba `version` em `extensao-agenda-servico/manifest.json` e em `EXTENSAO_AGENDA_VERSAO` (`lib/bm2/extensao.ts`).
2. Gere o zip de novo (comando no README da extensão).
3. Na loja: o item → **Pacote** → **Enviar novo pacote** → enviar para revisão.

## Edge (opcional, grátis)

O mesmo zip serve na loja do Microsoft Edge: https://partner.microsoft.com/dashboard/microsoftedge/overview
