const task = await useTaskSpace("site-upgrade-qa-20261226");
const p = task.page("p1");
console.log(await p.evaluate(() => Object.keys(localStorage)));
