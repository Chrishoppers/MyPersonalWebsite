const task = await createTaskSpace("ch-overture-ink-shot1");
const page = await task.newPage();
await page.cdp("Emulation.setDeviceMetricsOverride", {width:1440,height:900,deviceScaleFactor:1,mobile:false});
const initSlow = () => {
  const S=8;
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
await page.goto("http://127.0.0.1:5088/?inkshot=1", {timeout:30000});
console.log("READY "+JSON.stringify(await page.evaluate(() => ({t:performance.now(),cls:document.documentElement.className}))));
await page.evaluate(() => { document.getAnimations().filter(a=>a.effect?.target?.closest?.('.ch-intro')).forEach(a=>a.pause()); });
const snap = async (T) => {
 const state=await page.evaluate((T) => { document.getAnimations().filter(a=>a.effect?.target?.closest?.('.ch-intro')).forEach(a=>{a.currentTime=T*8;}); const ss=[...document.querySelectorAll('.ch-intro__ink-stroke')]; return {offsets:ss.map((s,i)=>({i,off:+(parseFloat(getComputedStyle(s).strokeDashoffset)/parseFloat(s.style.strokeDasharray)).toFixed(3)})).filter(x=>x.off>0.001&&x.off<0.999)}; },T);
 const path="C:/Users/CSH/Desktop/1/.brand-ink-work/ink-shot-"+String(T).padStart(4,"0")+".png";
 console.log("SNAP "+T+" "+JSON.stringify(state));
 await page.screenshot({path});
 console.log("SHOT "+path);
};
await snap(620);
await snap(1200);
await snap(2100);
await snap(2900);
await snap(3530);
