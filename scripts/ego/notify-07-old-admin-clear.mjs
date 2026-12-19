const task = await useTaskSpace("eidolon v1.0.2 qa");
const page = task.page("p1");
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await page.goto("http://127.0.0.1:5088/Auth/Login?demo=admin&returnUrl=/Admin/Notifications");
await page.waitForFunction(() => location.pathname.toLowerCase() === "/admin/notifications", undefined, { timeout: 20000 });
await page.waitForTimeout(900);
console.log("OLD_ADMIN", JSON.stringify(await page.evaluate(() => ({
  path: location.pathname,
  title: document.querySelector("h1, .page-title")?.textContent?.trim(),
  links: [...document.querySelectorAll("a")].filter(a => /FeatureNotify|SendNotification/.test(a.getAttribute("href") || "")).map(a => ({ href: a.getAttribute("href"), text: a.textContent.replace(/\s+/g, " ").trim().slice(0, 50) })),
  buttons: [...document.querySelectorAll("button, a.btn, .btn")].map(b => ({ tag: b.tagName, id: b.id, cls: b.className, text: b.textContent.replace(/\s+/g, " ").trim().slice(0, 40), onclick: b.getAttribute("onclick") })).filter(b => b.text),
  cards: [...document.querySelectorAll(".notif-card, .notification-item, .notif-item")].map(n => ({ tag: n.tagName, cls: n.className.slice(0, 120), text: n.innerText.replace(/\s+/g, " ").trim().slice(0, 120) })),
  overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  bodyH: document.body.scrollHeight,
}))));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/notify-old-admin.png", fullPage: false });

// clear all through the newly wired endpoint (also what the legacy page buttons call)
const clearResp = await page.evaluate(async () => { const r = await fetch("/Admin/ClearAllNotifications", { method: "POST" }); return { status: r.status, text: await r.text() }; });
console.log("CLEAR_RESP", JSON.stringify(clearResp));
await page.reload();
await page.waitForTimeout(900);
console.log("AFTER_CLEAR", JSON.stringify(await page.evaluate(() => ({
  badge: document.querySelector(".notif-badge")?.textContent?.trim() ?? null,
  bodyHasEmpty: /暂无|没有/.test(document.body.innerText),
  cards: document.querySelectorAll(".notif-card, .notification-item, .notif-item").length,
  bodySnippet: document.body.innerText.replace(/\s+/g, " ").match(/.{0,50}(暂无|没有).{0,50}/)?.[0] ?? null,
}))));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/notify-old-admin-cleared.png" });
