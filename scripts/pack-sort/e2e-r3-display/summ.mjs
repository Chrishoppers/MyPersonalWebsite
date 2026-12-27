// Summarize R3 E2E reports: node summ.mjs advanced-digital master-digital
import fs from 'node:fs';
import path from 'node:path';
const dir = path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const names = process.argv.slice(2);
for (const n of names) {
  const p = path.join(dir, 'report-r3-' + n + '.json');
  if (!fs.existsSync(p)) { console.log('MISSING', n); continue; }
  const j = JSON.parse(fs.readFileSync(p, 'utf8'));
  console.log('===== ' + n + ' =====');
  console.log('summary:', JSON.stringify(j.summary));
  console.log('orders:', j.orders.map(o => '#' + o.seq + ' ' + o.name + ' ¥' + o.pieceAmount + ' ' + o.numericKind + '(' + o.numericFields + ') labels[' + (o.labels || []).join(',') + '] extras[' + (o.extraLabels || []).join(',') + '] spec=' + o.spec).join(' || '));
  console.log('incidents:', (j.incidents || []).map(i => i.kind + '@' + i.orderSeq + ':' + i.status + '+¥' + i.awarded + ' uiCards=' + (i.uiCards || []).length).join(', '));
  console.log('auto-judge audits:', (j.audits || []).filter(a => /awaiting_spec/.test(a.at)).map(a => a.at + ' imgs=' + a.barcodeImgs + ' urls=' + a.barcodeUrlInHtml + ' bad=' + (a.badImgs || []).length).join(' | '));
  const f = j.finish || {};
  console.log('finish money:', (f.money || []).join(' / '));
  console.log('finish badge:', f.badge, '| sub:', f.sub, '| meta:', f.meta);
  console.log('finish kpis:', (f.kpis || []).join(' / '));
  console.log('finish orders[0..2]:', (f.orders || []).slice(0, 3).join(' || '));
  console.log('finish ledger events:', (f.ledger || []).filter(x => /事件|奖励/.test(x)).join(' || '));
  console.log('playAgain:', JSON.stringify(j.playAgain));
  console.log('resumeCard:', JSON.stringify(j.resumeCard));
  console.log('resumed:', JSON.stringify(j.resumed || null).slice(0, 300));
  const h = (j.history || [])[0];
  console.log('history[0]:', h ? JSON.stringify(h).slice(0, 420) : null);
  console.log('leaks:', JSON.stringify(j.htmlLeaks));
}
