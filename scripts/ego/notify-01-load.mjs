let task;
try { task = await useTaskSpace("eidolon v1.0.2 qa"); } catch (e) { task = await createTaskSpace("eidolon v1.0.2 qa"); }
const page = task.page("p1");
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

// ---------- 1. guest nav ----------
await page.cdp("Network.clearBrowserCookies");
await page.goto("http://127.0.0.1:5088/Mbti");
await page.waitForTimeout(1200);
console.log("GUEST_NAV", JSON.stringify(await page.evaluate(() => ({
  links: [...document.querySelectorAll("nav.navbar .nav-link")].map(a => ({ text: a.textContent.trim().replace(/\s+/g, " "), href: a.getAttribute("href") })),
  mbtiNav: document.querySelectorAll('nav.navbar .nav-link[href="/Mbti"]').length,
  hasMbtiHero: !!document.querySelector(".eidolon-hero"),
})), null, 2));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/notify-guest-landing.png" });

await page.goto("http://127.0.0.1:5088/");
await page.waitForTimeout(800);
console.log("GUEST_HOME_NAV", JSON.stringify(await page.evaluate(() => ({
  links: [...document.querySelectorAll("nav.navbar .nav-link")].map(a => a.textContent.trim().replace(/\s+/g, " ")),
  mbtiNav: document.querySelectorAll('nav.navbar .nav-link[href="/Mbti"]').length,
  hasHomeShowcase: !!document.querySelector(".eidolon-home"),
}))));

// ---------- 2. admin login + FeatureNotify page ----------
await page.goto("http://127.0.0.1:5088/Auth/Login?demo=admin&returnUrl=/Admin/FeatureNotify");
await page.waitForFunction(() => location.pathname.toLowerCase() === "/admin/featurenotify", undefined, { timeout: 20000 });
await page.waitForFunction(() => !!document.querySelector("#fnTemplateGrid .fn-tpl"), undefined, { timeout: 20000 });
await page.waitForTimeout(700);
console.log("ADMIN_PAGE", JSON.stringify(await page.evaluate(() => ({
  url: location.pathname,
  h1: document.querySelector(".fn-admin h1")?.textContent.trim(),
  templates: document.querySelectorAll("#fnTemplateGrid .fn-tpl").length,
  activeKey: document.querySelector("#fnTemplateGrid .fn-tpl.is-active")?.getAttribute("data-key"),
  preview: document.querySelector("#fnPreview .notif-card")?.className,
  previewTitle: document.querySelector("#fnPreview .fn-title")?.textContent,
  recipients: document.querySelectorAll("#fnRecipientList input[type=checkbox]").length,
  historyRows: document.querySelectorAll(".fn-hist").length,
  allCount: document.querySelector("#fnAllCount")?.textContent,
  summary: document.querySelector("#fnSendSummary")?.textContent.trim(),
  overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  scripts: document.scripts.length,
  bodyH: document.body.scrollHeight,
})), null, 2));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/notify-admin-top.png", fullPage: false });
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/notify-admin-full.png", fullPage: true });
