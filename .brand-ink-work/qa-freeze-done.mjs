const task = await createTaskSpace("ch-overture-ink-freeze6");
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
await page.goto("http://127.0.0.1:5088/?freeze=1", {timeout:30000});
await page.waitForFunction(() => document.querySelector('.ch-intro [data-ch-status]')?.textContent==='已落款', undefined, {timeout:60000});
console.log("AT_DONE "+JSON.stringify(await page.evaluate(()=>{const i=document.querySelector('.ch-intro'); for(let k=1;k<200000;k++) window.clearTimeout(k); document.getAnimations().filter(a=>a.effect?.target?.closest?.('.ch-intro')).forEach(a=>a.pause()); return {exists:!!i,cls:document.documentElement.className,status:i.querySelector('[data-ch-status]').textContent};})));
await new Promise(r=>setTimeout(r,300));
console.log("FROZEN "+JSON.stringify(await page.evaluate(()=>{const ss=[...document.querySelectorAll('.ch-intro__ink-stroke')]; const stage=document.querySelector('.ch-intro__stage');return {hasStage:!!stage,op:stage?getComputedStyle(stage).opacity:null,count:ss.length,strokes:ss.slice(0,3).map((s,i)=>({i,off:getComputedStyle(s).strokeDashoffset,op:getComputedStyle(s).opacity,vis:getComputedStyle(s).visibility,sw:getComputedStyle(s).strokeWidth}))};})));
await page.screenshot({path:"C:/Users/CSH/Desktop/1/.brand-ink-work/freeze-done.png"});
console.log("SHOT");
