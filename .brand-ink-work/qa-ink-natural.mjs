const task = await createTaskSpace("ch-overture-ink-natural4");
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
await page.goto("http://127.0.0.1:5088/?inknatural=1", {timeout:30000});
const info=()=>page.evaluate(()=>{const I=document.querySelector('.ch-intro'); if(!I)return {gone:true,t:Math.round(performance.now())}; const s=[...I.querySelectorAll('.ch-intro__ink-stroke')]; const st=I.querySelector('.ch-intro__stage'); const a=s.map(x=>x.getAnimations()[0]).filter(Boolean); return {t:Math.round(performance.now()),cls:document.documentElement.className,status:I.querySelector('[data-ch-status]')?.textContent,done:a.filter(x=>x.playState==='finished').length,run:a.filter(x=>x.playState==='running').length,op:+getComputedStyle(st).opacity,tr:getComputedStyle(st).transform};});
console.log("READY "+JSON.stringify(await info()));
let prev=Date.now();
for (const [tag,ms] of [["a",0],["b",2500],["c",2500],["d",2500],["e",2500],["f",2500],["g",3000]]) {
  if(ms) await new Promise(r=>setTimeout(r,ms));
  console.log("PRE "+tag+" "+JSON.stringify(await info()));
  const path="C:/Users/CSH/Desktop/1/.brand-ink-work/natural-"+tag+".png";
  let s=Date.now(); await page.screenshot({path}); console.log("CAP "+tag+" wall="+(Date.now()-s)+" "+JSON.stringify(await info()));
}
