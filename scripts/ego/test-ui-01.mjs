const task = await useTaskSpace("eidolon visual qa");
const page = task.page("p1");
await page.goto("http://127.0.0.1:5088/Mbti");
await page.waitForFunction(() => !!document.querySelector("#landingStatus .e-status-card"), undefined, { timeout: 15000 });
await page.waitForTimeout(500);

// open standard modal (or resume if active unexpectedly)
await page.click('[data-mode-card="standard"] [data-start-mode]');
const modalOpen = await page.waitForSelector("#startModal.is-open", { timeout: 5000 }).then(() => true).catch(() => false);
if (modalOpen) {
  await page.click("label.e-consent");
  await page.waitForFunction(() => !document.querySelector("#startConfirm").disabled, undefined, { timeout: 3000 });
  console.log("MODAL_READY", await page.evaluate(() => ({ consent: document.querySelector("#startConsent").checked, summary: document.querySelector("#startSummary").innerText.replace(/\s+/g, " ") })));
  await page.click("#startConfirm");
}
await page.waitForFunction(() => location.pathname.startsWith("/Mbti/Test/"), undefined, { timeout: 20000 });
await page.waitForFunction(() => {
  const t = document.querySelector("#testQuestionText");
  return !!t && t.innerText.length > 5 && document.querySelectorAll(".test-option").length === 5;
}, undefined, { timeout: 15000 });
await page.waitForTimeout(700);

const first = await page.evaluate(() => ({
  url: location.href,
  title: document.title,
  qIndex: document.querySelector("#testQIndex").innerText,
  qText: document.querySelector("#testQuestionText").innerText,
  qKind: document.querySelector("#testQKind").innerText,
  options: [...document.querySelectorAll(".test-option")].map(o => o.innerText.replace(/\n/g, " | ")),
  progressLabel: document.querySelector("#testProgressLabel").innerText,
  progressPct: document.querySelector("#testProgressPct").innerText,
  timer: document.querySelector("#testTimer").innerText.replace(/\n/g, " "),
  earlyHidden: document.querySelector("#testEarlyFinish").hidden,
  currentQuestionKeys: Object.keys(localStorage).concat(Object.keys(sessionStorage)),
  overflow: { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth },
  bodyTextHasScore: /可信度|清晰度|内向|外向|倾向.*%/.test(document.querySelector("#testCard").innerText),
}));
console.log("TEST_PAGE", JSON.stringify(first, null, 2));
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/test-q1.png" }));

// answer first via clicking option 4
const q1 = await page.evaluate(() => document.querySelector("#testQuestionText").innerText);
await page.click('.test-option[data-value="4"]');
await page.waitForFunction((prev) => {
  const t = document.querySelector("#testQuestionText");
  const loading = document.querySelector("#testCard").classList.contains("is-loading");
  return t && t.innerText !== prev && !loading && document.querySelectorAll(".test-option").length === 5;
}, q1, { timeout: 15000 });
await page.waitForTimeout(500);
console.log("AFTER_Q1", await page.evaluate(() => ({
  progress: document.querySelector("#testProgressLabel").innerText,
  pct: document.querySelector("#testProgressPct").innerText,
  qIndex: document.querySelector("#testQIndex").innerText,
  fill: document.querySelector("#testProgressFill").style.width,
  aiText: document.querySelector("#testAiStatusText")?.innerText?.slice(0, 80),
})));
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/test-q2.png" }));

// answer second via keyboard 5
const q2 = await page.evaluate(() => document.querySelector("#testQuestionText").innerText);
await page.keyboard.press("5");
await page.waitForFunction((prev) => {
  const t = document.querySelector("#testQuestionText");
  return t && t.innerText !== prev && document.querySelectorAll(".test-option").length === 5 && !document.querySelector("#testCard").classList.contains("is-loading");
}, q2, { timeout: 15000 });
await page.waitForTimeout(500);

// answer third via keyboard 3
const q3 = await page.evaluate(() => document.querySelector("#testQuestionText").innerText);
await page.keyboard.press("3");
await page.waitForFunction((prev) => {
  const t = document.querySelector("#testQuestionText");
  return t && t.innerText !== prev && document.querySelectorAll(".test-option").length === 5 && !document.querySelector("#testCard").classList.contains("is-loading");
}, q3, { timeout: 15000 });
await page.waitForTimeout(400);

// open exit modal
await page.click("#testExitBtn");
await page.waitForSelector("#testExitModal.is-open");
await page.waitForTimeout(450);
console.log("EXIT_MODAL", await page.evaluate(() => document.querySelector("#testExitModal").innerText.replace(/\s+/g, " ").slice(0, 300)));
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/test-exit-modal.png" }));
await page.click("#testExitModal [data-test-close]");
await page.waitForFunction(() => !document.querySelector("#testExitModal").classList.contains("is-open"), undefined, { timeout: 3000 });
console.log("RESUMED_AFTER_CLOSE", await page.evaluate(() => ({ qIndex: document.querySelector("#testQIndex").innerText, progress: document.querySelector("#testProgressLabel").innerText })));
