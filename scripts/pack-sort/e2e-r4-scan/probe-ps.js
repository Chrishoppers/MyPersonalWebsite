/* 诊断：扫码页是否加载了 common.js / window.PS 是否可用（不创建对局，只打开连接页）。 */
const { Browser, sleep } = require('./cdp.js');
const BASE = process.env.PS_BASE || 'http://127.0.0.1:5088';

(async () => {
  const b = await Browser.launch({});
  try {
    const p = await b.newPage({ width: 390, height: 844, mobile: true });
    await p.goto(BASE + '/Auth/Login', 700);
    await p.eval('(function(){ var u=document.getElementById("loginUser"), pw=document.getElementById("loginPass"), btn=document.getElementById("loginBtn"); if(!u||!pw||!btn) return "no-form"; u.value="admin"; u.dispatchEvent(new Event("input",{bubbles:true})); pw.value="admin123456"; pw.dispatchEvent(new Event("input",{bubbles:true})); btn.click(); return "ok"; })()');
    await sleep(1600);
    await p.goto(BASE + '/PackSort/Scan', 2600);
    const info = await p.eval(`(function(){
      return {
        url: location.href,
        ps: !!window.PS, voice: !!(window.PS && window.PS.voice), sound: !!(window.PS && window.PS.sound),
        enabled: !!(window.PS && window.PS.sound && window.PS.sound.isEnabled && window.PS.sound.isEnabled()),
        libScripts: Array.prototype.map.call(document.querySelectorAll('script[data-ps-lib]'), function(s){ return { src: s.src, ready: s.readyState }; }),
        allScripts: Array.prototype.map.call(document.querySelectorAll('script[src]'), function(s){ return s.getAttribute('src'); }),
        res: performance.getEntriesByType('resource').filter(function(r){ return /common\\.js|scan\\.js/.test(r.name); }).map(function(r){ return { name: r.name.replace(location.origin, ''), dur: Math.round(r.duration), size: r.transferSize, enc: r.encodedBodySize }; }),
        voiceLog: Array.isArray(window.__psVoiceLog) ? window.__psVoiceLog : null
      };
    })()`);
    console.log('INFO ' + JSON.stringify(info, null, 1));
    await p.screenshot('probe-ps-connect', { dir: __dirname + '/shots' });
    console.log('ERRS ' + JSON.stringify({ exceptions: p.exceptions, console: (p.console || []).filter((c) => c.type === 'error').slice(0, 6) }));
  } finally {
    await b.close();
  }
})().catch((e) => { console.error('PROBE FAILED', e); process.exitCode = 1; });


