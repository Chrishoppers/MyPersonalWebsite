// Final tally across all R3 E2E reports. Usage: node tally.mjs
import fs from 'node:fs';
import path from 'node:path';
const dir = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const names = ['basic-digital', 'advanced-digital', 'master-digital', 'basic-physical', 'advanced-physical', 'master-physical', 'mobile-master-digital', 'mobile-master-physical', 'mobile-basic-physical'];
for (const n of names) {
  const p = path.join(dir, 'report-r3-' + n + '.json');
  if (!fs.existsSync(p)) { console.log(n + ': MISSING report'); continue; }
  const j = JSON.parse(fs.readFileSync(p, 'utf8'));
  const s = j.summary || {};
  const m = j.mode === 'physical' || /physical/.test(n);
  const aud = j.audits || [];
  const maxImgs = Math.max(0, ...aud.map((a) => a.barcodeImgs || 0));
  const maxUrls = Math.max(0, ...aud.map((a) => a.barcodeUrlInHtml || 0));
  const passBadge = aud.filter((a) => (a.passBadgeImgs || 0) > 0).length;
  const sheet = Math.max(0, ...aud.map((a) => a.orderSheetLinks || 0));
  const bad = aud.reduce((k, a) => k + ((a.badImgs || []).length), 0);
  const pend = aud.reduce((k, a) => k + (a.pendingImgs || 0), 0);
  const leak = aud.filter((a) => (a.innerLeak || []).length || (a.htmlLeak || []).length).length;
  const incOk = (j.checks || []).filter((c) => /^incident /.test(c.name) && c.ok).map((c) => c.name.replace(/^incident /, '').replace(/ → .*$/, ''));
  const incFail = (j.checks || []).filter((c) => /^incident /.test(c.name) && !c.ok).map((c) => c.name);
  const lay = (j.layouts || []);
  const layFails = (j.checks || []).filter((c) => /^390 layout /.test(c.name) && !c.ok).map((c) => c.name);
  const fin = j.finish || {};
  console.log('==== ' + n + ' (' + j.diff + '/' + j.mode + ', ' + j.vp + ') ====');
  console.log('  checks: ' + s.passed + '/' + s.total + ' passed, failed=' + s.failed + (s.fails && s.fails.length ? ' | ' + s.fails.slice(0, 4).join(' ; ') : ''));
  console.log('  audits: ' + aud.length + ' | materialBarcode max imgs=' + maxImgs + ' urls=' + maxUrls + ' | passBadge audits=' + passBadge + ' | orderSheetLinks max=' + sheet + ' | badImgs=' + bad + ' pendingImgs=' + pend + ' | leakAudits=' + leak);
  if (lay.length) console.log('  layouts: ' + lay.length + ' checked; failed=' + layFails.length + (layFails.length ? ' | ' + layFails.slice(0, 4).join(' ; ') : '') + ' | docW=' + lay.map((l) => l.docW).join(','));
  console.log('  incidents: ' + incOk.join(', ') + (incFail.length ? ' | FAILED: ' + incFail.join(' ; ') : ''));
  console.log('  finish: ' + (fin.money || []).filter(Boolean).join(' / ') + ' | net=' + fin.net + ' | eventBonus=' + fin.eventBonus + ' (' + fin.eventCount + '波)');
  console.log('  finish badge=' + fin.badge + ' | meta=' + fin.meta);
  if (j.playAgain) console.log('  playAgain: ' + j.playAgain.difficulty + '/' + j.playAgain.materialMode + ' totalOrders=' + j.playAgain.totalOrders + ' status=' + j.playAgain.status);
  if (j.history && j.history.rows && j.history.rows[0]) console.log('  history[0]: ' + j.history.rows[0].text.replace(/\s+/g, ' ').slice(0, 190));
  console.log('  shots: ' + (j.shots || []).length + ' files');
}
