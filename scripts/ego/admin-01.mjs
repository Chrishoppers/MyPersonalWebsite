const task = await useTaskSpace("eidolon visual qa");
const page = task.page("p1");
await page.goto("http://127.0.0.1:5088/Auth/Login?demo=admin&returnUrl=/Admin/Mbti");
await page.waitForFunction(() => location.pathname === "/Admin/Mbti" && !!document.querySelector("#mbtiAdmin"), undefined, { timeout: 20000 });
await page.waitForFunction(() => {
  const g = document.querySelector("#mbtaGeneratedAt");
  return !!g && g.innerText.trim() !== "—" && g.innerText.trim().length > 4;
}, undefined, { timeout: 25000 });
await page.waitForTimeout(1800);
const info = await page.evaluate(() => ({
  url: location.href,
  title: document.title,
  generatedAt: document.querySelector("#mbtaGeneratedAt")?.innerText,
  tabs: [...document.querySelectorAll("[data-mbta-tab]")].map(t => t.innerText.replace(/\s+/g, " ").trim()),
  overflow: { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth },
  toasts: document.querySelector("#mbtaToasts")?.innerText,
  panels: [...document.querySelectorAll(".mbta-panel")].map(p => p.id + ":" + (p.hidden ? "hidden" : "shown")),
  bodyStart: document.querySelector("#mbtaPanel-overview")?.innerText.replace(/\s+/g, " ").slice(0, 900),
  errors: [...document.querySelectorAll(".mbta-inline-warn, .mbta-state-error, [role=alert]")].map(e => e.innerText.slice(0, 160)).slice(0, 6),
}));
console.log(JSON.stringify(info, null, 2));
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/admin-overview.png" }));
await page.evaluate(() => window.scrollBy(0, 520));
await page.waitForTimeout(900);
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/admin-overview-2.png" }));
