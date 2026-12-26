const task = await useTaskSpace("site-upgrade-qa-20261226");
const p = task.page("p1");
const routes = [
  ["home", "/"], ["blog", "/Blog"], ["game", "/Game"], ["message", "/Message/Index"],
  ["about", "/Home/About"], ["contact", "/Home/Contact"], ["profile", "/Home/Profile"],
  ["notifications", "/Home/Notifications"], ["feedback", "/Feedback"], ["tarot", "/Tarot"],
  ["changelog", "/Home/Changelog"], ["resource", "/Resource/Index"], ["boardgame", "/BoardGame/Index"],
  ["wordgame", "/WordGame/Index"], ["typing", "/TypingGame/Index"], ["idiom", "/IdiomGame/Index"],
  ["memory", "/MemoryGame/Index"], ["daily", "/DailyQuestion/Index"], ["suggest", "/GameSuggestion"],
  ["login", "/Auth/Login"], ["register", "/Auth/Register"]
];
await p.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
for (const [name, route] of routes) {
  try {
    await p.goto("http://127.0.0.1:5091" + route);
    await new Promise(r => setTimeout(r, 400));
    const info = await p.evaluate(() => {
      const main = document.querySelector('.eui-main') || document.querySelector('main') || document.querySelector('.container') || document.body;
      const titleEls = [...document.querySelectorAll('h1,h2')].slice(0, 4);
      return {
        title: document.title, path: location.pathname, height: document.documentElement.scrollHeight, sw: document.documentElement.scrollWidth, iw: innerWidth,
        h: titleEls.map(x => { const c = getComputedStyle(x), r = x.getBoundingClientRect(); return { tag: x.tagName, cls: String(x.className).slice(0, 50), txt: x.innerText.replace(/\s+/g, ' ').slice(0, 55), y: Math.round(r.y), size: c.fontSize, color: c.color, font: c.fontFamily.split(',')[0] }; }),
        mainKids: [...main.children].filter(x => getComputedStyle(x).display !== 'none' && x.tagName !== 'STYLE' && x.tagName !== 'LINK').slice(0, 6).map(x => ({ tag: x.tagName, cls: String(x.className).slice(0, 52), y: Math.round(x.getBoundingClientRect().y), h: Math.round(x.getBoundingClientRect().height) })),
        text: document.body.innerText.replace(/\s+/g, ' ').slice(0, 220)
      };
    });
    console.log("\n###", name, route, JSON.stringify(info));
    await p.screenshot({ path: "C:/Users/CSH/Desktop/1/.audit/shots/page-" + name + ".png" });
  } catch (e) { console.log("FAIL", name, route, String(e).slice(0, 260)); }
}
