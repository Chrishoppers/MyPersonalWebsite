const task = await createTaskSpace("eidolon context mobile qa");
const page = task.page("p1");
const BASE = "http://127.0.0.1:5097";
const SHOTS = "C:/Users/CSH/Desktop/1/scripts/ego-shots/";
const sleep = (ms) => page.waitForTimeout(ms);

await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
await page.goto(BASE + "/Auth/Login?demo=admin&returnUrl=/Mbti");
await page.waitForFunction(() => !!document.querySelector("#heroStartBtn") && !!document.querySelector('[data-start-mode="ai"]'), undefined, { timeout: 30000 });
await sleep(1600);
await page.evaluate(() => document.querySelector("#heroStartBtn").click());
await sleep(1600);
console.log("MOBILE_SCROLL", JSON.stringify(await page.evaluate(() => ({ y: Math.round(window.scrollY), modesTop: Math.round(document.querySelector("#modes").getBoundingClientRect().top), sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }))));
await page.evaluate(() => document.querySelector('[data-start-mode="ai"]').click());
await page.waitForFunction(() => document.querySelector("#startModal").classList.contains("is-open"), undefined, { timeout: 8000 });
await sleep(800);

const panelState = () => page.evaluate(() => {
  const panel = document.querySelector("#startModal .e-modal__panel");
  const cs = getComputedStyle(panel);
  return {
    classOpen: document.querySelector("#startModal").classList.contains("is-open"),
    contextHidden: document.querySelector("#startContextStep").hidden,
    confirmHidden: document.querySelector("#startConfirmStep").hidden,
    nextDisabled: document.querySelector("#contextNext").disabled,
    confirmDisabled: document.querySelector("#startConfirm").disabled,
    panel: { clientH: panel.clientHeight, scrollH: panel.scrollHeight, scrollTop: panel.scrollTop, overflowY: cs.overflowY, top: Math.round(panel.getBoundingClientRect().top), bottom: Math.round(panel.getBoundingClientRect().bottom) },
    doc: { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, sh: document.documentElement.scrollHeight, ch: document.documentElement.clientHeight },
    bodyOverflow: getComputedStyle(document.body).overflow,
    duration: [...document.querySelectorAll(".e-duration-opt")].filter(b => b.classList.contains("is-active")).map(b => b.getAttribute("data-minutes")),
    title: document.querySelector("#startModalTitle").innerText,
    summary: document.querySelector("#startSummary").innerText
  };
});
console.log("MOBILE_CTX_EMPTY", JSON.stringify(await panelState()));
await page.screenshot({ path: SHOTS + "qa-ctx-08-mobile-context.png" });

await page.evaluate(() => {
  const pick = (g, v) => document.querySelector(`.e-context-group[data-context-group="${g}"] .e-context-opt[data-context-value="${v}"]`).click();
  pick("lifeStage", "student"); pick("workExperience", "none"); pick("relationship", "single"); pick("focus", "study");
  const ta = document.querySelector("#contextNote"); ta.value = "大二在读，最近在准备期末考试。"; ta.dispatchEvent(new Event("input", { bubbles: true }));
  document.querySelector("#contextTruth").click();
  const p = document.querySelector("#startModal .e-modal__panel"); p.scrollTop = p.scrollHeight;
});
await sleep(500);
await page.screenshot({ path: SHOTS + "qa-ctx-09-mobile-filled.png" });
await page.evaluate(() => document.querySelector("#contextNext").click());
await sleep(500);
console.log("MOBILE_CONFIRM", JSON.stringify(await panelState()));
await page.screenshot({ path: SHOTS + "qa-ctx-10-mobile-time.png" });

await page.evaluate(() => document.querySelector('.e-duration-opt[data-minutes="30"]').click());
await sleep(250);
await page.evaluate(() => document.querySelector("#startConsent").click());
await sleep(250);
await page.evaluate(() => document.querySelector("#startConfirm").click());
await page.waitForFunction(() => location.pathname.toLowerCase().startsWith("/mbti/test/"), undefined, { timeout: 25000 });
await page.waitForFunction(() => { const q = document.querySelector("#testQuestionText"); return q && q.textContent.trim().length > 4; }, undefined, { timeout: 30000 });
await sleep(1200);
const t = await page.evaluate(() => ({
  url: location.pathname,
  qText: document.querySelector("#testQuestionText").textContent.trim(),
  qIndex: (document.querySelector("#testQIndex") || {}).textContent || "",
  timerLabel: (document.querySelector("#testTimerLabel") || {}).textContent || "",
  timerClock: (document.querySelector("#testTimerClock") || {}).textContent || "",
  timerClass: document.querySelector("#testTimer").className,
  docs: { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth, sh: document.documentElement.scrollHeight, ch: document.documentElement.clientHeight },
  oldTimer: document.body.innerText.includes("目标剩余"),
  notes: [...document.querySelectorAll(".test-integrity-note")].map(n => n.innerText.trim().slice(0, 60))
}));
console.log("MOBILE_TEST", JSON.stringify(t));
await page.screenshot({ path: SHOTS + "qa-ctx-11-test-mobile.png" });
const pid = t.url.split("/").pop();
const del = await page.evaluate(async (p) => (await fetch('/api/mbti/admin/session/' + p, { method: 'DELETE' })).status, pid);
console.log("DELETE", del, "PID", pid);
