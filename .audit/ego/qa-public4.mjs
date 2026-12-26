const task = await useTaskSpace("site-upgrade-qa-20261226");
const p = task.page("p1");
const routes = [["about","/Home/About"],["blog","/Blog"],["contact","/Home/Contact"],["game","/Game"]];
for (const vp of [{name:"desktop",width:1440,height:1000,mobile:false},{name:"mobile",width:390,height:844,mobile:true}]) {
  await p.cdp("Emulation.setDeviceMetricsOverride", { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: vp.mobile });
  for (const [name, route] of routes) {
    try {
      const res = await p.goto("http://127.0.0.1:5091" + route);
      await new Promise(r => setTimeout(r, 700));
      const info = await p.evaluate(() => ({
        statusText: document.title, path: location.pathname, h: document.documentElement.scrollHeight, sw: document.documentElement.scrollWidth, iw: innerWidth,
        h1: document.querySelector('h1')?.innerText.replace(/\s+/g, ' ').slice(0,80),
        h1size: getComputedStyle(document.querySelector('h1')||document.body).fontSize,
        mainRect: (() => { const x = document.querySelector('.eui-masthead'); if(!x) return null; const r=x.getBoundingClientRect(); return [Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)]; })(),
        badOverflow: [...document.querySelectorAll('.eui-main *')].filter(x => { const r=x.getBoundingClientRect(); return r.width > 0 && (r.right > innerWidth + 2 || r.left < -2); }).slice(0, 8).map(x => (x.className || x.tagName).toString().slice(0,60)),
        errorText: document.body.innerText.includes('An unhandled exception') || document.body.innerText.includes('NullReferenceException')
      }));
      console.log(vp.name, name, JSON.stringify(info));
      await p.screenshot({ path: `C:/Users/CSH/Desktop/1/.audit/shots/new-${name}-${vp.name}.png` });
      if (vp.name === "desktop" && (name === "about" || name === "contact" || name === "game")) {
        await p.evaluate(() => window.scrollTo(0, 760));
        await new Promise(r => setTimeout(r, 450));
        await p.screenshot({ path: `C:/Users/CSH/Desktop/1/.audit/shots/new-${name}-${vp.name}-lower.png` });
      }
    } catch (e) { console.log("FAIL", vp.name, name, String(e).slice(0, 400)); }
  }
}
