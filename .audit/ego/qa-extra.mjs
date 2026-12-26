const task = await useTaskSpace("site-upgrade-qa-20261226");
const page = task.page("p1");
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
const pages = [["solver", "/Solver/Index"], ["verify", "/VerifyGame"], ["party", "/Party/Host"], ["tickets", "/trainticket/index.html"], ["spy", "/SpyGame/Room"], ["boardgame", "/BoardGame/Index"], ["resource", "/Resource"], ["profile", "/Home/Profile"], ["message", "/Message"]];
for (const [name, path] of pages) {
  try {
    await page.goto("http://127.0.0.1:5091" + path);
    await new Promise(r => setTimeout(r, 900));
    const info = await page.evaluate(() => {
      const h = document.querySelector("h1") || document.querySelector("h2") || document.querySelector("h3");
      const hs = h ? getComputedStyle(h) : null;
      return { title: document.title, path: location.pathname, h: h?.innerText.replace(/\n/g, " / ").slice(0, 90), hColor: hs?.color, hFill: hs?.webkitTextFillColor, hFont: hs?.fontFamily?.split(",")[0], bodyBg: getComputedStyle(document.body).backgroundColor, iw: innerWidth, sw: document.documentElement.scrollWidth, sh: document.documentElement.scrollHeight, h1count: document.querySelectorAll("h1").length, text: document.body.innerText.replace(/\s+/g, " ").slice(0, 200) };
    });
    console.log(name, JSON.stringify(info));
    await page.screenshot({ path: `C:/Users/CSH/Desktop/1/.audit/shots/extra-${name}-desktop.png` });
  } catch (e) { console.log(name, "ERR", String(e).slice(0, 500)); }
}
