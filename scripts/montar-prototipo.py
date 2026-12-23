# Monta o protótipo em um único arquivo HTML (modo demonstração, sem servidor), para publicar como página.
# Uso: python3 scripts/montar-prototipo.py <saida.html>
import base64, re, sys
from pathlib import Path

raiz = Path(__file__).resolve().parent.parent
pub = raiz / 'public'
saida = Path(sys.argv[1] if len(sys.argv) > 1 else '/tmp/prototipo.html')
s = (pub / 'index.html').read_text(encoding='utf-8')

s = s.replace('data-modo="servidor"', 'data-modo="demo"', 1)
# Fontes embutidas (a página publicada não tem a pasta /fontes)
for w in (400, 600, 800):
    nome = f'schibsted-grotesk-latin-{w}-normal.woff2'
    b64 = base64.b64encode((pub / 'fontes' / nome).read_bytes()).decode()
    s = s.replace(f'url(/fontes/{nome})', f'url(data:font/woff2;base64,{b64})')
# Sem manifest e ícones do servidor; favicon embutido
svg = base64.b64encode((pub / 'icones' / 'favicon.svg').read_bytes()).decode()
s = re.sub(r'<link rel="manifest"[^>]*>\n?', '', s)
s = re.sub(r'<link rel="icon" href="/icones/favicon-32.png"[^>]*>\n?', '', s)
s = re.sub(r'<link rel="apple-touch-icon"[^>]*>\n?', '', s)
s = s.replace('<link rel="icon" href="/icones/favicon.svg" type="image/svg+xml">', f'<link rel="icon" href="data:image/svg+xml;base64,{svg}" type="image/svg+xml">')
# Aparência do app
css = (pub / 'tema.css').read_text(encoding='utf-8')
assert '<link rel="stylesheet" href="/tema.css">' in s
s = s.replace('<link rel="stylesheet" href="/tema.css">', f'<style>\n{css}\n</style>')
# Aviso de protótipo na lista de oportunidades
s = s.replace('<section class="view" id="v-oportunidades">', '<section class="view" id="v-oportunidades">\n  <div class="banner pink"><p><b>Protótipo.</b> As oportunidades abaixo são exemplos para você testar o fluxo. No ar, o radar traz as licitações reais do PNCP de hora em hora e avisa no celular, por e-mail, WhatsApp e SMS.</p></div>', 1)
# Servidor simulado + camada do app, embutidos
demo = (pub / 'demo-backend.js').read_text(encoding='utf-8')
app = (pub / 'app.js').read_text(encoding='utf-8')
assert '<script src="/app.js"></script>' in s
s = s.replace('<script src="/app.js"></script>', f'<script>\n{demo}\n</script>\n<script>\n{app}\n</script>')
saida.write_text(s, encoding='utf-8')
print(saida, len(s) // 1024, 'KB')
