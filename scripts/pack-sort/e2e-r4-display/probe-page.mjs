/* probe: create a page in the task space after 5088 restart */
const t = await useTaskSpace('pack-sort-r4-display');
let p = null;
try {
  p = await t.newPage();
  console.log('newPage keys', Object.keys(p || {}).join(','), 'label=', p && p.label);
} catch (e) { console.log('newPage err', String(e && e.message || e).slice(0, 300)); }
if (p) {
  try {
    await p.cdp('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
    await p.goto('http://127.0.0.1:5088/PackSort');
    await new Promise((r) => setTimeout(r, 2500));
    const r = await p.evaluate(() => ({ href: location.href, title: document.title, view: ['landing', 'lobby', 'playing', 'finished'].find((v) => { const e = document.querySelector('#view-' + v); return e && !e.hidden; }), loginForm: !!document.querySelector('input[type=password]') }));
    console.log('after goto', JSON.stringify(r));
  } catch (e) { console.log('goto/ev err', String(e && e.message || e).slice(0, 300)); }
}
try { const again = t.page('p1'); console.log('page(p1) again label=', again && again.label); } catch (e) { console.log('page(p1) err', String(e).slice(0, 120)); }
const list = await listTaskSpaces();
console.log('spaces', JSON.stringify(list.map((x) => ({ name: x.name, tabs: x.recentTabTitles }))));
process.exit(0);
