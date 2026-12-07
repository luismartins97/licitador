# Telas do app no celular (para conferir e para a ficha da Play Store). Requer: node test/demo.js rodando.
import asyncio, json, sys, urllib.request
from playwright.async_api import async_playwright
BASE = 'http://localhost:3998'
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
L = '/home/claude/app/libs/'
MAP = {'jspdf@2.5.2/dist/jspdf.umd.min.js': L+'jspdf-2.5.2/package/dist/jspdf.umd.min.js', 'jspdf-autotable@3.8.4/dist/jspdf.plugin.autotable.min.js': L+'jspdf-autotable-3.8.4/package/dist/jspdf.plugin.autotable.min.js', 'xlsx@0.18.5/dist/xlsx.full.min.js': L+'xlsx-0.18.5/package/dist/xlsx.full.min.js'}
async def rota(r):
    u = r.request.url
    if u.startswith(BASE): return await r.continue_()
    if 'cdn.jsdelivr.net/npm/' in u:
        k = u.split('/npm/')[1]
        if k in MAP: return await r.fulfill(path=MAP[k], content_type='application/javascript')
    await r.abort()

def post(rota, corpo, cookie=''):
    req = urllib.request.Request(BASE + rota, data=json.dumps(corpo).encode(), headers={'content-type': 'application/json', 'cookie': cookie}, method='POST')
    with urllib.request.urlopen(req) as r: return r.headers.get('set-cookie', '').split(';')[0], json.loads(r.read() or b'{}')

async def main():
    erros = []
    # o primeiro cadastro vira administrador
    try: ck, _ = post('/api/auth/cadastro', {'nome': 'Admin', 'email': 'admin@licitador.com.br', 'senha': 'senha-admin-1', 'razao': 'Licitador'})
    except Exception: ck, _ = post('/api/auth/entrar', {'email': 'admin@licitador.com.br', 'senha': 'senha-admin-1'})
    with urllib.request.urlopen(BASE + '/hoje?seg=material-escolar&uf=SP') as r: html = r.read().decode()
    slug = html.split('href="/o/')[1].split('"')[0]
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        async def nova(play=False, desktop=False):
            ctx = await b.new_context(viewport={'width': 1280, 'height': 900} if desktop else {'width': 360, 'height': 640}, device_scale_factor=1 if desktop else 3, is_mobile=not desktop, has_touch=not desktop, locale='pt-BR', timezone_id='America/Sao_Paulo')
            pg = await ctx.new_page()
            pg.on('pageerror', lambda e: erros.append('PAGEERROR ' + str(e)))
            pg.on('console', lambda m: erros.append(m.text) if m.type == 'error' and 'net::ERR' not in m.text and 'Failed to load resource' not in m.text else None)
            await pg.route('**/*', rota)
            return ctx, pg
        ctx, pg = await nova()
        await pg.goto(f'{BASE}/o/{slug}'); await pg.wait_for_timeout(500)
        await pg.screenshot(path=f'{OUT}/01-oportunidade-publica.png')
        await pg.click('a.btn.em'); await pg.wait_for_timeout(900)
        await pg.evaluate("document.activeElement.blur()")
        await pg.screenshot(path=f'{OUT}/02-cadastro-convite.png')
        await pg.fill('#lgNome', 'Ana'); await pg.fill('#lgRazao', 'Papelaria Exemplo Ltda'); await pg.fill('#lgEmail', 'ana@papelaria.com.br'); await pg.fill('#lgSenha', 'senha-forte-1')
        await pg.click('#lgBtn'); await pg.wait_for_timeout(3800)
        print('depois do cadastro:', await pg.evaluate('location.href'))
        await pg.screenshot(path=f'{OUT}/03-oportunidades.png')
        await pg.click('#opLista .op [data-acao=det]'); await pg.wait_for_timeout(900)
        await pg.evaluate("document.querySelector('#opLista .op').scrollIntoView()")
        await pg.screenshot(path=f'{OUT}/04-detalhe.png')
        await pg.evaluate("location.hash='#alertas'"); await pg.wait_for_timeout(700)
        await pg.screenshot(path=f'{OUT}/05-alertas.png')
        await pg.evaluate("document.querySelector('#alPush').scrollIntoView({block:'center'})"); await pg.wait_for_timeout(200)
        await pg.screenshot(path=f'{OUT}/06-alertas-canais.png')
        await pg.evaluate("location.hash='#certidoes'"); await pg.wait_for_timeout(700)
        await pg.screenshot(path=f'{OUT}/07-certidoes.png')
        await pg.evaluate("location.hash='#plano'"); await pg.wait_for_timeout(1200)
        print('plano:', repr((await pg.inner_text('#planoOut'))[:120]), erros)
        await pg.screenshot(path=f'{OUT}/08-plano.png')
        await pg.click('[data-plassinar=profissional]'); await pg.wait_for_timeout(600)
        await pg.screenshot(path=f'{OUT}/09-assinar.png')
        await pg.goto(f'{BASE}/hoje'); await pg.wait_for_timeout(500)
        await pg.screenshot(path=f'{OUT}/10-hoje.png')
        await ctx.close()
        # App da Play Store: sem preços nem botões de compra
        ctx, pg = await nova(play=True)
        await pg.goto(f'{BASE}/?origem=android'); await pg.wait_for_timeout(600)
        await pg.fill('#lgEmail', 'ana@papelaria.com.br'); await pg.fill('#lgSenha', 'senha-forte-1'); await pg.click('#lgBtn'); await pg.wait_for_timeout(1200)
        await pg.evaluate("location.hash='#plano'"); await pg.wait_for_timeout(800)
        txt = await pg.inner_text('#planoOut')
        print('Play: preços na tela?', 'R$' in txt, '| botão assinar?', await pg.locator('[data-plassinar]').count())
        await pg.screenshot(path=f'{OUT}/11-plano-no-app-play.png')
        await ctx.close()
        # Painel do administrador
        ctx, pg = await nova(desktop=True)
        await ctx.add_cookies([{'name': ck.split('=')[0], 'value': ck.split('=')[1], 'url': BASE}])
        await pg.goto(f'{BASE}/'); await pg.wait_for_timeout(800); await pg.evaluate("location.hash='#painel'"); await pg.wait_for_timeout(1200)
        await pg.screenshot(path=f'{OUT}/12-painel.png', full_page=True)
        await ctx.close()
        await b.close()
    print('ERROS:', erros or 'nenhum')
asyncio.run(main())
