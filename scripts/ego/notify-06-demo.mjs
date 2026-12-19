const task = await useTaskSpace("eidolon v1.0.2 qa");
const page = task.page("p1");
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await page.goto("http://127.0.0.1:5088/Auth/Login?demo=demo&returnUrl=/Home/Notifications");
await page.waitForFunction(() => location.pathname.toLowerCase() === "/home/notifications", undefined, { timeout: 20000 });
await page.waitForFunction(() => !!document.querySelector(".notif-card.fn-card"), undefined, { timeout: 15000 });
await page.waitForTimeout(500);
console.log("DEMO_NOTIF_PAGE", JSON.stringify(await page.evaluate(() => ({
  url: location.pathname,
  nav: [...document.querySelectorAll("nav.navbar .nav-link")].map(a => a.textContent.trim().replace(/\s+/g, " ")).filter(Boolean),
  badge: document.querySelector(".notif-badge")?.textContent?.trim() ?? null,
  cards: [...document.querySelectorAll(".notif-card")].map(c => ({ tag: c.tagName, cls: c.className, href: c.getAttribute("href"), text: c.innerText.replace(/\s+/g, " ").trim().slice(0, 180) })),
  pageTitle: document.querySelector(".page-title, h1")?.textContent?.trim(),
  overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  bodyH: document.body.scrollHeight,
}))));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/notify-demo-page.png", fullPage: false });
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/notify-demo-page-full.png", fullPage: true });

// bell dropdown
await page.click(".nav-link-bell");
await page.waitForTimeout(500);
console.log("DEMO_BELL", JSON.stringify(await page.evaluate(() => ({
  display: getComputedStyle(document.querySelector("#notifDropdown")).display,
  items: [...document.querySelectorAll("#notifList .notif-item")].map(n => ({ tag: n.tagName, cls: n.className, href: n.getAttribute("href"), text: n.textContent.replace(/\s+/g, " ").trim().slice(0, 160) })),
}))));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/notify-demo-bell.png" });
await page.click(".nav-link-bell");
await page.waitForTimeout(250);

// click the feature card -> should mark read then go to /Mbti
await page.click(".notif-card.fn-card");
await page.waitForFunction(() => location.pathname.toLowerCase() === "/mbti", undefined, { timeout: 12000 });
await page.waitForTimeout(900);
console.log("DEMO_AFTER_CLICK", JSON.stringify(await page.evaluate(() => ({
  path: location.pathname,
  badge: document.querySelector(".notif-badge")?.textContent?.trim() ?? null,
  title: document.title,
}))));
await page.goto("http://127.0.0.1:5088/Home/Notifications");
await page.waitForFunction(() => !!document.querySelector(".notif-card.fn-card"), undefined, { timeout: 15000 });
await page.waitForTimeout(600);
console.log("DEMO_AFTER_READ", JSON.stringify(await page.evaluate(() => ({
  badge: document.querySelector(".notif-badge")?.textContent?.trim() ?? null,
  cards: [...document.querySelectorAll(".notif-card")].map(c => ({ cls: c.className, text: c.innerText.replace(/\s+/g, " ").trim().slice(0, 160) })),
}))));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/notify-demo-page-read.png" });
