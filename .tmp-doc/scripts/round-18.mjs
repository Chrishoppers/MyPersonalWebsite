const task = await useTaskSpace("star-registration-manual");
const page = task.page("p1");
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
const res = await page.fetch("http://127.0.0.1:5091/Captcha/Index?r=" + Date.now());
const texts = [...res.body.matchAll(/<text\b[^>]*>([\s\S]*?)<\/text>/g)].map(m => m[1].trim()).filter(Boolean);
const chars = texts.filter((c, i) => i % 2 === 0);
const code = chars.join("");
console.log({status:res.status, texts, code, len:code.length});
await page.fill("loc=css:input[name='username']", "chen_yu");
await page.fill("loc=css:input[name='email']", "chen.yu@example.com");
await page.fill("loc=css:input[name='password']", "Star@2026!Pass");
await page.setInputFiles("loc=css:#avatarInput", ["C:/Users/CSH/Desktop/1/wwwroot/images/avatar.jpg"]);
await page.fill("loc=css:input[name='svgCaptcha']", code);
await page.click("#submitBtn");
try {
  await page.waitForFunction(() => location.pathname.includes("VerifyEmail"), undefined, { timeout: 10000 });
} catch (e) {
  console.log("no verify navigation", await page.url());
}
await new Promise(r => setTimeout(r, 700));
console.log("after submit", await page.url(), await page.title());
console.log(await page.evaluate(() => document.body.innerText.slice(0,2000)));
console.log(await page.screenshot({ path: "C:/Users/CSH/Desktop/1/.tmp-doc/shots/raw/verify-initial.png" }));
