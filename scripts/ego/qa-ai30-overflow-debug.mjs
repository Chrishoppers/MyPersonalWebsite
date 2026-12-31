const task = await useTaskSpace("eidolon ai30 generating qa 4");
const page = task.page("p1");
const BASE = "http://127.0.0.1:5095";
const realSleep = (ms) => new Promise((r) => setTimeout(r, ms));
// clean the crashed run's completed session if still present
try {
  const cur = await page.evaluate(() => location.pathname);
  if (cur.startsWith("/Mbti/Report/")) {
    const id = cur.split("/").pop();
    const rr = await page.fetch(BASE + "/api/mbti/admin/session/" + id, { method: "DELETE" });
    console.log("CLEAN_PREV", id, rr.status);
  }
} catch (e) { console.log("CLEAN_PREV_ERR", String(e).slice(0, 200)); }
await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
if (!(await page.evaluate(() => location.pathname.includes("/Admin") || location.pathname === "/Mbti" || location.pathname === "/"))) {
  await page.goto(BASE + "/Auth/Login?demo=admin&returnUrl=/Mbti");
}
const api = async (method, path, body) => {
  const r = await page.fetch(BASE + path, { method, headers: { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  try { return JSON.parse(r.body); } catch (e) { return { raw: r.body }; }
};
const cr = await api("POST", "/api/mbti/sessions", { mode: "ai", consent: true, targetMinutes: 30 });
const pid = cr.publicId;
console.log("SID", pid);
const vals = [4, 2, 5, 1, 3];
for (let i = 0; i < 14; i++) {
  const st = await api("GET", `/api/mbti/sessions/${pid}/state`);
  if (st.done) break;
  const rr = await api("POST", `/api/mbti/sessions/${pid}/answer`, { questionId: st.question.id, value: vals[i % 5], clientMs: 900 });
  if (!rr.success) { console.log("ANSWER_ERR", JSON.stringify(rr).slice(0, 300)); break; }
}
await page.goto(BASE + "/Mbti/Test/" + pid);
await page.waitForFunction(() => document.querySelectorAll(".test-option").length === 5 && document.querySelector("#testQuestionText").textContent.trim().length > 0, undefined, { timeout: 20000 });
await realSleep(1400);
await page.evaluate(() => { window.confirm = () => true; });
await page.evaluate(() => document.querySelector("#testEarlyFinish").click());
await realSleep(650);
const report = await page.evaluate(() => {
  const g = document.querySelector("#testGenerating");
  if (!g) return { missing: true };
  const out = { overlay: { sw: g.scrollWidth, cw: g.clientWidth, sh: g.scrollHeight, ch: g.clientHeight, st: g.scrollTop, sl: g.scrollLeft } };
  out.direct = [...g.children].map(el => { const b = el.getBoundingClientRect(); const cs = getComputedStyle(el); return { cls: el.className, id: el.id, rect: [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)], sw: el.scrollWidth, cw: el.clientWidth, sh: el.scrollHeight, ch: el.clientHeight, pos: cs.position, ov: cs.overflowX + "/" + cs.overflowY, tr: cs.transform }; });
  out.scrollers = [...g.querySelectorAll("*"), g].map(el => { const cs = getComputedStyle(el); return { el, sw: el.scrollWidth, cw: el.clientWidth, sh: el.scrollHeight, ch: el.clientHeight, cls: (el.id ? "#" + el.id : "." + [...el.classList].slice(0, 2).join(".")) }; }).filter(x => x.sw > x.cw + 1 || x.sh > x.ch + 1).map(x => ({ cls: x.cls, sw: x.sw, cw: x.cw, sh: x.sh, ch: x.ch }));
  // which top-level/known groups, when hidden, make overlay stop overflowing?
  out.tests = {};
  const candidates = [".gen-sky", ".gen-aura", ".gen-grid", ".gen-topbar", ".gen-main", ".gen-stage", ".gen-steps", ".gen-progress", ".gen-telemetry", ".gen-footnote"];
  const prev = {};
  for (const sel of candidates) {
    const els = [...g.querySelectorAll(sel)];
    els.forEach(el => { prev[sel] = els.map(e => e.style.display); el.style.display = "none"; });
    out.tests[sel] = { sw: g.scrollWidth, sh: g.scrollHeight };
    els.forEach((el, i) => { el.style.display = prev[sel][i]; });
  }
  // candidate individual children of gen-main and gen-stage
  out.stageChildren = [...(g.querySelector(".gen-stage") || { children: [] }).children].map(el => el.className || el.id);
  out.tests2 = {};
  for (const sel of [".gen-orbits", ".gen-orbit", ".gen-ring", ".gen-core", ".gen-halo", ".gen-sweep", ".gen-spark", ".gen-node", ".gen-dust", ".gen-scan", ".gen-title", ".gen-sub", ".gen-eyebrow", ".gen-divider"]) {
    const els = [...g.querySelectorAll(sel)];
    if (!els.length) continue;
    els.forEach(el => el.style.display = "none");
    out.tests2[sel] = { sw: g.scrollWidth, sh: g.scrollHeight };
    els.forEach(el => el.style.display = "");
  }
  // pseudo-element computed
  for (const ps of ["::before", "::after"]) {
    const c = getComputedStyle(g, ps);
    out["pseudo" + ps] = { content: c.content, pos: c.position, inset: c.top + "," + c.right + "," + c.bottom + "," + c.left, w: c.width, h: c.height, transform: c.transform };
  }
  return out;
});
console.log(JSON.stringify(report, null, 2));
// let report finish then clean up
await page.waitForFunction(() => location.pathname.startsWith("/Mbti/Report/"), undefined, { timeout: 30000 });
console.log("REPORTED", await page.evaluate(() => location.pathname));
const del = await page.fetch(BASE + "/api/mbti/admin/session/" + pid, { method: "DELETE" });
console.log("DELETE", del.status);
await page.goto(BASE + "/Mbti");
