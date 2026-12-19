const task = await createTaskSpace("eidolon contact email verify");
const page = task.page("p1");
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
await page.cdp("Network.setCacheDisabled", { cacheDisabled: true });
await page.goto("http://127.0.0.1:5088/Auth/Login?demo=demo&returnUrl=/Mbti/Privacy");
await page.waitForSelector(".mbti-legal");
await page.waitForTimeout(1700);
const info = await page.evaluate(() => ({
  path: location.pathname,
  mailLinks: [...document.querySelectorAll('.mbti-legal a[href^="mailto:"]')].map(a => a.getAttribute("href")),
  oldCount: (document.body.innerText.match(/2908685235@qq\.com/g) || []).length,
  newCount: (document.body.innerText.match(/chris_hopper@qq\.com/g) || []).length,
  meta: [...document.querySelectorAll(".ml-meta-v")].map(e => e.innerText).filter(t => t.includes("@")),
  overflow: document.documentElement.scrollWidth === document.documentElement.clientWidth,
  fx: !!window.__eidolonFXLoaded,
}));
console.log("PRIVACY_EMAIL", JSON.stringify(info, null, 2));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/email-privacy-top.png" });

await page.goto("http://127.0.0.1:5088/Mbti/Disclaimer");
await page.waitForSelector(".mbti-legal");
await page.waitForTimeout(1200);
console.log("DISCLAIMER_EMAIL", JSON.stringify(await page.evaluate(() => ({
  oldCount: (document.body.innerText.match(/2908685235@qq\.com/g) || []).length,
  newCount: (document.body.innerText.match(/chris_hopper@qq\.com/g) || []).length,
  mailLinks: [...document.querySelectorAll('.mbti-legal a[href^="mailto:"]')].map(a => a.getAttribute("href")),
})), null, 2));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/email-disclaimer-top.png" });
