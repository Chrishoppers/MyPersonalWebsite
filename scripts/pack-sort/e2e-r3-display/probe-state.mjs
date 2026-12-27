/* Read-only probe: inspect live DTO shapes (no session created / abandoned). */
import { getPage, call, ensureAdminLogin, sleep } from './lib.mjs';

const page = await getPage(1440, 900);
const where = await ensureAdminLogin(page);
const ov = (await call(page, 'GET', '/PackSort/api/overview')).data;
console.log('path:', where, '| active:', ov.activeSessionId && ov.activeSessionId.slice(0, 8), ov.activeSessionStatus, ov.activeSessionDifficulty, ov.activeSessionMaterialMode);
console.log('overview keys:', Object.keys(ov).join(','));
console.log('recentRound keys:', ov.recentRounds && ov.recentRounds[0] ? Object.keys(ov.recentRounds[0]).join(',') : 'none');
console.log('recentRound[0]:', JSON.stringify(ov.recentRounds && ov.recentRounds[0] && { difficulty: ov.recentRounds[0].difficulty, materialMode: ov.recentRounds[0].materialMode, eventBonus: ov.recentRounds[0].eventBonus, eventCount: ov.recentRounds[0].eventCount, net: ov.recentRounds[0].net, aiMode: ov.recentRounds[0].aiMode, aiIntensity: ov.recentRounds[0].aiIntensity }));
if (!ov.activeSessionId) { console.log('no session to probe.'); process.exit(0); }
const st = (await call(page, 'GET', `/PackSort/api/sessions/${ov.activeSessionId}/state`)).data;
if (!st || !st.specs) { console.log('state not retrievable:', JSON.stringify(st).slice(0, 200)); process.exit(0); }
console.log('state keys:', Object.keys(st).join(','));
console.log('activeIncident:', JSON.stringify(st.activeIncident));
console.log('incidents[0] keys:', st.incidents && st.incidents[0] ? Object.keys(st.incidents[0]).join(',') : 'none');
if (st.incidents && st.incidents[0]) console.log('incidents[0]:', JSON.stringify(st.incidents[0]));
console.log('spec[0] keys:', Object.keys(st.specs[0]).join(','));
console.log('spec codes:', st.specs.map((s) => s.code + '/' + s.tone + '/h=' + (s.handling || '-')).join(' '));
console.log('allLabels tones:', st.allLabels.map((l) => l.id + ':' + l.tone + ':' + l.icon).join(' | '));
const o = st.orders.find((x) => x.id === st.activeOrderId) || st.orders[0];
console.log('order keys:', Object.keys(o).join(','));
console.log('order:', JSON.stringify({ seq: o.seq, sku: o.sku, name: o.name, orderNo: o.orderNo, stage: o.stage, pieceAmount: o.pieceAmount, dimsCm: o.dimsCm, weightKg: o.weightKg, spec: o.spec, sku_alt: o.productSku, rawCode: o.rawCode, extraLabels: o.extraLabels, labelDefs: (o.labelDefs || []).map((l) => l.id), acceptedLabels: o.acceptedLabels, numericKind: o.numericKind, numericFields: o.numericFields, requiredSpecBarcode: o.requiredSpecBarcode }));
console.log('event types in state.events:', [...new Set((st.events || []).map((e) => e.type))].join(','));
const alert = (st.events || []).filter((e) => e.type === 'event_alert').slice(-1)[0];
console.log('last event_alert:', JSON.stringify(alert));
const bonus = (st.events || []).filter((e) => e.type === 'event_bonus').slice(-1)[0];
console.log('last event_bonus:', JSON.stringify(bonus));
const fail = (st.events || []).filter((e) => e.type === 'event_fail').slice(-1)[0];
console.log('last event_fail:', JSON.stringify(fail));
await sleep(100);
process.exit(0);
