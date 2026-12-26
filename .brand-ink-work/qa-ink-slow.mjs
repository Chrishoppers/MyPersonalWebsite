const task = await createTaskSpace("ch-overture-ink-slow2");
const page = await task.newPage();
await page.cdp("Emulation.setDeviceMetricsOverride", {width:1440,height:900,deviceScaleFactor:1,mobile:false});
const initSlow = () => {
  const S=4;
  const started=performance.now();
  const rp=performance.now.bind(performance);
  performance.now=()=>started+(rp()-started)/S;
  const nativeSet=window.setTimeout;
  window.setTimeout=function(fn,ms,...args){return nativeSet.call(window,fn,ms*S,...args);};
  const nativeAnimate=Element.prototype.animate;
  Element.prototype.animate=function(key,opt){
    if(opt && typeof opt==='object'){
      const o=Object.assign({},opt);
      if(typeof o.duration==='number')o.duration*=S;
      if(typeof o.delay==='number')o.delay*=S;
      return nativeAnimate.call(this,key,o);
    }
    return nativeAnimate.call(this,key,opt);
  };
};
await page.cdp("Page.addScriptToEvaluateOnNewDocument", {source:"("+initSlow.toString()+")();"});
const t0=Date.now();
await page.goto("http://127.0.0.1:5088/?inkslow=1", {timeout:30000});
console.log("GOTO_MS", Date.now()-t0);
const read = () => page.evaluate(() => {
  const root=document.documentElement, intro=document.querySelector('.ch-intro'), hdr=document.querySelector('.eui-header');
  if(!intro) return {gone:true, t:Math.round(performance.now()), cls:root.className, inert:hdr?.hasAttribute('inert')};
  const ss=[...intro.querySelectorAll('.ch-intro__ink-stroke')];
  const first=ss[0];
  const an=first?.getAnimations?.()[0];
  const offs=[0,1,2,3,4,5,8,12,16,20].map(i=>({i,off:+(parseFloat(getComputedStyle(ss[i]).strokeDashoffset)/parseFloat(ss[i].style.strokeDasharray)).toFixed(3),at:Math.round(ss[i].getAnimations()[0]?.currentTime||0)}));
  return {t:Math.round(performance.now()),cls:root.className,status:intro.querySelector('.ch-intro__status-text')?.textContent,offs,animCount:document.getAnimations().filter(a=>a.playState==='running').length};
});
for(let k=0;k<95;k++){ const s=await read(); console.log("SLOW "+JSON.stringify(s)); if(s.gone)break; await new Promise(r=>setTimeout(r,250)); }
console.log("DONE_MS",Date.now()-t0);
