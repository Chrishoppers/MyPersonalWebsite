const task = await useTaskSpace("eidolon visual qa");
const page = task.page("p1");
await page.waitForFunction(() => {
  const t = document.querySelector("#testQuestionText");
  return !!t && t.innerText.length > 5 && document.querySelectorAll(".test-option").length === 5;
}, undefined, { timeout: 15000 });
const q1 = await page.evaluate(() => document.querySelector("#testQuestionText").innerText);
await page.click('.test-option[data-value="4"]');
await page.waitForFunction((prev) => {
  const t = document.querySelector("#testQuestionText");
  return t && t.innerText !== prev && !document.querySelector("#testCard").classList.contains("is-loading") && document.querySelectorAll(".test-option").length === 5;
}, q1, { timeout: 15000 });
await page.waitForTimeout(450);
console.log("AFTER_Q1", JSON.stringify(await page.evaluate(() => ({
  progress: document.querySelector("#testProgressLabel").innerText,
  pct: document.querySelector("#testProgressPct").innerText,
  qIndex: document.querySelector("#testQIndex").innerText,
  fill: document.querySelector("#testProgressFill").style.width,
  selectedCount: document.querySelectorAll(".test-option.is-selected").length,
  locked: document.querySelector("#testOptions").classList.contains("is-locked"),
}))));
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/test-q2.png" }));

const q2 = await page.evaluate(() => document.querySelector("#testQuestionText").innerText);
await page.keyboard.press("5");
await page.waitForFunction((prev) => {
  const t = document.querySelector("#testQuestionText");
  return t && t.innerText !== prev && document.querySelectorAll(".test-option").length === 5 && !document.querySelector("#testCard").classList.contains("is-loading");
}, q2, { timeout: 15000 });
await page.waitForTimeout(400);

const q3 = await page.evaluate(() => document.querySelector("#testQuestionText").innerText);
await page.keyboard.press("3");
await page.waitForFunction((prev) => {
  const t = document.querySelector("#testQuestionText");
  return t && t.innerText !== prev && document.querySelectorAll(".test-option").length === 5 && !document.querySelector("#testCard").classList.contains("is-loading");
}, q3, { timeout: 15000 });
await page.waitForTimeout(400);
console.log("AFTER_Q3", JSON.stringify(await page.evaluate(() => ({
  progress: document.querySelector("#testProgressLabel").innerText,
  pct: document.querySelector("#testProgressPct").innerText,
  qIndex: document.querySelector("#testQIndex").innerText,
  options: [...document.querySelectorAll(".test-option")].map(o => o.innerText.replace(/\n/g, " | ")).slice(0, 2),
}))));

await page.click("#testExitBtn");
await page.waitForSelector("#testExitModal.is-open");
await page.waitForTimeout(500);
console.log("EXIT_MODAL", await page.evaluate(() => document.querySelector("#testExitModal").innerText.replace(/\s+/g, " ").slice(0, 300)));
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/test-exit-modal.png" }));
await page.click("#testExitModal [data-test-close]");
await page.waitForFunction(() => !document.querySelector("#testExitModal").classList.contains("is-open"), undefined, { timeout: 3000 });
console.log("RESUMED_AFTER_CLOSE", JSON.stringify(await page.evaluate(() => ({ qIndex: document.querySelector("#testQIndex").innerText, progress: document.querySelector("#testProgressLabel").innerText }))));
