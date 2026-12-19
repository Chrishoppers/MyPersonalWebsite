const task = await useTaskSpace("eidolon v1.0.2 qa");
const page = task.page("p1");
console.log(JSON.stringify(await page.evaluate(() => ({
  url: location.pathname,
  tpls: [...document.querySelectorAll("#fnTemplateGrid .fn-tpl")].map(b => ({ key: b.getAttribute("data-key"), cls: b.className, text: b.textContent.replace(/\s+/g, " ").trim().slice(0, 80) })),
  modes: [...document.querySelectorAll('input[name="fnMode"]')].map(i => ({ id: i.id, value: i.value, checked: i.checked, cls: i.className, parentCls: i.parentElement.className })),
  modeNote: document.querySelector("#fnModeNote")?.textContent,
  recips: [...document.querySelectorAll("#fnRecipientList input[type=checkbox]")].map(i => ({ id: i.id, value: i.value, data: {...i.dataset}, parentCls: i.parentElement.className, text: i.parentElement.textContent.replace(/\s+/g, " ").trim().slice(0, 60) })),
  buttons: [...document.querySelectorAll(".fn-admin button, .fn-admin a.fn-btn")].map(b => ({ id: b.id, cls: b.className, text: b.textContent.replace(/\s+/g, " ").trim().slice(0, 40) })),
  title: document.querySelector("#fnTitle")?.value, message: document.querySelector("#fnMessage")?.value,
  summary: document.querySelector("#fnSendSummary")?.textContent.trim(),
  hist: document.querySelector("#fnHist")?.innerText?.trim().slice(0, 100),
  notifBadge: document.querySelector(".notif-badge")?.textContent ?? null,
})), null, 2));
