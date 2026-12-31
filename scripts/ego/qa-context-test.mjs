const task = await createTaskSpace("eidolon context test qa");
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
await sleep(1800);

const state = () => page.evaluate(() => {
  const q = document.querySelector("#testQuestionText");
  const timer = document.querySelector("#testTimer");
  const notes = [...document.querySelectorAll(".test-integrity-note")].map(n => n.innerText.trim());
  return {
    url: location.pathname,
    qText: q ? q.textContent.trim() : null,
    qIndex: (document.querySelector("#testQIndex") || {}).textContent || "",
    qKind: (document.querySelector("#testQKind") || {}).textContent || "",
    timerLabel: (document.querySelector("#testTimerLabel") || {}).textContent || "",
    timerClock: (document.querySelector("#testTimerClock") || {}).textContent || "",
    timerClass: timer ? timer.className : "",
    timerTitle: timer ? timer.getAttribute("title") : "",
    timerHTML: timer ? timer.outerHTML.slice(0, 700) : "",
    notes,
    progress: (document.querySelector("#testProgressLabel") || {}).textContent || "",
    progressPct: (document.querySelector("#testProgressPct") || {}).textContent || "",
    generatingHidden: document.querySelector("#testGenerating") ? document.querySelector("#testGenerating").hidden : null,
    bodyTarget: document.body.getAttribute("data-target-minutes"),
    bodyMode: document.body.getAttribute("data-mode"),
    scrollW: document.documentElement.scrollWidth, clientW: document.documentElement.clientWidth, scrollH: document.documentElement.scrollHeight, clientH: document.documentElement.clientHeight,
    oldTimerTextPresent: (document.body.innerText || "").includes("目标剩余")
  };
});

const st1 = await state();
console.log("TEST_START", JSON.stringify(st1));
await page.screenshot({ path: SHOTS + "qa-ctx-04-test-student.png" });

const bannedWork = ["同事","上司","老板","领导","下属","客户","职场","办公室","公司","岗位","职位","加班","绩效","业绩","升职","加薪","跳槽","辞职","裁员","出差","应酬","汇报","工位","上班"];
const bannedLove = ["伴侣","恋人","爱人","配偶","丈夫","妻子","男朋友","女朋友","男友","女友","婚姻","结婚","已婚","离婚","婚育","育儿","怀孕","约会","恋爱","分手","另一半"];

// answer through the real option button
await page.evaluate(() => document.querySelector('.test-option[data-value="4"]').click());
await page.waitForFunction((prev) => (document.querySelector("#testQuestionText") || {}).textContent.trim() !== prev && (document.querySelector("#testProgressLabel") || {}).textContent.length > 0, st1.qText, { timeout: 30000 });
await sleep(1100);
let st2 = await state();
console.log("TEST_NEXT", JSON.stringify({ qText: st2.qText, qIndex: st2.qIndex, qKind: st2.qKind, timerLabel: st2.timerLabel, timerClock: st2.timerClock, progress: st2.progress, progressPct: st2.progressPct }));
console.log("STUDENT_TEXT_CHECK", JSON.stringify({
  q1work: bannedWork.filter(w => (st1.qText || "").includes(w)), q1love: bannedLove.filter(w => (st1.qText || "").includes(w)),
  q2work: bannedWork.filter(w => (st2.qText || "").includes(w)), q2love: bannedLove.filter(w => (st2.qText || "").includes(w))
}));
await page.screenshot({ path: SHOTS + "qa-ctx-05-test-next.png" });
console.log("TIMER_LABEL_TEXT", JSON.stringify(st1.timerHTML));
