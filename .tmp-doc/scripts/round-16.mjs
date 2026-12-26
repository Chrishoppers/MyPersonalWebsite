const task = await useTaskSpace("star-registration-manual");
const page = task.page("p1");
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await page.fill("loc=css:input[name='username']", "chen_yu");
await page.fill("loc=css:input[name='email']", "chen.yu@example.com");
await page.fill("loc=css:input[name='password']", "Star@2026!Pass");
await page.setInputFiles("loc=css:#avatarInput", ["C:/Users/CSH/Desktop/1/wwwroot/images/avatar.jpg"]);
await page.fill("loc=css:input[name='svgCaptcha']", "V3RE2");
await page.click("#submitBtn");
try {
  await page.waitForFunction(() => location.pathname.includes("VerifyEmail"), undefined, { timeout: 10000 });
} catch (e) {
  console.log("no verify navigation", await page.url());
}
await new Promise(r => setTimeout(r, 500));
console.log("after submit", await page.url(), await page.title());
console.log(await page.evaluate(() => document.body.innerText.slice(0,2000)));
console.log(await page.screenshot({ path: "C:/Users/CSH/Desktop/1/.tmp-doc/shots/raw/after-register.png" }));
