const task = await createTaskSpace("eidolon ai30 generating qa 2");
const page = task.page("p1");
const SHOTS = "C:/Users/CSH/Desktop/1/scripts/ego-shots/";
const BASE = "http://127.0.0.1:5095";
const sleep = (ms) => page.waitForTimeout(ms);
const api = async (method, path, body) => {
  const r = await page.fetch(BASE + path, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  try { return JSON.parse(r.body); } catch (e) { return { raw: r.body }; }
};
const answerN = async (pid, n) => {
  const vals = [4, 2, 5, 1, 3, 4, 5, 2, 3, 1, 4, 2, 5, 3];
  for (let i = 0; i < n; i++) {
    const st = await api("GET", `/api/mbti/sessions/${pid}/state`);
    if (st.done) break;
    const rr = await api("POST", `/api/mbti/sessions/${pid}/answer`, { questionId: st.question.id, value: vals[i % vals.length], clientMs: 900 });
    if (!rr.success) { console.log("ANSWER_ERR", JSON.stringify(rr)); break; }
  }
};
await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await page.goto(BASE + "/Auth/Login?demo=admin&returnUrl=/Mbti");
await page.waitForFunction(() => !!document.querySelector("#landingStatus .e-status-card") && !!document.querySelector('[data-start-mode="ai"]'), undefined, { timeout: 20000 });
await sleep(1500);
await page.evaluate(() => document.querySelector("#heroStartBtn").click());
await sleep(1300);
await page.evaluate(() => document.querySelector('[data-start-mode="ai"]').click());
await page.waitForFunction(() => document.querySelector("#startModal").classList.contains("is-open"), undefined, { timeout: 5000 });
await sleep(500);
await page.evaluate(() => document.querySelector('.e-duration-opt[data-minutes="30"]').click());
await sleep(300);
await page.evaluate(() => { const c = document.querySelector("#startConsent"); if (!c.checked) c.click(); });
await sleep(200);
const pre = await page.evaluate(() => ({ summary: document.querySelector("#startSummary").innerText, btnDisabled: document.querySelector("#startConfirm").disabled }));
console.log("PRE_START", JSON.stringify(pre));
await page.evaluate(() => document.querySelector("#startConfirm").click());
await page.waitForFunction(() => location.pathname.startsWith("/Mbti/Test/"), undefined, { timeout: 20000 });
await page.waitForFunction(() => document.querySelectorAll(".test-option").length === 5 && document.querySelector("#testQuestionText").textContent.trim().length > 0, undefined, { timeout: 20000 });
const pid1 = await page.evaluate(() => location.pathname.split("/").pop());
await sleep(900);
const start = await page.evaluate(() => ({
  url: location.pathname, mode: document.body.getAttribute("data-mode"),
  timer: (document.querySelector("#testTimerText") || {}).textContent || (document.querySelector("#testTimer") || {}).textContent,
  timerLabel: (document.querySelector("#testTimerLabel") || {}).textContent,
  progress: (document.querySelector("#testProgressLabel") || {}).textContent,
  pct: (document.querySelector("#testProgressPct") || {}).textContent,
  kind: (document.querySelector("#testQKind") || {}).textContent,
  earlyHidden: document.querySelector("#testEarlyFinish").hidden,
  question: document.querySelector("#testQuestionText").textContent.slice(0, 40)
}));
console.log("TEST_START", JSON.stringify(start, null, 2));
await page.screenshot({ path: SHOTS + "qa-ai30-05-test-start-30min.png" });
await answerN(pid1, 13);
await page.reload();
await page.waitForFunction(() => document.querySelectorAll(".test-option").length === 5 && document.querySelector("#testQuestionText").textContent.trim().length > 0, undefined, { timeout: 20000 });
await sleep(1200);
const at13 = await page.evaluate(() => ({ progress: document.querySelector("#testProgressLabel").textContent, earlyHidden: document.querySelector("#testEarlyFinish").hidden, pct: document.querySelector("#testProgressPct").textContent }));
console.log("AT_13", JSON.stringify(at13));
await answerN(pid1, 1);
await page.reload();
await page.waitForFunction(() => document.querySelectorAll(".test-option").length === 5 && document.querySelector("#testQuestionText").textContent.trim().length > 0, undefined, { timeout: 20000 });
await sleep(1200);
const at14 = await page.evaluate(() => ({ progress: document.querySelector("#testProgressLabel").textContent, earlyHidden: document.querySelector("#testEarlyFinish").hidden, earlyText: document.querySelector("#testEarlyFinish").innerText.trim(), pct: document.querySelector("#testProgressPct").textContent }));
console.log("AT_14", JSON.stringify(at14));
await page.screenshot({ path: SHOTS + "qa-ai30-06-test-14-ready.png" });
const t0 = Date.now();
// The product uses a native confirm("现在生成报告吗？…"); accept it for this QA run.
await page.evaluate(() => { window.confirm = () => true; });
await page.evaluate(() => document.querySelector("#testEarlyFinish").click());
await sleep(600);
const genA = await page.evaluate(() => {
  const g = document.querySelector("#testGenerating");
  const r = g.getBoundingClientRect();
  return {
    hidden: g.hidden, opacity: getComputedStyle(g).opacity, rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)],
    title: document.querySelector("#genTitle").textContent, sub: document.querySelector("#genSub").textContent,
    pct: document.querySelector("#genProgressPct").textContent, stage: document.querySelector("#genMeterStage").textContent,
    steps: [...document.querySelectorAll("#genSteps .gen-step")].map(s => ({ text: s.innerText.replace(/\s+/g, " ").trim().slice(0, 28), cls: s.className })),
    sky: (() => { const c = document.querySelector("#genSky"); return c ? [c.width, c.height, c.getBoundingClientRect().width, c.getBoundingClientRect().height] : null; })(),
    scrollLocked: document.body.style.overflow
  };
});
console.log("GEN_600", JSON.stringify({ elapsed: Date.now() - t0, ...genA }, null, 2));
await page.screenshot({ path: SHOTS + "qa-ai30-07-generating-600ms.png" });
await sleep(1100);
const genB = await page.evaluate(() => ({
  hidden: document.querySelector("#testGenerating").hidden,
  title: document.querySelector("#genTitle").textContent, sub: document.querySelector("#genSub").textContent,
  pct: document.querySelector("#genProgressPct").textContent, stage: document.querySelector("#genMeterStage").textContent,
  steps: [...document.querySelectorAll("#genSteps .gen-step")].map(s => ({ text: s.innerText.replace(/\s+/g, " ").trim().slice(0, 28), cls: s.className }))
}));
console.log("GEN_1700", JSON.stringify({ elapsed: Date.now() - t0, ...genB }, null, 2));
await page.screenshot({ path: SHOTS + "qa-ai30-08-generating-1700ms.png" });
await page.waitForFunction(() => location.pathname.startsWith("/Mbti/Report/"), undefined, { timeout: 30000 });
await sleep(1800);
console.log("REPORT", JSON.stringify(await page.evaluate(() => ({ url: location.pathname, h1: (document.querySelector(".report-hero h1") || {}).textContent || document.title, engine: (document.querySelector(".report-hero__badges") || {}).innerText || "", title: document.body.innerText.includes("星图") }))));
await page.screenshot({ path: SHOTS + "qa-ai30-09-report.png" });

// Mobile generating overlay session
const r2 = await api("POST", "/api/mbti/sessions", { mode: "ai", consent: true, targetMinutes: 30 });
const pid2 = r2.publicId;
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await page.goto(BASE + "/Mbti/Test/" + pid2);
await page.waitForFunction(() => document.querySelectorAll(".test-option").length === 5, undefined, { timeout: 20000 });
await sleep(500);
await answerN(pid2, 14);
await page.reload();
await page.waitForFunction(() => document.querySelectorAll(".test-option").length === 5 && document.querySelector("#testQuestionText").textContent.trim().length > 0, undefined, { timeout: 20000 });
await sleep(1200);
console.log("MOBILE_READY", JSON.stringify(await page.evaluate(() => ({ progress: document.querySelector("#testProgressLabel").textContent, earlyHidden: document.querySelector("#testEarlyFinish").hidden, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth }))));
await page.evaluate(() => { window.confirm = () => true; });
await page.evaluate(() => document.querySelector("#testEarlyFinish").click());
await sleep(600);
console.log("GEN_MOBILE_600", JSON.stringify(await page.evaluate(() => {
  const g = document.querySelector("#testGenerating"); const r = g.getBoundingClientRect();
  return { hidden: g.hidden, rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], title: document.querySelector("#genTitle").textContent, pct: document.querySelector("#genProgressPct").textContent, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, steps: [...document.querySelectorAll("#genSteps .gen-step")].map(s => s.getBoundingClientRect().height) };
})));
await page.screenshot({ path: SHOTS + "qa-ai30-10-generating-mobile-600ms.png" });
await sleep(1100);
await page.screenshot({ path: SHOTS + "qa-ai30-11-generating-mobile-1700ms.png" });
await page.waitForFunction(() => location.pathname.startsWith("/Mbti/Report/"), undefined, { timeout: 30000 });
await sleep(1200);
await page.screenshot({ path: SHOTS + "qa-ai30-12-report-mobile.png" });
console.log("MOBILE_REPORT", JSON.stringify(await page.evaluate(() => ({ url: location.pathname, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, h1: (document.querySelector(".report-hero h1") || {}).textContent || "" }))));
console.log("CLEANUP", pid1, (await page.fetch(BASE + "/api/mbti/admin/session/" + pid1, { method: "DELETE" })).status, pid2, (await page.fetch(BASE + "/api/mbti/admin/session/" + pid2, { method: "DELETE" })).status);
