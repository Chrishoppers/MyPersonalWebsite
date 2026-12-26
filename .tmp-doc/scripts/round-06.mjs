const task = await useTaskSpace("star-registration-manual");
const page = task.page("p1");
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await page.goto("http://127.0.0.1:5091/Admin/RegistrationPasses");
await page.evaluate(() => window.scrollTo(0, 300));
console.log(await page.screenshot({ path: "C:/Users/CSH/Desktop/1/.tmp-doc/shots/raw/pass-list-unused.png" }));
console.log(await page.evaluate(() => ({scrollY, h: document.documentElement.scrollHeight, cards: [...document.querySelectorAll("[class*='pass']")].slice(0,20).map(e=>({tag:e.tagName, cls:e.className, r:e.getBoundingClientRect().toJSON()}))})));
