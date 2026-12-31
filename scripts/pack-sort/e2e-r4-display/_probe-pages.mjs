const task = await useTaskSpace('pack-sort-r4-display');
const ps = await task.pages();
for (const c of ps) {
  const label = c.label || c.id || c;
  try { const p = task.page(label); const r = await p.cdp('Runtime.evaluate', { expression: 'location.href + " | " + document.title', returnByValue: true }); console.log(label, 'ALIVE', JSON.stringify(r && (r.result ? r.result.value : r))); }
  catch (e) { console.log(label, 'dead', e.message.slice(0, 90)); }
}
try { const last = ps[ps.length - 1]; console.log('last keys', Object.keys(last).join(','), 'proto', Object.getOwnPropertyNames(Object.getPrototypeOf(last)).join(',')); } catch (e) { console.log(e.message); }
process.exit(0);
