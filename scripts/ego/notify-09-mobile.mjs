const task = await useTaskSpace("eidolon v1.0.2 qa");
const page = task.page("p1");
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
if (!(await page.evaluate(() => location.pathname.toLowerCase())) === "/home/notifications") {
  await page.goto("http://127.0.0.1:5088/Home/Notifications");
}
await page.waitForTimeout(700);

// mobile menu + bell
await page.click(".navbar-toggler");
await page.waitForTimeout(500);
console.log("MOBILE_MENU", JSON.stringify(await page.evaluate(() => {
  const c = document.querySelector(".navbar-collapse");
  const b = document.querySelector(".nav-link-bell");
  return { collapseCls: c.className, collapseDisplay: getComputedStyle(c).display, bellRect: b.getBoundingClientRect().toJSON(), menuH: c.getBoundingClientRect().height, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
})));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/notify-mobile-menu.png" });
await page.click(".nav-link-bell");
await page.waitForTimeout(550);
console.log("MOBILE_BELL", JSON.stringify(await page.evaluate(() => {
  const d = document.querySelector("#notifDropdown");
  const r = d.getBoundingClientRect();
  const item = d.querySelector(".notif-item");
  return { display: getComputedStyle(d).display, rect: r.toJSON(), cls: d.className, itemCls: item?.className, itemText: item?.innerText.replace(/\s+/g, " ").trim().slice(0, 120), overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth };
})));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/notify-mobile-bell.png" });

// admin mobile workshop
await page.goto("http://127.0.0.1:5088/Auth/Login?demo=admin&returnUrl=/Admin/FeatureNotify");
await page.waitForFunction(() => location.pathname.toLowerCase() === "/admin/featurenotify", undefined, { timeout: 20000 });
await page.waitForFunction(() => !!document.querySelector("#fnTemplateGrid .fn-tpl"), undefined, { timeout: 20000 });
await page.waitForTimeout(700);
console.log("MOBILE_ADMIN", JSON.stringify(await page.evaluate(() => {
  const tpls = [...document.querySelectorAll("#fnTemplateGrid .fn-tpl")];
  const rows = [...new Set(tpls.map(t => Math.round(t.getBoundingClientRect().top)))];
  const send = document.querySelector("#fnSend")?.getBoundingClientRect();
  return { vw: innerWidth, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, tplCount: tpls.length, gridRows: rows.length, tplW: Math.round(tpls[0]?.getBoundingClientRect().width || 0), pageH: document.body.scrollHeight, sendRect: send?.toJSON(), previewW: Math.round(document.querySelector("#fnPreview")?.getBoundingClientRect().width || 0), recips: document.querySelectorAll("#fnRecipientList input").length };
})));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/notify-mobile-admin-top.png", fullPage: false });
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/notify-mobile-admin-full.png", fullPage: true });
await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
await page.waitForTimeout(900);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/notify-mobile-admin-bottom.png", fullPage: false });
