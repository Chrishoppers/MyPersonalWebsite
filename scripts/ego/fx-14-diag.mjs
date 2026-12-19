let task;
try { task = await useTaskSpace("eidolon aura visual qa"); } catch (e) { console.log("USE_FAIL", String(e)); task = await createTaskSpace("eidolon aura final check"); }
const page = task.page("p1");
await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });
await page.cdp("Page.addScriptToEvaluateOnNewDocument", { source: "window.__fxErrs=[]; window.addEventListener('error', function(e){ window.__fxErrs.push(String(e.message)+' @ '+(e.filename||'')+':'+(e.lineno||0)); });" });
await page.goto("http://127.0.0.1:5088/Mbti");
await page.waitForTimeout(2500);
console.log("DIAG", JSON.stringify(await page.evaluate(() => ({
  fx: !!window.__eidolonFXLoaded,
  errs: window.__fxErrs || [],
  loggedIn: !!document.querySelector("[data-logged-in='1']") || document.body.innerText.includes("欢迎回来"),
  hasStatusCard: !!document.querySelector(".e-status-card"),
  hasLandingStatus: !!document.querySelector("#landingStatus"),
  scripts: [...document.scripts].map(s => s.getAttribute("src")).filter(x => x && x.includes("eidolon")),
  links: [...document.querySelectorAll('link[rel="stylesheet"]')].map(l => l.getAttribute("href")).filter(x => x && x.includes("eidolon")),
  aurora: document.querySelectorAll(".fx-aurora").length,
  canvas: document.querySelectorAll(".fx-constellation").length,
  bodyClass: document.body.className,
  overflow: document.documentElement.scrollWidth === document.documentElement.clientWidth,
})), null, 2));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/fx-final-diag.png" });
