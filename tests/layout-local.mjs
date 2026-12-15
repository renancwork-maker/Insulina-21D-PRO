import { createServer } from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { readFile, mkdtemp, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { setTimeout as delay } from 'node:timers/promises';

// Chromium desktop with an isolated profile. All page resources are local.
const before = process.argv.includes('--before');
const publicDir = path.resolve('public');
const assets = new Map((await readFile('public/_redirects','utf8')).split(/\r?\n/)
  .filter(line=>line.startsWith('/fase-2/assets/')).map(line=>line.trim().split(/\s+/).slice(0,2)));
const tmp = await mkdtemp(path.join(os.tmpdir(), 'clube-layout-'));
const mime = { html:'text/html', css:'text/css', js:'text/javascript', png:'image/png', webp:'image/webp', json:'application/json' };
const loginRequests=[];
const phase2Requests=[];
const server = createServer(async (req,res) => {
  const url = new URL(req.url,'http://localhost');
  if(url.pathname==='/__layout/login'){
    res.setHeader('Content-Type','text/html; charset=utf-8');
    return res.end(`<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><body>
      <script>window.__clubeSupabase={auth:{setSession:async()=>({error:null})}}</script>
      <script src="/js/email-otp-login.js"></script></body>`);
  }
  if(url.pathname==='/api/purchase-direct-login'&&req.method==='POST'){
    let raw='';
    for await(const chunk of req)raw+=chunk;
    const request=JSON.parse(raw);
    if(req.headers.referer?.includes('/__layout/login'))loginRequests.push(request.action);
    if(request.action==='simple-status'){res.statusCode=401;return res.end('{}');}
    res.setHeader('Content-Type','application/json');
    if(request.action==='verify'){
      res.statusCode=request.email==='test@example.com'&&request.code==='123456'?200:401;
      return res.end(res.statusCode===200?'{"access_token":"mock","refresh_token":"mock"}':'{"error":"invalid_code"}');
    }
    res.statusCode=request.action==='send'&&request.email==='test@example.com'?200:400;
    return res.end(res.statusCode===200?'{"ok":true}':'{"error":"invalid_email"}');
  }
  if(url.pathname==='/api/fase2-login'&&req.method==='POST'){
    let raw='';
    for await(const chunk of req)raw+=chunk;
    const request=JSON.parse(raw);
    phase2Requests.push(request);
    res.setHeader('Content-Type','application/json');
    if(request.email!=='test@example.com')return res.writeHead(400).end('{"error":"invalid_email"}');
    if(request.action==='send')return res.end('{"ok":true}');
    if(request.code==='123456')return res.end('{"access_token":"mock-phase2"}');
    return res.writeHead(401).end('{"error":"invalid_code"}');
  }
  if(url.pathname==='/api/fase2'&&req.method==='POST'){
    res.setHeader('Content-Type','application/json');
    return req.headers.authorization==='Bearer mock-phase2'?res.end('{"access":false}') : res.writeHead(401).end('{}');
  }
  if(url.pathname==='/__layout/day'){
    res.setHeader('Content-Type','text/html; charset=utf-8');
    return res.end('<html lang="pt-BR"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/css/protocol.css">'+(before?'':'<link rel="stylesheet" href="/fase-2/assets/clube-design.css">')+'<body><script src="/js/protocol-model.js"></script><script src="/__layout/sample.js"></script></body></html>');
  }
  if(url.pathname==='/__layout/sample.js'){
    // Render the actual daily view with an isolated profile for layout inspection.
    const script=before?execFileSync('git',['show','HEAD:public/js/protocol-main.js'],{encoding:'utf8'}):await readFile('public/js/protocol-main.js','utf8');
    res.setHeader('Content-Type','text/javascript; charset=utf-8');
    return res.end(script.replace(/\}\)\(\);\s*$/, `
      profile={age:40,weight_kg:72,height_cm:165,activity:'light',weekly_choices:{}};
      journey={start_date:M.dateNow(),ingredients_confirmed:true};
      secure=true;
      document.body.insertAdjacentHTML('beforeend','<div id="cs-direct-cover" hidden></div>');
      window.__clubeUsuarioStore={getState:()=>({user:{id:'test-user'}})};
      active=uid();
      daySeen=M.dateNow();
      window.__clubeSupabase={from(){
        let update;
        const query={update(value){update=value;return query},eq(){return query},select(){return query},
          async single(){
            window.mealWrites=(window.mealWrites||0)+1;
            if(window.failMealSave)return {error:{code:'test_save_failed'}};
            return {data:{...profile,...update}};
          }};
        return query;
      }};
      dayView(1);
    })();`));
  }
  const resource = assets.get(url.pathname) || (url.pathname.endsWith('/') ? url.pathname+'index.html' : url.pathname);
  const filename = path.join(publicDir,resource);
  if (!filename.startsWith(publicDir+path.sep)) return res.writeHead(403).end();
  try {
    const data = before ? execFileSync('git',['show','HEAD:public'+resource],{stdio:['ignore','pipe','ignore'],maxBuffer:8000000}) : await readFile(filename);
    res.setHeader('Content-Type',mime[path.extname(filename).slice(1)] || 'application/octet-stream');
    res.end(data);
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
const origin = 'http://127.0.0.1:'+server.address().port;
const browser = spawn(process.env.CHROMIUM_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',[
  '--headless=new','--disable-background-networking','--disable-extensions','--no-proxy-server',
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1','--no-first-run',
  '--remote-debugging-port=0','--user-data-dir='+tmp,'about:blank'
],{windowsHide:true,stdio:'ignore'});
let socket;
try {
  let port;
  for(let attempt=0;attempt<100&&!port;attempt++){
    await delay(100);
    try { port=(await readFile(path.join(tmp,'DevToolsActivePort'),'utf8')).split(/\r?\n/)[0]; } catch {}
  }
  if(!port) throw Error('Chromium did not expose a local debugging port');
  const targets=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  socket=new WebSocket(targets.find(t=>t.type==='page').webSocketDebuggerUrl);
  await new Promise(resolve=>socket.addEventListener('open',resolve,{once:true}));
  const waiting=new Map(); let seq=0;
  socket.onmessage=e=>{const data=JSON.parse(e.data);waiting.get(data.id)?.(data);waiting.delete(data.id);};
  function call(method,params={}) {
    return new Promise((resolve,reject)=>{
      const id=++seq;
      waiting.set(id,m=>m.error?reject(Error(m.error.message)):resolve(m.result));
      socket.send(JSON.stringify({method,params,id}));
    });
  }
  async function evaluate(expression){
    const result=await call('Runtime.evaluate',{expression,returnByValue:true});
    if(result.exceptionDetails)throw Error(result.exceptionDetails.exception?.description||expression);
    return result.result.value;
  }
  async function waitFor(expression){
    for(let attempt=0;attempt<30;attempt++){
      if(await evaluate(expression))return;
      await delay(100);
    }
    throw Error('Timed out: '+expression);
  }
  const overflow=[];
  for(const route of ['/?privado=1','/materiais/receitas/receita-01.html','/admin/','/fase-2/','/recuperar-senha/','/privacidade/','/__layout/day']){
    await call('Page.navigate',{url:origin+route});
    await delay(650);
    for(const width of [320,360,375,390,414,430,768,1024,1440]){
      await call('Emulation.setDeviceMetricsOverride',{width,height:840,deviceScaleFactor:1,mobile:false});
      const {result}=await call('Runtime.evaluate',{expression:'Math.max(document.documentElement.scrollWidth,document.querySelector("#protocol-card")?.scrollWidth||0)'});
      if(result.value>width+1) overflow.push([route,width,result.value]);
      if(width===390){
        const {data}=await call('Page.captureScreenshot',{format:'png'});
        await writeFile(path.join(tmp,route.split('/')[1].replace(/\W/g,'')+'.png'),Buffer.from(data,'base64'));
      }
    }
    if(route==='/__layout/day'){
      const {result}=await call('Runtime.evaluate',{expression: before ? '!!document.querySelector("#p-day-record")' : `(()=>{
        document.querySelector('[data-section="day-water"]').click();
        const navigated=document.activeElement.id==='day-water';
        document.querySelector('.p-calendar summary').click();
        return navigated && document.querySelector('.p-calendar').open && document.querySelectorAll('[data-journey-day]').length===21;
      })()`});
      if(!result.value) throw Error('Daily navigation failed');
      if(!before){
        if(await evaluate('document.querySelector("#day-food").open'))throw Error('Optional meals should start collapsed');
        await evaluate('document.querySelector("#p-secret").click()');
        await waitFor('document.querySelector("#protocol-title").textContent==="Três receitas originais" && document.querySelectorAll("#protocol-card .p-secret ol").length===3');
        if(await evaluate('/hibisco|Cuidados importantes|opcional/i.test(document.querySelector("#protocol-card").textContent)'))throw Error('Unexpected text in the original recipes');
        await evaluate('document.querySelector("#p-secret-back").click()');
        await evaluate(`document.querySelector('[data-section="day-food"]').click()`);
        await waitFor('document.querySelector("#day-food").open && document.activeElement===document.querySelector("#day-food > summary")');
        const firstMeal='document.querySelector("[data-meal]")';
        const status='document.querySelector("[data-meal-status]").textContent';
        const food='document.querySelector("[data-meal-items]").textContent';
        const beforeFood=await evaluate(food);
        if(await evaluate(firstMeal+'.querySelectorAll("optgroup option").length')!==3)throw Error('Expected three meal alternatives');
        await evaluate(`(()=>{const field=${firstMeal};field.value='1';field.dispatchEvent(new Event('change'));return true})()`);
        await waitFor('window.mealWrites===1 && '+status+'.includes("salva")');
        if(await evaluate(food)===beforeFood)throw Error('Meal ingredients did not change');
        await evaluate(`(()=>{window.failMealSave=true;const field=${firstMeal};field.value='2';field.dispatchEvent(new Event('change'));return true})()`);
        await waitFor(status+'.includes("novamente") && '+firstMeal+'.value==="1"');
        await evaluate(`document.querySelector('[data-journey-day="2"]').click()`);
        await evaluate(`(()=>{const field=${firstMeal};field.value='3';field.dispatchEvent(new Event('change'));return true})()`);
        await waitFor(status+'.includes("Prévia") && window.mealWrites===2');
      }
    }
  }
  if(!before){
    await call('Page.navigate',{url:origin+'/__layout/login?novo=1&email=test%40example.com'});
    await waitFor('document.querySelector("#cs-direct-id")?.type==="email" && !location.search.includes("email=")');
    await evaluate('document.querySelector("#cs-direct-id").value="test@example.com"');
    await evaluate('document.querySelector("#cs-direct-form").requestSubmit()');
    await waitFor('document.querySelector("#cs-code-row")?.hidden===false');
    await call('Page.reload');
    await waitFor('document.querySelector("#cs-code-row")?.hidden===false');
    if(!await evaluate('document.querySelector("#cs-direct-id").value==="test@example.com" && document.querySelector("#cs-resend").disabled'))throw Error('OTP state was not restored');
    await evaluate('document.querySelector("#cs-code").value="123456";document.querySelector("#cs-direct-form").requestSubmit()');
    await waitFor('location.pathname==="/"');
    if(loginRequests.join(',')!=='send,verify')throw Error('Unexpected login calls: '+loginRequests.join(','));
    await call('Page.navigate',{url:origin+'/__layout/login'});
    await waitFor('document.querySelector("#cs-direct-id")?.value===""');
    await evaluate('document.querySelector("#cs-existing-code").click()');
    await waitFor('document.querySelector("#cs-code-row")?.hidden===false && !document.querySelector("#cs-direct-id").readOnly');
    await evaluate('document.querySelector("#cs-direct-id").value="test@example.com";document.querySelector("#cs-code").value="123456";document.querySelector("#cs-direct-form").requestSubmit()');
    await waitFor('location.pathname==="/"');
    if(loginRequests.join(',')!=='send,verify,verify')throw Error('Existing code sent a new request: '+loginRequests.join(','));

    await call('Page.navigate',{url:origin+'/fase-2/'});
    await waitFor('document.querySelector("#login [name=email]")?.type==="email"');
    await evaluate('document.querySelector("#login [name=email]").value="test@example.com";document.querySelector("#login").requestSubmit()');
    await waitFor('!!document.querySelector("#login [name=code]")');
    await call('Page.reload');
    await waitFor('document.querySelector("#login [name=email]")?.value==="test@example.com" && !!document.querySelector("#login [name=code]")');
    await evaluate('document.querySelector("#login [name=code]").value="000000";document.querySelector("#login").requestSubmit()');
    await waitFor('document.querySelector("#message")?.textContent.startsWith("Código inválido")');
    await evaluate('document.querySelector("#login [name=code]").value="123456";document.querySelector("#login").requestSubmit()');
    await waitFor('sessionStorage.getItem("fase2-access")==="mock-phase2" && document.querySelector("#logout")');
    if(phase2Requests.map(request=>request.action).join(',')!=='send,verify,verify')throw Error('Unexpected Phase 2 login calls');
  }
  console.log(JSON.stringify({before,captures:tmp,overflow}));
  if(overflow.length&&!before)process.exitCode=1;
} finally {
  socket?.close();browser.kill();server.close();
}
