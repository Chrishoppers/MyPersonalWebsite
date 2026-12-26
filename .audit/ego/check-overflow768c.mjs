const task = await useTaskSpace("site-upgrade-qa-20261026").catch(() => null);
const t = task || await useTaskSpace("site-upgrade-qa-20261226");
const p = t.page("p1");
console.log(JSON.stringify(await p.evaluate(() => {
 const cs = (x) => getComputedStyle(x);
 const arr = [...document.querySelectorAll('*')].map(x => { const r=x.getBoundingClientRect(); const c=cs(x); return { tag:x.tagName, id:x.id, cls:typeof x.className==='string'?x.className.slice(0,60):'', l:Math.round(r.left), r:Math.round(r.right), w:Math.round(r.width), pos:c.position, ov:c.overflowX, sw:x.scrollWidth, cw:x.clientWidth, before:getComputedStyle(x,'::before').width, after:getComputedStyle(x,'::after').width }; });
 return { iw:innerWidth, docCw:document.documentElement.clientWidth, docSw:document.documentElement.scrollWidth, bodyOv:[cs(document.body).overflowX,cs(document.documentElement).overflowX], bodyBefore:cs(document.body,'::before').cssText, mainBefore: cs(document.querySelector('main'),'::before').cssText, wide: arr.filter(x=>x.r>765||x.w>760).sort((a,b)=>b.r-a.r).slice(0,25), swAnomaly: arr.filter(x=>x.sw>x.cw+2 && x.ov==='visible').sort((a,b)=>(b.sw-b.cw)-(a.sw-a.cw)).slice(0,15)};
}), null, 2));
