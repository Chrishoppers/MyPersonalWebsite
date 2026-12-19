const task = await useTaskSpace("eidolon visual qa");
const page = task.page("p1");
await page.goto("http://127.0.0.1:5088/Mbti/Privacy");
await page.waitForSelector(".mbti-legal");
await page.waitForTimeout(700);
console.log("PRIVACY", JSON.stringify(await page.evaluate(() => ({
  title: document.title,
  h1: document.querySelector(".mbti-legal h1")?.innerText,
  sections: [...document.querySelectorAll(".mbti-legal [id^='ml-sec']")].slice(0, 20).map(e => e.id + ':' + (e.querySelector('h2,h3')?.innerText || '').slice(0, 30)),
  overflow: { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth },
  hasMail: document.body.innerText.indexOf('chris_hopper@qq.com') !== -1,
  chars: document.body.innerText.length,
  bodyStart: document.body.innerText.slice(0, 160).replace(/\s+/g, ' '),
})), null, 2));
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/privacy-top.png" }));
await page.goto("http://127.0.0.1:5088/Mbti/Disclaimer");
await page.waitForSelector(".mbti-legal");
await page.waitForTimeout(700);
console.log("DISCLAIMER", JSON.stringify(await page.evaluate(() => ({
  title: document.title,
  h1: document.querySelector(".mbti-legal h1")?.innerText,
  sections: [...document.querySelectorAll(".mbti-legal [id^='ml-sec']")].slice(0, 20).map(e => e.id + ':' + (e.querySelector('h2,h3')?.innerText || '').slice(0, 30)),
  overflow: { sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth },
  chars: document.body.innerText.length,
})), null, 2));
console.log("SHOT", await page.screenshot({ path: "C:/Users/CSH/Desktop/1/scripts/ego-shots/disclaimer-top.png" }));
