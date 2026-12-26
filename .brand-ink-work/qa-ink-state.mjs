const task = await createTaskSpace("ch-overture-ink-state1");
const page = await task.newPage();
await page.cdp("Emulation.setDeviceMetricsOverride", {width:1440,height:900,deviceScaleFactor:1,mobile:false});
const t0=Date.now();
await page.goto("http://127.0.0.1:5088/?inkstate=1", {timeout:30000});
console.log("GOTO_MS", Date.now()-t0);
const read = () => page.evaluate(() => {
  const root=document.documentElement, intro=document.querySelector('.ch-intro'), hdr=document.querySelector('.eui-header');
  if(!intro) return {gone:true, t:Math.round(performance.now()), cls:root.className, inert:hdr?.hasAttribute('inert')};
  const ss=[...intro.querySelectorAll('.ch-intro__ink-stroke')];
  const probes=[0,1,3,8,12,16,20].map(i=>{
    const a=ss[i]?.getAnimations?.()[0];
    return {i,len:ss[i]?+ss[i].getTotalLength().toFixed(1):null,off:ss[i]?.style.strokeDashoffset,at:a?Math.round(a.currentTime||0):null};
  });
  const star=intro.querySelector('.ch-intro__star');
  const sr=star?.getBoundingClientRect();
  const cr=ss[0]?.getBoundingClientRect();
  return {t:Math.round(performance.now()),cls:root.className,stage:intro.querySelector('.ch-intro__stage')?.className,status:intro.querySelector('.ch-intro__status-text')?.textContent,star:sr?{x:+sr.x.toFixed(1),y:+sr.y.toFixed(1),w:+sr.width.toFixed(1),op:getComputedStyle(star).opacity}:null,first:cr?{x:+cr.x.toFixed(1),y:+cr.y.toFixed(1),w:+cr.width.toFixed(1),h:+cr.height.toFixed(1)}:null,count:ss.length,probes};
});
for(let k=0;k<60;k++){ const s=await read(); console.log("STATE "+JSON.stringify(s)); if(s.gone)break; await new Promise(r=>setTimeout(r,240)); }
console.log("DONE_MS",Date.now()-t0);
await page.screenshot({path:"C:/Users/CSH/Desktop/1/.brand-ink-work/qa-final.png"});
