const task = await useTaskSpace("star-registration-manual");
const page = task.page("p1");
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await page.evaluate(() => window.scrollTo(0, 0));
await page.fill("loc=css:input[name='password']", "Star@2026!Pass");
await page.fill("loc=css:input[name='confirmPassword']", "Star@2026!Pass");
await page.setInputFiles("loc=css:#avatarInput", ["C:/Users/CSH/Desktop/1/wwwroot/images/avatar.jpg"]);
await page.waitForFunction(() => { const el = document.querySelector("#avatarPreview, .eui-avatar-preview, [data-avatar-preview]"); return document.body.innerText.includes("avatar.jpg") || (el && el.querySelector("img")); }, undefined, { timeout: 5000 }).catch(() => {});
console.log(await page.screenshot({ path: "C:/Users/CSH/Desktop/1/.tmp-doc/shots/raw/invite-filled-desktop.png" }));
console.log(await page.evaluate(() => ({
 scrollH: document.documentElement.scrollHeight,
 files: document.querySelector("#avatarInput")?.files?.length,
 filenameText: document.body.innerText.match(/[^\n]*avatar\.jpg[^\n]*/g),
 passwordLength: document.querySelector("input[name=password]")?.value.length,
 confirmLength: document.querySelector("input[name=confirmPassword]")?.value.length,
 imgs: [...document.querySelectorAll("img")].map(i => ({src:i.src, cls:i.className, r:i.getBoundingClientRect().toJSON()})).filter(i=>i.r.width>20)
})));
