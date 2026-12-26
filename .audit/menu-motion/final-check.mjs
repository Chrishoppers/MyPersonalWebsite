const task = await useTaskSpace('chris-hopper-menu-motion');
try {
  const page = task.page('p1');
  await page.goto('http://127.0.0.1:5095/?motion=animations&t=' + Date.now(), { timeout: 30000 });
  await page.waitForFunction(() => document.readyState === 'complete' && !!document.querySelector('.eui-burger'), undefined, { timeout: 20000 });
  await page.waitForTimeout(600);

  const anims = await page.evaluate(async () => {
    const nav = document.querySelector('#primaryNav');
    document.querySelector('.eui-burger').click();
    await new Promise(r => requestAnimationFrame(r));
    await new Promise(r => requestAnimationFrame(r));
    return document.getAnimations()
      .filter(a => a.effect && a.effect.target && (a.effect.target === nav || nav.contains(a.effect.target)))
      .map(a => ({ target: (typeof a.effect.target.className === 'string' && a.effect.target.className) || a.effect.target.tagName, prop: a.transitionProperty, dur: a.effect.getTiming().duration, delay: a.effect.getTiming().delay, state: a.playState }));
  });
  console.log('RUNNING_TRANSITIONS', JSON.stringify(anims));

  await page.waitForFunction(() => getComputedStyle(document.querySelector('#primaryNav')).opacity === '1', undefined, { timeout: 3000 });
  await page.waitForTimeout(80);
  console.log('CHILDREN', JSON.stringify(await page.evaluate(() => {
    const nav = document.querySelector('#primaryNav');
    return [...nav.children].map(el => { const cs = getComputedStyle(el); return { cls: el.className, op: cs.opacity, tr: cs.transform }; });
  })));
  console.log('SHOT_MID_OR_OPEN', await page.screenshot({ path: 'C:/Users/CSH/Desktop/1/.audit/menu-motion/verified-open-2-390.png' }));
} finally {
  await task.finish({ keep: [] });
}
console.log('SPACE_FINISHED');
