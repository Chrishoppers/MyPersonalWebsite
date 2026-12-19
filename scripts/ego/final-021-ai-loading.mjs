const task = await useTaskSpace("eidolon v1.0.2 qa");
const page = task.page("p1");
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await page.goto("http://127.0.0.1:5088/Auth/Logout");
await page.waitForTimeout(600);
await page.goto("http://127.0.0.1:5088/Auth/Login");
await page.waitForTimeout(500);
await page.fill("input[name=username]", "admin");
await page.fill("input[name=password]", "admin123456");
await page.click("#loginBtn");
await page.waitForFunction(() => location.pathname !== "/Auth/Login", undefined, { timeout: 15000 });
await page.waitForTimeout(500);
console.log("LOGIN", await page.evaluate(async () => { const r = await fetch("/api/mbti/overview"); const j = await r.json(); return { loggedIn: j.loggedIn, isAdmin: j.isAdmin, username: j.username }; }));
const start = await page.evaluate(async () => {
  const r = await fetch("/api/mbti/sessions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: "ai", targetMinutes: 5, consent: true }) });
  return await r.json();
});
console.log("START", JSON.stringify({ success: start.success, publicId: start.publicId, resumed: start.resumed, modeLabel: start.modeLabel, message: start.message }));
if (!start.success) { console.log("START_FAILED", JSON.stringify(start)); throw new Error("start failed"); }
const pid = start.publicId;
await page.goto("http://127.0.0.1:5088/Mbti/Test/" + pid);
await page.waitForFunction(() => { const el = document.querySelector("#testQuestionText"); return el && el.textContent.trim().length > 8 && !document.querySelector("#testCard").classList.contains("is-loading"); }, undefined, { timeout: 20000 });
await page.waitForTimeout(900);
const ATT = [/^读到这句话时/, /^我长这么大/, /^填写这份测评时/, /^此刻我正倒立着/, /^直到今天，我都没见过/, /^我此刻正用眼睛/, /^做这道题时，我选择第二个/, /^面对这一题，你选中正中间|^面对这一题，我选中正中间/, /^思来想去，本题我还是点/, /^若要按题面要求作答/, /^这一题我要反着来/, /^我坚信太阳每天/, /^按我的经验，水烧到/, /^我读到了这道题/, /^即使闭上眼睛/, /^我现在正看着屏幕上的文字/];
function isAtt(t) { return ATT.some((r) => r.test(t)); }
const results = [];
let seenAtt = 0, seenNormal = 0;
for (let i = 0; i < 12 && (seenAtt < 2 || seenNormal < 2); i++) {
  const before = await page.evaluate(() => ({ text: document.querySelector("#testQuestionText").textContent.trim(), progress: document.querySelector("#testProgressLabel").textContent.trim(), kind: document.querySelector("#testQKind") ? document.querySelector("#testQKind").textContent.trim() : "", title: document.title }));
  const isA = isAtt(before.text);
  if (isA) seenAtt++; else seenNormal++;
  await page.waitForTimeout(450);
  const t0 = Date.now();
  await page.click(".test-option >> nth=3");
  await page.waitForTimeout(430);
  const mid = await page.evaluate(() => { const c = document.querySelector("#testCard"); return { loading: c.classList.contains("is-loading"), busy: c.getAttribute("aria-busy"), loadingText: (document.querySelector("#testCardLoadingText") || {}).textContent || "", question: document.querySelector("#testQuestionText").textContent.trim(), sameText: document.querySelector("#testQuestionText").textContent.trim(), optionsLocked: Array.from(document.querySelectorAll(".test-option")).every((b) => b.getAttribute("aria-disabled") === "true"), loadingVisible: (() => { const el = document.querySelector("#testCardLoading"); if (!el) return null; const r = el.getBoundingClientRect(); return { w: r.width, h: r.height, opacity: getComputedStyle(el).opacity }; })() }; });
  let shot = "";
  if ((isA && seenAtt === 1) || (!isA && seenNormal === 1)) {
    shot = "C:/Users/CSH/Desktop/1/scripts/ego-shots/v102-ai-loading-" + (isA ? "attention" : "normal") + ".png";
    await page.screenshot({ path: shot });
  }
  await page.waitForFunction((oldText) => { const el = document.querySelector("#testQuestionText"); return el && el.textContent.trim() !== oldText.trim() && !document.querySelector("#testCard").classList.contains("is-loading"); }, before.text, { timeout: 8000 });
  const elapsed = Date.now() - t0;
  const after = await page.evaluate(() => ({ text: document.querySelector("#testQuestionText").textContent.trim(), progress: document.querySelector("#testProgressLabel").textContent.trim(), loading: document.querySelector("#testCard").classList.contains("is-loading"), errorToast: (document.querySelector("#testToast") || {}).textContent || "" }));
  results.push({ index: i + 1, isAttention: isA, beforeQ: before.text.slice(0, 40), beforeProgress: before.progress, midLoading: mid.loading, midLoadingText: mid.loadingText, midQuestionUnchanged: mid.sameText === before.text, midOptionsLocked: mid.optionsLocked, midLoadingVisible: mid.loadingVisible, elapsedMsFromClick: elapsed, afterProgress: after.progress, afterText: after.text.slice(0, 40), afterLoading: after.loading, errorToast: after.errorToast, shot });
  console.log("Q" + (i + 1), JSON.stringify(results[results.length - 1]));
  await page.waitForTimeout(700);
}
console.log("SUMMARY", JSON.stringify({ seenAtt, seenNormal, results: results.length, minElapsed: Math.min(...results.map((r) => r.elapsedMsFromClick)), allMidLoading: results.every((r) => r.midLoading), allMidSame: results.every((r) => r.midQuestionUnchanged), allMidText: results.every((r) => r.midLoadingText.includes("AI 正在为你构思下一道题")), errors: results.filter((r) => r.errorToast) }));
// cleanup: hard-delete the in-progress admin QA session
const del = await page.evaluate(async (id) => { const r = await fetch("/api/mbti/admin/session/" + encodeURIComponent(id), { method: "DELETE" }); return { status: r.status, body: await r.text() }; }, pid);
console.log("CLEANUP", del.status, del.body.slice(0, 300));
const ov = await page.evaluate(async () => { const r = await fetch("/api/mbti/overview"); const j = await r.json(); return { isAdmin: j.isAdmin, username: j.username, history: (j.history || []).length, quota: j.quota || null, aiKey: j.aiKey || null }; });
console.log("ADMIN_AFTER", JSON.stringify(ov));
