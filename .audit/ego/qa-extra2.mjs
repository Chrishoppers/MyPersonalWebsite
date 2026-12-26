const task = await useTaskSpace("site-upgrade-qa-20261226");
const page = task.page("p1");
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
for (const [name, path] of [["solver","/Solver/Index"],["verify","/VerifyGame"],["spy","/SpyGame/Room"],["suggest","/GameSuggestion"]]) {
  await page.goto("http://127.0.0.1:5091"+path); await new Promise(r=>setTimeout(r,500));
  console.log(name, await page.evaluate(() => { const h=document.querySelector('h1'); const b=document.querySelector('.btn-start.primary,.btn.primary,.btn-upload,.btn-submit-suggestion'); return {h:h?.innerText, path:location.pathname, hFont:getComputedStyle(h).fontFamily.split(',')[0], hFill:getComputedStyle(h).webkitTextFillColor, btn:b?getComputedStyle(b).backgroundImage.slice(0,70):null, sw:document.documentElement.scrollWidth,iw:innerWidth}; }));
  await page.screenshot({path:`C:/Users/CSH/Desktop/1/.audit/shots/extra-${name}-v2.png`});
}

