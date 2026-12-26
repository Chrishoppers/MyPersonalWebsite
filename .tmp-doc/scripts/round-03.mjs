const task = await useTaskSpace("star-registration-manual");
const page = task.page("p1");
await page.evaluate(() => window.scrollTo(0, 1000));
console.log(await page.evaluate(() => ({ scrollY, link: [...document.querySelectorAll("a")].find(a => a.href.includes("RegistrationPasses"))?.getBoundingClientRect().toJSON(), parent: [...document.querySelectorAll("a")].find(a => a.href.includes("RegistrationPasses"))?.parentElement?.getBoundingClientRect().toJSON() })));
console.log(await page.screenshot({ path: "C:/Users/CSH/Desktop/1/.tmp-doc/shots/raw/dashboard-entry.png" }));
