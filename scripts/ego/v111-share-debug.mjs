let task;
try { task = await useTaskSpace("eidolon answer progress qa"); } catch (e) { task = await createTaskSpace("eidolon share domain qa 2"); }
const page = task.page("p1");
await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
try { await page.goto("http://127.0.0.1:5088/Auth/Login?demo=admin&returnUrl=/Mbti/Report/9f772944e09c4833986fb753cbb33e94"); } catch (e) { console.log("GOTO_WARN", e.message); }
await page.waitForTimeout(3500);
console.log("DEBUG", JSON.stringify(await page.evaluate(() => ({
  url: location.href, title: document.title,
  reportPage: !!document.querySelector("#reportPage"),
  ids: [...document.querySelectorAll("[id]")].map(e => e.id).filter(x => /copy|share|report/i.test(x)).slice(0, 30),
  buttons: [...document.querySelectorAll("button,a")].map(b => ({ id: b.id, text: (b.textContent || "").trim().slice(0, 40), share: b.getAttribute("data-share") })).filter(x => /分享|复制/.test(x.text) || x.share),
  bodyStart: document.body.innerText.slice(0, 500),
  errorPage: !!document.querySelector(".exception, .error, h1:not(.report-hero__title)")
})), null, 2));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/v111-share-debug.png" });
