/* Read-only probe 2: scan codes / labelDefs / PackCode mapping. */
import { getPage, call, ensureAdminLogin, sleep, PACK_CODE } from './lib.mjs';

const page = await getPage(1440, 900);
await ensureAdminLogin(page);
const ov = (await call(page, 'GET', '/PackSort/api/overview')).data;
if (!ov.activeSessionId) { console.log('no session'); process.exit(0); }
const st = (await call(page, 'GET', `/PackSort/api/sessions/${ov.activeSessionId}/state`)).data;
const o = st.orders[0];
console.log('order.barcode present:', typeof o.barcode, 'prefix:', String(o.barcode || '').slice(0, 10), '| rawCode key:', 'rawCode' in o, '| barcodeUrl prefix:', String(o.barcodeUrl || '').slice(0, 40));
console.log('labelDefs[0] keys:', Object.keys(o.labelDefs[0]).join(','));
const ld = o.labelDefs[0];
console.log('labelDefs[0]:', JSON.stringify({ id: ld.id, name: ld.name, rawCodePrefix: String(ld.rawCode || '').slice(0, 10), barcodeUrlPrefix: String(ld.barcodeUrl || '').slice(0, 44), tone: ld.tone, icon: ld.icon }));
console.log('specs have rawCode/barcodeUrl:', st.specs.some((s) => 'rawCode' in s), st.specs.some((s) => 'barcodeUrl' in s));
const allSkus = new Set();
for (const x of st.orders) allSkus.add(x.sku + '=>' + (x.spec || '?') + (PACK_CODE[x.sku] ? '(forced:' + PACK_CODE[x.sku] + ')' : ''));
console.log('orders sku=>spec:', [...allSkus].join(' | '));
console.log('PACK_CODE:', JSON.stringify(PACK_CODE));
await sleep(80);
process.exit(0);
