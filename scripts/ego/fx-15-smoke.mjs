const task = await useTaskSpace("eidolon aura visual qa");
const page = task.page("p1");
await page.goto("http://127.0.0.1:5088/Auth/Login?demo=demo&returnUrl=/Mbti");
await page.waitForFunction(() => !!document.querySelector("#landingStatus .e-status-card") && !!window.__eidolonFXLoaded, undefined, { timeout: 20000 });
await page.waitForTimeout(1500);
console.log("SMOKE_LANDING", JSON.stringify(await page.evaluate(() => ({
  fx: !!window.__eidolonFXLoaded, errs: window.__fxErrs || [], status: document.querySelector("#landingStatus .e-status-card")?.innerText.replace(/\s+/g, " ").slice(0, 120),
  canvas: document.querySelectorAll(".fx-constellation").length, tilts: document.querySelectorAll(".fx-tilt").length,
  overflow: document.documentElement.scrollWidth === document.documentElement.clientWidth,
})), null, 2));
await page.goto("http://127.0.0.1:5088/");
await page.waitForSelector("#eidolonHome");
await page.waitForTimeout(1600);
console.log("SMOKE_HOME", JSON.stringify(await page.evaluate(() => ({
  fx: !!window.__eidolonFXLoaded, errs: window.__fxErrs || [], cards: document.querySelectorAll("#eidolonHome .e-wall-card").length,
  canvas: document.querySelectorAll("#eidolonHome > .fx-constellation").length,
  overflow: document.documentElement.scrollWidth === document.documentElement.clientWidth,
})), null, 2));
const aboutHref = await page.evaluate(() => [...document.querySelectorAll("a")].map(a => a.getAttribute("href")).find(h => h && (h.includes("About") || h.includes("about"))));
console.log("ABOUT_HREF", aboutHref);
if (aboutHref) {
  await page.goto(new URL(aboutHref, "http://127.0.0.1:5088/").href);
  await page.waitForTimeout(700);
  console.log("SMOKE_OTHER", await page.evaluate(() => ({ path: location.pathname, title: document.title, fxOn: document.body.classList.contains("fx-on"), fxLoaded: !!window.__eidolonFXLoaded, canvas: document.querySelectorAll(".fx-constellation").length, aurora: document.querySelectorAll(".fx-aurora").length, bodyLen: document.body.innerText.length })));
}
