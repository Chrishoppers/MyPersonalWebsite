const task = await createTaskSpace("eidolon ai30 gen shot final");
const page = task.page("p1");
const BASE = "http://127.0.0.1:5095";
const SHOTS = "C:/Users/CSH/Desktop/1/scripts/ego-shots/";
const realSleep = (ms) => new Promise((r) => setTimeout(r, ms));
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
const metrics = () => page.evaluate(() => {
  const g = document.querySelector("#testGenerating");
  if (!g) return { missing: true, url: location.pathname };
  return {
    url: location.pathname, overlay: { sw: g.scrollWidth, cw: g.clientWidth, sh: g.scrollHeight, ch: g.clientHeight, hidden: g.hidden },
    pct: (document.querySelector("#genProgressPct") || {}).textContent, stage: (document.querySelector("#genMeterStage") || {}).textContent,
    activeStep: [...document.querySelectorAll("#genSteps .gen-step")].findIndex(s => s.classList.contains("is-active")),
    bodyOverflow: document.body.style.overflow, scrollbars: g.scrollWidth > g.clientWidth || g.scrollHeight > g.clientHeight
  };
});
async function run(label, w, h, mobile) {
  await page.goto(BASE + "/Auth/Login?demo=admin&returnUrl=/Mbti");
  await page.waitForFunction(() => !!document.querySelector("#landingStatus .e-status-card"), undefined, { timeout: 20000 });
  await page.cdp("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile });
  const cr = await api("POST", "/api/mbti/sessions", { mode: "ai", consent: true, targetMinutes: 30 });
  const pid = cr.publicId;
  console.log("SID", label, pid);
  await answerN(pid, 14);
  await page.goto(BASE + "/Mbti/Test/" + pid);
  await page.waitForFunction(() => document.querySelectorAll(".test-option").length === 5 && document.querySelector("#testQuestionText").textContent.trim().length > 0, undefined, { timeout: 20000 });
  await realSleep(1300);
  await page.evaluate(() => {
    window.confirm = () => true;
    window.__fxHold = { orig: window.setTimeout, held: [] };
    window.setTimeout = function (fn, ms) {
      if (typeof fn === "function" && ms >= 1000) { window.__fxHold.held.push([fn, ms]); return 0; }
      return window.__fxHold.orig(fn, ms);
    };
  });
  await page.evaluate(() => document.querySelector("#testEarlyFinish").click());
  await realSleep(650);
  console.log("AT650", label, JSON.stringify(await metrics()));
  try { await page.screenshot({ path: SHOTS + `qa-ai30-13-generating-${label}-650ms.png` }); } catch (e) { console.log("SHOT650_ERR", String(e).slice(0, 150)); }
  await realSleep(1150);
  console.log("AT1900", label, JSON.stringify(await metrics()));
  try { await page.screenshot({ path: SHOTS + `qa-ai30-14-generating-${label}-1900ms.png` }); } catch (e) { console.log("SHOT1900_ERR", String(e).slice(0, 150)); }
  // release the held navigation timer, go to report
  await page.evaluate(() => { window.setTimeout = window.__fxHold.orig; window.__fxHold.held.forEach(([fn, ms]) => fn()); });
  await page.waitForFunction(() => location.pathname.startsWith("/Mbti/Report/"), undefined, { timeout: 30000 });
  await realSleep(1400);
  console.log("REPORT", label, JSON.stringify(await page.evaluate(() => ({ url: location.pathname, h1: (document.querySelector(".report-hero h1") || {}).textContent || "", overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth }))));
  try { await page.screenshot({ path: SHOTS + `qa-ai30-09-report-${label}.png` }); } catch (e) { console.log("REPORT_SHOT_ERR", String(e).slice(0, 150)); }
  console.log("DELETE", label, (await page.fetch(BASE + "/api/mbti/admin/session/" + pid, { method: "DELETE" })).status);
}
await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });
await run("desktop", 1440, 900, false);
await run("mobile", 390, 844, true);
await page.goto(BASE + "/Mbti");
