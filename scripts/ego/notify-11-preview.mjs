const task = await useTaskSpace("eidolon v1.0.2 qa");
const page = task.page("p1");
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });
await page.goto("http://127.0.0.1:5088/Auth/Login?demo=admin&returnUrl=/Admin/FeatureNotify");
await page.waitForFunction(() => location.pathname.toLowerCase() === "/admin/featurenotify", undefined, { timeout: 20000 });
await page.waitForFunction(() => !!document.querySelector("#fnPreview .fn-title"), undefined, { timeout: 15000 });
await page.waitForTimeout(700);
await page.evaluate(() => document.querySelector("#fnPreview").scrollIntoView({ block: "center" }));
await page.waitForTimeout(700);
console.log(await page.evaluate(() => {
  const t = document.querySelector("#fnPreview .fn-title");
  const range = document.createRange(); range.selectNodeContents(t);
  return JSON.stringify({ text: t.textContent, lineRects: [...range.getClientRects()].map(r => ({ x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) })), textWrap: getComputedStyle(t).textWrap });
}));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/notify-mobile-admin-preview.png" });
await page.goto("http://127.0.0.1:5088/Auth/Login?demo=demo&returnUrl=/Home/Notifications");
await page.waitForFunction(() => location.pathname.toLowerCase() === "/home/notifications", undefined, { timeout: 20000 });
await page.waitForTimeout(600);
