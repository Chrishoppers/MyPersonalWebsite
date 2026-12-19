const task = await useTaskSpace("eidolon v1.0.2 qa");
const page = task.page("p1");
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });
await page.goto("http://127.0.0.1:5088/Admin/FeatureNotify");
await page.waitForFunction(() => !!document.querySelector("#fnTemplateGrid .fn-tpl"), undefined, { timeout: 15000 });
await page.waitForTimeout(700);
console.log("TITLE_BALANCE", JSON.stringify(await page.evaluate(() => {
  const t = document.querySelector("#fnPreview .fn-title");
  const cs = getComputedStyle(t);
  return { text: t.textContent, height: t.getBoundingClientRect().height, lineHeight: cs.lineHeight, fontSize: cs.fontSize, textWrap: cs.textWrap, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
})));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/notify-mobile-admin-preview.png" });

// dashboard quick action card
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await page.goto("http://127.0.0.1:5088/Admin/Dashboard");
await page.waitForTimeout(1200);
console.log("DASHBOARD", JSON.stringify(await page.evaluate(() => ({
  path: location.pathname,
  links: [...document.querySelectorAll('a[href="/Admin/FeatureNotify"]')].map(a => ({ text: a.innerText.replace(/\s+/g, " ").trim().slice(0, 80), cls: a.className.slice(0, 100) })),
  title: document.title,
}))));
const dashCard = await page.evaluate(() => { const a = document.querySelector('a[href="/Admin/FeatureNotify"]'); if (!a) return null; a.scrollIntoView({ block: "center" }); return true; });
await page.waitForTimeout(600);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/notify-dashboard-card.png" });

// leave browser in a friendly final state: demo notification center
await page.goto("http://127.0.0.1:5088/Auth/Login?demo=demo&returnUrl=/Home/Notifications");
await page.waitForFunction(() => location.pathname.toLowerCase() === "/home/notifications", undefined, { timeout: 20000 });
await page.waitForTimeout(700);
console.log("FINAL_BROWSER", JSON.stringify(await page.evaluate(() => ({ path: location.pathname, badge: document.querySelector(".notif-badge")?.textContent?.trim() ?? null, cards: document.querySelectorAll(".notif-card.fn-card").length }))));
