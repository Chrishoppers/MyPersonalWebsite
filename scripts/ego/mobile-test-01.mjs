const task = await useTaskSpace("eidolon visual qa");
const page = task.page("p1");
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await page.goto("http://127.0.0.1:5088/Auth/Login?demo=admin&returnUrl=/Mbti");
await page.waitForFunction(() => !!document.querySelector("#landingStatus .e-status-card"), undefined, { timeout: 15000 });
await page.waitForTimeout(700);
console.log("ADMIN_LANDING", await page.evaluate(() => (document.querySelector("#landingStatus")?.innerText || "").replace(/\s+/g, " ").slice(0, 260)));

await page.click('[data-mode-card="ai"] [data-start-mode]');
await page.waitForSelector("#startModal.is-open");
await page.waitForTimeout(500);
await page.click('.e-duration-opt[data-minutes="5"]');
await page.waitForTimeout(250);
console.log("AI_MODAL", await page.evaluate(() => ({
  title: document.querySelector("#startModalTitle")?.innerText,
  summary: document.querySelector("#startSummary")?.innerText.replace(/\s+/g, " "),
  durationHidden: document.querySelector("#startDurationWrap")?.hidden,
  activeDuration: document.querySelector(".e-duration-opt.is-active")?.getAttribute("data-minutes"),
  overflow: { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth },
})));
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/mobile-ai-modal.png" }));
await page.click("label.e-consent");
await page.waitForFunction(() => !document.querySelector("#startConfirm").disabled, undefined, { timeout: 3000 });
await page.click("#startConfirm");
await page.waitForFunction(() => location.pathname.startsWith("/Mbti/Test/"), undefined, { timeout: 20000 });
await page.waitForFunction(() => {
  const t = document.querySelector("#testQuestionText");
  return !!t && t.innerText.length > 5 && document.querySelectorAll(".test-option").length === 5;
}, undefined, { timeout: 15000 });
await page.waitForTimeout(700);
console.log("MOBILE_TEST", JSON.stringify(await page.evaluate(() => ({
  url: location.href,
  innerWidth: window.innerWidth,
  scrollWidth: document.documentElement.scrollWidth,
  overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
  qIndex: document.querySelector("#testQIndex")?.innerText,
  qText: document.querySelector("#testQuestionText")?.innerText,
  timer: document.querySelector("#testTimer")?.innerText.replace(/\s+/g, " "),
  progress: document.querySelector("#testProgressLabel")?.innerText,
  optionRects: [...document.querySelectorAll(".test-option")].map(o => ({ w: Math.round(o.getBoundingClientRect().width), h: Math.round(o.getBoundingClientRect().height) })),
  earlyHidden: document.querySelector("#testEarlyFinish")?.hidden,
})), null, 2));
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/mobile-test-q1.png" }));

for (let i = 1; i <= 8; i++) {
  const before = await page.evaluate(() => ({ idx: document.querySelector("#testQIndex")?.innerText, text: document.querySelector("#testQuestionText")?.innerText }));
  const text = before.text || "";
  let v = [4, 5, 4, 3, 5, 4, 2, 4][i - 1];
  if (text.includes("从未见过任何一朵云") || text.includes("倒立")) v = 1;
  else if (text.includes("认真阅读每一道题") || text.includes("已经读完了这道题")) v = 5;
  await page.waitForTimeout(1300);
  await page.keyboard.press(String(v));
  await page.waitForFunction((prevIdx) => {
    const idx = document.querySelector("#testQIndex")?.innerText;
    const loading = document.querySelector("#testCard")?.classList.contains("is-loading");
    return idx && idx !== prevIdx && !loading && document.querySelectorAll(".test-option").length === 5;
  }, before.idx, { timeout: 15000 });
  await page.waitForTimeout(450);
  if (i === 3 || i === 6 || i === 8) {
    console.log("AFTER_" + i, await page.evaluate(() => ({ idx: document.querySelector("#testQIndex")?.innerText, progress: document.querySelector("#testProgressLabel")?.innerText, pct: document.querySelector("#testProgressPct")?.innerText, earlyHidden: document.querySelector("#testEarlyFinish")?.hidden })));
  }
}
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/mobile-test-early.png" }));
await page.evaluate(() => { window.confirm = () => true; });
await page.click("#testEarlyFinish");
await page.waitForTimeout(350);
console.log("GENERATING", await page.evaluate(() => ({
  visible: !document.querySelector("#testGenerating")?.hidden,
  title: document.querySelector("#genTitle")?.innerText,
  sub: document.querySelector("#genSub")?.innerText,
  bounds: (() => { const r = document.querySelector("#testGenerating")?.getBoundingClientRect(); return r ? { w: Math.round(r.width), h: Math.round(r.height) } : null; })(),
  overflow: { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth },
})));
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/mobile-test-generating.png" }));
await page.waitForFunction(() => location.pathname.startsWith("/Mbti/Report/"), undefined, { timeout: 25000 });
await page.waitForFunction(() => !!document.querySelector("#reportPage"), undefined, { timeout: 15000 });
await page.waitForTimeout(1000);
console.log("EARLY_REPORT", JSON.stringify(await page.evaluate(() => ({
  url: location.href,
  title: document.querySelector(".report-title")?.innerText,
  code: document.querySelector(".report-code")?.innerText,
  h2s: [...document.querySelectorAll(".report-section h2")].map(h => h.innerText),
  overflow: { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth },
})), null, 2));
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/mobile-report-early.png" }));
