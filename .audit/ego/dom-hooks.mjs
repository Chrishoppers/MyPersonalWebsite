const task = await useTaskSpace("site-upgrade-qa-20261226");
const page = task.page("p1");
for (const path of ["/Solver/Index","/VerifyGame","/SpyGame/Room","/GameSuggestion","/Feedback"]) {
 await page.goto("http://127.0.0.1:5091"+path); await new Promise(r=>setTimeout(r,400));
 const o = await page.evaluate(() => ({
  bodyAttrs:[...document.body.attributes].map(a=>[a.name,a.value]),
  headings:[...document.querySelectorAll('h1,h2,h3')].slice(0,10).map(h=>[h.tagName,h.className,h.innerText.slice(0,40)]),
  buttons:[...document.querySelectorAll('button,a.btn,.btn')].slice(0,10).map(b=>[b.tagName,b.className,b.innerText.trim().slice(0,25)]),
  cards:[...document.querySelectorAll('[class*="card"],[class*="panel"],[class*="header"],[class*="container"]')].slice(0,15).map(x=>x.className)
 }));
 console.log(path, JSON.stringify(o));
}
