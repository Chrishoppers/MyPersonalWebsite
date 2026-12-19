const task = await useTaskSpace("eidolon visual qa");
const page = task.page("p1");
await page.goto("http://127.0.0.1:5088/Auth/Login?demo=demo&returnUrl=/Mbti/Me");
await page.waitForFunction(() => {
  const c = document.querySelector("#meContent");
  return !!c && !c.hidden && !!document.querySelector("#meIdentity")?.innerText.trim();
}, undefined, { timeout: 15000 });
await page.waitForTimeout(900);
const info = await page.evaluate(() => ({
  url: location.href,
  title: document.title,
  identity: document.querySelector("#meIdentity")?.innerText.replace(/\s+/g, " ").slice(0, 360),
  titles: [...document.querySelectorAll(".e-me-title-item")].map(el => ({ name: el.querySelector(".e-me-title-item__name")?.innerText, equipped: el.classList.contains("is-equipped"), btn: el.querySelector("[data-equip]")?.innerText || "worn" })),
  visibility: document.querySelector("#meVisibility")?.value,
  historyCount: document.querySelectorAll(".e-history-row").length,
  quota: document.querySelector("#meQuota")?.innerText.replace(/\s+/g, " ").slice(0, 220),
  latest: document.querySelector("#meLatest")?.innerText.replace(/\s+/g, " ").slice(0, 300),
  overflow: { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth },
  hiddenReveals: 0,
}));
console.log(JSON.stringify(info, null, 2));
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/me-top.png" }));
await page.evaluate(() => { const el = document.querySelector("#meTitles"); window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 70); });
await page.waitForTimeout(600);
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/me-titles.png" }));
await page.evaluate(() => { const el = document.querySelector("#mePrivacy"); window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 80); });
await page.waitForTimeout(600);
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/me-side.png" }));
