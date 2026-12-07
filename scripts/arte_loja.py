# Monta as imagens da ficha da Play Store: ícone 512, imagem de destaque 1024x500 e capturas com legenda (1080x1920).
# Uso: python3 scripts/arte_loja.py <pasta_das_capturas> <pasta_de_saida> <pasta_das_fontes_ttf>
import sys, os
from PIL import Image, ImageDraw, ImageFont
CAP, OUT, FON = sys.argv[1], sys.argv[2], sys.argv[3]
os.makedirs(OUT, exist_ok=True)
EM, INK, BR = (0, 168, 107), (11, 15, 13), (255, 255, 255)
F = lambda w, s: ImageFont.truetype(os.path.join(FON, f'SG-{w}.ttf'), s)
ICON = os.path.join(os.path.dirname(__file__), '..', 'public', 'icones', 'icone-512.png')

def quebra(d, texto, fonte, largura):
    linhas, atual = [], ''
    for p in texto.split():
        t = (atual + ' ' + p).strip()
        if d.textlength(t, font=fonte) > largura and atual: linhas.append(atual); atual = p
        else: atual = t
    return linhas + [atual]

# 1) ícone da loja (512x512, PNG)
Image.open(ICON).convert('RGBA').resize((512, 512)).save(os.path.join(OUT, 'icone-512.png'))

# 2) imagem de destaque 1024x500
fg = Image.new('RGB', (1024, 500), EM); d = ImageDraw.Draw(fg)
d.rounded_rectangle((64, 70, 196, 202), radius=28, fill=INK)
ic = Image.open(ICON).convert('RGBA').resize((132, 132))
m = Image.new('L', (132, 132), 0); ImageDraw.Draw(m).rounded_rectangle((0, 0, 131, 131), radius=28, fill=255); fg.paste(ic, (64, 70), m)
d.text((64, 230), 'Licitador', font=F(800, 92), fill=BR)
y = 340
for l in quebra(d, 'Licitações do PNCP no seu celular, com certidões em dia e a proposta pronta.', F(600, 30), 520):
    d.text((66, y), l, font=F(600, 30), fill=(233, 255, 245)); y += 40
tela = Image.open(os.path.join(CAP, 'oportunidades.png')).convert('RGB')
tela = tela.resize((330, int(330 * tela.height / tela.width)))
x0, y0 = 640, 52
d.rounded_rectangle((x0 - 14, y0 - 14, x0 + 330 + 14, 520), radius=34, fill=INK)
fg.paste(tela.crop((0, 0, 330, 520 - y0)), (x0, y0))
fg.save(os.path.join(OUT, 'destaque-1024x500.png'))

# 3) capturas com legenda (1080x1920)
LEG = [
    ('oportunidades', 'As licitações do seu segmento, todos os dias'),
    ('detalhe', 'Itens, edital e anexos sem procurar em vários portais'),
    ('alertas', 'Escolha o que você vende e onde quer vender'),
    ('alertas-canais', 'Aviso no celular, no WhatsApp e por e-mail'),
    ('certidoes', 'Certidões em dia, com aviso antes de vencer'),
    ('publica', 'Compartilhe a oportunidade com sua equipe'),
]
for i, (nome, texto) in enumerate(LEG, 1):
    c = Image.new('RGB', (1080, 1920), EM); d = ImageDraw.Draw(c)
    y = 96
    for l in quebra(d, texto, F(800, 70), 940):
        d.text((70, y), l, font=F(800, 70), fill=BR); y += 84
    t = Image.open(os.path.join(CAP, nome + '.png')).convert('RGB')
    h = 1920 - 380 - 60; w = int(h * t.width / t.height)
    t = t.resize((w, h))
    x = (1080 - w) // 2
    d.rounded_rectangle((x - 18, 380 - 18, x + w + 18, 1920 + 40), radius=48, fill=INK)
    c.paste(t, (x, 380))
    c.save(os.path.join(OUT, f'captura-{i}-{nome}.png'))
print('pronto:', sorted(os.listdir(OUT)))
