const task = await useTaskSpace("site-upgrade-qa-20261226");
const page = task.page("p1");
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await page.goto("http://127.0.0.1:5091/TypingGame");
await new Promise(r=>setTimeout(r,1800));
console.log(await page.evaluate(() => ({
  h1s:[...document.querySelectorAll('h1')].map(h=>({html:h.outerHTML.slice(0,100),font:getComputedStyle(h).fontFamily,fill:getComputedStyle(h).webkitTextFillColor,align:getComputedStyle(h.parentElement).textAlign,parent:h.parentElement.className})),
  sheets:[...document.styleSheets].map(s=>({href:s.href,rules:(()=>{try{return s.cssRules.length}catch(e){return 'err'}})()})).filter(s=>s.href?.includes('legacy')||s.href?.includes('unified')||s.href?.includes('Typing')||s.href?.includes('casual')),
  links:[...document.querySelectorAll('link[rel=stylesheet]')].map(x=>x.getAttribute('href'))
})));
