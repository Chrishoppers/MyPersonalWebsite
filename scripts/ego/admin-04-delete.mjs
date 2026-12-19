const task = await useTaskSpace("eidolon visual qa");
const page = task.page("p1");
await page.cdp("Emulation.clearDeviceMetricsOverride");
await page.goto("http://127.0.0.1:5088/Auth/Login?demo=admin&returnUrl=/Admin/Mbti");
await page.waitForFunction(() => location.pathname === "/Admin/Mbti" && !!document.querySelector("#mbtiAdmin"), undefined, { timeout: 20000 });
await page.waitForFunction(() => {
  const g = document.querySelector("#mbtaGeneratedAt");
  return !!g && g.innerText.trim() !== "—" && g.innerText.trim().length > 4;
}, undefined, { timeout: 25000 });
await page.waitForTimeout(700);

const created = await page.fetch("/api/mbti/sessions", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ mode: "ai", targetMinutes: 5, consent: true }),
  timeout: 10000,
});
console.log("CREATE", created.status, created.body.slice(0, 220));
const pid = JSON.parse(created.body).publicId;
await page.goto("http://127.0.0.1:5088/Admin/Mbti?session=" + pid);
await page.waitForFunction(() => {
  const l = document.querySelector("#mbtaDrawerLayer");
  const d = document.querySelector("#mbtaDrawerInner");
  return l && !l.hidden && d && d.innerText.includes("ASSESSMENT RECORD");
}, undefined, { timeout: 20000 });
await page.waitForTimeout(1200);
console.log("DRAWER_BUTTONS", await page.evaluate(() => ({
  deleteBtn: document.querySelector("#mbtaDeleteBtn")?.innerText,
  actions: [...document.querySelectorAll("#mbtaDrawerInner .mbta-drawer-actions button, #mbtaDrawerInner .mbta-drawer-actions a")].map(e => e.innerText.replace(/\s+/g, " ").trim()),
})));
await page.click("#mbtaDeleteBtn");
await page.waitForFunction(() => {
  const m = document.querySelector("#mbtaConfirmModal");
  return m && !m.hidden && m.classList.contains("mbta-is-open");
}, undefined, { timeout: 5000 });
await page.waitForTimeout(450);
console.log("CONFIRM", await page.evaluate(() => ({
  title: document.querySelector("#mbtaConfirmTitle")?.innerText,
  msg: document.querySelector("#mbtaConfirmMsg")?.innerText.replace(/\s+/g, " ").slice(0, 300),
  ok: document.querySelector("#mbtaConfirmOk")?.innerText,
})));
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/admin-confirm-delete.png" }));
await page.click("#mbtaConfirmOk");
await page.waitForFunction(() => document.querySelector("#mbtaDrawerLayer")?.hidden === true, undefined, { timeout: 15000 });
await page.waitForTimeout(1500);
console.log("AFTER_DELETE", await page.evaluate(() => ({
  toasts: [...document.querySelectorAll(".mbta-toast")].map(t => t.innerText.replace(/\s+/g, " ")),
  rows: [...document.querySelectorAll("#mbtaPanel-overview .mbta-recent-row")].length,
  url: location.href,
})));
const det = await page.fetch("/api/mbti/admin/session/" + pid);
console.log("DETAIL", det.status, det.body.slice(0, 160));
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/admin-after-delete.png" }));
