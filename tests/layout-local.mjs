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
const server = createServer(async (req,res) => {
  const url = new URL(req.url,'http://localhost');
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
    }
  }
  console.log(JSON.stringify({before,captures:tmp,overflow}));
  if(overflow.length&&!before)process.exitCode=1;
} finally {
  socket?.close();browser.kill();server.close();
}
