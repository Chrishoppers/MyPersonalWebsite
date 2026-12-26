const task = await useTaskSpace("site-upgrade-qa-20261226");
const p = task.page("p1");
await p.cdp("Emulation.setDeviceMetricsOverride", { width: 768, height: 1024, deviceScaleFactor: 1, mobile: true });
await p.goto("http://127.0.0.1:5091/StarEcho");
await new Promise(r => setTimeout(r, 800));
console.log(JSON.stringify(await p.evaluate(() => ({
 url: location.href, iw: innerWidth, sw: document.documentElement.scrollWidth, bodySw: document.body.scrollWidth,
 wide: [...document.querySelectorAll('*')].map(x => { const r = x.getBoundingClientRect(); return { tag: x.tagName, id: x.id, cls: typeof x.className === 'string' ? x.className.slice(0,70) : '', l: Math.round(r.left), r: Math.round(r.right), w: Math.round(r.width), pos: getComputedStyle(x).position, ov: getComputedStyle(x).overflowX }; }).filter(x => x.w > 0 && (x.r > 768.5 || x.l < -0.5)).slice(0, 35)
})), null, 2));
