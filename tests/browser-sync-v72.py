"""Optional local smoke test: requires Python Playwright and Chromium. No live services."""
from pathlib import Path
from urllib.parse import urlsplit
from datetime import datetime
from zoneinfo import ZoneInfo
import json, mimetypes, os
from playwright.sync_api import sync_playwright
ROOT=Path(__file__).resolve().parents[1]/'public'
TODAY=datetime.now(ZoneInfo('America/Sao_Paulo')).date().isoformat()
STATE={'profile':None,'journey':None,'starts':0}
BUNDLE=r'''
const callbacks=[], authCallbacks=[];
let state={ready:true,user:sessionStorage.getItem('mock-auth')?{id:'test-user',email:'nova@example.com'}:null};
window.__clubeUsuarioStore={getState:()=>state,subscribe(fn){callbacks.push(fn);return()=>{};}};
const request=async (action,extra={})=>(await fetch('/mock-db',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({action,...extra})})).json();
window.__clubeSupabase={auth:{async getSession(){return {data:{session:state.user?{access_token:'mock-token'}:null}}},async setSession(){sessionStorage.setItem('mock-auth','1');state={ready:true,user:{id:'test-user',email:'nova@example.com'}};callbacks.forEach(f=>f());authCallbacks.forEach(f=>f());return {error:null};},onAuthStateChange(fn){authCallbacks.push(fn);return {data:{subscription:{unsubscribe(){}}}}},async signOut(){sessionStorage.removeItem('mock-auth');state={ready:true,user:null};return {error:null}}},rpc:async(name,args)=>{if(name==='clube_protocolo_sessao_segura')return {data:!!state.user,error:null};if(name==='clube_iniciar_protocolo_v72')return request('start',{profile:args.p_profile});return {data:null,error:null}},from(table){const q={select(){return q},eq(){return q},order(){return q},maybeSingle(){return q},single(){return q},then(resolve,reject){return request('read',{table}).then(resolve,reject)},upsert(){throw Error('unexpected separate database write')},update(){throw Error('unexpected separate database write')}};return q;}};
'''
with sync_playwright() as p:
    browser=p.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH','/usr/bin/chromium'),args=['--no-sandbox'])
    def setup():
        ctx=browser.new_context(viewport={'width':390,'height':844},service_workers='block')
        page=ctx.new_page(); errors=[];page.on('pageerror',lambda e:errors.append(str(e)))
        def route(r):
            u=urlsplit(r.request.url); path=u.path
            if u.hostname!='127.0.0.1': return r.abort()
            if path=='/js/index-app-dia1a21-v3.js':return r.fulfill(status=200,body=BUNDLE,content_type='application/javascript')
            if path=='/api/purchase-direct-login':
                b=r.request.post_data_json; action=b['action']
                if action=='simple-status':return r.fulfill(status=401,json={'error':'access_required'})
                if action=='direct':return r.fulfill(status=200,json={'ok':True,'verification_required':True})
                if action=='send':return r.fulfill(status=200,json={'ok':True})
                if action=='verify':return r.fulfill(status=200,json={'access_token':'mock-token','refresh_token':'mock-refresh'})
            if path=='/mock-db':
                b=r.request.post_data_json
                if b['action']=='start':
                    STATE['starts']+=1
                    if not STATE['journey']:
                        assert b['profile']['weight_kg']==72
                        STATE['profile']=dict(b['profile'],weekly_choices={})
                        STATE['journey']={'start_date':TODAY,'ingredients_confirmed':True,'v72_started_explicitly_at':TODAY+'T12:00:00Z'}
                    return r.fulfill(status=200,json={'data':STATE['journey'],'error':None})
                d={'clube_protocol_profiles':STATE['profile'],'journey_starts':STATE['journey']}.get(b['table'])
                return r.fulfill(status=200,json={'data':d,'error':None})
            if path.startswith('/api/'):return r.fulfill(status=200,json={'vip':False})
            file=ROOT/path.lstrip('/'); file=file/'index.html' if file.is_dir() else file
            if file.is_file():return r.fulfill(status=200,body=file.read_bytes(),content_type=mimetypes.guess_type(str(file))[0] or 'application/octet-stream')
            return r.fulfill(status=404,body='not found')
        page.route('**/*',route)
        return ctx,page,errors
    def login(page):
        page.goto('http://127.0.0.1:8765/')
        page.locator('#cs-direct-id').fill('nova@example.com');page.locator('#cs-direct-submit').click()
        page.locator('#cs-code').fill('123456');page.locator('#cs-direct-submit').click()
    ctx,page,errors=setup();login(page)
    page.locator('#p-profile [name=age]').fill('40');page.locator('#p-profile [name=weight]').fill('72');page.locator('#p-profile [name=height]').fill('165');page.locator('#p-profile [name=review]').select_option('no');page.locator('#p-profile [name=consent]').check()
    page.locator('#p-profile button[type=submit]').click();page.locator('#p-start-now').wait_for()
    assert STATE['profile'] is None and STATE['journey'] is None and STATE['starts']==0
    page.locator('#p-start-later').click();page.locator('#p-start-now').wait_for();assert STATE['starts']==0
    page.locator('#p-start-now').click();page.get_by_role('heading',name='Dia 1 de 21',exact=True).wait_for();assert STATE['starts']==1
    assert page.locator('[aria-current=date]').count()==1
    assert page.evaluate('Object.keys(localStorage).filter(k=>k.startsWith("clube-simple-device-")||k==="cds:registros")')==[]
    assert not errors,errors
    ctx.close()
    ctx2,page2,errors2=setup();login(page2);page2.get_by_role('heading',name='Dia 1 de 21',exact=True).wait_for();assert STATE['starts']==1
    assert not errors2,errors2
    ctx2.close();browser.close()
    print('OK: browser com API/Auth simulados; login novo com OTP, sem gravação ao preencher/adiar, gravação única ao iniciar, mesmo dia em outro navegador, sem localStorage de progresso.')
