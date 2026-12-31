'use strict';
/* Minimal Chrome DevTools Protocol driver for Edge headless (Node 22, built-in WebSocket).
 * Used by run-r3-mock.js / run-r3-real.js. No external dependencies. */
const { spawn, execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const http = require('http');
const os = require('os');

const EDGE_CANDIDATES = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
];

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

function findBrowser() {
  for (const p of EDGE_CANDIDATES) { if (fs.existsSync(p)) return p; }
  throw new Error('No Edge/Chrome executable found');
}

function httpJson(url, method = 'GET') {
  return new Promise((resolve, reject) => {
    const req = http.request(url, { method }, (res) => {
      let data = '';
      res.on('data', (c) => { data += c; });
      res.on('end', () => {
        try { resolve(JSON.parse(data)); } catch (e) { reject(new Error('Bad JSON from ' + url + ': ' + data.slice(0, 120))); }
      });
    });
    req.on('error', reject);
    req.end();
  });
}

class Browser {
  constructor(proc, port, profileDir) {
    this.proc = proc;
    this.port = port;
    this.profileDir = profileDir;
    this.ws = null;
    this.seq = 0;
    this.pending = new Map();
    this.handlers = new Map();
    this.pages = [];
  }

  static async launch(opts = {}) {
    const port = opts.port || 9341;
    const profileDir = opts.profileDir || fs.mkdtempSync(path.join(os.tmpdir(), 'packscan-r4-prof-'));
    const exe = findBrowser();
    const args = [
      '--headless=new',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profileDir}`,
      '--no-first-run', '--no-default-browser-check',
      '--disable-extensions', '--disable-sync', '--disable-background-networking',
      '--disable-component-update', '--disable-default-apps', '--disable-background-timer-throttling',
      '--disable-features=Translate,msEdgeFirstRunExperience,msEdgeOnRamp,msEdgeSyncConfirmationDialog',
      '--hide-scrollbars', '--mute-audio',
      '--autoplay-policy=no-user-gesture-required',
      '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
      '--disable-dev-shm-usage',
      'about:blank',
    ];
    const proc = spawn(exe, args, { stdio: 'ignore', windowsHide: true });
    const deadline = Date.now() + 20000;
    let lastErr = null;
    while (Date.now() < deadline) {
      try {
        const v = await httpJson(`http://127.0.0.1:${port}/json/version`);
        if (v && v.webSocketDebuggerUrl) {
          const b = new Browser(proc, port, profileDir);
          await b._connect(v.webSocketDebuggerUrl);
          return b;
        }
      } catch (e) { lastErr = e; }
      await sleep(220);
    }
    try { proc.kill(); } catch (e) { /* ignore */ }
    throw new Error('Browser did not start: ' + (lastErr && lastErr.message));
  }

  async _connect(wsUrl) {
    await new Promise((resolve, reject) => {
      const ws = new WebSocket(wsUrl);
      this.ws = ws;
      ws.addEventListener('open', () => resolve());
      ws.addEventListener('error', (e) => reject(new Error('WS error: ' + (e && e.message ? e.message : 'unknown'))));
      ws.addEventListener('message', (msg) => {
        let obj;
        try { obj = JSON.parse(String(msg.data)); } catch (e) { return; }
        if (obj.id) {
          const p = this.pending.get(obj.id);
          if (p) {
            this.pending.delete(obj.id);
            if (obj.error) p.reject(new Error(obj.error.message || JSON.stringify(obj.error) + ' [' + (p.method || '') + ']'));
            else p.resolve(obj.result || {});
          }
        } else if (obj.method) {
          const hs = this.handlers.get(obj.method) || [];
          for (const h of hs) { try { h(obj.params || {}, obj.sessionId); } catch (e) { /* ignore */ } }
        }
      });
    });
  }

  send(method, params = {}, sessionId) {
    return new Promise((resolve, reject) => {
      if (!this.ws || this.ws.readyState !== 1) return reject(new Error('Browser WS closed'));
      const id = ++this.seq;
      this.pending.set(id, { resolve, reject, method });
      const payload = { id, method, params };
      if (sessionId) payload.sessionId = sessionId;
      this.ws.send(JSON.stringify(payload));
      setTimeout(() => {
        if (this.pending.has(id)) { this.pending.delete(id); reject(new Error('CDP timeout: ' + method)); }
      }, 45000);
    });
  }

  on(method, fn) {
    if (!this.handlers.has(method)) this.handlers.set(method, []);
    this.handlers.get(method).push(fn);
  }

  async newPage(opts = {}) {
    const width = opts.width || 430;
    const height = opts.height || 932;
    const { targetId } = await this.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await this.send('Target.attachToTarget', { targetId, flatten: true });
    const page = new Page(this, targetId, sessionId, { width, height, mobile: opts.mobile !== false });
    await page.init();
    this.pages.push(page);
    return page;
  }

  async close() {
    for (const p of this.pages) { try { await p.close(); } catch (e) { /* ignore */ } }
    try { if (this.ws) this.ws.close(); } catch (e) { /* ignore */ }
    try { this.proc.kill(); } catch (e) { /* ignore */ }
    await sleep(350);
    // make sure child tree is gone
    try {
      execFileSync('taskkill', ['/PID', String(this.proc.pid), '/T', '/F'], { stdio: 'ignore' });
    } catch (e) { /* already gone */ }
    await sleep(250);
    try { fs.rmSync(this.profileDir, { recursive: true, force: true }); } catch (e) { /* ignore */ }
  }
}

class Page {
  constructor(browser, targetId, sessionId, opts) {
    this.browser = browser;
    this.targetId = targetId;
    this.sessionId = sessionId;
    this.width = opts.width;
    this.height = opts.height;
    this.mobile = opts.mobile;
    this.console = [];
    this.exceptions = [];
    this.requests = [];
    this.responses = [];
    this.wsUrls = [];
    this.wsFrames = 0;
    this._handlers = [];
  }

  async init() {
    const b = this.browser, sid = this.sessionId;
    b.on('Runtime.exceptionThrown', (p, s) => {
      if (s !== sid) return;
      const d = p.exceptionDetails || {};
      this.exceptions.push({ text: (d.exception && (d.exception.description || d.exception.value)) || d.text || 'exception', url: d.url || '', line: d.lineNumber, at: Date.now() });
    });
    b.on('Runtime.consoleAPICalled', (p, s) => {
      if (s !== sid) return;
      const text = (p.args || []).map((a) => (a.value !== undefined ? String(a.value) : (a.description || a.type))).join(' ');
      this.console.push({ type: p.type, text, at: Date.now() });
    });
    b.on('Network.requestWillBeSent', (p, s) => {
      if (s !== sid) return;
      this.requests.push({ url: p.request && p.request.url, method: p.request && p.request.method, postData: p.request && p.request.postData, ts: Date.now() });
      if (this.requests.length > 800) this.requests.splice(0, this.requests.length - 800);
    });
    b.on('Network.responseReceived', (p, s) => {
      if (s !== sid) return;
      this.responses.push({ url: p.response && p.response.url, status: p.response && p.response.status, mime: p.response && p.response.mimeType, ts: Date.now() });
      if (this.responses.length > 800) this.responses.splice(0, this.responses.length - 800);
    });
    b.on('Network.webSocketCreated', (p, s) => { if (s === sid && p.url) this.wsUrls.push(p.url); });
    b.on('Network.webSocketFrameReceived', (p, s) => { if (s === sid) this.wsFrames += 1; });
    await this.send('Page.enable');
    await this.send('Runtime.enable');
    await this.send('Network.enable');
    await this.send('Emulation.setDeviceMetricsOverride', { width: this.width, height: this.height, deviceScaleFactor: 1, mobile: this.mobile });
    if (this.mobile) {
      try { await this.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); } catch (e) { /* ignore */ }
    }
    const hooks = [
      '(function(){',
      '  window.__played = []; window.__vibrations = [];',
      '  try { const orig = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function(){',
      '    try { window.__played.push(String(this.src || "").split("/").pop().split("?")[0]); } catch(e){}',
      '    return orig.apply(this, arguments); }; } catch(e){}',
      '  try { if (navigator.vibrate) { const ov = navigator.vibrate.bind(navigator); navigator.vibrate = function(p){ try { window.__vibrations.push(p); } catch(e){} return ov(p); }; } } catch(e){}',
      '  /* R4 speech stub: headless has no real voice; record what common.js PS.voice would speak. */',
      '  window.__spoken = []; window.__speakCalls = [];',
      '  try {',
      '    const fakeSynth = { speaking: false, pending: false, paused: false, _queue: [],',
      '      speak: function(u){ var t = String((u && u.text) || ""); window.__spoken.push({ text: t, at: Date.now() }); window.__speakCalls.push(t); this.speaking = true;',
      '        try { setTimeout(function(){ try { u.onstart && u.onstart({}); } catch(e){} }, 8); setTimeout(function(){ try { u.onend && u.onend({}); } catch(e){} }, 80); } catch(e){} },',
      '      cancel: function(){ this.speaking = false; }, pause: function(){}, resume: function(){}, getVoices: function(){ return []; } };',
      '    Object.defineProperty(window, "speechSynthesis", { configurable: true, get: function(){ return fakeSynth; } });',
      '    window.SpeechSynthesisUtterance = function(text){ this.text = text || ""; this.lang = ""; this.rate = 1; this.pitch = 1; this.volume = 1; this.voice = null; this.onstart = null; this.onend = null; this.onerror = null; };',
      '  } catch(e) { window.__speakStubErr = String(e); }',
      '})();',
    ].join('\n');
    await this.send('Page.addScriptToEvaluateOnNewDocument', { source: hooks });
  }

  send(method, params = {}) { return this.browser.send(method, params, this.sessionId); }

  async eval(expression) {
    const r = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true, userGesture: true });
    if (r && r.exceptionDetails) {
      const d = r.exceptionDetails;
      throw new Error('Page eval error: ' + ((d.exception && (d.exception.description || d.exception.value)) || d.text || 'unknown') + '\n  expr: ' + String(expression).slice(0, 240));
    }
    return r && r.result ? r.result.value : undefined;
  }

  async waitFor(expression, timeout = 9000, label = '') {
    const start = Date.now();
    let last = '';
    while (Date.now() - start < timeout) {
      try {
        const v = await this.eval(expression);
        if (v) return v;
        last = 'falsy';
      } catch (e) { last = String(e.message || e); }
      await sleep(120);
    }
    let diag = '';
    try {
      diag = JSON.stringify(await this.eval(`(function(){ return { url: location.href, view: document.body ? document.body.dataset.view : null, modal: !!(document.getElementById('numericModal') && !document.getElementById('numericModal').hidden), stage: (document.getElementById('stagePanel') || {}).dataset ? document.getElementById('stagePanel').dataset.stage : '', text: (document.body ? document.body.innerText : '').slice(0, 220) }; })()`));
    } catch (e) { /* ignore */ }
    throw new Error('waitFor timeout (' + (label || expression) + '): ' + last + ' | ' + diag);
  }

  async goto(url, settle = 800) {
    await this.send('Page.navigate', { url });
    const start = Date.now();
    while (Date.now() - start < 12000) {
      try {
        const ready = await this.eval("document.readyState === 'complete' && location.href !== 'about:blank'");
        if (ready) break;
      } catch (e) { /* navigating */ }
      await sleep(150);
    }
    await sleep(settle);
  }

  async reload(settle = 900) {
    await this.send('Page.reload', { ignoreCache: true });
    await sleep(settle);
  }

  async pressKey(key) {
    const map = { Enter: { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13, text: '\r' }, Escape: { key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 }, Backspace: { key: 'Backspace', code: 'Backspace', windowsVirtualKeyCode: 8 } };
    const k = map[key] || { key, code: key, windowsVirtualKeyCode: key.length === 1 ? key.toUpperCase().charCodeAt(0) : 0, text: key.length === 1 ? key : undefined };
    await this.send('Input.dispatchKeyEvent', Object.assign({ type: 'keyDown' }, k));
    await this.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k.key, code: k.code || k.key, windowsVirtualKeyCode: k.windowsVirtualKeyCode || 0 });
  }

  async insertText(text) {
    await this.send('Input.insertText', { text });
  }

  async screenshot(name, opts = {}) {
    const dir = opts.dir || path.join(__dirname, 'shots');
    fs.mkdirSync(dir, { recursive: true });
    const r = await this.send('Page.captureScreenshot', { format: 'png', fromSurface: true, captureBeyondViewport: false });
    const file = path.join(dir, name.endsWith('.png') ? name : name + '.png');
    fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
    return file;
  }

  async close() {
    try { await this.browser.send('Target.closeTarget', { targetId: this.targetId }); } catch (e) { /* ignore */ }
  }
}

module.exports = { Browser, Page, sleep, httpJson };
