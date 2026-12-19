const task = await useTaskSpace("eidolon v1.0.2 qa");
const page = task.page("p1");
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await page.goto("http://127.0.0.1:5088/Admin/FeatureNotify");
await page.waitForFunction(() => !!document.querySelector("#fnTemplateGrid .fn-tpl"), undefined, { timeout: 15000 });
await page.waitForTimeout(700);

// 1) switch template to game
await page.click('.fn-tpl[data-key="game"]');
await page.waitForTimeout(350);
console.log("TPL_SWITCH", JSON.stringify(await page.evaluate(() => ({
  active: document.querySelector("#fnTemplateGrid .fn-tpl.is-active")?.getAttribute("data-key"),
  previewCls: document.querySelector("#fnPreview .notif-card")?.className,
  titleVal: document.querySelector("#fnTitle")?.value,
  msgVal: document.querySelector("#fnMessage")?.value.slice(0, 50),
  titleCount: document.querySelector("#fnTitleCount")?.textContent,
  msgCount: document.querySelector("#fnMessageCount")?.textContent,
}))));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/notify-admin-tpl-game.png" });

// 2) self mode
await page.evaluate(() => document.querySelector('.fn-mode input[value="self"]').click());
await page.waitForTimeout(300);
console.log("MODE_SELF", JSON.stringify(await page.evaluate(() => ({
  mode: document.querySelector('input[name="fnMode"]:checked')?.value,
  summary: document.querySelector("#fnSendSummary")?.textContent.trim(),
  note: document.querySelector("#fnModeNote")?.textContent,
  recipHidden: document.querySelector("#fnRecipients")?.hidden ?? document.querySelector("#fnRecipients")?.className,
  sendDisabled: document.querySelector("#fnSend")?.disabled,
}))));

// 3) send self
await page.click("#fnSend");
await page.waitForTimeout(650);
console.log("SEND_SELF", JSON.stringify(await page.evaluate(() => ({
  resultCls: document.querySelector("#fnResult")?.className,
  resultText: document.querySelector("#fnResult")?.innerText?.trim(),
  btnText: document.querySelector("#fnSend")?.textContent?.trim(),
  btnDisabled: document.querySelector("#fnSend")?.disabled,
}))));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/notify-admin-sent-self.png" });

// 4) wait reload and inspect history + bell
await page.waitForTimeout(2600);
await page.waitForFunction(() => !!document.querySelector("#fnTemplateGrid .fn-tpl"), undefined, { timeout: 15000 });
await page.waitForTimeout(350);
console.log("AFTER_RELOAD", JSON.stringify(await page.evaluate(() => ({
  url: location.pathname,
  histCount: document.querySelectorAll(".fn-hist").length,
  histText: document.querySelector(".fn-history")?.innerText?.replace(/\s+/g, " ").trim().slice(0, 300),
  badge: document.querySelector(".notif-badge")?.textContent?.trim() ?? null,
  badgeParent: document.querySelector(".notif-badge")?.parentElement?.className,
  bellHTML: document.querySelector(".nav-link-bell")?.innerHTML?.slice(0, 400),
}))));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/notify-admin-history.png" });

// 5) open bell dropdown
await page.click(".nav-link-bell");
await page.waitForTimeout(500);
console.log("BELL_OPEN", JSON.stringify(await page.evaluate(() => ({
  display: getComputedStyle(document.querySelector("#notifDropdown")).display,
  items: [...document.querySelectorAll("#notifList .notif-item")].map(n => ({
    tag: n.tagName, cls: n.className, href: n.getAttribute("href"), dataAction: n.dataset.action,
    text: n.textContent.replace(/\s+/g, " ").trim().slice(0, 150),
  })),
}))));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/notify-admin-bell.png" });
