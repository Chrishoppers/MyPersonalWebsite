const task = await createTaskSpace("star-registration-manual");
const page = task.page("p1");
await page.goto("http://127.0.0.1:5091/Auth/Login?demo=admin");
console.log("after login", await page.url());
await page.goto("http://127.0.0.1:5091/Admin/RegistrationPasses");
console.log("passes", await page.url());
console.log(await page.snapshot({ scope: "full_page" }));
