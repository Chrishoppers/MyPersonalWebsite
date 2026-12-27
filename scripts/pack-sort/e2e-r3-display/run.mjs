/* Runner: reads run.json { names: [...] } and executes flow configs sequentially in this ego-browser task space. */
import { fs } from './lib.mjs';
import { CONFIGS } from './configs.mjs';
import { runFlow } from './flow.mjs';

const ROOT = 'C:/Users/CSH/Desktop/1/scripts/pack-sort/e2e-r3-display/';
const run = JSON.parse(fs.readFileSync(ROOT + 'run.json', 'utf8'));
const names = run.names || [];
const results = [];
for (const name of names) {
  const cfg = CONFIGS[name];
  if (!cfg) { console.log('unknown config', name); results.push({ name, error: 'unknown config' }); continue; }
  console.log('\n==================== FLOW ' + name + ' ====================');
  const t0 = Date.now();
  try {
    const f = await runFlow(cfg);
    results.push({ name, ok: true, summary: f.summary, ms: Date.now() - t0 });
    console.log('FLOW ' + name + ' => ' + f.summary.passed + '/' + f.summary.total + ' passed in ' + Math.round((Date.now() - t0) / 1000) + 's');
  } catch (e) {
    results.push({ name, ok: false, error: String((e && e.message) || e), ms: Date.now() - t0 });
    console.log('FLOW ' + name + ' => ERROR ' + String((e && e.message) || e).slice(0, 400));
  }
}
fs.writeFileSync(ROOT + 'run-result.json', JSON.stringify({ at: new Date().toISOString(), run: names, results }, null, 2));
console.log('\nALL DONE: ' + JSON.stringify(results.map((r) => ({ name: r.name, ok: r.ok, passed: r.summary ? r.summary.passed : null, total: r.summary ? r.summary.total : null, failed: r.summary ? r.summary.failed : null, error: r.error ? String(r.error).slice(0, 120) : undefined, ms: r.ms }))));
process.exit(0);
