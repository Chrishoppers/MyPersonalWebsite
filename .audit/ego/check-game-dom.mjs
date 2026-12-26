const task = await useTaskSpace("site-upgrade-qa-20261226");
const p = task.page("p1");
console.log(await p.evaluate(() => ({
  links: [...document.querySelectorAll('a[href="/StarEcho"]')].map(a => ({ html: a.outerHTML.slice(0, 500), p: a.parentElement?.className, gp: a.parentElement?.parentElement?.className })),
  classes: [...new Set([...document.querySelectorAll('[class]')].map(x => x.className).filter(x => typeof x === 'string' && /game|arcade/i.test(x)))].slice(0, 80),
  bodyStart: document.querySelector('main')?.innerHTML.slice(0, 1200)
})));
