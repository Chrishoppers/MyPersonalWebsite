const task = await useTaskSpace("eidolon v1.0.2 qa");
const page = task.page("p1");
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await page.goto("http://127.0.0.1:5088/Admin/FeatureNotify");
await page.waitForFunction(() => !!document.querySelector("#fnTemplateGrid .fn-tpl"), undefined, { timeout: 15000 });
await page.waitForTimeout(500);
console.log("BEFORE", JSON.stringify(await page.evaluate(() => ({ badge: document.querySelector(".notif-badge")?.textContent?.trim() ?? null, hist: document.querySelector(".fn-hist")?.className }))));
await page.click(".nav-link-bell");
await page.waitForTimeout(500);
const beforeClick = await page.evaluate(() => {
  const n = document.querySelector("#notifList .notif-item");
  return n ? { cls: n.className, href: n.getAttribute("href"), hrefAttr: n.getAttribute("href") } : null;
});
console.log("ITEM_BEFORE_CLICK", JSON.stringify(beforeClick));
await page.click("#notifList .notif-item");
await page.waitForFunction(() => location.pathname.toLowerCase() === "/game", undefined, { timeout: 12000 });
await page.waitForTimeout(700);
console.log("NAVIGATED", JSON.stringify(await page.evaluate(() => ({ path: location.pathname, title: document.title, h1: document.querySelector("h1")?.textContent?.trim()?.slice(0, 60) }))));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/notify-bell-target-game.png" });
await page.goto("http://127.0.0.1:5088/Admin/FeatureNotify");
await page.waitForFunction(() => !!document.querySelector("#fnTemplateGrid .fn-tpl"), undefined, { timeout: 15000 });
await page.waitForTimeout(500);
console.log("AFTER_BACK", JSON.stringify(await page.evaluate(() => ({
  badge: document.querySelector(".notif-badge")?.textContent?.trim() ?? null,
  histCls: document.querySelector(".fn-hist")?.className,
  histText: document.querySelector(".fn-hist")?.innerText?.replace(/\s+/g, " ").trim().slice(0, 160),
}))));
