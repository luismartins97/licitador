# Capturas limpas (sem avisos na tela) para a ficha da Play Store. Requer: node test/demo.js rodando.
import asyncio, random, sys
from playwright.async_api import async_playwright
BASE = 'http://localhost:3998'
OUT = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
FX = '/home/claude/licitador/test/fixtures/'
L = '/home/claude/app/libs/'
MAP = {'jspdf@2.5.2/dist/jspdf.umd.min.js': L+'jspdf-2.5.2/package/dist/jspdf.umd.min.js', 'jspdf-autotable@3.8.4/dist/jspdf.plugin.autotable.min.js': L+'jspdf-autotable-3.8.4/package/dist/jspdf.plugin.autotable.min.js', 'xlsx@0.18.5/dist/xlsx.full.min.js': L+'xlsx-0.18.5/package/dist/xlsx.full.min.js'}
async def rota(r):
    u = r.request.url
    if u.startswith(BASE): return await r.continue_()
    if 'cdn.jsdelivr.net/npm/' in u:
        k = u.split('/npm/')[1]
        if k in MAP: return await r.fulfill(path=MAP[k], content_type='application/javascript')
    await r.abort()
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = await b.new_context(viewport={'width': 360, 'height': 640}, device_scale_factor=3, is_mobile=True, has_touch=True, locale='pt-BR', timezone_id='America/Sao_Paulo')
        pg = await ctx.new_page(); await pg.route('**/*', rota)
        email = f'loja{random.randint(1, 10**9)}@papelaria.com.br'
        await pg.goto(f'{BASE}/?cadastro=1&seg=material-escolar&uf=SP&origem=android'); await pg.wait_for_timeout(500)
        await pg.fill('#lgNome', 'Ana'); await pg.fill('#lgRazao', 'Papelaria Exemplo Ltda'); await pg.fill('#lgEmail', email); await pg.fill('#lgSenha', 'senha-forte-1')
        await pg.click('#lgBtn'); await pg.wait_for_timeout(4200)
        # perfil com CNPJ e uma certidão válida, para a tela de certidões ficar realista
        await pg.evaluate("""fetch('/api/eu').then(r=>r.json()).then(eu=>fetch('/api/empresa',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({perfil:{...eu.perfil,cnpj:'11.222.333/0001-81',uf:'SP',cidade:'Araçatuba'}})}))""")
        for t in ('cnd_federal', 'fgts', 'cndt'): await pg.evaluate(f"fetch('/api/certidoes/{t}/emitir',{{method:'POST'}})")
        await pg.wait_for_timeout(800)
        async def foto(nome, js=None, espera=900):
            if js: await pg.evaluate(js)
            await pg.wait_for_timeout(espera)
            await pg.evaluate("document.querySelector('#toast')?.classList.add('hide')")
            await pg.screenshot(path=f'{OUT}/{nome}.png')
        await foto('oportunidades', "location.hash='#oportunidades';setTimeout(()=>scrollTo(0,0),300)")
        await pg.click('#opLista .op [data-acao=det]'); await pg.wait_for_timeout(1000)
        await foto('detalhe', "window.scrollTo(0, document.querySelector('#opLista .op .det').getBoundingClientRect().top + scrollY - 250)")
        await pg.evaluate(r"""(async()=>{const k=await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},true,['deriveBits']);
          const raw=new Uint8Array(await crypto.subtle.exportKey('raw',k.publicKey));const b=u=>btoa(String.fromCharCode(...u)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
          await fetch('/api/push/inscrever',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({inscricao:{endpoint:'https://fcm.googleapis.com/fcm/send/demo',keys:{p256dh:b(raw),auth:b(crypto.getRandomValues(new Uint8Array(16)))}}})});
          await fetch('/api/interesses',{method:'PUT',headers:{'content-type':'application/json'},body:JSON.stringify({segmentos:['material-escolar'],ufs:['SP','MG'],frequencia:'imediato',canais:{email:{ativo:true},whatsapp:{ativo:true,numero:'(18) 99100-0000'},push:{ativo:true}}})});})()""")
        await pg.reload(); await pg.wait_for_timeout(1500)
        await foto('alertas', "location.hash='#alertas';setTimeout(()=>scrollTo(0,0),300)")
        await foto('alertas-canais', "document.querySelector('#alPush').closest('fieldset').scrollIntoView()")
        await foto('certidoes', "location.hash='#certidoes';setTimeout(()=>scrollTo(0,0),300)", 1400)
        await foto('proposta', "location.hash='#proposta';setTimeout(()=>document.querySelector('#plOut').scrollIntoView(),500)", 1600)
        await pg.goto(f'{BASE}/hoje?seg=material-escolar'); await pg.wait_for_timeout(600)
        href = await pg.get_attribute('.lista a.op', 'href')
        await pg.goto(BASE + href); await pg.wait_for_timeout(700)
        await foto('publica')
        await b.close()
asyncio.run(main())
