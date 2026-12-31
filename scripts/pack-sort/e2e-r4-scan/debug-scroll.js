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
function log(s) { LOG.push(s); fs.writeFileSync(__dirname + '/results/debug-scroll.log', LOG.join('\n') + '\n'); }

(async () => {
  await login();
  const g = await create('goods'); await join(g);
  log('session ' + g.sessionId);
  const b = await Browser.launch({ port: 9352 });
  const p = await b.newPage({ width: 390, height: 844, mobile: true });
  await p.goto(g.scanUrl, 500);
  // wait for view job
  for (let i = 0; i < 60; i++) { const v = await p.eval('(function(){ return document.body.dataset.view + "|" + !!window.PS; })()'); if (i % 5 === 0 || /job/.test(v)) log('t' + i + ' ' + v); if (/^job/.test(v)) break; await sleep(100); }
  await sleep(600);
  log('before scroll: ' + JSON.stringify(await p.eval('({y:window.scrollY, sh:document.documentElement.scrollHeight, v:document.body.dataset.view, ps: !!window.PS})')));
  await p.eval('window.scrollTo(0,476)');
  for (let i = 0; i < 8; i++) { await sleep(100); log(' after scroll +' + ((i + 1) * 100) + 'ms y=' + (await p.eval('window.scrollY'))); }
  log('before shot y=' + (await p.eval('window.scrollY')));
  await p.screenshot('debug-scroll-a', { dir: __dirname + '/shots' });
  log('after shot y=' + (await p.eval('window.scrollY')));
  await sleep(300);
  log('after shot +300ms y=' + (await p.eval('window.scrollY')));
  // try scroll again
  await p.eval('window.scrollTo(0,477)');
  await sleep(500);
  log('2nd scroll y=' + (await p.eval('window.scrollY')));
  await p.screenshot('debug-scroll-b', { dir: __dirname + '/shots' });
  log('after 2nd shot y=' + (await p.eval('window.scrollY')));
  // voice via page
  log('voice: ' + JSON.stringify(await p.eval('(function(){ var r={ps:!!window.PS, voice:!!(window.PS&&PS.voice), sound:!!(window.PS&&PS.sound)}; try{ if(window.PS&&PS.voice){ r.ret=PS.voice.speakEvent("dbg", {seq:1,type:"event_alert",title:"测试事件",message:"请查看加急件"}); } }catch(e){ r.err=String(e&&e.stack||e); } r.log=(window.__psVoiceLog||[]).slice(-3); r.spoken=(window.__spoken||[]).slice(-3); return r; })()')));
  await b.close();
  log('DONE');
})().catch((e) => { log('ERR ' + (e && e.stack || e)); process.exit(1); });
