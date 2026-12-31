'use strict';
const { Browser, sleep } = require('./cdp.js');
const fs = require('fs');
const BASE = 'http://127.0.0.1:5088';
const jar = [];
function store(res) { let list = []; try { list = res.headers.getSetCookie ? res.headers.getSetCookie() : []; } catch (e) { } for (const c of list) { const p = c.split(';')[0]; const i = p.indexOf('='); if (i < 0) continue; const n = p.slice(0, i).trim(), v = p.slice(i + 1); const k = jar.findIndex((x) => x.n === n); if (k >= 0) jar[k].v = v; else jar.push({ n, v }); } }
const ck = () => jar.map((c) => c.n + '=' + c.v).join('; ');
async function login() { let r = await fetch(BASE + '/Auth/Login'); store(r); const h = await r.text(); const m = h.match(/name="__RequestVerificationToken"[^>]*value="([^"]+)"/); const b = new URLSearchParams({ username: 'admin', password: 'admin123456', returnUrl: '/PackSort', __RequestVerificationToken: m[1] }); r = await fetch(BASE + '/Auth/Login', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Cookie: ck() }, body: b.toString(), redirect: 'manual' }); store(r); }
async function create(mode) { const r = await fetch(BASE + '/PackSort/api/sessions?difficulty=basic&materialMode=' + mode, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: ck() }, body: '{}' }); return r.json(); }
async function join(info) { await fetch(BASE + '/PackSort/api/scan/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ roomCode: info.roomCode, key: info.scannerKey }) }); }
const LOG = [];
function log(s) { LOG.push(s); fs.writeFileSync(__dirname + '/results/debug-scroll2.log', LOG.join('\n') + '\n'); }

(async () => {
  await login();
  const g = await create('goods'); await join(g);
  log('session ' + g.sessionId);
  const b = await Browser.launch({ port: 9353 });
  const p = await b.newPage({ width: 390, height: 844, mobile: true });
  await p.goto(BASE + '/Auth/Login', 500);
  await p.eval('(function(){ try{localStorage.removeItem("packflow.scan.muted"); localStorage.setItem("packflow.sound","1");}catch(e){} return 1;})()');
  await p.goto(g.scanUrl, 1700);
  log('after goto: ' + await p.eval('(function(){return document.body.dataset.view+"|"+window.scrollY+"|"+!!window.PS;})()'));
  await sleep(1400);
  log('after wait: ' + await p.eval('(function(){return document.body.dataset.view+"|"+window.scrollY+"|"+document.documentElement.scrollHeight;})()'));
  await p.screenshot('debug-scroll2-a', { dir: __dirname + '/shots' });
  log('after shot1 y=' + await p.eval('window.scrollY'));
  await p.eval('window.scrollTo(0,476)');
  for (let i = 0; i < 6; i++) { await sleep(120); log(' after scroll +' + ((i + 1) * 120) + 'ms y=' + (await p.eval('window.scrollY'))); }
  log('diagnose: ' + JSON.stringify(await p.eval('(function(){return {y:window.scrollY, de:document.documentElement.scrollTop, sh:document.documentElement.scrollHeight, ch:document.documentElement.clientHeight, view:document.body.dataset.view, active:(document.activeElement&&(document.activeElement.id||document.activeElement.tagName)), ready:document.readyState};})()')));
  await p.eval('window.scrollTo(0,300)');
  await sleep(400);
  log('scroll 300 -> y=' + await p.eval('window.scrollY'));
  await p.screenshot('debug-scroll2-b', { dir: __dirname + '/shots' });
  log('after shot2 y=' + await p.eval('window.scrollY'));
  const y = await p.eval('window.scrollY');
  await p.eval('window.scrollTo(0,' + (y + 50) + ')');
  await sleep(400);
  log('scroll +50 -> y=' + await p.eval('window.scrollY'));
  await b.close();
  log('DONE');
})().catch((e) => { log('ERR ' + (e && e.stack || e)); process.exit(1); });
