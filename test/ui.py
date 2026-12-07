import asyncio, sys
from playwright.async_api import async_playwright
BASE='http://localhost:3998'
L='/home/claude/app/libs/'
MAP={'jspdf@2.5.2/dist/jspdf.umd.min.js':L+'jspdf-2.5.2/package/dist/jspdf.umd.min.js','jspdf-autotable@3.8.4/dist/jspdf.plugin.autotable.min.js':L+'jspdf-autotable-3.8.4/package/dist/jspdf.plugin.autotable.min.js','xlsx@0.18.5/dist/xlsx.full.min.js':L+'xlsx-0.18.5/package/dist/xlsx.full.min.js'}
async def route(r):
    u=r.request.url
    if u.startswith(BASE): return await r.continue_()
    if 'cdn.jsdelivr.net/npm/' in u:
        k=u.split('/npm/')[1]
        if k in MAP: return await r.fulfill(path=MAP[k], content_type='application/javascript')
    if 'fonts.g' in u: return await r.fulfill(body='', content_type='text/css')
    await r.abort()
async def main():
    async with async_playwright() as p:
        b=await p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx=await b.new_context(viewport={'width':1280,'height':900}, accept_downloads=True)
        pg=await ctx.new_page(); errs=[]
        pg.on('pageerror', lambda e: errs.append('PAGEERROR '+str(e)))
        pg.on('console', lambda m: errs.append(m.text) if m.type=='error' else None)
        await pg.route('**/*', route)
        await pg.goto(BASE); await pg.wait_for_timeout(700)
        await pg.screenshot(path='/tmp/ui_login.png')
        await pg.click('[data-lg=cadastro]')
        await pg.fill('#lgNome','Ana'); await pg.fill('#lgRazao','Papelaria Exemplo Ltda'); await pg.fill('#lgEmail','ana@papelaria.com.br'); await pg.fill('#lgSenha','senha-forte-1')
        await pg.click('#lgBtn'); await pg.wait_for_timeout(1200)
        print('hash after signup:', await pg.evaluate('location.hash'))
        await pg.screenshot(path='/tmp/ui_alertas_vazio.png')
        await pg.click('[data-seg="material-escolar"]'); await pg.click('[data-uf="SP"]'); await pg.click('[data-uf="MG"]')
        await pg.fill('#alPal','papel a4'); await pg.fill('#alExc','notebook')
        await pg.click('[data-freq="imediato"]'); await pg.check('#alWa'); await pg.fill('#alWaN','(18) 99100-0000')
        await pg.click('#alSalvar'); await pg.wait_for_timeout(800)
        print('alMsg:', await pg.text_content('#alMsg'))
        await pg.screenshot(path='/tmp/ui_alertas.png', full_page=True)
        await pg.click('a[href="#oportunidades"]'); await pg.wait_for_timeout(900)
        print('opSub:', await pg.text_content('#opSub'))
        n=await pg.evaluate("document.querySelectorAll('.op').length"); print('cards', n)
        await pg.click('.op [data-acao=det]'); await pg.wait_for_timeout(900)
        await pg.screenshot(path='/tmp/ui_oportunidades.png')
        await pg.click('.op .det [data-acao=ia]'); await pg.wait_for_timeout(2500)
        print('after IA hash:', await pg.evaluate('location.hash'), '| ai title:', (await pg.text_content('#aiOut h2')))
        # certidões
        await pg.click('a[href="#certidoes"]'); await pg.wait_for_timeout(700)
        await pg.screenshot(path='/tmp/ui_certidoes.png', full_page=True)
        # empresa: set CNPJ then emit FGTS
        await pg.click('a[href="#empresa"]'); await pg.wait_for_timeout(300)
        await pg.fill('[data-p=cnpj]','11.222.333/0001-81'); await pg.wait_for_timeout(1800)
        await pg.click('a[href="#certidoes"]'); await pg.wait_for_timeout(500)
        await pg.click('[data-emitir=fgts]'); await pg.wait_for_timeout(1500)
        await pg.set_input_files('[data-enviar=cndt]','/home/claude/licitador/test/fixtures/cndt.pdf'); await pg.wait_for_timeout(1200)
        await pg.screenshot(path='/tmp/ui_certidoes2.png', full_page=True)
        # painel
        await pg.click('a[href="#painel"]'); await pg.wait_for_timeout(900)
        await pg.click('[data-adm=previa]'); await pg.wait_for_timeout(1500)
        await pg.screenshot(path='/tmp/ui_painel.png', full_page=True)
        # montador still works & saves
        await pg.click('a[href="#proposta"]'); await pg.wait_for_timeout(300)
        await pg.fill('#dIn','10'); await pg.wait_for_timeout(1600)
        print('save status:', await pg.text_content('#saveStatus'))
        await pg.reload(); await pg.wait_for_timeout(1500)
        print('after reload d =', await pg.evaluate('window.__app.S.d'), '| razao =', await pg.evaluate('window.__app.P.razao'), '| cnpj =', await pg.evaluate('window.__app.P.cnpj'))
        # mobile
        await pg.set_viewport_size({'width':390,'height':844}); await pg.evaluate("location.hash='#oportunidades'"); await pg.wait_for_timeout(900)
        await pg.screenshot(path='/tmp/ui_mobile_op.png')
        print('mobile scrollWidth', await pg.evaluate('document.documentElement.scrollWidth'))
        await pg.evaluate("location.hash='#certidoes'"); await pg.wait_for_timeout(700); print('mobile cert scrollWidth', await pg.evaluate('document.documentElement.scrollWidth'))
        await pg.screenshot(path='/tmp/ui_mobile_cert.png')
        print('ERRORS', errs)
        await b.close()
asyncio.run(main())
