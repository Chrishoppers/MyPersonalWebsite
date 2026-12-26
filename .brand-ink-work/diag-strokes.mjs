const task = await createTaskSpace("ch-overture-stroke-diag1");
const page = await task.newPage();
const S=8;
const init = `(${function(S){
 const realAnimate=Element.prototype.animate;
 Element.prototype.animate=function(k,o){o=Object.assign({},o||{}); o.duration=(o.duration||0)*S; o.delay=(o.delay||0)*S; return realAnimate.call(this,k,o)};
 const st=window.setTimeout.bind(window); window.setTimeout=function(fn,ms){return st(fn,Math.max(0,ms)*S)};
 const pn=performance.now.bind(performance); Object.defineProperty(performance,'now',{value:function(){return pn()/S}});
}.toString()})(${S})`;
await page.cdp("Page.addScriptToEvaluateOnNewDocument",{source:init});
await page.goto("http://127.0.0.1:5088/?diag="+Date.now(),{waitUntil:"load",timeout:60000});
await page.waitForFunction(()=>!!document.querySelector(".ch-intro__ink-stroke"),undefined,{timeout:15000});
const out = await page.evaluate(()=>{
 const a=document.querySelectorAll(".ch-intro__ink-stroke");
 const now=performance.now();
 return {now, state:document.documentElement.getAttribute("data-ch-intro-state"), items:[...a].map((p,i)=>{
  const cs=getComputedStyle(p); const an=p.getAnimations()[0]; let t=an?an.effect.getComputedTiming():null;
  return {i, cls:p.className.baseVal, delay:p.getAttribute('data-ch-delay'), dur:p.getAttribute('data-ch-duration'), len:p.getAttribute('data-ch-length'), inline:p.style.strokeDashoffset, cs:cs.strokeDashoffset, dash:cs.strokeDasharray, an: an ? {state:an.playState,t:t.currentTime,progress:t.progress,phase:t.localTime}:null, bbox:(()=>{let b=p.getBBox();return [b.x,b.y,b.width,b.height].map(Math.round)})()};
 })};
});
console.log("DIAG "+JSON.stringify(out));
