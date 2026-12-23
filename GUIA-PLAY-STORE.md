# Licitador na Play Store, com cobrança e link das oportunidades

Este guia leva o Licitador do zero até a Play Store, já cobrando. Siga na ordem: cada etapa depende da anterior. A ordem geral do lançamento (domínio, Play Store, Instagram e Google) está em [LANCAMENTO.md](LANCAMENTO.md).

## Como as três partes se encaixam

1. **O link de cada oportunidade.** Toda licitação coletada ganha uma página pública, como `https://www.licitador.com.br/o/46000000000100-2026-123`. Ela aparece com imagem e valor quando colada no WhatsApp. O convite da página leva ao cadastro já com o segmento e o estado daquela licitação, e a pessoa entra no app vendo oportunidades parecidas. A página `/hoje` lista as do dia e serve de link da bio do Instagram. As páginas `/licitacoes/...` reúnem tudo o que está aberto por segmento e estado.
2. **A cobrança.** Toda conta nova tem 14 dias grátis. Depois, a empresa assina um dos planos pelo Asaas (Pix, boleto ou cartão). Quando o pagamento cai, o Asaas avisa o servidor e o acesso é liberado na hora.
3. **O app Android.** É o próprio site empacotado para a Play Store (tecnologia Trusted Web Activity, da Google). Quando você atualiza o site, o app atualiza junto. Só é preciso gerar um pacote novo para trocar nome, ícone ou domínio.

| Plano | Mensal | Anual | Para quem |
|---|---|---|---|
| Essencial | R$ 79 | R$ 790 | Vende produtos e quer os alertas (até 3 segmentos) |
| Profissional | R$ 149 | R$ 1.490 | Disputa toda semana: segmentos ilimitados, certidões automáticas, 20 leituras de edital por IA |
| Obras | R$ 249 | R$ 2.490 | Construtoras: tudo, montador de proposta e 60 leituras por IA |

Com uma mistura de 40% Essencial, 45% Profissional e 15% Obras, o ticket médio fica perto de R$ 136, acima dos R$ 130 que calculamos para sobrar R$ 100 por empresa. Os preços mudam sem mexer no código, pela variável `PLANOS_PRECOS`.

## 1. Antes de tudo: nome e domínio

1. Busque "Licitador" no INPI (busca de marcas, classes 9, 35 e 42) e registre a marca.
2. Registre o domínio no registro.br. Os exemplos deste guia usam `licitador.com.br`; troque pelo seu.
3. Crie o e-mail de contato (ex.: `contato@licitador.com.br`). Ele aparece na Play Store e na política de privacidade.

## 2. Servidor no ar, com dois endereços

Siga "Publicar na nuvem" no README. Desta vez, aponte **dois** endereços para o mesmo servidor:

| Endereço | Para quê |
|---|---|
| `www.licitador.com.br` | O app, os alertas e as páginas públicas (`APP_URL`) |
| `assinar.licitador.com.br` | Os links de pagamento enviados por e-mail (`CHECKOUT_URL`) |

O segundo endereço existe por causa da regra da Play Store (veja a seção 6): links do endereço principal abrem dentro do app, onde não se pode vender, e links do segundo abrem no navegador.

No `.env`, preencha também:

```
EMPRESA_NOME=Sua Empresa Ltda
EMPRESA_CNPJ=00.000.000/0001-00
EMPRESA_CIDADE=Penápolis/SP
CONTATO_EMAIL=contato@licitador.com.br
```

Esses dados entram sozinhos na política de privacidade (`/privacidade`), nos termos (`/termos`) e na página de exclusão de conta (`/excluir-conta`). Os textos são modelos: peça a um advogado para revisar antes de abrir ao público.

Entre no app como administrador e abra **Painel**. O quadro rosa "Antes de publicar" lista o que ainda falta configurar.

## 3. Notificações no celular

Não precisam de configuração. O servidor gera as chaves na primeira vez que sobe. Só exigem `https`. Teste na aba **Alertas**, linha "Notificação no celular": toque em **Ativar** e depois em **Testar**.

## 4. Cobrança pelo Asaas

1. Abra uma conta PJ no Asaas e conclua a aprovação dos documentos.
2. Para testar sem dinheiro de verdade, crie também uma conta em `sandbox.asaas.com`.
3. Em **Integrações > Chaves de API**, gere a chave e coloque em `ASAAS_API_KEY`. Ela começa com `$`: no arquivo `.env` do Docker, escreva entre aspas simples (`'$aact_...'`).
4. No sandbox, use `ASAAS_URL=https://api-sandbox.asaas.com/v3`. Em produção, `https://api.asaas.com/v3`.
5. Invente um token de 32 caracteres ou mais (letras e números, sem espaços) e coloque em `ASAAS_WEBHOOK_TOKEN`.
6. Em **Integrações > Webhooks > Adicionar**, cadastre:
   - **URL:** `https://www.licitador.com.br/api/pagamentos/asaas`
   - **Token de autenticação:** o mesmo do passo 5
   - **Versão da API:** v3; **envio:** sequencial
   - **Eventos de cobrança:** criada, confirmada, recebida, vencida, estornada e removida
   - **Eventos de assinatura:** removida e inativada
7. Reinicie o servidor. No app, entre com uma conta de teste, vá em **Plano e conta**, escolha um plano e pague no sandbox. O status deve mudar para "Plano Profissional" em segundos.

O que acontece sozinho depois disso:

- O Asaas gera as cobranças seguintes todo mês (ou ano) e manda o link por e-mail.
- Se um pagamento atrasar, o acesso continua por 5 dias (`CARENCIA_DIAS`) e depois é suspenso.
- Quem cancela mantém o acesso até o fim do período pago.
- Quem está no teste recebe e-mail 3 dias antes, no último dia e quando o teste acaba, com o link de `assinar.licitador.com.br`.
- No **Painel**, você acompanha a receita mensal, os pagantes, o ticket médio e de onde vêm os cadastros. Em **Dar cortesia**, libera um plano por alguns dias para clientes, parceiros ou para a revisão do Google.

## 5. Conta de desenvolvedor no Google Play

1. Abra a conta em `play.google.com/console`. A taxa é de US$ 25, paga uma vez.
2. **Abra como organização, com o CNPJ.** Contas pessoais criadas depois de novembro de 2023 só podem publicar depois de um teste fechado com pelo menos 12 testadores por 14 dias seguidos. Contas de organização não têm essa exigência.
3. A conta de organização pede o número D-U-N-S da empresa. Ele é gratuito no site da Dun & Bradstreet e costuma levar alguns dias úteis para sair.
4. Conclua a verificação de identidade que o Google pedir.

## 6. A regra de pagamentos da Play Store (por que o app não mostra preços)

A Google exige que apps da Play Store que vendem software ou serviço na nuvem dentro do app usem o sistema de pagamento do Google Play, que cobra comissão. Também proíbe levar o usuário, de dentro do app, para pagar em outro lugar.

O Licitador faz assim, e você não precisa configurar nada:

- **No app da Play Store** (ele abre o site com `?origem=android`), a tela **Plano e conta** mostra só a situação do plano. Não há preços, botões de assinar nem links de pagamento.
- **No navegador** (computador ou celular), a mesma tela mostra os planos e o botão de assinar.
- **Os avisos de fim do teste vão por e-mail**, com o link de `assinar.licitador.com.br`, que abre no navegador.

O mesmo login vale nos dois lugares: quem assina pelo site usa o app normalmente.

Mais adiante, há dois caminhos para vender dentro do app, se valer a pena:

- **Faturamento do Google Play:** comissão de 15% nas assinaturas. Dá para ativar no próprio pacote Android.
- **Escolha de faturamento do usuário:** o Brasil participa do programa. O cliente escolhe entre o Google Play e o seu meio de pagamento, e a comissão cai 4 pontos quando ele escolhe o seu. Exige programação Android nativa e relatório de cada venda ao Google.

## 7. Gerar o pacote do app (.aab)

O projeto Android já está pronto na pasta `android/`, configurado para Android 16 (API 36), a versão que a Play Store exige desde 31 de agosto de 2026. Quem gera o pacote é o GitHub, de graça.

1. Crie uma conta no GitHub e um repositório **privado** chamado `licitador`.
2. Envie a pasta do projeto, de preferência pelo GitHub Desktop. Pelo site, arraste em duas partes, porque o limite é de 100 arquivos por envio. **Não envie a chave do Android nem o arquivo `.env`.**
3. Em **Settings > Secrets and variables > Actions**:
   - Aba **Secrets**, crie `ANDROID_KEYSTORE_BASE64` (conteúdo do arquivo `chave-upload.base64.txt`) e `ANDROID_KEYSTORE_PASSWORD` (a senha do `LEIA-ME` da chave).
   - Aba **Variables**, crie `DOMINIO` (ex.: `www.licitador.com.br`) e `ANDROID_PACOTE` (ex.: `br.com.licitador.app`).
4. Abra a aba **Actions**, escolha **App Android (Play Store)**, clique em **Run workflow** e informe a versão (`1.0.0`).
5. Em uns 5 minutos, a execução termina. Baixe o `.aab` em **Artifacts**.

O nome do pacote (`br.com.licitador.app`) não pode mudar depois da primeira publicação. Escolha agora, de preferência com o seu domínio ao contrário.

A cada nova versão, rode o mesmo workflow com um número maior (`1.0.1`, `1.1.0`). O código interno da versão sobe sozinho.

## 8. Criar o app no Play Console

1. **Criar app:** nome "Licitador: radar de licitações", idioma português (Brasil), app, gratuito.
2. **Ficha da loja:** copie textos e imagens da pasta `loja-play/` (arquivo `FICHA-PLAY.md`).
3. **Conteúdo do app:** responda privacidade, acesso, anúncios, classificação, público-alvo, segurança dos dados e exclusão de conta, como está em `FICHA-PLAY.md`.
4. **Conta de teste para a revisão:** crie uma conta no app e, no Painel, dê cortesia do plano Obras por 365 dias. Informe e-mail e senha em "Acesso ao app".
5. **Teste interno:** em **Testar e lançar > Teste > Teste interno**, crie uma versão e envie o `.aab`. Aceite a **Assinatura de apps do Google Play**.

## 9. Ligar o app ao site (sem a barra do navegador)

O app só abre em tela cheia depois que o site confirma que o app é seu.

1. No Play Console, abra **Testar e lançar > Configuração > Integridade do app > Assinatura de apps** e copie a **impressão digital SHA-256 da chave de assinatura do app**.
2. No `.env`, acrescente essa impressão em `ANDROID_SHA256`, separada por vírgula da que já está lá (a da sua chave de upload).
3. Reinicie o servidor e abra `https://www.licitador.com.br/.well-known/assetlinks.json`. As duas impressões devem aparecer.
4. Instale o app pelo link do teste interno. Ele deve abrir sem barra de endereço. Se a barra aparecer, confira o domínio, o pacote e as impressões.

## 10. Publicar

1. Com o teste interno funcionando, crie a versão de **Produção** com o mesmo `.aab`, país Brasil.
2. Envie para revisão. A primeira costuma levar de alguns dias a uma semana.
3. Depois de aprovado, divulgue o link da Play Store no Instagram, no `/hoje` e nos e-mails.

## 11. Fazer o link das oportunidades chegar a quem tem interesse

- **Bio do Instagram:** `www.licitador.com.br/hoje`. As artes diárias já dizem isso.
- **Grupos de WhatsApp de fornecedores:** compartilhe as páginas `/o/...` das maiores licitações do dia. A prévia mostra objeto, valor e prazo, e o convite já cadastra no segmento certo.
- **Google:** cadastre o domínio no Google Search Console e envie `www.licitador.com.br/sitemap.xml`. Cada licitação vira uma página que pode aparecer nas buscas.
- **No app:** o botão **Compartilhar** de cada oportunidade manda o link para a equipe ou para um parceiro.
- **Acompanhe:** no Painel, "Cadastros por origem" mostra quantos vieram de link de oportunidade, da página Hoje e do app Android.

## 12. iPhone

A Apple recusa apps que são só um site empacotado. Por enquanto, quem usa iPhone abre o site no Safari e escolhe **Compartilhar > Adicionar à Tela de Início**. Ganha o ícone do Licitador e recebe notificações (iOS 16.4 ou mais novo). Um app nativo para a App Store pode vir depois, quando a base de clientes justificar.

## Custos para lançar

| Item | Valor |
|---|---|
| Conta Google Play | US$ 25, uma vez |
| D-U-N-S | Gratuito |
| GitHub (repositório privado e geração do pacote) | Gratuito no uso normal |
| Asaas | Sem mensalidade; tarifa por cobrança paga (confira a tabela atual no site do Asaas) |
| Registro de marca no INPI | Conforme a tabela do INPI |
