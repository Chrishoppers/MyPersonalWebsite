const task = await createTaskSpace("eidolon context main verify");
const page = task.page("p1");
const BASE = "http://127.0.0.1:5088";
const SHOTS = "C:/Users/CSH/Desktop/1/scripts/ego-shots/";
const sleep = (ms) => page.waitForTimeout(ms);
const out = {};
await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await page.goto(BASE + "/Auth/Login?demo=admin&returnUrl=/Mbti");
await page.waitForFunction(() => !!document.querySelector("#heroStartBtn") && !!document.querySelector('[data-start-mode="ai"]'), undefined, { timeout: 30000 });
await sleep(3000);
await page.evaluate(() => document.querySelector("#heroStartBtn").click());
await sleep(1300);
out.scroll = await page.evaluate(() => ({ y: Math.round(window.scrollY), modesTop: Math.round(document.querySelector("#modes").getBoundingClientRect().top), modalOpen: document.querySelector("#startModal").classList.contains("is-open"), overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth }));
await page.evaluate(() => document.querySelector('[data-start-mode="ai"]').click());
await page.waitForFunction(() => document.querySelector("#startModal").classList.contains("is-open"), undefined, { timeout: 8000 });
await sleep(700);
const state = () => page.evaluate(() => {
  const panel = document.querySelector("#startModal .e-modal__panel");
  return {
    title: (document.querySelector("#startModalTitle") || {}).innerText || "",
    contextHidden: (document.querySelector("#startContextStep") || {}).hidden,
    confirmHidden: (document.querySelector("#startConfirmStep") || {}).hidden,
    nextDisabled: (document.querySelector("#contextNext") || {}).disabled,
    confirmDisabled: (document.querySelector("#startConfirm") || {}).disabled,
    summary: (document.querySelector("#startSummary") || {}).innerText || "",
    panel: panel ? { clientH: panel.clientHeight, scrollH: panel.scrollHeight } : null
  };
});
out.initial = await state();
await page.screenshot({ path: SHOTS + "qa-main-5088-context-modal.png" });
await page.evaluate(() => {
  const pick = (g, v) => document.querySelector(`.e-context-group[data-context-group="${g}"] .e-context-opt[data-context-value="${v}"]`).click();
  pick("lifeStage", "student"); pick("workExperience", "none"); pick("relationship", "single"); pick("focus", "study");
  const ta = document.querySelector("#contextNote"); ta.value = "大二在读，最近在准备期末考试。"; ta.dispatchEvent(new Event("input", { bubbles: true }));
});
await sleep(300);
out.afterFill = await state();
await page.evaluate(() => document.querySelector("#contextTruth").click());
await sleep(250);
out.afterTruth = await state();
await page.evaluate(() => document.querySelector("#contextNext").click());
await sleep(500);
out.confirmStep = await state();
await page.evaluate(() => document.querySelector('.e-duration-opt[data-minutes="30"]').click());
await sleep(350);
out.time30 = await state();
await page.evaluate(() => document.querySelector("#startConsent").click());
await sleep(250);
out.consent = await state();
await page.screenshot({ path: SHOTS + "qa-main-5088-context-confirm.png" });
// Close without starting, so the production local DB is not touched.
await page.keyboard.press("Escape");
await sleep(500);
out.closed = await page.evaluate(() => ({ modalOpen: document.querySelector("#startModal").classList.contains("is-open"), url: location.pathname, y: Math.round(window.scrollY) }));
out.overview = await page.evaluate(async () => { const r = await fetch("/api/mbti/overview", { cache: "no-store" }); const j = await r.json(); return { privacyVersion: j.settings.privacyVersion, disclaimerVersion: j.settings.disclaimerVersion, aiDurations: j.settings.aiDurations.map(d => d.minutes), active: !!j.activeSession }; });
const legal = await page.evaluate(async () => { const p = await (await fetch("/Mbti/Privacy")).text(); const d = await (await fetch("/Mbti/Disclaimer")).text(); return { privacyV11: p.includes("v1.1"), privacyContext: p.includes("AI 前情探索"), privacyRef: p.includes("参考用时"), disclaimerV11: d.includes("v1.1"), disclaimerContext: d.includes("关于 AI 前情探索与参考时间"), disclaimerRef: d.includes("参考用时") }; });
out.legal = legal;
console.log("MAIN_CTX", JSON.stringify(out, null, 1));
await page.goto(BASE + "/Mbti/Privacy");
await page.waitForFunction(() => document.body.innerText.includes("隐私声明"));
await sleep(1000);
out.privacyView = await page.evaluate(() => ({ v11: document.body.innerText.includes("v1.1"), contextCard: document.body.innerText.includes("AI 前情探索（仅 AI 智能体版）"), overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth }));
await page.screenshot({ path: SHOTS + "qa-main-5088-privacy-v11.png" });
console.log("MAIN_PRIVACY", JSON.stringify(out.privacyView));
