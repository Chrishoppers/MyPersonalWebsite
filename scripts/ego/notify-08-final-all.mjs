const task = await useTaskSpace("eidolon v1.0.2 qa");
const page = task.page("p1");
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

// invalid old route should redirect to new workshop
await page.goto("http://127.0.0.1:5088/Admin/SendNotification");
await page.waitForFunction(() => location.pathname.toLowerCase() === "/admin/featurenotify", undefined, { timeout: 15000 });
await page.waitForFunction(() => !!document.querySelector("#fnTemplateGrid .fn-tpl"), undefined, { timeout: 15000 });
await page.waitForTimeout(700);
console.log("AFTER_REDIRECT", JSON.stringify(await page.evaluate(() => ({ path: location.pathname, active: document.querySelector("#fnTemplateGrid .fn-tpl.is-active")?.getAttribute("data-key"), title: document.querySelector("#fnTitle")?.value, mode: document.querySelector('input[name="fnMode"]:checked')?.value, histCount: document.querySelectorAll(".fn-hist").length, badge: document.querySelector(".notif-badge")?.textContent?.trim() ?? null }))));

// send default MBTI template to all
await page.evaluate(() => { window.confirm = () => true; });
await page.click("#fnSend");
await page.waitForTimeout(700);
console.log("SEND_ALL", JSON.stringify(await page.evaluate(() => ({ resultCls: document.querySelector("#fnResult")?.className, resultText: document.querySelector("#fnResult")?.innerText?.trim() }))));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/notify-admin-sent-all.png" });
await page.waitForTimeout(2600);
await page.waitForFunction(() => !!document.querySelector("#fnTemplateGrid .fn-tpl"), undefined, { timeout: 15000 });
await page.waitForTimeout(500);
console.log("AFTER_ALL_RELOAD", JSON.stringify(await page.evaluate(() => ({
  histCount: document.querySelectorAll(".fn-hist").length,
  hists: [...document.querySelectorAll(".fn-hist")].map(n => ({ cls: n.className, text: n.innerText.replace(/\s+/g, " ").trim().slice(0, 160) })),
  badge: document.querySelector(".notif-badge")?.textContent?.trim() ?? null,
  text: document.querySelector(".fn-history")?.innerText.replace(/\s+/g, " ").trim().slice(0, 300),
}))));
await page.evaluate(() => window.scrollTo(0, 420));
await page.waitForTimeout(600);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/notify-admin-final.png" });

// now demo view
await page.goto("http://127.0.0.1:5088/Auth/Login?demo=demo&returnUrl=/Home/Notifications");
await page.waitForFunction(() => location.pathname.toLowerCase() === "/home/notifications", undefined, { timeout: 20000 });
await page.waitForFunction(() => !!document.querySelector(".notif-card.fn-card"), undefined, { timeout: 15000 });
await page.waitForTimeout(700);
console.log("DEMO_FINAL", JSON.stringify(await page.evaluate(() => ({
  badge: document.querySelector(".notif-badge")?.textContent?.trim() ?? null,
  cards: [...document.querySelectorAll(".notif-card.fn-card")].map(c => ({ cls: c.className, text: c.innerText.replace(/\s+/g, " ").trim().slice(0, 180) })),
  overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
}))));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/notify-demo-final.png" });
