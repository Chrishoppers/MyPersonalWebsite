const t = await useTaskSpace("site-upgrade-qa-20261226");
const p = t.page("p1");
await p.cdp("Emulation.setDeviceMetricsOverride", { width: 768, height: 1024, deviceScaleFactor: 1, mobile: false });
await p.goto("http://127.0.0.1:5091/StarEcho");
await new Promise(r => setTimeout(r, 800));
console.log(JSON.stringify(await p.evaluate(() => {
 const cs = (x,pseudo) => getComputedStyle(x,pseudo);
 const arr = [...document.querySelectorAll('body,body *')].map(x => { const r=x.getBoundingClientRect(); const c=cs(x); return { tag:x.tagName, id:x.id, cls:typeof x.className==='string'?x.className.slice(0,50):'', l:Math.round(r.left), r:Math.round(r.right), w:Math.round(r.width), pos:c.position, ov:c.overflowX, sw:x.scrollWidth, cw:x.clientWidth, b4:cs(x,'::before').width, af:cs(x,'::after').width }; });
 return { iw:innerWidth, docCw:document.documentElement.clientWidth, clientW:document.documentElement.clientWidth, docSw:document.documentElement.scrollWidth, bodyCw:document.body.clientWidth, bodySw:document.body.scrollWidth, htmlOv:cs(document.documentElement).overflowX, bodyOv:cs(document.body).overflowX, canScroll: (()=>{ window.scrollTo(10000,0); const x=scrollX; window.scrollTo(0,0); return x; })(), wide: arr.filter(x=>x.r>innerWidth-2||x.w>innerWidth-20).sort((a,b)=>b.r-a.r).slice(0,20), swAnomaly: arr.filter(x=>x.sw>x.cw+2 && x.ov==='visible').sort((a,b)=>(b.sw-b.cw)-(a.sw-a.cw)).slice(0,12)};
}), null, 2));
