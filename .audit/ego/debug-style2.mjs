const task = await useTaskSpace("site-upgrade-qa-20261226");
const page = task.page("p1");
await page.goto("http://127.0.0.1:5091/TypingGame"); await new Promise(r=>setTimeout(r,600));
console.log(await page.evaluate(() => ({ bodyAttrs:[...document.body.attributes].map(a=>[a.name,a.value]), sheets:[...document.styleSheets].filter(s=>s.href&&s.href.includes('legacy-polish')).map(s=>({href:s.href,n:s.cssRules.length,r0:s.cssRules[0]?.cssText.slice(0,350)})) })));
