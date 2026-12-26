const task = await useTaskSpace("star-registration-manual");
const page = task.page("p1");
console.log("before", await page.evaluate(() => ({innerWidth, outerWidth, screenWidth: screen.width, dpr: devicePixelRatio, meta: document.querySelector('meta[name=viewport]')?.content, url: location.href})));
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: false, screenWidth: 390, screenHeight: 844 });
await new Promise(r => setTimeout(r, 800));
console.log("after", await page.evaluate(() => ({innerWidth, outerWidth, screenWidth: screen.width, dpr: devicePixelRatio, scrollH: document.documentElement.scrollHeight, meta: document.querySelector('meta[name=viewport]')?.content})));
console.log(await page.screenshot({ path: "C:/Users/CSH/Desktop/1/.tmp-doc/shots/raw/invite-mobile-top.png" }));
