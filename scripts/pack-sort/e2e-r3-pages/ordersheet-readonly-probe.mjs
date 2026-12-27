import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

const T = os.tmpdir();
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const PORT = 9461;
const BASE = 'http://localhost:5088';
const OUT = T;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log(...a);

const profile = path.join(T, 'ps_edge_r3os_' + Date.now());
const proc = spawn(EDGE, ['--headless=new', '--remote-debugging-port=' + PORT, '--user-data-dir=' + profile, '--no-first-run', '--no-default-browser-check', '--disable-gpu', '--hide-scrollbars', '--window-size=1440,1000', 'about:blank'], { stdio: 'ignore' });
async function json(url) { const r = await fetch(url); return r.json(); }
let tabs = null;
for (let i = 0; i < 50; i++) { try { tabs = await json(`http://127.0.0.1:${PORT}/json/list`); if (tabs && tabs.length) break; } catch (e) {} await sleep(300); }
if (!tabs) throw new Error('CDP not ready');
const tab = tabs.find((t) => t.type === 'page');
const ws = new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
let seq = 0; const waiters = new Map();
ws.onmessage = (ev) => { const m = JSON.parse(ev.data); if (m.id && waiters.has(m.id)) { const { resolve, reject } = waiters.get(m.id); waiters.delete(m.id); if (m.error) reject(new Error(JSON.stringify(m.error))); else resolve(m.result); } };
const send = (method, params = {}) => new Promise((resolve, reject) => { const id = ++seq; waiters.set(id, { resolve, reject }); ws.send(JSON.stringify({ id, method, params })); });
const ev = async (expression, awaitPromise = false) => { const r = await send('Runtime.evaluate', { expression, awaitPromise, returnByValue: true }); if (r.exceptionDetails) throw new Error('EVAL: ' + JSON.stringify(r.exceptionDetails).slice(0, 500)); return r.result ? r.result.value : undefined; };
const shot = async (name, clip) => { const p = { format: 'png', captureBeyondViewport: true }; if (clip) p.clip = { ...clip, scale: 1 }; const r = await send('Page.captureScreenshot', p); const f = path.join(OUT, name); fs.writeFileSync(f, Buffer.from(r.data, 'base64')); log('SHOT', name, Math.round(fs.statSync(f).size / 1024) + ' KB'); return f; };

await send('Page.enable'); await send('Runtime.enable'); await send('Network.enable');
await send('Page.navigate', { url: BASE + '/Auth/Login' }); await sleep(1500);
const loginRes = await ev(`(async()=>{ try{ var r=await fetch('/Auth/Login',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({username:'admin',password:'admin123456',returnUrl:'/PackSort/Print'}).toString(),credentials:'same-origin'}); var t=await r.text(); return {status:r.status,url:r.url,len:t.length,hasPw:t.indexOf('name="password"')>=0}; }catch(e){return {err:String(e)};} })()`, true);
log('LOGIN', JSON.stringify(loginRes));
// use real form submit to get auth cookie
await ev(`(()=>{ var f=document.querySelector('form'); if(!f) return 'noform'; var u=f.querySelector('[name=username],#username,[name=Username]'); var p=f.querySelector('[name=password],#password,[name=Password]'); if(u) u.value='admin'; if(p) p.value='admin123456'; f.submit(); return 'submitted'; })()`);
await sleep(2500);
const ov = await ev(`(async()=>{ var r=await fetch('/PackSort/api/overview'); var j=await r.json(); return {ok:j.ok,active:j.activeSessionId,status:j.activeSessionStatus,mat:j.activeSessionMaterialMode,by:j.username,isAdmin:j.isAdmin}; })()`, true);
log('OVERVIEW', JSON.stringify(ov));
const sid = ov && ov.active;
if (!sid) { log('NO ACTIVE SESSION'); ws.close(); proc.kill(); process.exit(0); }
await send('Page.navigate', { url: BASE + '/PackSort/OrderSheet/' + sid }); await sleep(2500);
await ev(`(async()=>{ await Promise.all(Array.from(document.images).map(function(i){ i.loading='eager'; return i.complete?Promise.resolve():new Promise(function(r){i.onload=r;i.onerror=r;}); })); await new Promise(r=>setTimeout(r,500)); })()`, true);

const info = await ev(`(()=>{
  var T=(id)=>{var e=document.getElementById(id);return e?e.textContent.replace(/\\s+/g,' ').trim():null;};
  var cards=Array.from(document.querySelectorAll('.os-card'));
  var imgs=Array.from(document.querySelectorAll('.os-barcode img, .os-card img'));
  var text=document.body.innerText||'';
  var html=document.documentElement.outerHTML||'';
  var c0=cards[0]?cards[0].innerText.replace(/\\s+/g,' ').trim():null;
  return {
    title:document.title, cards:cards.length, imgs:imgs.length, imgsOk:imgs.filter(function(i){return i.complete&&i.naturalWidth>0;}).length,
    imgW:imgs[0]?imgs[0].naturalWidth:0, imgH:imgs[0]?imgs[0].naturalHeight:0,
    rawText:/PSORD:|PSSPEC:|PSLABEL:|PSNUM:/.test(text), rawHtml:/PSORD:|PSSPEC:|PSLABEL:|PSNUM:/.test(html),
    answerLeak:/推荐箱型|应贴标签|箱型答案|数字答案|数量[:：]/.test(text),
    card0:c0, firstBarcodeSrc:imgs[0]?getComputedStyle(imgs[0]).width+'x'+getComputedStyle(imgs[0]).height:null,
    btnPrint:!!document.getElementById('btnSheetPrint'), btnBack:!!document.getElementById('btnSheetBack'), btnRefresh:!!document.getElementById('btnOsRefresh'),
    refreshHidden:document.getElementById('btnOsRefresh')?document.getElementById('btnOsRefresh').hidden:null,
    backHref:document.getElementById('btnSheetBack')?document.getElementById('btnSheetBack').getAttribute('href'):null,
    docW:document.documentElement.scrollWidth, innerW:window.innerWidth, docH:document.documentElement.scrollHeight,
    printHead:!!document.querySelector('.os-print-head'), hasGrid:!!document.querySelector('.os-sheet-grid'),
    meta:Array.from(document.querySelectorAll('.os-meta b, .os-meta span')).slice(0,12).map(function(e){return e.textContent.replace(/\\s+/g,' ').trim();})
  };
})()`);
log('OS_DESKTOP', JSON.stringify(info));
await shot('r3_os_desktop.png', { x: 0, y: 0, width: 1440, height: 1000, captureBeyondViewport: false });

// print media
await send('Emulation.setEmulatedMedia', { media: 'print' }); await sleep(900);
await ev(`window.scrollTo({top:0,behavior:'instant'}); new Promise(function(r){setTimeout(r,500);})`, true);
const pm = await ev(`(()=>{ var g=(s)=>{var e=document.querySelector(s);return e?getComputedStyle(e).display:null;};
  var cards=Array.from(document.querySelectorAll('.os-card'));
  var r=cards[0]?cards[0].getBoundingClientRect():null;
  var grid=document.querySelector('.os-sheet-grid');
  return {toolbar:g('.os-toolbar'),footer:g('.os-footer'),head:g('.os-print-head'),intro:g('.os-intro'),cards:cards.length,cardW:r?Math.round(r.width):0,gridCols:grid?getComputedStyle(grid).gridTemplateColumns:null,docW:document.documentElement.scrollWidth,innerW:window.innerWidth,scrollY:window.scrollY,card0H:r?Math.round(r.height):0}; })()`);
log('OS_PRINT', JSON.stringify(pm));
await shot('r3_os_print.png', { x: 0, y: 0, width: 900, height: 1280 });
const pdf = await send('Page.printToPDF', { printBackground: true, preferCSSPageSize: true });
const pdfPath = path.join(T, 'ps_r3_ordersheet.pdf');
fs.writeFileSync(pdfPath, Buffer.from(pdf.data, 'base64'));
const pdfBuf = fs.readFileSync(pdfPath);
const pages = (pdfBuf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
log('OS_PDF', JSON.stringify({ bytes: pdfBuf.length, pages }));

// mobile
await send('Emulation.setEmulatedMedia', { media: '' });
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await send('Page.reload'); await sleep(2500);
await ev(`(async()=>{ await Promise.all(Array.from(document.images).map(function(i){ i.loading='eager'; return i.complete?Promise.resolve():new Promise(function(r){i.onload=r;i.onerror=r;}); })); await new Promise(r=>setTimeout(r,400)); })()`, true);
const mob = await ev(`(()=>{ var cards=Array.from(document.querySelectorAll('.os-card')); var img=document.querySelector('.os-barcode img');
  return {cards:cards.length,iw:window.innerWidth,sw:document.documentElement.scrollWidth,bw:document.body.scrollWidth,h:document.documentElement.scrollHeight,imgW:img?img.naturalWidth:0,imgCss:img?getComputedStyle(img).width:null,imgsOk:Array.from(document.querySelectorAll('.os-card img')).filter(function(i){return i.complete&&i.naturalWidth>0;}).length}; })()`);
log('OS_MOBILE', JSON.stringify(mob));
await shot('r3_os_mobile_top.png', { x: 0, y: 0, width: 390, height: 844, captureBeyondViewport: false });
await ev(`(()=>{ var c=document.querySelectorAll('.os-card')[0]; if(c) c.scrollIntoView({block:'start'}); return 1; })()`); await sleep(700);
await shot('r3_os_mobile_card.png', { x: 0, y: await ev('Math.round(window.scrollY)'), width: 390, height: 844, captureBeyondViewport: false });

ws.close(); proc.kill();
log('DONE');
process.exit(0);
