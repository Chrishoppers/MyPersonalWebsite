const task = await createTaskSpace("eidolon ai30 state probe");
const page = task.page("p1");
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });
try {
  await page.goto("http://127.0.0.1:5095/Mbti");
  await new Promise(r => setTimeout(r, 2500));
  console.log(JSON.stringify(await page.evaluate(() => ({
    href: location.href, title: document.title, ready: document.readyState,
    h1: (document.querySelector("h1") || {}).textContent || "",
    landingStatus: !!document.querySelector("#landingStatus"), statusCard: !!document.querySelector(".e-status-card"), heroStart: !!document.querySelector("#heroStartBtn"),
    modes: !!document.querySelector("#modes"), links: [...document.querySelectorAll("a[href*='Auth/Login'], a[href*='mbti'], a[href*='Mbti']")].slice(0, 10).map(a => a.textContent.trim().slice(0, 20) + " -> " + a.getAttribute("href")),
    bodyLen: document.body.innerText.length, body: document.body.innerText.slice(0, 180)
  })), null, 2));
  await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/qa-current-5095-landing.png" });
} catch (e) { console.log("ERR", String(e).slice(0, 500)); }
