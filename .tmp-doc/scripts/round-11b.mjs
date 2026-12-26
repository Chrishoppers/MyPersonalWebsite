const task = await useTaskSpace("star-registration-manual");
const page = task.page("p1");
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await page.evaluate(() => window.scrollTo(0, 0));
console.log("url", await page.url(), await page.title());
console.log(await page.screenshot({ path: "C:/Users/CSH/Desktop/1/.tmp-doc/shots/raw/invite-success-top.png" }));
console.log(await page.snapshot());
