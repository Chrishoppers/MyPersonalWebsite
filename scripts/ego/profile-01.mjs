const task = await useTaskSpace("eidolon visual qa");
const page = task.page("p1");
await page.goto("http://127.0.0.1:5088/Auth/Login?demo=demo&returnUrl=/Home/Profile");
await page.waitForFunction(() => location.pathname === "/Home/Profile" && !!document.querySelector("#mbtiProfileCard"), undefined, { timeout: 20000 });
await page.waitForFunction(() => !document.querySelector("#mbtiProfileCard")?.hidden, undefined, { timeout: 10000 });
await page.waitForTimeout(800);
console.log("PROFILE", JSON.stringify(await page.evaluate(() => ({
  url: location.href,
  title: document.title,
  card: document.querySelector("#mbtiProfileCard")?.innerText.replace(/\s+/g, " "),
  link: document.querySelector("#mbtiProfileLink")?.getAttribute("href"),
  overflow: { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth },
  h2: document.querySelector(".profile-card h2")?.innerText,
})), null, 2));
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/profile-title.png" }));
