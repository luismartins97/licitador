# Instagram do Licitador

## Criar o perfil

1. No Instagram, crie a conta com o e-mail da empresa.
2. Usuário: tente `licitador`, `licitador.app`, `licitadorapp` ou `app.licitador`, nesta ordem.
3. Em **Configurações > Tipo de conta**, mude para **conta profissional, Empresa**, categoria "Software". A publicação automática exige isso.
4. Foto: `foto-do-perfil.jpg`.

| Campo | Texto |
|---|---|
| Nome (entra na busca) | Licitador: licitações no celular |
| Bio | Licitações do PNCP para o que a sua empresa vende.<br>Alerta no celular, certidões e documentos.<br>14 dias grátis, sem cartão. |
| Link | `https://www.SEUDOMINIO.com.br/hoje` |

Capas dos destaques: `destaque-como-funciona.jpg`, `destaque-dicas.jpg`, `destaque-certidoes.jpg` e `destaque-duvidas.jpg`.

## Primeiras 9 publicações

Publique na ordem dos números. Veja em `previa-da-grade.jpg` como fica o perfil. Sugestão: as três primeiras no dia da abertura e depois uma a cada dois dias.

**01**

```
Quantas licitações do seu segmento saíram hoje? E quantas você viu?

O Licitador acompanha o Portal Nacional de Contratações Públicas e avisa no seu celular quando sai algo que combina com o que você vende.

Veja as de hoje no link da bio, sem cadastro.

#licitacao #licitacoes #pncp #pregaoeletronico #vendasparagoverno
```

**02**

```
MEI pode, sim, vender para o governo.

A Lei Complementar 123/2006 dá vantagens a quem é pequeno: itens de até R$ 80 mil são, em regra, reservados a micro e pequenas empresas (há exceções na lei), e quem vence com certidão fiscal vencida tem 5 dias úteis, prorrogáveis, para regularizar.

Marque um MEI que precisa saber disso.

#mei #microempresa #licitacao #compraspublicas #empreendedorismo
```

**03**

```
Perder uma licitação ganha por causa de certidão vencida dói.

Salve esta lista. O FGTS é o que vence mais rápido: 30 dias. A lista exata está sempre no edital.

No Licitador você guarda os PDFs e recebe aviso 15, 7 e 1 dia antes de cada vencimento.

#certidoes #habilitacao #licitacao #cndt #fgts
```

**04**

```
Três nomes que aparecem em quase todo edital.

Se você está começando, olhe primeiro as dispensas e os pregões do seu segmento.

Ficou dúvida em algum? Pergunte aqui embaixo.

#pregao #dispensadelicitacao #lei14133 #licitacoes #compraspublicas
```

**05**

```
Achar o edital no último dia é quase o mesmo que não achar.

No Licitador, o que fecha em 3 dias fica separado no topo, com um toque para filtrar.

Tela com dados de exemplo.

#licitacao #pregaoeletronico #pncp #gestao
```

**06**

```
PNCP é a sigla do Portal Nacional de Contratações Públicas, criado pela Lei 14.133/2021.

Qualquer pessoa pode consultar de graça. O trabalho está em achar, no meio de tudo, o que serve para a sua empresa. É essa parte que o Licitador faz.

#pncp #lei14133 #licitacao #compraspublicas
```

**07**

```
Cinco conferências antes de clicar em enviar.

Salve para a próxima disputa e mande para quem monta as propostas com você.

#proposta #licitacao #pregaoeletronico #licitante
```

**08**

```
Conte aqui: o que a sua empresa vende e em qual cidade?

Respondemos com o link das licitações abertas do seu segmento.

#licitacoes #fornecedores #vendasparagoverno #pequenasempresas
```

**09**

```
14 dias para testar tudo, sem cartão.

Escolha o que você vende, ative o alerta e veja o que aparece. Link na bio.

#licitacao #licitacoes #pncp #compraspublicas
```

## Publicação automática todo dia

O servidor já monta uma arte com as maiores licitações do dia e publica às 9h. Para ligar:

1. Crie uma página no Facebook e conecte o Instagram a ela.
2. Em developers.facebook.com, crie um app do tipo Empresa com a API do Instagram e gere um token de longa duração com permissão para publicar.
3. No Railway, preencha `INSTAGRAM_USER_ID` e `INSTAGRAM_TOKEN`. Se quiser, limite os temas em `INSTAGRAM_SEGMENTOS`.
4. No app, abra **Painel > Ver arte do dia**, confira e toque em **Publicar no Instagram agora**.

Preencha também `REDES_SOCIAIS` com o endereço do perfil: ele aparece no rodapé do site e ajuda o Google a ligar o perfil à marca.
