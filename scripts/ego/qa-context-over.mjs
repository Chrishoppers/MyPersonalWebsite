const task = await createTaskSpace("eidolon context overtime qa");
const page = task.page("p1");
const BASE = "http://127.0.0.1:5097";
const SHOTS = "C:/Users/CSH/Desktop/1/scripts/ego-shots/";
const PID = "6f33327e78034f44ba0379ca6720f6ed";
const sleep = (ms) => page.waitForTimeout(ms);

await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await page.goto(BASE + "/Auth/Login?demo=admin&returnUrl=/Mbti/Test/" + PID);
await page.waitForFunction(() => location.pathname.toLowerCase() === "/mbti/test/" + "6f33327e78034f44ba0379ca6720f6ed".toLowerCase(), undefined, { timeout: 30000 });
await page.waitForFunction(() => { const q = document.querySelector("#testQuestionText"); return q && q.textContent.trim().length > 4; }, undefined, { timeout: 30000 });
await sleep(1200);

const snap = () => page.evaluate(() => {
  const timer = document.querySelector("#testTimer");
  const q = document.querySelector("#testQuestionText");
  return {
    url: location.pathname,
    timerLabel: (document.querySelector("#testTimerLabel") || {}).textContent || "",
    timerClock: (document.querySelector("#testTimerClock") || {}).textContent || "",
    timerClass: timer ? timer.className : "",
    timerTitle: timer ? timer.getAttribute("title") : "",
    timerHTML: timer ? timer.outerHTML.slice(0, 800) : "",
    qText: q ? q.textContent.trim() : null,
    qIndex: (document.querySelector("#testQIndex") || {}).textContent || "",
    generatingHidden: document.querySelector("#testGenerating") ? document.querySelector("#testGenerating").hidden : null,
    dialogVisible: [...document.querySelectorAll(".e-modal, .test-exit-modal, [role=dialog]")].filter(d => getComputedStyle(d).display !== "none" && d.offsetParent !== null).length,
    progress: (document.querySelector("#testProgressLabel") || {}).textContent || "",
    bodyTextHasOld: document.body.innerText.includes("目标剩余"),
    scrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth
  };
});

const before = await snap();
console.log("OVER_BEFORE", JSON.stringify(before));
await sleep(5000);
const after = await snap();
console.log("OVER_AFTER_5S", JSON.stringify(after));
await page.screenshot({ path: SHOTS + "qa-ctx-06-test-reference-over.png" });

// Answering should still work after the reference time passed (not auto-submitted)
await page.evaluate(() => document.querySelector('.test-option[data-value="4"]').click());
await page.waitForFunction((prev) => { const q = document.querySelector("#testQuestionText"); return q && q.textContent.trim() !== prev; }, after.qText, { timeout: 30000 });
await sleep(1100);
const answered = await snap();
console.log("OVER_AFTER_ANSWER", JSON.stringify({ url: answered.url, qIndex: answered.qIndex, timerLabel: answered.timerLabel, timerClock: answered.timerClock, timerClass: answered.timerClass, progress: answered.progress, qText: answered.qText }));
await page.screenshot({ path: SHOTS + "qa-ctx-07-test-over-next.png" });

// Cleanup QA session
const del = await page.evaluate(async (pid) => { const r = await fetch('/api/mbti/admin/session/' + pid, { method: 'DELETE' }); return r.status; }, PID);
console.log("DELETE", del);
