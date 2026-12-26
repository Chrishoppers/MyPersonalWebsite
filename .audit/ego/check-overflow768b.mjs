const task = await useTaskSpace("site-upgrade-qa-20261226");
const p = task.page("p1");
await p.cdp("Emulation.setDeviceMetricsOverride", { width: 768, height: 1024, deviceScaleFactor: 1, mobile: false });
await p.goto("http://127.0.0.1:5091/StarEcho");
await new Promise(r => setTimeout(r, 800));
console.log(JSON.stringify(await p.evaluate(() => ({
 iw: innerWidth, sw: document.documentElement.scrollWidth, bodySw: document.body.scrollWidth,
 wide: [...document.querySelectorAll('*')].map(x => { const r = x.getBoundingClientRect(); return { tag: x.tagName, id: x.id, cls: typeof x.className === 'string' ? x.className.slice(0,70) : '', l: Math.round(r.left), r: Math.round(r.right), w: Math.round(r.width), pos: getComputedStyle(x).position, ov: getComputedStyle(x).overflowX }; }).filter(x => x.w > 0 && (x.r > 769 || x.l < -1)).sort((a,b)=>b.r-a.r).slice(0, 25)
})), null, 2));
