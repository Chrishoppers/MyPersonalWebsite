const task = await useTaskSpace("star-registration-manual");
const page = task.page("p1");
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await page.goto("http://127.0.0.1:5091/Admin/Dashboard");
await page.evaluate(() => window.scrollTo(0, 0));
console.log(await page.evaluate(() => ({ width: innerWidth, height: innerHeight, title: document.title })));
console.log(await page.screenshot({ path: "C:/Users/CSH/Desktop/1/.tmp-doc/shots/raw/dashboard-top.png" }));
console.log(await page.evaluate(() => [...document.querySelectorAll("a")].filter(a => a.href.includes("RegistrationPasses")).map(a => ({text:a.innerText, href:a.href, rect:a.getBoundingClientRect().toJSON()}))));
