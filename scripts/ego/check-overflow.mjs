const task = await useTaskSpace("eidolon visual qa");
const page = task.page("p1");
await page.cdp("Network.clearBrowserCache");
await page.reload();
await page.waitForFunction(() => {
  const el = document.querySelector("#landingStatus");
  return !!el && !!el.querySelector(".e-status-guest, .e-status-card");
}, undefined, { timeout: 15000 });
const info = await page.evaluate(() => {
  const w = window.innerWidth;
  const rect = (sel) => { const el = document.querySelector(sel); if (!el) return null; const r = el.getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width) }; };
  const offenders = [...document.querySelectorAll("body *")].filter(el => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && r.right > w + 1 && cs.position !== "fixed" && !el.closest(".e-type-marquee") && !el.closest(".e-ambient");
  }).slice(0, 15).map(el => ({ tag: el.tagName, cls: (el.className || "").toString().slice(0, 70), right: Math.round(el.getBoundingClientRect().right), left: Math.round(el.getBoundingClientRect().left), w: Math.round(el.getBoundingClientRect().width) }));
  return {
    innerWidth: w, docClientWidth: document.documentElement.clientWidth, scrollWidth: document.documentElement.scrollWidth,
    body: rect("body"), main: rect("main"), page: rect(".eidolon-page"), container: rect(".eidolon-container"),
    pageMargin: getComputedStyle(document.querySelector(".eidolon-page")).margin,
    pagePadding: getComputedStyle(document.querySelector(".eidolon-page")).padding,
    offenders
  };
});
console.log(JSON.stringify(info, null, 2));
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/landing-guest-v2.png" }));
