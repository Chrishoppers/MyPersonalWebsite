const base="http://127.0.0.1:5088";
const task=await createTaskSpace("ch-route-qa1");
const page=await task.newPage();
await page.cdp("Emulation.setDeviceMetricsOverride",{width:1440,height:900,deviceScaleFactor:1,mobile:false});
const init=()=>{const st=window.setTimeout;window.setTimeout=function(fn,ms,...a){return st.call(window,fn,ms===390?12000:ms,...a);};};
await page.cdp("Page.addScriptToEvaluateOnNewDocument",{source:"("+init.toString()+")();"});
const probe=()=>page.evaluate(()=>{const r=document.documentElement,c=document.getElementById('chRouteCurtain');return {url:location.pathname,title:document.title,root:r.className,curtain:c?c.className:null,opacity:c?getComputedStyle(c).opacity:null,visibility:c?getComputedStyle(c).visibility:null,titleCopy:c?c.querySelector('[data-ch-route-title]').textContent:null,meta:c?c.querySelector('[data-ch-route-meta]').textContent:null,aria:c?c.getAttribute('aria-hidden'):null,navApi:!!window.navigation,active:window.CHRoute?window.CHRoute.active:null};});
await page.goto(base+"/Blog",{timeout:60000});
await page.waitForTimeout(900);
console.log("ROUTE_IDLE "+JSON.stringify(await probe()));
// Keep the departure visible long enough to inspect its real rendering.
await page.evaluate(()=>{const st=window.setTimeout.bind(window);window.__returnTimer=st;window.setTimeout=function(fn,ms,...a){return st(fn,ms===420?15000:ms,...a);};});
await page.evaluate(()=>document.querySelector('a[href="/Game"]').click());
await page.waitForTimeout(260);
console.log("ROUTE_LEAVING "+JSON.stringify(await probe()));
await page.screenshot({path:"C:/Users/CSH/Desktop/1/.brand-motion-work/route-departure.png"});
console.log("ROUTE_LEAVING_STILL "+JSON.stringify(await probe()));
// Hand off to the same-origin destination; its arrival curtain is slowed for inspection.
await page.evaluate(()=>window.CHRoute.go('/Game','游戏'));
await page.waitForFunction(()=>location.pathname.toLowerCase()==='/game',undefined,{timeout:30000});
await page.waitForTimeout(500);
console.log("ROUTE_ARRIVED "+JSON.stringify(await probe()));
await page.screenshot({path:"C:/Users/CSH/Desktop/1/.brand-motion-work/route-arrival.png"});
console.log("ROUTE_ARRIVED_AFTER_SHOT "+JSON.stringify(await probe()));
await page.waitForFunction(()=>!document.documentElement.classList.contains('ch-route-arriving') && !document.getElementById('chRouteCurtain').classList.contains('is-visible'),undefined,{timeout:30000});
await page.waitForTimeout(300);
console.log("ROUTE_CLEAN "+JSON.stringify(await probe()));
console.log("ROUTE_SHOTS C:/Users/CSH/Desktop/1/.brand-motion-work/route-departure.png C:/Users/CSH/Desktop/1/.brand-motion-work/route-arrival.png");
