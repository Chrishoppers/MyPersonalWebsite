const task = await useTaskSpace("eidolon v1.0.2 qa");
const page = task.page("p1");
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await page.goto("http://127.0.0.1:5088/Admin/FeatureNotify");
await page.waitForFunction(() => !!document.querySelector("#fnTemplateGrid .fn-tpl"), undefined, { timeout: 15000 });
await page.waitForTimeout(600);

// default mbti template; custom copy
await page.click('.fn-tpl[data-key="mbti"]');
await page.waitForTimeout(300);
const customTitle = "V1.0.2 已上线 · 星图小升级";
const customMsg = "注意力校验更丰富，AI 出题更从容；\n首页与报告页也新增了向下滑动的提示。\n回到星图，重新看看此刻的你。";
await page.fill("#fnTitle", customTitle);
await page.fill("#fnMessage", customMsg);
await page.waitForTimeout(300);
console.log("CUSTOM_COPY", JSON.stringify(await page.evaluate(() => ({
  title: document.querySelector("#fnTitle")?.value,
  message: document.querySelector("#fnMessage")?.value,
  titleCount: document.querySelector("#fnTitleCount")?.textContent,
  msgCount: document.querySelector("#fnMessageCount")?.textContent,
  previewTitle: document.querySelector("#fnPreview .fn-title")?.textContent,
  previewMsg: document.querySelector("#fnPreview .fn-msg")?.innerText,
}))));

// selected mode
await page.evaluate(() => document.querySelector('.fn-mode input[value="selected"]').click());
await page.waitForTimeout(350);
console.log("SELECTED_EMPTY", JSON.stringify(await page.evaluate(() => ({
  mode: document.querySelector('input[name="fnMode"]:checked')?.value,
  summary: document.querySelector("#fnSendSummary")?.textContent.trim(),
  note: document.querySelector("#fnModeNote")?.textContent,
  recipHidden: document.querySelector("#fnRecipients")?.hidden,
  sendDisabled: document.querySelector("#fnSend")?.disabled,
  selCount: document.querySelector("#fnSelCount")?.textContent,
}))));

// select demo (value 2)
await page.evaluate(() => document.querySelector('#fnRecipientList input[value="2"]').click());
await page.waitForTimeout(350);
console.log("SELECTED_DEMO", JSON.stringify(await page.evaluate(() => ({
  checked: [...document.querySelectorAll('#fnRecipientList input:checked')].map(i => i.value),
  summary: document.querySelector("#fnSendSummary")?.textContent.trim(),
  sendDisabled: document.querySelector("#fnSend")?.disabled,
  selCount: document.querySelector("#fnSelCount")?.textContent,
  recipsHidden: document.querySelector("#fnRecipients")?.hidden,
  overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
}))));
await page.evaluate(() => window.scrollTo(0, 420));
await page.waitForTimeout(500);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/notify-admin-selected.png" });

// send
await page.evaluate(() => { window.confirm = () => true; });
await page.click("#fnSend");
await page.waitForTimeout(700);
console.log("SEND_SELECTED", JSON.stringify(await page.evaluate(() => ({
  resultCls: document.querySelector("#fnResult")?.className,
  resultText: document.querySelector("#fnResult")?.innerText?.trim(),
  btnText: document.querySelector("#fnSend")?.textContent?.trim(),
}))));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/notify-admin-sent-selected.png" });
await page.waitForTimeout(2600);
await page.waitForFunction(() => !!document.querySelector("#fnTemplateGrid .fn-tpl"), undefined, { timeout: 15000 });
await page.waitForTimeout(400);
console.log("AFTER_RELOAD", JSON.stringify(await page.evaluate(() => ({
  histCount: document.querySelectorAll(".fn-hist").length,
  hists: [...document.querySelectorAll(".fn-hist")].map(n => ({ cls: n.className, text: n.innerText.replace(/\s+/g, " ").trim().slice(0, 140) })),
  badge: document.querySelector(".notif-badge")?.textContent?.trim() ?? null,
}))));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/notify-admin-history-2.png" });
