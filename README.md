# MontarX

Vai publicar? Comece por [LANCAMENTO.md](LANCAMENTO.md).

Radar de licitações do PNCP, alertas para o licitante, certidões em dia e montagem de proposta no papel da empresa.

## O que o sistema faz

| Parte | Como funciona |
|---|---|
| **Radar do PNCP** | A cada 30 minutos busca na API pública do PNCP as licitações publicadas ontem e hoje (`/v1/contratacoes/publicacao`); uma vez por dia, de madrugada, varre todas as que estão com propostas abertas (`/v1/contratacoes/proposta`). Respeita os limites do PNCP: 50 registros por página e 12 chamadas por minuto. |
| **Interesses** | Cada empresa escolhe segmentos prontos (material escolar, pavimentação, merenda, limpeza, informática, saúde…), palavras extras, palavras a ignorar, estados, modalidades e faixa de valor. |
| **Alertas** | Notificação no celular (Web Push, também no app da Play Store), e-mail, WhatsApp e SMS. A empresa escolhe entre "assim que aparecer" e "resumo diário às 7h". Ninguém recebe a mesma oportunidade duas vezes. |
| **Link de cada oportunidade** | Toda licitação tem uma página pública (`/o/...`) com prévia bonita no WhatsApp, botão de compartilhar e convite "receba licitações como esta", que já cria a conta com o segmento e o estado daquela licitação. A página `/hoje` lista as do dia por segmento e serve de link da bio do Instagram. |
| **Planos e cobrança** | 14 dias grátis; depois, planos Essencial, Profissional e Obras, cobrados pelo Asaas (Pix, boleto ou cartão). O webhook do Asaas libera o acesso na hora. Avisos de fim do teste por e-mail. |
| **App Android** | O mesmo app empacotado para a Play Store (Trusted Web Activity). Atualizou o site, atualizou o app. Veja o [guia da Play Store](GUIA-PLAY-STORE.md). |
| **Instagram** | Todo dia às 9h o sistema gera uma arte com as oportunidades do dia e publica no perfil do MontarX. A Meta não permite mandar mensagem direta para quem nunca escreveu para a conta, por isso a divulgação é por publicação. |
| **Certidões** | Emissão automática por API paga (Serpro para a CND federal; Infosimples para FGTS, CNDT e outras). Sem API, funciona no modo gratuito: o licitante envia o PDF, o sistema lê tipo, situação e validade, e avisa 15, 7 e 1 dia antes de vencer. Pode renovar sozinho. |
| **Leitura de edital com IA** | Lê o edital direto do PNCP (ou um PDF enviado) e devolve checklist de habilitação, declarações exigidas, prazos e pontos de atenção. |
| **Montador de proposta** | Desconto linear, planilhas, BDI, cronograma, declarações e PDF timbrado. Hoje vem com o exemplo real da CE 020/2026 de Penápolis. |
| **Painel** | O administrador vê receita mensal, pagantes, ticket médio, origem dos cadastros, coletas, envios e publicações; libera cortesias e dispara cada rotina manualmente. |

## Publicar na nuvem (passo a passo)

O sistema roda num único contêiner Docker e guarda tudo (banco SQLite, PDFs, artes) na pasta `/data`. **Essa pasta precisa de disco persistente**, senão os dados somem a cada atualização.

### Opção A: serviço de nuvem que publica a partir do GitHub (Railway, Render, Fly.io e parecidos)

1. Crie um repositório privado no GitHub e envie esta pasta.
2. No serviço de nuvem, crie um projeto a partir do repositório. Ele detecta o `Dockerfile` sozinho.
3. Adicione um **volume/disco persistente** montado em `/data`.
4. Cadastre as variáveis de ambiente (copie de `.env.example`). As mínimas são `APP_URL` e `ADMIN_EMAILS`; o resto liga cada recurso.
5. Ligue um domínio próprio (ex.: `www.montarx.com.br`) e confirme que abre com `https://`. Ligue também o subdomínio dos pagamentos (`assinar.montarx.com.br`, em `CHECKOUT_URL`) ao mesmo serviço.
6. Acesse o endereço, clique em **Criar conta** com o e-mail de administrador e abra a aba **Painel**.

### Opção B: servidor próprio (VPS) com HTTPS automático

```bash
# no servidor, com Docker instalado
git clone <seu-repositorio> montarx && cd montarx
cp .env.example .env    # preencha APP_URL, DOMINIO, ADMIN_EMAILS e os canais
docker compose up -d    # sobe o app e o Caddy (certificado HTTPS automático)
docker compose logs -f app
```

Antes, aponte o DNS do domínio (registro A) para o IP do servidor.

**Backup:** copie o volume `dados` (ou a pasta `/data`) todo dia. Ele tem o banco e os PDFs das certidões.

## Ligando cada integração

### E-mail
No Railway, use o Resend (`RESEND_API_KEY` e `EMAIL_FROM`): ele envia por HTTPS, e o Railway só libera SMTP no plano Pro. Em outra hospedagem, qualquer SMTP serve (provedor de e-mail transacional ou o da sua hospedagem). Preencha `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` e `EMAIL_FROM`. Configure SPF e DKIM do domínio para os alertas não caírem no spam. Para testar sem enviar nada, use `SMTP_HOST=log`.

### WhatsApp (Cloud API da Meta)
1. Crie uma conta no Meta Business e um app com o produto WhatsApp.
2. Cadastre o número da empresa e anote o **Phone number ID** (`WHATSAPP_PHONE_ID`).
3. Gere um **token permanente** de usuário do sistema (`WHATSAPP_TOKEN`).
4. Crie um **modelo de mensagem** chamado `alerta_oportunidade`, categoria **Utilidade**, idioma **Português (BR)**, com 4 variáveis no corpo, por exemplo:

   > Olá, {{1}}! O MontarX encontrou {{2}} oportunidade(s) para você. Destaque: {{3}}. Veja todas: {{4}}

5. Espere a aprovação do modelo. Só envie para quem marcou WhatsApp na aba Alertas: a Meta exige que a pessoa tenha autorizado.

### SMS (Twilio)
`TWILIO_SID`, `TWILIO_TOKEN` e `TWILIO_FROM` (número comprado na Twilio, em formato internacional).

### Instagram
1. Use uma conta **profissional** do Instagram ligada a uma **Página do Facebook**.
2. No mesmo app da Meta, peça as permissões de publicação de conteúdo do Instagram.
3. Gere um token de longa duração (`INSTAGRAM_TOKEN`) e pegue o ID da conta do Instagram (`INSTAGRAM_USER_ID`).
4. `APP_URL` precisa estar público em HTTPS: o Instagram baixa a arte pelo endereço `APP_URL/media/...`.
5. Use **Ver arte do dia** no Painel para conferir antes de ligar.

### Certidões automáticas
- **Serpro · Consulta CND** (CND federal): contrate a API no Serpro e preencha `SERPRO_CONSUMER_KEY`, `SERPRO_CONSUMER_SECRET` e `SERPRO_CND_URL`, com o endereço do serviço que aparece na página da API. O sistema já trata o reprocessamento (Status 7) e salva o PDF.
- **Infosimples** (FGTS, CNDT e outras): preencha `INFOSIMPLES_TOKEN`. As rotas padrão são `receita-federal/pgfn`, `caixa/regularidade` e `tribunal/tst/cndt`. **Confira cada uma no painel da Infosimples antes de ligar** e ajuste em `INFOSIMPLES_ROTAS` se mudar. Certidões estaduais e municipais têm uma rota por UF ou cidade; cadastre também em `INFOSIMPLES_ROTAS`.
- Os sites oficiais têm captcha. O sistema **não** tenta burlar captcha: automação só por API contratada.

### Cobrança (Asaas)
Passo a passo completo no [guia da Play Store e da cobrança](GUIA-PLAY-STORE.md#4-cobrança-pelo-asaas). Resumo: `ASAAS_API_KEY`, `ASAAS_WEBHOOK_TOKEN` e um webhook no Asaas apontando para `APP_URL/api/pagamentos/asaas`.

### Notificações no celular
Funcionam sem configurar nada: o servidor gera as chaves (VAPID) na primeira vez e guarda no banco. Exigem `APP_URL` com https. No iPhone, funcionam quando a pessoa adiciona o site à Tela de Início (iOS 16.4 ou mais novo).

### Leitura de edital com IA
Crie uma chave de API em console.anthropic.com e preencha `ANTHROPIC_API_KEY`. Editais de até 90 páginas vão inteiros, como PDF; os maiores vão pelos trechos que importam (habilitação, proposta, prazos).

## Rodar no computador e testar

Requer Node.js 22.13 ou mais novo.

```bash
npm install
npm test            # ponta a ponta com PNCP, WhatsApp, Instagram, SMS, certidões, IA, Asaas e push simulados
node test/demo.js   # sobe uma demonstração em http://localhost:3998 com dados simulados
npm start           # roda de verdade (use um .env)
```

## O que conferir no primeiro dia em produção

1. **Coleta do PNCP:** no Painel, clique em **Coletar agora** e veja se aparecem oportunidades, sem erros. Para começar mais leve, limite os estados em `RADAR_UFS`.
2. **Itens e documentos:** abra **Detalhes e edital** numa oportunidade. Os caminhos usados (`/api/pncp/v1/orgaos/{cnpj}/compras/{ano}/{sequencial}/itens` e `/arquivos`) seguem o manual de integração do PNCP. Se o PNCP mudar, ajuste `PNCP_API_URL` ou o arquivo `src/pncp.js`.
3. **Canais:** use **Testar** em cada canal na aba Alertas.
4. **Certidões:** emita uma de cada tipo com o CNPJ da sua empresa antes de abrir para clientes.

## Segurança e LGPD

- O sistema guarda dados pessoais (CPF, RG, endereço do representante). Use sempre HTTPS, faça backup do `/data` e restrinja o acesso ao servidor.
- **Termos de uso** (`/termos`), **política de privacidade** (`/privacidade`) e **exclusão de conta** (`/excluir-conta` e no app) já existem, preenchidos com `EMPRESA_NOME`, `EMPRESA_CNPJ`, `EMPRESA_CIDADE` e `CONTATO_EMAIL`. São modelos: revise com um advogado antes de abrir ao público.
- Senhas ficam com hash (scrypt); sessões expiram em 30 dias; cada empresa só vê os próprios dados e certidões.

## Estrutura

```
src/pncp.js            cliente da API do PNCP
src/radar.js           coleta, itens e cruzamento com interesses
src/match.js           regras de combinação (palavras, segmentos, UF, modalidade, valor)
src/segmentos.js       segmentos prontos e suas palavras
src/notify/            e-mail, WhatsApp, SMS, Instagram e textos dos alertas
src/certidoes/         provedores (Serpro, Infosimples), leitura de PDF, rotina de vencimento
src/ia.js              leitura de edital com IA
src/planos.js          planos, teste grátis e limites de cada plano
src/gestao.js          agenda, sala da sessão (chat), peças, contratos, lembretes e vigia do PNCP
src/chat.js            separa as mensagens do chat colado e acha os prazos
src/prazos.js          dias úteis, feriados nacionais e prazos da Lei 14.133/2021
public/gestao.js       telas de agenda, chat, peças e contratos
src/pagamentos.js      cobrança pelo Asaas, webhook e avisos de fim do teste
src/paginas.js         páginas públicas (/o/..., /hoje), prévia para WhatsApp e páginas legais
src/notify/push.js     notificações no celular (Web Push)
src/server.js          API e páginas
src/agendador.js       rotinas automáticas
public/                app web (oportunidades, alertas, certidões, plano, montador, painel), PWA e ícones
android/               projeto do app Android (Trusted Web Activity, Android 16 / API 36)
.github/workflows/     gera o .aab para a Play Store e roda os testes
loja-play/             ícone, imagem de destaque, capturas e textos da ficha da Play Store
test/                  testes com serviços simulados
```

## Próximos passos sugeridos

- Montador genérico: importar a planilha orçamentária de qualquer edital (PDF ou Excel) em vez do exemplo fixo.
- Planos e cobrança (assinatura mensal por empresa).
- App de celular com notificação push.
- Banco PostgreSQL quando passar de algumas centenas de empresas.
