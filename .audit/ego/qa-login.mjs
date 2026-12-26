const task = await useTaskSpace("site-upgrade-qa-20261226");
const page = task.page("p1");
await page.goto("http://127.0.0.1:5091/Auth/Login");
console.log(await page.evaluate(() => ({ title: document.title, url: location.href, forms: [...document.forms].map(f => ({ action: f.getAttribute('action'), method: f.method, inputs: [...f.elements].map(e => ({ tag: e.tagName, name: e.name, type: e.type, id: e.id })) })) })));
await page.screenshot({ path: "C:/Users/CSH/Desktop/1/.audit/shots/after-login.png" });
console.log(await page.snapshot({ scope: "viewport" }));
