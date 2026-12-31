const task = await createTaskSpace("eidolon context prelude qa");
const page = task.page("p1");
const BASE = "http://127.0.0.1:5097";
const SHOTS = "C:/Users/CSH/Desktop/1/scripts/ego-shots/";
const sleep = (ms) => page.waitForTimeout(ms);

await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await page.goto(BASE + "/Auth/Login?demo=admin&returnUrl=/Mbti");
await page.waitForFunction(() => !!document.querySelector("#heroStartBtn") && !!document.querySelector('[data-start-mode="ai"]'), undefined, { timeout: 30000 });
await sleep(1800);

// Scroll via the hero button first (same path as a real user)
await page.evaluate(() => document.querySelector("#heroStartBtn").click());
await sleep(1400);
console.log("SCROLL", JSON.stringify(await page.evaluate(() => ({ y: Math.round(window.scrollY), modesTop: Math.round(document.querySelector("#modes").getBoundingClientRect().top), modal: document.querySelector("#startModal").classList.contains("is-open"), url: location.pathname }))));

// Open the AI modal from the third card
await page.evaluate(() => document.querySelector('[data-start-mode="ai"]').click());
await page.waitForFunction(() => document.querySelector("#startModal").classList.contains("is-open"), undefined, { timeout: 8000 });
await sleep(700);

const stepState = () => page.evaluate(() => {
  const panel = document.querySelector("#startModal .e-modal__panel");
  const cs = getComputedStyle(panel);
  return {
    contextHidden: document.querySelector("#startContextStep").hidden,
    confirmHidden: document.querySelector("#startConfirmStep").hidden,
    actionsHidden: document.querySelector("#startContextActions").hidden,
    nextDisabled: document.querySelector("#contextNext").disabled,
    confirmDisabled: document.querySelector("#startConfirm").disabled,
    summary: document.querySelector("#startSummary").innerText,
    panel: { clientH: panel.clientHeight, scrollH: panel.scrollHeight, scrollTop: panel.scrollTop, overflowY: cs.overflowY },
    title: document.querySelector("#startModalTitle").innerText,
    contextError: (document.querySelector("#startContextError") || {}).innerText || "",
    duration: [...document.querySelectorAll(".e-duration-opt")].filter(b => b.classList.contains("is-active")).map(b => b.getAttribute("data-minutes")),
    nextText: (document.querySelector("#contextNext") || {}).innerText || ""
  };
});

console.log("CTX_EMPTY", JSON.stringify(await stepState()));
await page.screenshot({ path: SHOTS + "qa-ctx-01-modal-context.png" });

// Fill the four groups + note, but do NOT confirm truth yet
await page.evaluate(() => {
  const pick = (g, v) => document.querySelector(`.e-context-group[data-context-group="${g}"] .e-context-opt[data-context-value="${v}"]`).click();
  pick("lifeStage", "student"); pick("workExperience", "none"); pick("relationship", "single"); pick("focus", "study");
  const ta = document.querySelector("#contextNote"); ta.value = "大二在读，最近在准备期末考试，也在社团负责活动。"; ta.dispatchEvent(new Event("input", { bubbles: true }));
});
await sleep(350);
console.log("CTX_FILLED_NO_TRUTH", JSON.stringify(await stepState()));
// scroll the modal panel to its bottom so the truth checkbox and next button are checked in a visible state
await page.evaluate(() => { const p = document.querySelector("#startModal .e-modal__panel"); p.scrollTop = p.scrollHeight; });
await sleep(350);
await page.screenshot({ path: SHOTS + "qa-ctx-02-modal-filled.png" });

// Tick the honest-confirmation checkbox
await page.evaluate(() => document.querySelector("#contextTruth").click());
await sleep(300);
console.log("CTX_READY", JSON.stringify(await stepState()));

await page.evaluate(() => document.querySelector("#contextNext").click());
await sleep(500);
console.log("CONFIRM_STEP", JSON.stringify(await stepState()));
await page.screenshot({ path: SHOTS + "qa-ctx-03-modal-time.png" });

// Pick 30 minutes and inspect summary
await page.evaluate(() => document.querySelector('.e-duration-opt[data-minutes="30"]').click());
await sleep(350);
console.log("TIME_30", JSON.stringify(await stepState()));

// Consent and start
await page.evaluate(() => document.querySelector("#startConsent").click());
await sleep(250);
const ready = await stepState();
console.log("CONSENT_READY", JSON.stringify({ confirmDisabled: ready.confirmDisabled, summary: ready.summary }));
await page.evaluate(() => document.querySelector("#startConfirm").click());
await page.waitForFunction(() => location.pathname.toLowerCase().startsWith("/mbti/test/"), undefined, { timeout: 20000 });
await page.waitForFunction(() => !!document.querySelector("#qText") && document.querySelector("#qText").textContent.trim().length > 4, undefined, { timeout: 20000 });
await sleep(900);

const testState = () => page.evaluate(() => {
  const q = document.querySelector("#qText");
  const timer = document.querySelector("#testTimer");
  const g = document.querySelector("#testGenerating");
  return {
    url: location.pathname,
    qText: q ? q.textContent.trim() : null,
    qKind: (document.querySelector("#qKind") || {}).textContent || "",
    qIndex: (document.querySelector("#qIndex") || {}).textContent || "",
    timerLabel: (document.querySelector("#testTimerLabel") || {}).textContent || "",
    timerClock: (document.querySelector("#testTimerClock") || {}).textContent || "",
    timerClass: timer ? timer.className : "",
    timerTitle: timer ? timer.getAttribute("title") : "",
    generatingHidden: g ? g.hidden : null,
    noteText: (document.querySelector(".test-integrity-note") || {}).innerText || "",
    progressText: (document.querySelector(".test-progress__meta") || {}).innerText || "",
    scrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth,
    bodyOverflow: getComputedStyle(document.body).overflow
  };
});
const st1 = await testState();
console.log("TEST_START", JSON.stringify(st1));
await page.screenshot({ path: SHOTS + "qa-ctx-04-test-student.png" });

// Answer the first question through the real option button and confirm the next question arrives
await page.evaluate(() => document.querySelector('.test-option[data-value="4"]').click());
await page.waitForFunction(() => (document.querySelector("#qIndex") || {}).textContent !== "Question 01", undefined, { timeout: 20000 });
await sleep(700);
const st2 = await testState();
console.log("TEST_NEXT", JSON.stringify(st2));
const bannedWork = ["同事","上司","老板","领导","下属","客户","职场","办公室","公司","岗位","职位","加班","绩效","业绩","升职","加薪","跳槽","辞职","裁员","出差","应酬","开会","汇报","工位","上班"];
const bannedLove = ["伴侣","恋人","爱人","配偶","丈夫","妻子","男朋友","女朋友","男友","女友","婚姻","结婚","已婚","离婚","婚育","育儿","怀孕","约会","恋爱","分手","另一半"];
const hitW = bannedWork.filter(w => st1.qText.includes(w) || st2.qText.includes(w));
const hitL = bannedLove.filter(w => st1.qText.includes(w) || st2.qText.includes(w));
console.log("STUDENT_TEXT_CHECK", JSON.stringify({ hitW, hitL }));
console.log("PUBLIC_ID", st1.url.split("/").pop());
