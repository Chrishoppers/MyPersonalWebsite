const task = await useTaskSpace("eidolon aura visual qa");
const page = task.page("p1");
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
// create a throwaway AI session as admin
const created = await page.fetch("/api/mbti/sessions", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ mode: "ai", targetMinutes: 5, consent: true }),
});
const pid = JSON.parse(created.body).publicId;
console.log("CREATED", pid);
await page.goto("http://127.0.0.1:5088/Mbti/Test/" + pid);
await page.waitForFunction(() => {
  const t = document.querySelector("#testQuestionText");
  return t && t.innerText.length > 5 && document.querySelectorAll(".test-option").length === 5;
}, undefined, { timeout: 20000 });
await page.waitForTimeout(1700);
console.log("TEST_FX", JSON.stringify(await page.evaluate(() => ({
  fx: !!window.__eidolonFXLoaded,
  aurora: document.querySelectorAll(".test-shell > .fx-aurora").length,
  canvas: document.querySelectorAll(".test-shell > .fx-constellation").length,
  cardSpot: document.querySelector(".test-card")?.classList.contains("fx-spot"),
  glare: document.querySelectorAll(".test-card > .fx-glare").length,
  optionAnim: [...document.querySelectorAll(".test-option")].map(e => getComputedStyle(e).animationName),
  cardAnim: getComputedStyle(document.querySelector(".test-card")).animationName,
  overflow: { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth },
  fonts: { cormorant: document.fonts.check("600 20px 'Cormorant Garamond'") },
})), null, 2));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx2-test-q1.png" });

// hover 4th option and click it
const opt = await page.evaluate(() => { const r = document.querySelectorAll(".test-option")[3].getBoundingClientRect(); return { x: r.left + r.width * 0.62, y: r.top + r.height * 0.5 }; });
await page.mouse.move(opt.x, opt.y);
await page.waitForTimeout(600);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx2-test-hover.png" });
await page.mouse.click(opt.x, opt.y);
await page.waitForFunction(() => document.querySelector("#testQIndex")?.innerText !== "QUESTION 01" && document.querySelectorAll(".test-option").length === 5 && !document.querySelector("#testCard")?.classList.contains("is-loading"), undefined, { timeout: 15000 });
await page.waitForTimeout(850);
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx2-test-q2.png" });
console.log("AFTER_ANSWER", await page.evaluate(() => ({ idx: document.querySelector("#testQIndex")?.innerText, progress: document.querySelector("#testProgressLabel")?.innerText })));

// answer remaining 7 quickly through keyboard (now at question 2)
let count = 1;
for (let i = 0; i < 7; i++) {
  const beforeIdx = await page.evaluate(() => document.querySelector("#testQIndex")?.innerText);
  const txt = await page.evaluate(() => document.querySelector("#testQuestionText")?.innerText || "");
  let v = [4, 5, 4, 3, 5, 4, 2, 4][i];
  if (txt.includes("从未见过任何一朵云") || txt.includes("倒立")) v = 1;
  else if (txt.includes("认真阅读每一道题") || txt.includes("已经读完了这道题")) v = 5;
  await page.waitForTimeout(1250);
  await page.keyboard.press(String(v));
  await page.waitForFunction((prev) => { const idx = document.querySelector("#testQIndex")?.innerText; return idx && idx !== prev && !document.querySelector("#testCard")?.classList.contains("is-loading") && document.querySelectorAll(".test-option").length === 5; }, beforeIdx, { timeout: 15000 });
  await page.waitForTimeout(500);
  count++;
}
console.log("BEFORE_EARLY", await page.evaluate(() => ({ idx: document.querySelector("#testQIndex")?.innerText, earlyHidden: document.querySelector("#testEarlyFinish")?.hidden, progress: document.querySelector("#testProgressLabel")?.innerText })));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx2-test-early.png" });
await page.evaluate(() => { window.confirm = () => true; });
await page.click("#testEarlyFinish");
await page.waitForTimeout(420);
console.log("GEN_FX", await page.evaluate(() => ({ visible: !document.querySelector("#testGenerating")?.hidden, title: document.querySelector(".gen-title")?.innerText, glow: document.querySelector("#testGenerating")?.className })));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx2-test-generating.png" });
await page.waitForFunction(() => location.pathname.startsWith("/Mbti/Report/"), undefined, { timeout: 30000 });
await page.waitForFunction(() => !!document.querySelector("#reportPage"), undefined, { timeout: 15000 });
await page.waitForTimeout(1900);
console.log("EARLY_REPORT_FX", await page.evaluate(() => ({ fx: !!window.__eidolonFXLoaded, rises: document.querySelectorAll("#reportPage .fx-rise").length, aurora: document.querySelectorAll("#reportPage > .fx-aurora").length, canvas: document.querySelectorAll(".report-hero > .fx-constellation").length, overflow: document.documentElement.scrollWidth === document.documentElement.clientWidth })));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx2-report-early.png" });

// cleanup throwaway report + restore founder title
const del = await page.fetch("/api/mbti/admin/session/" + pid, { method: "DELETE" });
console.log("CLEANUP_DELETE", del.status, del.body.slice(0, 110));
const rest = await page.fetch("/api/mbti/admin/user-title", {
  method: "POST", headers: { "content-type": "application/json" },
  body: JSON.stringify({ userId: 1, title: "星图引路人", subtitle: "EIDOLON · 创始人", mbtiType: "ENFJ", rarity: "SSR", note: "创始人" }),
});
console.log("CLEANUP_TITLE", rest.status, rest.body.slice(0, 110));
console.log("DONE_PID", pid);
