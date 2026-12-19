const task = await useTaskSpace("eidolon visual qa");
const page = task.page("p1");
await page.goto("http://127.0.0.1:5088/Mbti/Me");
await page.waitForFunction(() => {
  const c = document.querySelector("#meContent");
  return !!c && !c.hidden && !!document.querySelector("#meIdentity")?.innerText.trim();
}, undefined, { timeout: 15000 });
await page.waitForTimeout(1000);
console.log("BEFORE", await page.evaluate(() => ({ vis: document.querySelector("#meVisibility")?.value, busy: window.__dummy })));
// attach a debug listener to see if change fires
await page.evaluate(() => {
  window.__changeLog = [];
  document.getElementById("meContent").addEventListener("change", (e) => { window.__changeLog.push({ id: e.target.id, value: e.target.value, t: Date.now() }); }, true);
});
await page.selectOption("#meVisibility", "private");
await page.waitForTimeout(2200);
const after = await page.evaluate(() => ({ vis: document.querySelector("#meVisibility")?.value, changeLog: window.__changeLog, toasts: [...document.querySelectorAll(".e-toast")].map(t => t.innerText) }));
console.log("AFTER_PRIVATE", after);
const ov = await page.fetch("/api/mbti/overview");
try { const j = JSON.parse(ov.body); console.log("API_PROFILE", j.profile); } catch(e) { console.log("OV_RAW", ov.body.slice(0,300)); }
await page.selectOption("#meVisibility", "public");
await page.waitForTimeout(1600);
console.log("AFTER_PUBLIC", await page.evaluate(() => ({ vis: document.querySelector("#meVisibility")?.value, toasts: [...document.querySelectorAll(".e-toast")].map(t => t.innerText) })));
