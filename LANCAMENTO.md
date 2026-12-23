# Lançamento do MontarX, na ordem certa

O código, a logo, as artes e os textos estão prontos. O que falta depende de conta, documento ou pagamento seu. Faça nesta ordem: cada etapa libera a seguinte.

## 1. Domínio (faça hoje)

1. Registre `montarx.com.br` em registro.br com o seu CNPJ (estava livre em 23/12/2026; R$ 40 por ano). Peça também o registro da marca "MontarX" no INPI, classes 9, 35 e 42.
2. No Railway, abra o serviço **licitador > Settings > Networking > Custom Domain** e adicione dois endereços: `www.montarx.com.br` (site e app) e `assinar.montarx.com.br` (pagamento).
3. O Railway mostra os registros DNS de cada endereço. Copie todos para a zona DNS do registro.br e espere o cadeado aparecer.
4. Nas variáveis do Railway, preencha:

| Variável | Valor |
|---|---|
| `APP_URL` | `https://www.montarx.com.br` |
| `CHECKOUT_URL` | `https://assinar.montarx.com.br` |
| `EMPRESA_NOME`, `EMPRESA_CNPJ`, `EMPRESA_CIDADE` | dados da sua empresa |
| `CONTATO_EMAIL` | e-mail de atendimento |

Assim que `APP_URL` muda, o endereço antigo do Railway passa a apontar sozinho para o novo.

**Não publique na Play Store antes disso.** O domínio fica gravado dentro do app Android.

## 2. O que precisa funcionar antes de vender

O site, os planos e a ficha da loja prometem estes recursos. Hoje eles estão desligados no servidor por falta de chave. Ligue cada um ou tire a promessa do texto.

| Recurso prometido | Variáveis | Sem isso |
|---|---|---|
| Cobrança | `ASAAS_API_KEY`, `ASAAS_WEBHOOK_TOKEN` | ninguém consegue assinar |
| Alerta por e-mail e aviso de fim do teste | `RESEND_API_KEY`, `EMAIL_FROM` | só a notificação no celular funciona |
| Leitura de edital com IA | `ANTHROPIC_API_KEY` | o botão avisa que está desligado |
| Alerta por WhatsApp | `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_ID` | canal aparece como não ativado |
| Certidão automática | `INFOSIMPLES_TOKEN` ou `SERPRO_*` | o cliente emite no site oficial e envia o PDF |

Para abrir ao público, o mínimo é cobrança e e-mail. Sem e-mail, quem esquecer a senha não consegue voltar: o "Esqueci minha senha" já existe, mas depende dele.

## 3. Play Store (adiada: por enquanto, só o site)

O passo a passo está em [GUIA-PLAY-STORE.md](GUIA-PLAY-STORE.md) e os textos e imagens em [loja-play/](loja-play/FICHA-PLAY.md).

1. Peça o número **D-U-N-S** do CNPJ no site da Dun & Bradstreet. É gratuito e leva alguns dias, então peça logo.
2. Abra a conta no Play Console como **organização** (US$ 25, uma vez).
3. No GitHub, crie os segredos `ANDROID_KEYSTORE_BASE64` e `ANDROID_KEYSTORE_PASSWORD` e as variáveis `DOMINIO` (o endereço com `www`, sem `https://`) e `ANDROID_PACOTE`.
4. Rode **Actions > App Android (Play Store)** e baixe o `.aab`.
5. Crie o app, envie para o **teste interno** e copie a impressão SHA-256 da assinatura do Google para `ANDROID_SHA256`, junto da que já está lá.
6. Com o app abrindo sem barra de endereço, envie para produção.
7. Depois de aprovado, preencha `PLAY_URL` no Railway: o link da loja aparece no site.

## 4. Instagram

Fotos, legendas e texto do perfil estão em [instagram/COMO-USAR.md](instagram/COMO-USAR.md).

## 5. Google

O que já está no site:

- página inicial própria, com texto, dúvidas e números reais (antes só havia a tela de login);
- uma página para cada segmento, cada estado e cada combinação dos dois, como `/licitacoes/alimentos/sao-paulo`;
- título, descrição, endereço limpo e dados estruturados em cada página, ligadas entre si;
- mapa do site só com o que está aberto, e licitação encerrada fora da busca.

O que você faz, depois do domínio:

1. Entre no **Google Search Console**, adicione o endereço e escolha a verificação por **Tag HTML**. Cole só o conteúdo da tag em `GOOGLE_VERIFICACAO`, no Railway.
2. Em **Sitemaps**, envie `sitemap.xml`.
3. Em **Inspeção de URL**, peça a indexação da página inicial, de `/licitacoes` e das páginas dos seus três segmentos mais fortes.
4. Coloque o link do site no Instagram, na Play Store e onde a sua empresa já aparece. Link de fora é o que mais falta a um domínio novo.
5. Uma vez por semana, olhe **Desempenho** no Search Console: ele mostra por quais buscas você aparece e em que posição.

**O que esperar.** Ninguém garante primeira posição, e quem prometer isso está enganando você. Um domínio novo costuma aparecer primeiro para o próprio nome e para buscas específicas, como "licitação material escolar Campinas" ou o objeto de um edital. Termos disputados, como "licitações abertas", têm concorrentes antigos e levam meses. Para estar no topo desde o primeiro dia, só com anúncio pago no Google Ads.

## Para refazer as artes

| Comando | O que gera |
|---|---|
| `node scripts/gerar-icones.mjs` | ícones do site, do Android e da loja |
| `node scripts/artes.mjs` | capturas da Play Store, Instagram, logo e prévia de link (usa o Edge ou o Chrome) |
