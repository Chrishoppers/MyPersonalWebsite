const task = await useTaskSpace("site-upgrade-qa-20261226");
const p = task.page("p1");
console.log(await p.evaluate(() => ({ url: location.href, title: document.title, tiles: document.querySelectorAll('.eui-game-tile').length, links: [...document.querySelectorAll('a')].map(a => a.getAttribute('href')).filter(h => /echo/i.test(h || '')), body: document.body.innerText.slice(0, 200) })));
