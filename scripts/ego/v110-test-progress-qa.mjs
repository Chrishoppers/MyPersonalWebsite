const task = await createTaskSpace("eidolon answer progress qa");
const page = task.page("p1");
const SHOTS = "C:/Users/CSH/Desktop/1/scripts/ego-shots/";
const BASE = "http://127.0.0.1:5088";
const sleep = (ms) => page.waitForTimeout(ms);
await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });

await page.goto(BASE + "/Auth/Login?demo=admin&returnUrl=/Mbti");
await page.waitForFunction(() => !!document.querySelector("#landingStatus .e-status-card"), undefined, { timeout: 20000 });
await sleep(500);

const startRes = await page.fetch("/api/mbti/sessions", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ mode: "ai", targetMinutes: 5, consent: true }),
});
const start = JSON.parse(startRes.body);
console.log("START", JSON.stringify({ success: start.success, publicId: start.publicId, resumed: start.resumed, message: start.message }));
if (!start.success) throw new Error("start failed: " + startRes.body);
const pid = start.publicId;

await page.goto(BASE + "/Mbti/Test/" + encodeURIComponent(pid));
await page.waitForFunction(() => !!document.querySelector("#testQuestionText") && document.querySelector("#testQuestionText").textContent.trim().length > 0 && document.querySelectorAll(".test-option").length === 5, undefined, { timeout: 20000 });
const firstQ = await page.evaluate(() => document.querySelector("#testQuestionText").textContent.trim());

// Check mouse-tracking effects are gone on the test page, while ambient FX stays.
await page.mouse.move(320, 420);
await page.mouse.move(850, 520);
await sleep(250);
await page.mouse.click(60, 620);
await sleep(80);
const fx = await page.evaluate(() => {
  const opt = document.querySelector(".test-option");
  if (opt) {
    const r = opt.getBoundingClientRect();
    opt.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0, pointerType: "mouse" }));
  }
  const cs = (sel) => { const e = document.querySelector(sel); return e ? getComputedStyle(e) : null; };
  return {
    url: location.pathname,
    mode: document.body.getAttribute("data-mode"),
    bodyClass: document.body.className,
    fxLoaded: !!window.__eidolonFXLoaded,
    cursorGlow: document.querySelectorAll(".fx-cursor-glow").length,
    cursorDot: document.querySelectorAll(".fx-cursor-dot").length,
    cursorGlowOn: document.querySelectorAll(".fx-cursor-glow.is-on").length,
    sparks: document.querySelectorAll(".fx-spark").length,
    ripples: document.querySelectorAll(".fx-ripple").length,
    glare: document.querySelectorAll(".fx-glare").length,
    constellation: document.querySelectorAll(".fx-constellation").length,
    testStars: document.querySelectorAll("#testStars").length,
    aurora: document.querySelectorAll(".fx-aurora").length,
    grain: document.querySelectorAll(".fx-grain").length,
    veil: document.querySelectorAll(".fx-veil").length,
    cardClasses: (document.querySelector("#testCard") || {}).className || null,
    starCanvasSize: (() => { const c = document.querySelector("#testStars"); return c ? [c.width, c.height] : null; })(),
    progressClass: (document.querySelector("#testProgressWrap") || {}).className || null
  };
});
console.log("FX_ON_TEST", JSON.stringify(fx, null, 2));

const readP = () => page.evaluate(() => {
  const fill = document.querySelector("#testProgressFill");
  const comet = document.querySelector("#testProgressComet");
  const bar = document.querySelector("#testProgressBar");
  return {
    pct: (document.querySelector("#testProgressPct") || {}).textContent || null,
    fillWidth: fill ? fill.style.width : null,
    fillPx: fill ? Math.round(fill.getBoundingClientRect().width * 100) / 100 : null,
    cometLeft: comet ? comet.style.left : null,
    ariaNow: bar ? bar.getAttribute("aria-valuenow") : null,
    ariaText: bar ? bar.getAttribute("aria-valuetext") : null,
    label: (document.querySelector("#testProgressLabel") || {}).textContent || null,
    qIndex: (document.querySelector("#testQIndex") || {}).textContent || null,
    question: (document.querySelector("#testQuestionText") || {}).textContent || null,
    opts: document.querySelectorAll(".test-option").length,
    saving: (document.querySelector("#testSaveState") || {}).textContent || null
  };
});

const samples = [];
async function sample(tag) { const s = await readP(); samples.push(Object.assign({ tag }, s)); }
await sample("first");
await sleep(1400); await sample("1.4s");
await sleep(2600); await sample("4.0s");
await sleep(3600); await sample("7.6s");
await page.screenshot({ path: SHOTS + "v110-test-progress-creep.png" });
await sleep(4000); await sample("11.6s");
await sleep(4500); await sample("16.1s");
await sleep(1800); await sample("17.9s");
console.log("PROGRESS_SAMPLES", JSON.stringify(samples, null, 2));

// Answer and observe the slower catch-up on the next question.
const beforeAnswer = await readP();
await page.click('.test-option[data-value="4"]');
await page.waitForFunction((oldQ) => {
  const q = document.querySelector("#testQuestionText");
  const opts = document.querySelectorAll(".test-option");
  return q && q.textContent.trim() && q.textContent.trim() !== oldQ && opts.length === 5 && document.querySelector("#testSaveState") && document.querySelector("#testSaveState").textContent.indexOf("正在保存") === -1;
}, firstQ, { timeout: 15000 });
const after = [];
async function sampleAfter(tag) { const s = await readP(); after.push(Object.assign({ tag }, s)); }
await sampleAfter("next-question");
await sleep(280); await sampleAfter("+280ms");
await sleep(450); await sampleAfter("+730ms");
await sleep(650); await sampleAfter("+1.38s");
await sleep(900); await sampleAfter("+2.28s");
await sleep(2200); await sampleAfter("+4.48s");
console.log("ANSWER_TRANSITION", JSON.stringify({ beforeAnswer: { pct: beforeAnswer.pct, fillWidth: beforeAnswer.fillWidth, label: beforeAnswer.label, question: beforeAnswer.question.slice(0, 24) }, after }, null, 2));
await page.screenshot({ path: SHOTS + "v110-test-progress-next-question.png" });

const fxAfter = await page.evaluate(() => ({
  cursorGlow: document.querySelectorAll(".fx-cursor-glow").length,
  cursorDot: document.querySelectorAll(".fx-cursor-dot").length,
  sparks: document.querySelectorAll(".fx-spark").length,
  ripples: document.querySelectorAll(".fx-ripple").length,
  glare: document.querySelectorAll(".fx-glare").length,
  constellation: document.querySelectorAll(".fx-constellation").length
}));
console.log("FX_AFTER_NEXT", JSON.stringify(fxAfter));

// Reduced motion: the displayed value should equal the true server value, no fake creep.
await page.cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
await page.goto(BASE + "/Mbti/Test/" + encodeURIComponent(pid));
await page.waitForFunction(() => !!document.querySelector("#testQuestionText") && document.querySelector("#testQuestionText").textContent.trim().length > 0 && document.querySelectorAll(".test-option").length === 5, undefined, { timeout: 20000 });
await sleep(800);
const reduced = await page.evaluate(() => ({ pct: document.querySelector("#testProgressPct").textContent, fill: document.querySelector("#testProgressFill").style.width, label: document.querySelector("#testProgressLabel").textContent, aria: document.querySelector("#testProgressBar").getAttribute("aria-valuenow"), cursor: document.querySelectorAll(".fx-cursor-glow").length, reduce: matchMedia("(prefers-reduced-motion: reduce)").matches }));
const stateRes = await page.fetch("/api/mbti/sessions/" + encodeURIComponent(pid) + "/state");
const state = JSON.parse(stateRes.body);
console.log("REDUCED_MOTION", JSON.stringify({ dom: reduced, serverPercent: state.progress && state.progress.percent }, null, 2));
await page.cdp("Emulation.setEmulatedMedia", { features: [] });

// Clean up the admin test session (no report/title should remain).
const del = await page.fetch("/api/mbti/admin/session/" + encodeURIComponent(pid), { method: "DELETE" });
console.log("DELETE_TEST_SESSION", del.status, String(del.body).slice(0, 200));
const adm = await page.fetch("/api/mbti/admin/dashboard");
const dash = JSON.parse(adm.body);
console.log("DASH_AFTER_CLEANUP", JSON.stringify({ totalSessions: dash.totalSessions, completed: dash.completedSessions, active: dash.activeSessions, voided: dash.voidedSessions }));

// Cursor / report FX have returned on the report page.
await page.goto(BASE + "/Mbti/Report/9f772944e09c4833986fb753cbb33e94");
await page.waitForFunction(() => !!document.querySelector("#reportPage"), undefined, { timeout: 20000 });
await sleep(1700);
await page.mouse.move(360, 330);
await page.mouse.move(900, 500);
await sleep(450);
const reportFx = await page.evaluate(() => ({
  url: location.href,
  cursorGlow: document.querySelectorAll(".fx-cursor-glow").length,
  cursorGlowOn: document.querySelectorAll(".fx-cursor-glow.is-on").length,
  cursorDotOn: document.querySelectorAll(".fx-cursor-dot.is-on").length,
  constellation: document.querySelectorAll(".fx-constellation").length,
  glare: document.querySelectorAll(".fx-glare").length,
  veil: document.querySelectorAll(".fx-veil").length,
  fxLoaded: !!window.__eidolonFXLoaded
}));
console.log("REPORT_FX_RESTORED", JSON.stringify(reportFx, null, 2));
await page.screenshot({ path: SHOTS + "v110-report-cursor-restored.png" });
