'use strict';
const { Browser, sleep } = require('./cdp.js');
const BASE = 'http://127.0.0.1:5088';
const jar = [];
function store(res) { let list = []; try { list = res.headers.getSetCookie ? res.headers.getSetCookie() : []; } catch (e) { } for (const c of list) { const p = c.split(';')[0]; const i = p.indexOf('='); if (i < 0) continue; const n = p.slice(0, i).trim(), v = p.slice(i + 1); const k = jar.findIndex((x) => x.n === n); if (k >= 0) jar[k].v = v; else jar.push({ n, v }); } }
const ck = () => jar.map((c) => c.n + '=' + c.v).join('; ');
async function login() { let r = await fetch(BASE + '/Auth/Login'); store(r); const h = await r.text(); const m = h.match(/name="__RequestVerificationToken"[^>]*value="([^"]+)"/); const b = new URLSearchParams({ username: 'admin', password: 'admin123456', returnUrl: '/PackSort', __RequestVerificationToken: m[1] }); r = await fetch(BASE + '/Auth/Login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: ck() }, body: b.toString(), redirect: 'manual' }); store(r); }
async function create(mode) { const r = await fetch(BASE + '/PackSort/api/sessions?difficulty=basic&materialMode=' + mode, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: ck() }, body: '{}' }); return r.json(); }
async function join(info) { await fetch(BASE + '/PackSort/api/scan/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ roomCode: info.roomCode, key: info.scannerKey }) }); }

(async () => {
  await login();
  const g = await create('goods'); await join(g);
  const b = await Browser.launch({ port: 9351 });
  const p = await b.newPage({ width: 390, height: 844, mobile: true });
  await p.goto(BASE + '/Auth/Login', 400);
  await p.eval('(function(){ try{localStorage.removeItem("packflow.scan.muted"); localStorage.setItem("packflow.sound","1");}catch(e){} return 1;})()');
  await p.goto(g.scanUrl, 2000);
  await sleep(800);
  const diag = `(function(){ var de=document.documentElement, bo=document.body, se=document.scrollingElement; return {view: bo.dataset.view, se: se&&se.tagName, winY: window.scrollY, deST: de.scrollTop, boST: bo.scrollTop, deSH: de.scrollHeight, deCH: de.clientHeight, boSH: bo.scrollHeight, boCH: bo.clientHeight, htmlOv: getComputedStyle(de).overflowY, bodyOv: getComputedStyle(bo).overflowY, htmlH: getComputedStyle(de).height, bodyH: getComputedStyle(bo).height, htmlPos: getComputedStyle(de).position, bodyPos: getComputedStyle(bo).position, active: document.activeElement && (document.activeElement.id || document.activeElement.tagName)}; })()`;
  console.log('DIAG0', JSON.stringify(await p.eval(diag)));
  console.log('scrollTo476 ->', JSON.stringify(await p.eval('(function(){ window.scrollTo(0,476); return {winY:window.scrollY, deST:document.documentElement.scrollTop, boST:document.body.scrollTop}; })()')));
  await sleep(400);
  console.log('DIAG1', JSON.stringify(await p.eval(diag)));
  console.log('set de.scrollTop=476 ->', JSON.stringify(await p.eval('(function(){ document.documentElement.scrollTop=476; return {winY:window.scrollY, deST:document.documentElement.scrollTop, boST:document.body.scrollTop}; })()')));
  await sleep(400);
  console.log('DIAG2', JSON.stringify(await p.eval(diag)));
  console.log('set bo.scrollTop=476 ->', JSON.stringify(await p.eval('(function(){ document.body.scrollTop=476; return {winY:window.scrollY, deST:document.documentElement.scrollTop, boST:document.body.scrollTop}; })()')));
  await sleep(400);
  console.log('DIAG3', JSON.stringify(await p.eval(diag)));
  console.log('scrollBy ->', JSON.stringify(await p.eval('(function(){ window.scrollBy(0,300); return {winY:window.scrollY, deST:document.documentElement.scrollTop, boST:document.body.scrollTop}; })()')));
  await sleep(400);
  console.log('DIAG4', JSON.stringify(await p.eval(diag)));
  // voice
  console.log('VOICE', JSON.stringify(await p.eval('(function(){ var r={}; try{ r.soundOn=PS.sound.isEnabled(); r.hasVoice=!!(PS.voice&&PS.voice.speakEvent); r.supported=PS.voice.supported(); r.stubErr=window.__speakStubErr||""; r.ret=PS.voice.speakEvent("dbg", {seq:1,type:"event_alert",title:"测试事件",message:"请查看加急件"}); }catch(e){ r.err=String(e&&e.stack||e); } r.log=(window.__psVoiceLog||[]).slice(-5); r.spoken=(window.__spoken||[]).slice(-5); r.calls=(window.__speakCalls||[]).slice(-5); return r; })()')));
  try { await p.screenshot('debug-goods', { dir: __dirname + '/shots' }); } catch (e) { console.log('shot err', e.message); }

  // digital DOM probe
  const d = await create('digital'); await join(d);
  const p2 = await b.newPage({ width: 390, height: 844, mobile: true });
  await p2.goto(d.scanUrl, 2200);
  await sleep(700);
  console.log('DIGITAL', JSON.stringify(await p2.eval('(function(){ var oc=document.getElementById("orderCard"); var imgs=Array.from(document.querySelectorAll("img")).map(function(i){return {src:(i.getAttribute("src")||"").slice(0,90), cls:i.className||"", nw:i.naturalWidth, vis: !!(i.getClientRects().length)};}); return {view:document.body.dataset.view, orderId: oc&&oc.dataset.orderId, hasBarcodeImg: !!(oc&&oc.querySelector("img")), inner: oc?oc.innerHTML.replace(/\\s+/g," ").slice(0,900):"", imgs: imgs, stageTitle: (document.getElementById("stageTitle")||{}).textContent}; })()')));
  console.log('DIGITAL2', JSON.stringify(await p2.eval('(function(){ var oc=document.getElementById("orderCard"); var q=oc?oc.querySelector(".order-barcode, .order-barcode-wrap, .order-code, .order-raw, [class*=barcode]"):null; return {cls: q&&q.className, html: q?q.outerHTML.replace(/\\s+/g," ").slice(0,600):null, ids: oc?Array.from(oc.querySelectorAll("[id]")).map(function(e){return e.id+":"+e.tagName;}):[]}; })()')));
  await p2.screenshot('debug-digital', { dir: __dirname + '/shots' });
  await b.close();
})().catch((e) => { console.log('ERR', e && e.stack || e); process.exit(1); });
