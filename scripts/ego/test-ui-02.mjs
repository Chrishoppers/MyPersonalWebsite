const task = await useTaskSpace("eidolon visual qa");
const page = task.page("p1");
await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });
await page.goto("http://127.0.0.1:5088/Auth/Login?demo=demo&returnUrl=/Mbti");
await page.waitForFunction(() => !!document.querySelector("#landingStatus .e-status-guest, #landingStatus .e-status-card"), undefined, { timeout: 15000 });
await page.waitForTimeout(600);
const info = await page.evaluate(() => ({
  status: (document.querySelector("#landingStatus")?.innerText || "").replace(/\s+/g, " ").slice(0, 420),
  activeHref: document.querySelector("#landingStatus a[href*='/Mbti/Test/']")?.getAttribute("href"),
  cards: [...document.querySelectorAll("[data-mode-card]")].map(c => ({ mode: c.dataset.modeCard, state: c.querySelector("[data-mode-state]")?.innerText?.trim().slice(0, 100), btnDisabled: c.querySelector("[data-start-mode]")?.disabled })),
}));
console.log("LANDING", JSON.stringify(info, null, 2));
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/landing-active.png" }));

const href = info.activeHref || "/Mbti/Test/f0b47e5bec8d41fcb206846d97563725";
await page.goto("http://127.0.0.1:5088" + href);
await page.waitForFunction(() => {
  const t = document.querySelector("#testQuestionText");
  return !!t && t.innerText.length > 5 && document.querySelectorAll(".test-option").length === 5;
}, undefined, { timeout: 20000 });
await page.waitForTimeout(800);
console.log("TEST", JSON.stringify(await page.evaluate(() => ({
  url: location.href,
  title: document.title,
  qIndex: document.querySelector("#testQIndex").innerText,
  qKind: document.querySelector("#testQKind").innerText,
  qText: document.querySelector("#testQuestionText").innerText,
  options: [...document.querySelectorAll(".test-option")].map(o => o.innerText.replace(/\n/g, " | ")),
  progressLabel: document.querySelector("#testProgressLabel").innerText,
  progressPct: document.querySelector("#testProgressPct").innerText,
  timer: document.querySelector("#testTimer").innerText.replace(/\n/g, " "),
  earlyHidden: document.querySelector("#testEarlyFinish").hidden,
  overflow: { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth },
  cardText: document.querySelector("#testCard").innerText.replace(/\s+/g, " ").slice(0, 350),
})), null, 2));
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/test-q1.png" }));
