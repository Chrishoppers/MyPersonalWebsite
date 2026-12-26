const task = await useTaskSpace("star-registration-manual");
const page = task.page("p1");
await page.goto("http://127.0.0.1:5091/Auth/Logout");
await page.cdp("Emulation.setDeviceMetricsOverride", { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
await page.goto("http://127.0.0.1:5091/r/zVMD9SuaRV-Qkw");
console.log("invite url", await page.url());
await page.evaluate(() => window.scrollTo(0, 0));
console.log(await page.screenshot({ path: "C:/Users/CSH/Desktop/1/.tmp-doc/shots/raw/invite-top.png" }));
console.log(await page.evaluate(() => ({
 scrollH: document.documentElement.scrollHeight,
 inputs: [...document.querySelectorAll("input,textarea,button")].map(e => ({tag:e.tagName,type:e.type,name:e.name,id:e.id,cls:e.className,placeholder:e.placeholder,aria:e.getAttribute("aria-label"),text:e.innerText?.slice(0,60)})),
 forms: [...document.forms].map(f=>({action:f.action,method:f.method}))
})));
