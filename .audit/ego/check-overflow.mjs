const task = await useTaskSpace("site-upgrade-qa-20261226");
const p = task.page("p1");
console.log(JSON.stringify(await p.evaluate(() => ({
 url: location.href, iw: innerWidth, sw: document.documentElement.scrollWidth, bodySw: document.body.scrollWidth,
 wide: [...document.querySelectorAll('*')].map(x => { const r = x.getBoundingClientRect(); return { tag: x.tagName, id: x.id, cls: typeof x.className === 'string' ? x.className.slice(0,90) : '', l: Math.round(r.left), r: Math.round(r.right), w: Math.round(r.width), pos: getComputedStyle(x).position, ov: getComputedStyle(x).overflowX }; }).filter(x => x.w > 0 && (x.r > 768.5 || x.l < -0.5)).slice(0, 60)
})), null, 2));
