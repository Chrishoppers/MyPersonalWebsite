const task = await useTaskSpace("site-upgrade-qa-20261226");
const p = task.page("p1");
await p.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await p.goto("http://127.0.0.1:5091/Game");
await new Promise(r => setTimeout(r, 800));
console.log(await p.evaluate(() => { const el = document.querySelector('.eui-game-tile[href="/StarEcho"]'); const r = el.getBoundingClientRect(); window.scrollTo({ top: r.top + scrollY - 98, left: 0, behavior: 'instant' }); return { y: scrollY, r: [Math.round(r.left), Math.round(r.width), Math.round(r.height)] }; }));
await new Promise(r => setTimeout(r, 600));
console.log(await p.evaluate(() => { const el = document.querySelector('.eui-game-tile[href="/StarEcho"]'); const r = el.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), iw: innerWidth, sw: document.documentElement.scrollWidth, title: el.querySelector('h3').textContent.trim() }; }));
await p.screenshot({ path: "C:/Users/CSH/Desktop/1/.audit/shots/final-game-starecho-mobile.png" });
