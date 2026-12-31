const task = await useTaskSpace("eidolon ai30 generating qa 4");
const page = task.page("p1");
const SHOTS = "C:/Users/CSH/Desktop/1/scripts/ego-shots/";
const BASE = "http://127.0.0.1:5095";
const realSleep = (ms) => new Promise((r) => setTimeout(r, ms));
const shoot = async (path) => {
  for (let i = 0; i < 3; i++) {
    try { await page.screenshot({ path }); return true; }
    catch (e) { console.log("SHOT_RETRY", path.split("/").pop(), String(e).slice(0, 90)); await realSleep(1500); }
  }
  return false;
};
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
const inspectGen = () => page.evaluate(() => {
  const g = document.querySelector("#testGenerating");
  if (!g) return { missing: true, url: location.pathname };
  const vw = innerWidth, vh = innerHeight, r = g.getBoundingClientRect();
  const els = [...g.querySelectorAll("*"), g].map(el => {
    const b = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return { sel: el.id ? "#" + el.id : "." + [...el.classList].slice(0, 2).join("."), top: Math.round(b.top), bottom: Math.round(b.bottom), right: Math.round(b.right), h: Math.round(b.height), pos: cs.position, ov: cs.overflowY, transformed: cs.transform !== "none" };
  }).filter(e => e.bottom > vh + 1 || e.right > vw + 1 || e.top < -1);
  const main = g.querySelector(".gen-main") ? g.querySelector(".gen-main").getBoundingClientRect() : null;
  return {
    vw, vh, url: location.pathname, clientH: g.clientHeight, scrollH: g.scrollHeight, scrollW: g.scrollWidth, clientW: g.clientWidth,
    overlayBottom: Math.round(r.bottom), bodyScrollH: document.documentElement.scrollHeight, bodyClientH: document.documentElement.clientHeight,
    main: main ? { top: Math.round(main.top), bottom: Math.round(main.bottom), h: Math.round(main.height) } : null,
    auras: [...g.querySelectorAll(".gen-aura")].map(e => { const b = e.getBoundingClientRect(); return { cls: e.className, top: Math.round(b.top), bottom: Math.round(b.bottom), left: Math.round(b.left), right: Math.round(b.right) }; }),
    outliers: els.slice(0, 18),
    pct: (document.querySelector("#genProgressPct") || {}).textContent, title: (document.querySelector("#genTitle") || {}).textContent,
    stage: (document.querySelector("#genMeterStage") || {}).textContent, steps: [...document.querySelectorAll("#genSteps .gen-step")].map(s => s.className)
  };
});
await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await page.goto(BASE + "/Auth/Login?demo=admin&returnUrl=/Mbti");
await page.waitForFunction(() => !!document.querySelector("#landingStatus .e-status-card"), undefined, { timeout: 20000 });
await realSleep(600);

// ---------- desktop session ----------
let cr = await api("POST", "/api/mbti/sessions", { mode: "ai", consent: true, targetMinutes: 30 });
let pid = cr.publicId;
console.log("CREATED_DESKTOP", pid, cr.planned, cr.minEarlyFinish);
await answerN(pid, 14);
await page.goto(BASE + "/Mbti/Test/" + pid);
await page.waitForFunction(() => document.querySelectorAll(".test-option").length === 5 && document.querySelector("#testQuestionText").textContent.trim().length > 0, undefined, { timeout: 20000 });
await realSleep(1500);
console.log("READY_DESKTOP", JSON.stringify(await page.evaluate(() => ({ prog: document.querySelector("#testProgressLabel").textContent, earlyHidden: document.querySelector("#testEarlyFinish").hidden, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth }))));
await page.evaluate(() => { window.confirm = () => true; });
await page.evaluate(() => document.querySelector("#testEarlyFinish").click());
await realSleep(650);
console.log("GEN_DESKTOP_650", JSON.stringify(await inspectGen(), null, 2));
await shoot(SHOTS + "qa-ai30-13-generating-desktop-650ms.png");
await page.waitForFunction(() => location.pathname.startsWith("/Mbti/Report/"), undefined, { timeout: 30000 });
await realSleep(1600);
console.log("REPORT_DESKTOP", JSON.stringify(await page.evaluate(() => ({ url: location.pathname, h1: (document.querySelector(".report-hero h1") || {}).textContent || "", engineBadge: [...document.querySelectorAll(".report-hero__badge, .report-tag, .report-hero .e-chip")].map(e => e.textContent.trim()).filter(Boolean).slice(0, 8), overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, hasCue: !!document.querySelector(".e-scroll-cue.is-visible") }))));
await shoot(SHOTS + "qa-ai30-09-report.png");
console.log("DELETE_DESKTOP", pid, (await page.fetch(BASE + "/api/mbti/admin/session/" + pid, { method: "DELETE" })).status);

// ---------- mobile session ----------
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 1, mobile: true });
cr = await api("POST", "/api/mbti/sessions", { mode: "ai", consent: true, targetMinutes: 30 });
pid = cr.publicId;
console.log("CREATED_MOBILE", pid, cr.planned, cr.minEarlyFinish);
await answerN(pid, 14);
await page.goto(BASE + "/Mbti/Test/" + pid);
await page.waitForFunction(() => document.querySelectorAll(".test-option").length === 5 && document.querySelector("#testQuestionText").textContent.trim().length > 0, undefined, { timeout: 20000 });
await realSleep(1500);
console.log("READY_MOBILE", JSON.stringify(await page.evaluate(() => ({ prog: document.querySelector("#testProgressLabel").textContent, earlyHidden: document.querySelector("#testEarlyFinish").hidden, overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth, earlyRect: (() => { const r = document.querySelector("#testEarlyFinish").getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; })() }))));
await page.evaluate(() => { window.confirm = () => true; });
await page.evaluate(() => document.querySelector("#testEarlyFinish").click());
await realSleep(650);
console.log("GEN_MOBILE_650", JSON.stringify(await inspectGen(), null, 2));
await shoot(SHOTS + "qa-ai30-10-generating-mobile-650ms.png");
await page.waitForFunction(() => location.pathname.startsWith("/Mbti/Report/"), undefined, { timeout: 30000 });
await realSleep(1600);
console.log("REPORT_MOBILE", JSON.stringify(await page.evaluate(() => ({ url: location.pathname, h1: (document.querySelector(".report-hero h1") || {}).textContent || "", overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth }))));
await shoot(SHOTS + "qa-ai30-12-report-mobile.png");
console.log("DELETE_MOBILE", pid, (await page.fetch(BASE + "/api/mbti/admin/session/" + pid, { method: "DELETE" })).status);
