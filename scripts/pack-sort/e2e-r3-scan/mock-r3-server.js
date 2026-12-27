'use strict';
/* Round-3 mock backend for the scanner page (no dependencies).
 * - Renders the REAL Views/PackSort/Scan.cshtml (razor directives stripped) so new DOM is testable before 5088 rebuild.
 * - Serves real static assets from wwwroot.
 * - Emits AI incidents (bulletin / audit / rush), event_alert / event_bonus / event_fail and settled events.
 * - Room R3DIGI: master / digital / 4 orders / 3 incidents (bulletin success, audit failed by wrong numeric, rush failed by deadline).
 * - Room R3PHYS: master / physical / 2 orders / 0 incidents / 4 numeric fields each.
 * Usage: node mock-r3-server.js [port]   (default 5211) */
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.argv[2]) || 5211;
const ROOT = path.resolve(__dirname, '..', '..', '..');
const WWW = path.join(ROOT, 'wwwroot');
const SCAN_CSHTML = path.join(ROOT, 'Views', 'PackSort', 'Scan.cshtml');

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
const pad2 = (n) => String(Math.max(0, Math.round(Number(n) || 0))).padStart(2, '0');
const iso = (ms) => new Date(ms).toISOString();

/* ------------------------------ catalog ------------------------------ */
const ALL_SPECS = [
  { code: 'XS', name: '迷你号', nameEn: 'MINI', tone: 'pink', dimText: '16 × 14 × 9 cm', tagline: '耳机、首饰等小件' },
  { code: 'S', name: '小号', nameEn: 'SMALL', tone: 'mint', dimText: '22 × 16 × 10 cm', tagline: '手机、手表等' },
  { code: 'PADDED', name: '气泡信封', nameEn: 'PADDED', tone: 'rose', dimText: '34 × 26 × 8 cm', tagline: '防震小件（未知 tone 回退测试）' },
  { code: 'TUBE', name: '圆筒筒', nameEn: 'TUBE', tone: 'amber', dimText: '65 × 14 × 14 cm', tagline: '画筒、长条物品' },
  { code: 'BAG', name: '软包', nameEn: 'MAILER', tone: 'teal', dimText: '30 × 24 × 6 cm', tagline: '服饰、软质物品' },
  { code: 'DOC', name: '文件封', nameEn: 'DOCUMENT', tone: 'blue', dimText: '34 × 26 × 3 cm', tagline: '文件、证书' },
  { code: 'M', name: '中号', nameEn: 'MEDIUM', tone: 'amber', dimText: '30 × 20 × 15 cm', tagline: '礼盒、日用品' },
  { code: 'L', name: '大号', nameEn: 'LARGE', tone: 'blue', dimText: '40 × 30 × 20 cm', tagline: '小家电、鞋服' },
  { code: 'XL', name: '加大号', nameEn: 'EXTRA LARGE', tone: 'violet', dimText: '60 × 40 × 30 cm', tagline: '净化器、大件' },
  { code: 'XXL', name: '超大号', nameEn: 'JUMBO', tone: 'gold', dimText: '80 × 60 × 50 cm', tagline: '家具、大箱' },
  { code: 'COOL', name: '冷链保温箱', nameEn: 'COOL CHAIN', tone: 'cyan', dimText: '50 × 40 × 40 cm', tagline: '生鲜、冷藏品' },
  { code: 'CRATE', name: '加固木箱', nameEn: 'CRATE', tone: 'orange', dimText: '70 × 50 × 40 cm', tagline: '重物、精密设备' },
  { code: 'HAZ', name: '危品专用箱', nameEn: 'HAZMAT', tone: 'red', dimText: '45 × 35 × 30 cm', tagline: '易燃、危险品' },
  { code: 'GIFT', name: '礼品礼盒', nameEn: 'GIFT BOX', tone: 'pink', dimText: '38 × 28 × 18 cm', tagline: '礼盒、精油套装' },
  { code: 'LUX', name: '贵重品保险箱', nameEn: 'LUXURY SAFE', tone: 'purple', dimText: '45 × 35 × 25 cm', tagline: '高值、收藏品' },
  { code: 'MEGA', name: '巨无霸托盘箱', nameEn: 'MEGA PALLET', tone: 'gold', dimText: '100 × 80 × 70 cm', tagline: '超大超重件' },
];
const ALL_LABELS = [
  { id: 'ELEC', name: '电子产品', nameEn: 'ELECTRONICS', hint: '防潮防压，小心轻放', icon: 'bi-cpu', tone: 'blue' },
  { id: 'FRAGILE', name: '轻拿轻放', nameEn: 'FRAGILE', hint: '易碎品，小心轻放', icon: 'bi-box-seam', tone: 'amber' },
  { id: 'FLAMMABLE', name: '易燃易爆', nameEn: 'FLAMMABLE', hint: '远离火源，单独存放', icon: 'bi-fire', tone: 'red' },
  { id: 'BATTERY', name: '内含电池', nameEn: 'BATTERY', hint: '锂电池，禁止刺穿', icon: 'bi-battery-charging', tone: 'green' },
  { id: 'LIQUID', name: '液体物品', nameEn: 'LIQUID', hint: '防漏密封，请勿倒置', icon: 'bi-droplet-half', tone: 'cyan' },
  { id: 'VALUABLE', name: '贵重物品', nameEn: 'VALUABLE', hint: '高值货品，专人签收', icon: 'bi-gem', tone: 'violet' },
  { id: 'HEAVY', name: '重物', nameEn: 'HEAVY', hint: '重物搬运，小心承托', icon: 'bi-box', tone: 'red' },
  { id: 'ORIENT', name: '此面向上', nameEn: 'THIS SIDE UP', hint: '此面向上，请勿倒置', icon: 'bi-arrow-up-square', tone: 'green' },
  { id: 'COLD', name: '冷藏保鲜', nameEn: 'KEEP COLD', hint: '全程冷链，及时入库', icon: 'bi-snow', tone: 'cyan' },
  { id: 'DRY', name: '防潮保存', nameEn: 'KEEP DRY', hint: '干燥通风，远离潮气', icon: 'bi-umbrella', tone: 'blue' },
  { id: 'NOSTACK', name: '禁止堆叠', nameEn: 'NO STACKING', hint: '不可堆叠，单独放置', icon: 'bi-layers', tone: 'amber' },
  { id: 'PRIORITY', name: '优先派送', nameEn: 'PRIORITY', hint: '优先派送，加急处理', icon: 'bi-lightning-charge', tone: 'red' },
  { id: 'SIGN', name: '需签收', nameEn: 'SIGNATURE', hint: '本人签收，核对身份', icon: 'bi-pen', tone: 'blue' },
  { id: 'SECURITY', name: '防拆封', nameEn: 'SECURITY SEAL', hint: '防拆封条，保持完整', icon: 'bi-shield-lock', tone: 'violet' },
  { id: 'SHOCK', name: '防震', nameEn: 'SHOCK PROOF', hint: '轻拿轻放，避免震动', icon: 'bi-activity', tone: 'cyan' },
  { id: 'INSURE', name: '保价件', nameEn: 'INSURED', hint: '已保价，贵重物品', icon: 'bi-shield-check', tone: 'green' },
  { id: 'SUN', name: '避光防晒', nameEn: 'KEEP FROM SUN', hint: '避免阳光直射', icon: 'bi-brightness-high', tone: 'gold' },
  { id: 'GIFT', name: '礼品包装', nameEn: 'GIFT WRAP', hint: '礼盒包装，请勿压损', icon: 'bi-gift', tone: 'pink' },
  { id: 'STATIC', name: '防静电', nameEn: 'ANTI-STATIC', hint: '防静电袋，远离静电', icon: 'bi-lightning', tone: 'violet' },
  { id: 'FOOD', name: '食品级', nameEn: 'FOOD GRADE', hint: '食品接触级，注意卫生', icon: 'bi-egg-fried', tone: 'green' },
  { id: 'PERISH', name: '生鲜易腐', nameEn: 'PERISHABLE', hint: '生鲜易腐，全程冷链', icon: 'bi-thermometer-snow', tone: 'cyan' },
  { id: 'RETURN', name: '退货件', nameEn: 'RETURN', hint: '退货商品，单独存放', icon: 'bi-arrow-return-left', tone: 'amber' },
  { id: 'IDCHECK', name: '身份核验', nameEn: 'ID CHECK', hint: '核验身份，本人签收', icon: 'bi-person-badge', tone: 'blue' },
  { id: 'HAZMAT', name: '危险品', nameEn: 'HAZMAT', hint: '危险品，专用通道', icon: 'bi-exclamation-octagon', tone: 'red' },
];
const SPEC_BY_CODE = new Map(ALL_SPECS.map((s) => [s.code, s]));
const LABEL_BY_ID = new Map(ALL_LABELS.map((l) => [l.id, l]));
const IMG = (sku) => '/pack-sort/images/products/' + sku + '.jpg';

const INCIDENT_KINDS = {
  rush: { label: '加急件', icon: 'bi-stopwatch', tone: 'red', title: '加急件 · 限时冲刺' },
  audit: { label: 'VIP 巡检', icon: 'bi-shield-check', tone: 'violet', title: 'VIP 巡检 · 零失误挑战' },
  bulletin: { label: '临时新规', icon: 'bi-megaphone', tone: 'amber', title: '临时新规 · 加贴标签' },
};
const NF = (key, label, hint, value, maxLength) => ({ key, label, hint, value, maxLength });

const DIGI_ORDERS = [
  { no: 'PS-R301-01', name: '无线降噪耳机', nameEn: 'WIRELESS ANC EARBUDS', img: IMG('earbuds'), spec: 'TUBE', labels: ['ELEC', 'BATTERY'], extraLabels: [], numeric: [NF('qty', '包装数量', '本单合计几件商品', '1', 1), NF('batch', '批次号', '本单所属批次（1–9）', '4', 1), NF('line', '流水号', '本单流水号（三位数）', '012', 3), NF('confirm', '订单确认码', '订单确认码（三位数）', '386', 3)], amount: 12 },
  { no: 'PS-R301-02', name: '复古蓝牙音箱', nameEn: 'RETRO BLUETOOTH SPEAKER', img: IMG('speaker'), spec: 'GIFT', labels: ['ELEC', 'FRAGILE', 'SUN'], extraLabels: ['SUN'], numeric: [NF('qty', '包装数量', '本单合计几件商品', '2', 1), NF('batch', '批次号', '本单所属批次（1–9）', '7', 1), NF('line', '流水号', '本单流水号（三位数）', '045', 3), NF('confirm', '订单确认码', '订单确认码（三位数）', '582', 3)], amount: 12, incident: { type: 'bulletin', bonusBase: 2, extraLabelId: 'SUN' } },
  { no: 'PS-R301-03', name: '香薰精油礼盒', nameEn: 'AROMA ESSENTIAL OIL GIFT SET', img: IMG('aroma'), spec: 'CRATE', labels: ['FRAGILE', 'HEAVY', 'LUX'], extraLabels: [], numeric: [NF('qty', '包装数量', '本单合计几件商品', '1', 1), NF('batch', '批次号', '本单所属批次（1–9）', '2', 1), NF('line', '流水号', '本单流水号（三位数）', '008', 3), NF('confirm', '订单确认码', '订单确认码（三位数）', '991', 3)], amount: 11, incident: { type: 'audit', bonusBase: 2.5 } },
  { no: 'PS-R301-04', name: '户外卡式炉气罐', nameEn: 'PORTABLE CAMPING GAS CANISTER', img: IMG('gas'), spec: 'HAZ', labels: ['FLAMMABLE', 'HAZMAT', 'LIQUID'], extraLabels: [], numeric: [NF('qty', '包装数量', '本单合计几件商品', '1', 1), NF('batch', '批次号', '本单所属批次（1–9）', '5', 1), NF('line', '流水号', '本单流水号（三位数）', '100', 3), NF('confirm', '订单确认码', '订单确认码（三位数）', '204', 3)], amount: 14, incident: { type: 'rush', bonusBase: 1.5, deadlineSeconds: 45 } },
];
const PHYS_ORDERS = [
  { no: 'PS-R3PH-01', name: '无线降噪耳机', nameEn: 'WIRELESS ANC EARBUDS', img: IMG('earbuds'), spec: 'TUBE', labels: ['ELEC', 'BATTERY'], extraLabels: [], numeric: [NF('qty', '包装数量', '本单合计几件商品', '1', 1), NF('batch', '批次号', '本单所属批次（1–9）', '4', 1), NF('line', '流水号', '本单流水号（三位数）', '012', 3), NF('confirm', '订单确认码', '订单确认码（三位数）', '386', 3)], amount: 12 },
  { no: 'PS-R3PH-02', name: '复古蓝牙音箱', nameEn: 'RETRO BLUETOOTH SPEAKER', img: IMG('speaker'), spec: 'GIFT', labels: ['FRAGILE', 'ORIENT'], extraLabels: [], numeric: [NF('qty', '包装数量', '本单合计几件商品', '2', 1), NF('batch', '批次号', '本单所属批次（1–9）', '7', 1), NF('line', '流水号', '本单流水号（三位数）', '045', 3), NF('confirm', '订单确认码', '订单确认码（三位数）', '582', 3)], amount: 12 },
];
const ROOMS = {
  R3DIGI: { key: 'r3-key-digital-0001', sid: 'r3sessiondigi00000000000000000001', materialMode: 'digital', orders: DIGI_ORDERS },
  R3PHYS: { key: 'r3-key-physical-0001', sid: 'r3sessionphys00000000000000000001', materialMode: 'physical', orders: PHYS_ORDERS },
};

const GAMES = new Map();
const LOG = [];
const labelDef = (id) => { const l = LABEL_BY_ID.get(id); return l ? Object.assign({}, l, { rawCode: 'PSLABEL:' + id }) : { id, name: id, nameEn: id, hint: '', icon: 'bi-tag', tone: 'amber', rawCode: 'PSLABEL:' + id }; };
const aiModeFor = (intensity) => (intensity >= 1.55 ? '极限调度' : intensity >= 1.25 ? '动态加压' : '稳健调度');
const round2v = round2;

function newGame(roomCode) {
  const def = ROOMS[roomCode];
  const orders = def.orders.map((t, i) => ({
    id: 'ord' + (i + 1), seq: i + 1, orderNo: t.no, name: t.name, nameEn: t.nameEn, image: t.img, amount: t.amount,
    specCode: t.spec, baseLabels: t.labels.slice(), extraLabels: t.extraLabels.slice(), numeric: t.numeric.map((f) => Object.assign({}, f)),
    incidentTpl: t.incident || null, incidentTriggered: false, stage: 'awaiting_order', status: 'Pending', acceptedLabels: [], penaltyCount: 0, penaltyAmount: 0, acceptedNumeric: null,
  }));
  const incidents = [];
  return {
    roomCode, key: def.key, sid: def.sid, materialMode: def.materialMode, orders,
    status: 'Lobby', revision: 0, startedAt: 0, finishedAt: 0, durationSeconds: 0,
    activeOrderId: '', completedOrders: 0, earned: 0, deducted: 0, eventBonus: 0, penaltyCount: 0, wrongScans: 0,
    cleanStreak: 0, aiIntensity: 1, aiMode: '稳健调度', incidents, events: [], evtSeq: 0, actionSeq: 0, cache: new Map(),
    difficulty: 'master',
    difficultyInfo: { code: 'master', name: '大师班', nameEn: 'MASTER', tagline: '高压调度 · 全能工位', description: '全量物料与 AI 突发事件，检验真正的全能包装手。', tone: 'violet', orderCount: orders.length, specCount: ALL_SPECS.length, labelCount: ALL_LABELS.length, itemCount: 27, showRecommendation: false, penaltyMultiplier: 2, confirmDigits: 3, extraNumericFields: 2, unlockHint: '' },
  };
}

function activeIncident(g) {
  const list = g.incidents.filter((i) => i.status === 'active');
  if (!list.length) return null;
  return list.find((i) => i.orderId === g.activeOrderId) || list[list.length - 1];
}
function nextEventSeq(g) {
  const o = g.orders.find((x) => x.incidentTpl && !x.incidentTriggered);
  return o ? o.seq : null;
}
function publicIncident(inc, withRuntime) {
  const out = {
    id: inc.id, seq: inc.seq, type: inc.type, status: inc.status, orderId: inc.orderId, orderSeq: inc.orderSeq,
    orderNo: inc.orderNo, orderName: inc.orderName, deadlineSeconds: inc.deadlineSeconds || 0,
    extraLabelId: inc.extraLabelId || '', extraLabelName: inc.extraLabelName || '', bonus: inc.bonus, awarded: inc.awarded,
    intensity: inc.intensity, aiMode: inc.aiMode, title: inc.title, message: inc.message, icon: inc.icon, tone: inc.tone,
    resultMessage: inc.resultMessage || '', createdAtUtc: inc.createdAtUtc || null, resolvedAtUtc: inc.resolvedAtUtc || null,
  };
  if (inc.type === 'rush' && inc.deadlineMs) out.deadlineUtc = iso(inc.deadlineMs);
  else out.deadlineUtc = null;
  if (withRuntime) { out._deadlineMs = inc.deadlineMs || 0; }
  return out;
}
function publicOrder(g, o) {
  const hidden = g.difficultyInfo.showRecommendation === false && o.status !== 'Completed';
  const sp = SPEC_BY_CODE.get(o.specCode) || { name: '', dimText: '' };
  const allLabels = o.baseLabels.concat(o.extraLabels.filter((x) => !o.baseLabels.includes(x)));
  return {
    id: o.id, seq: o.seq, orderNo: o.orderNo, name: o.name, nameEn: o.nameEn, image: o.image,
    status: o.status,
    barcode: 'PSORD:' + o.orderNo, barcodeUrl: '',
    spec: hidden ? '' : o.specCode, specName: hidden ? '' : sp.name, specEn: hidden ? '' : (sp.nameEn || ''), specDims: hidden ? '' : sp.dimText,
    specMaxWeight: hidden ? '' : '', specReason: hidden ? '' : ('按物品尺寸与重量推荐 ' + sp.name + '。'),
    requiredSpecBarcode: hidden ? '' : ('PSSPEC:' + o.specCode), requiredSpecBarcodeUrl: '',
    labels: allLabels, extraLabels: o.extraLabels.slice(),
    labelDefs: allLabels.map(labelDef),
    numericKind: 'qty_batch_line_confirm', numericKindLabel: '数量 / 批次 / 流水号 / 确认码',
    numericFields: o.numeric.map((f) => Object.assign({}, f)),
    pieceAmount: o.amount, penaltyAmount: o.penaltyAmount || 0, weightText: '1.20 kg',
    stage: o.stage, acceptedLabels: o.acceptedLabels.slice(),
  };
}
function publicState(g) {
  const now = Date.now();
  const resolved = g.incidents.filter((i) => i.status === 'success' || i.status === 'failed');
  const total = g.orders.length;
  const acc = Math.max(0, Math.min(100, Math.round(100 - g.penaltyCount * 10 - g.wrongScans * 5)));
  const net = round2(g.earned + g.eventBonus - g.deducted);
  const ai = activeIncident(g);
  const elapsed = g.status === 'Playing' ? Math.floor((now - g.startedAt) / 1000) : (g.durationSeconds || 0);
  return {
    id: g.sid, roomCode: g.roomCode, scanPath: '/PackSort/Scan/' + g.roomCode, username: 'mock', status: g.status,
    materialMode: g.materialMode, difficulty: g.difficulty, difficultyInfo: g.difficultyInfo,
    completedOrders: g.completedOrders, totalOrders: total, earned: g.earned, deducted: g.deducted, eventBonus: g.eventBonus, net,
    penaltyCount: g.penaltyCount, wrongScans: g.wrongScans, accuracyPct: acc, grade: g.grade || '',
    scannerOnline: true, revision: g.revision, activeOrderId: g.activeOrderId,
    settings: { penaltyWrongOrder: 2, penaltyWrongSpec: 2, penaltyWrongLabel: 1.5, penaltyWrongCode: 1, penaltyWrongQty: 1, penaltyMultiplier: 2 },
    orders: g.orders.map((o) => publicOrder(g, o)), events: g.events,
    specs: ALL_SPECS, allLabels: ALL_LABELS, allDigits: ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'],
    elapsedSeconds: elapsed, durationSeconds: g.durationSeconds || 0,
    cleanStreak: g.cleanStreak, aiIntensity: g.aiIntensity, aiMode: g.aiMode,
    plannedIncidentCount: g.orders.filter((o) => o.incidentTpl).length, nextEventOrderSeq: nextEventSeq(g),
    activeIncident: ai ? publicIncident(ai, false) : null, incidents: g.incidents.map((i) => publicIncident(i, false)),
    eventCount: resolved.length,
    connectedAtUtc: g.startedAt ? iso(g.startedAt) : null, finishedAtUtc: g.finishedAt ? iso(g.finishedAt) : null,
    serverNowUtc: iso(now),
  };
}

function pushEvent(g, ev) {
  g.evtSeq += 1;
  const e = Object.assign({ seq: g.evtSeq, atUtc: iso(Date.now()) }, ev);
  g.events.push(e);
  return e;
}
function computeGrade(g) {
  if (g.penaltyCount === 0) return 'S';
  if (g.penaltyCount <= 1) return 'A';
  if (g.penaltyCount <= 2) return 'B';
  return 'C';
}

function triggerIncident(g, order, events) {
  const tpl = order.incidentTpl;
  if (!tpl || order.incidentTriggered) return;
  order.incidentTriggered = true;
  const now = Date.now();
  const intensity = round2(1 + 0.1 * g.cleanStreak);
  const bonus = round2(tpl.bonusBase * intensity);
  const kind = INCIDENT_KINDS[tpl.type];
  const extraName = tpl.extraLabelId ? (LABEL_BY_ID.get(tpl.extraLabelId) || {}).name || tpl.extraLabelId : '';
  const inc = {
    id: 'inc' + (g.incidents.length + 1), seq: g.incidents.length + 1, type: tpl.type, status: 'active',
    orderId: order.id, orderSeq: order.seq, orderNo: order.orderNo, orderName: order.name,
    deadlineSeconds: tpl.deadlineSeconds || 0, deadlineMs: tpl.type === 'rush' ? now + tpl.deadlineSeconds * 1000 : 0,
    extraLabelId: tpl.extraLabelId || '', extraLabelName: extraName, bonus, awarded: 0, intensity,
    aiMode: aiModeFor(intensity), title: kind.title, message: '', icon: kind.icon, tone: kind.tone,
    resultMessage: '', createdAtUtc: iso(now), resolvedAtUtc: null,
  };
  if (tpl.type === 'bulletin') {
    inc.message = '临时新规：订单 #' + pad2(order.seq) + '「' + order.name + '」需加贴「' + extraName + '」标签；完成本单且加贴正确即可获得事件奖励 ¥' + bonus.toFixed(2) + '。';
  } else if (tpl.type === 'audit') {
    inc.message = 'VIP 巡检：订单 #' + pad2(order.seq) + '「' + order.name + '」需保持零失误并完成包装，通过即可获得事件奖励 ¥' + bonus.toFixed(2) + '。';
  } else {
    inc.message = '加急件：订单 #' + pad2(order.seq) + '「' + order.name + '」需在 ' + tpl.deadlineSeconds + ' 秒内完成包装，准时完成即可获得事件奖励 ¥' + bonus.toFixed(2) + '。';
  }
  g.incidents.push(inc);
  if (tpl.type === 'audit') g.cleanStreak = 0;
  g.aiIntensity = round2(1 + 0.1 * g.cleanStreak);
  g.aiMode = aiModeFor(g.aiIntensity);
  const ev = pushEvent(g, { type: 'event_alert', outcome: 'warning', title: inc.title, message: inc.message, amount: 0, kind: inc.type, orderId: order.id, orderSeq: order.seq, orderNo: order.orderNo, icon: inc.icon, tone: inc.tone });
  events.push(ev);
}

function awardIncident(g, inc, resultMessage, events) {
  inc.status = 'success';
  inc.awarded = inc.bonus;
  inc.resultMessage = resultMessage;
  inc.resolvedAtUtc = iso(Date.now());
  g.eventBonus = round2(g.eventBonus + inc.bonus);
  const ev = pushEvent(g, { type: 'event_bonus', outcome: 'success', title: 'AI 事件奖励 · 已发放', message: resultMessage, amount: inc.bonus, kind: inc.type, orderId: inc.orderId, orderSeq: inc.orderSeq, orderNo: inc.orderNo, icon: inc.icon, tone: inc.tone });
  events.push(ev);
}
function failIncident(g, inc, resultMessage, events) {
  inc.status = 'failed';
  inc.awarded = 0;
  inc.resultMessage = resultMessage;
  inc.resolvedAtUtc = iso(Date.now());
  const ev = pushEvent(g, { type: 'event_fail', outcome: 'error', title: 'AI 事件未达成 · 奖励作废', message: resultMessage, amount: 0, kind: inc.type, orderId: inc.orderId, orderSeq: inc.orderSeq, orderNo: inc.orderNo, icon: inc.icon, tone: inc.tone });
  events.push(ev);
}

function applyPenalty(g, order, title, baseMsg, baseAmount, events) {
  const mult = Number(g.difficultyInfo.penaltyMultiplier) || 1;
  const actual = round2((baseAmount == null ? 2.0 : baseAmount) * mult);
  g.deducted = round2(g.deducted + actual);
  g.penaltyCount += 1;
  g.wrongScans += 1;
  g.cleanStreak = 0;
  order.penaltyCount = (order.penaltyCount || 0) + 1;
  order.penaltyAmount = round2((order.penaltyAmount || 0) + actual);
  const message = baseMsg + '扣款 ¥' + actual.toFixed(2) + '。';
  const ev = pushEvent(g, { type: 'deducted', outcome: 'error', title, message, amount: -actual, orderId: order.id, orderSeq: order.seq, orderNo: order.orderNo, kind: 'deduct' });
  events.push(ev);
  const inc = g.incidents.find((i) => i.status === 'active' && i.orderId === order.id && i.type === 'audit');
  if (inc) {
    failIncident(g, inc, 'VIP 巡检未通过：订单 #' + pad2(order.seq) + '「' + order.name + '」出现违规操作，事件奖励 ¥' + inc.bonus.toFixed(2) + ' 作废。', events);
  }
  return message;
}

function completeOrder(g, order, events) {
  order.status = 'Completed';
  order.stage = 'done';
  g.completedOrders += 1;
  g.earned = round2(g.earned + order.amount);
  g.cleanStreak = (order.penaltyCount || 0) > 0 ? 0 : g.cleanStreak + 1;
  g.aiIntensity = round2(1 + 0.1 * g.cleanStreak);
  g.aiMode = aiModeFor(g.aiIntensity);
  const oc = pushEvent(g, { type: 'order_completed', outcome: 'success', title: '本单完成', message: order.name + ' 包装完成，计件收入 +¥' + order.amount.toFixed(2) + ' 已入账。', amount: order.amount, orderId: order.id, orderSeq: order.seq, orderNo: order.orderNo });
  events.push(oc);
  const incs = g.incidents.filter((i) => i.orderId === order.id && i.status === 'active');
  for (const inc of incs) {
    if (inc.type === 'bulletin') {
      awardIncident(g, inc, '临时新规已执行：订单 #' + pad2(order.seq) + ' 已加贴「' + inc.extraLabelName + '」标签并完成包装，事件奖励 ¥' + inc.bonus.toFixed(2) + ' 已发放。', events);
    } else if (inc.type === 'audit') {
      if ((order.penaltyCount || 0) === 0) awardIncident(g, inc, 'VIP 巡检通过：订单 #' + pad2(order.seq) + '「' + order.name + '」零失误完成，事件奖励 ¥' + inc.bonus.toFixed(2) + ' 已发放。', events);
      else failIncident(g, inc, 'VIP 巡检未通过：订单 #' + pad2(order.seq) + '「' + order.name + '」出现违规操作，事件奖励 ¥' + inc.bonus.toFixed(2) + ' 作废。', events);
    } else if (inc.type === 'rush') {
      if (Date.now() <= (inc.deadlineMs || 0)) awardIncident(g, inc, '加急件准时完成：订单 #' + pad2(order.seq) + '「' + order.name + '」在限时内完成，事件奖励 ¥' + inc.bonus.toFixed(2) + ' 已发放。', events);
      else failIncident(g, inc, '加急件超时：订单 #' + pad2(order.seq) + '「' + order.name + '」未能在 ' + inc.deadlineSeconds + ' 秒内完成，事件奖励 ¥' + inc.bonus.toFixed(2) + ' 作废。', events);
    }
  }
  const idx = g.orders.indexOf(order);
  const next = g.orders[idx + 1];
  if (next) {
    g.activeOrderId = next.id;
    next.stage = 'awaiting_order';
    triggerIncident(g, next, events);
  } else {
    g.activeOrderId = '';
    g.status = 'Finished';
    g.finishedAt = Date.now();
    g.durationSeconds = Math.max(1, Math.round((g.finishedAt - g.startedAt) / 1000));
    g.accuracyPct = Math.max(0, Math.min(100, Math.round(100 - g.penaltyCount * 10 - g.wrongScans * 5)));
    g.grade = computeGrade(g);
    const net = round2(g.earned + g.eventBonus - g.deducted);
    const st = pushEvent(g, { type: 'settled', outcome: 'success', title: '全部订单完成 · 结算完成', message: '计件 ¥' + g.earned.toFixed(2) + ' + 事件奖励 ¥' + g.eventBonus.toFixed(2) + ' − 扣款 ¥' + g.deducted.toFixed(2) + '，本局净收入 ¥' + net.toFixed(2) + '，评级 ' + g.grade + '。', amount: net, orderId: order.id, orderSeq: order.seq });
    events.push(st);
  }
}

function handleAction(g, body) {
  const events = [];
  const outcome = { ok: false, outcome: 'error', message: '', events, event: null };
  if (g.status !== 'Playing') { outcome.outcome = 'ignored'; outcome.ok = true; outcome.message = '当前对局不在进行中，本次操作未生效。'; return outcome; }
  const order = g.orders.find((o) => o.id === g.activeOrderId);
  if (!order) { outcome.outcome = 'ignored'; outcome.ok = true; outcome.message = '当前没有进行中的订单，本次操作未生效。'; return outcome; }
  if (body.type === 'numeric') {
    const vals = body.values && typeof body.values === 'object' ? body.values : {};
    if (order.stage !== 'awaiting_numeric') {
      outcome.outcome = 'ignored'; outcome.ok = true; outcome.message = '当前阶段无需填写数字，本次提交未生效，未产生扣款。';
      return outcome;
    }
    const wrong = [];
    for (const f of order.numeric) {
      const got = String(vals[f.key] == null ? '' : vals[f.key]).trim();
      if (got !== String(f.value)) wrong.push({ f, got });
    }
    if (wrong.length) {
      const parts = wrong.map((w) => w.f.label + (String(w.got).length ? '填成了 ' + w.got : '未填写') + '（应为 ' + w.f.value + '）');
      const baseMsg = '提交的数字与订单要求不一致：' + parts.join('；') + '。请重新核对后再次确认。';
      const msg = applyPenalty(g, order, '数字确认错误 · 扣款', baseMsg, 1.0, events);
      outcome.outcome = 'error'; outcome.message = msg;
      return outcome;
    }
    order.acceptedNumeric = true;
    g.actionSeq += 1;
    completeOrder(g, order, events);
    outcome.outcome = 'success'; outcome.ok = true;
    outcome.message = g.status === 'Finished' ? '数字确认通过，全部订单已完成。' : '数字确认通过，本单已完成包装。';
    return outcome;
  }
  if (body.type === 'scan') {
    const raw = String(body.rawCode == null ? '' : body.rawCode).trim();
    if (!raw) { outcome.outcome = 'ignored'; outcome.ok = true; outcome.message = '未识别到条码内容，本次操作未生效。'; return outcome; }
    if (order.stage === 'awaiting_order') {
      const expect = 'PSORD:' + order.orderNo;
      if (raw.toUpperCase() === expect.toUpperCase()) {
        order.stage = 'awaiting_spec';
        const ev = pushEvent(g, { type: 'order_ok', outcome: 'success', title: '订单条码已确认', message: '已确认订单 ' + order.orderNo + ' · ' + order.name + '，请结合物品尺寸与重量自主判断箱型并扫描对应的规格条码。', amount: 0, orderId: order.id, orderSeq: order.seq });
        events.push(ev);
        outcome.outcome = 'success'; outcome.ok = true; outcome.message = ev.message;
      } else {
        const msg = applyPenalty(g, order, '订单条码错误 · 扣款', '识别到的订单条码与本单不符，请核对当前订单后重试。', 2.0, events);
        outcome.message = msg;
      }
      return outcome;
    }
    if (order.stage === 'awaiting_spec') {
      const expect = 'PSSPEC:' + order.specCode;
      if (raw.toUpperCase() === expect.toUpperCase()) {
        order.stage = 'awaiting_labels';
        const sp = SPEC_BY_CODE.get(order.specCode);
        const ev = pushEvent(g, { type: 'spec_ok', outcome: 'success', title: '包装规格已确认', message: '已确认包装规格「' + sp.name + ' ' + sp.code + '」· ' + sp.dimText + '，请继续粘贴所需标签。', amount: 0, orderId: order.id, orderSeq: order.seq });
        events.push(ev);
        outcome.outcome = 'success'; outcome.ok = true; outcome.message = ev.message;
      } else {
        const code = raw.replace(/^PSSPEC:/i, '');
        const msg = applyPenalty(g, order, '包装规格错误 · 扣款', '包装规格条码（' + raw + '）与正确箱型不符（应为 ' + order.specCode + '），请核对后重试。', 2.0, events);
        outcome.message = msg;
      }
      return outcome;
    }
    if (order.stage === 'awaiting_labels') {
      const m = /^PSLABEL:([A-Za-z0-9_\-]+)$/i.exec(raw);
      const id = m ? m[1].toUpperCase() : '';
      const allLabels = order.baseLabels.concat(order.extraLabels.filter((x) => !order.baseLabels.includes(x)));
      if (id && allLabels.includes(id) && !order.acceptedLabels.includes(id)) {
        order.acceptedLabels.push(id);
        const name = (LABEL_BY_ID.get(id) || {}).name || id;
        const remaining = allLabels.filter((x) => !order.acceptedLabels.includes(x));
        let msg;
        if (remaining.length) msg = '已确认标签「' + name + '」，本单还需 ' + remaining.length + ' 个标签。';
        else if (order.numeric.length) { order.stage = 'awaiting_numeric'; msg = '已确认标签「' + name + '」，本单所需标签已全部贴好，请在数字九宫格中完成数字确认。'; }
        else { msg = '已确认标签「' + name + '」，本单所需标签已全部贴好。'; completeOrder(g, order, events); }
        const ev = pushEvent(g, { type: 'label_ok', outcome: 'success', title: '标签已确认', message: msg, amount: 0, orderId: order.id, orderSeq: order.seq });
        events.push(ev);
        outcome.outcome = 'success'; outcome.ok = true; outcome.message = msg;
      } else {
        const msg = applyPenalty(g, order, '标签错误 · 扣款', '识别到的标签与当前订单要求不符，请核对所需标签后重试。', 1.5, events);
        outcome.message = msg;
      }
      return outcome;
    }
    // awaiting_numeric / done：扫码不适用（本轮不作扣款，仅中性忽略，避免测试误触）
    outcome.outcome = 'ignored'; outcome.ok = true; outcome.message = '当前订单只需填写数字确认，无需再扫描条码，本次操作未生效。';
    return outcome;
  }
  outcome.outcome = 'ignored'; outcome.ok = true; outcome.message = '未识别的操作类型，本次操作未生效。';
  return outcome;
}

function logAction(g, body, result) {
  LOG.push({ actionId: body && body.actionId, roomCode: g.roomCode, type: body && body.type, raw: body && body.rawCode, values: body && body.values, outcome: result.outcome, events: (result.events || []).map((e) => ({ seq: e.seq, type: e.type, outcome: e.outcome, amount: e.amount, title: e.title })), ts: Date.now() });
  if (LOG.length > 400) LOG.splice(0, LOG.length - 400);
}

/* ------------------------------ HTTP helpers ------------------------------ */
const MIME = { '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.wav': 'audio/wav', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.ico': 'image/x-icon', '.json': 'application/json; charset=utf-8' };

function sendJson(res, status, obj) {
  const data = Buffer.from(JSON.stringify(obj));
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': data.length, 'Cache-Control': 'no-store' });
  res.end(data);
}
function readBody(req) {
  return new Promise((resolve) => {
    let d = '';
    req.on('data', (c) => { d += c; if (d.length > 2e6) req.destroy(); });
    req.on('end', () => { try { resolve(d ? JSON.parse(d) : {}); } catch (e) { resolve({}); } });
  });
}

function renderPage(roomCode, key) {
  let html = fs.readFileSync(SCAN_CSHTML, 'utf8');
  html = html.replace(/^@using[^\n]*\n@\{[\s\S]*?\n\}\n/, '');
  html = html.replace(/@Html\.Raw\(JsonSerializer\.Serialize\(roomCode\)\)/g, JSON.stringify(roomCode));
  html = html.replace(/@Html\.Raw\(JsonSerializer\.Serialize\(key\)\)/g, JSON.stringify(key));
  html = html.replace(/\s+asp-append-version="true"/g, '');
  return html;
}

const server = http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, 'http://127.0.0.1');
    const p = decodeURIComponent(u.pathname);
    if (req.method === 'GET' && /^\/PackSort\/Scan(?:\/[^/]*)?\/?$/.test(p)) {
      const m = /^\/PackSort\/Scan\/([^/]+)\/?$/.exec(p);
      const room = (m ? m[1] : '').toUpperCase();
      const key = String(u.searchParams.get('k') || '');
      const html = renderPage(room, key);
      const buf = Buffer.from(html, 'utf8');
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': buf.length, 'Cache-Control': 'no-store' });
      res.end(buf);
      return;
    }
    if (p.startsWith('/pack-sort/')) {
      const file = path.join(WWW, p);
      if (!file.startsWith(WWW) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { res.writeHead(404); res.end('not found'); return; }
      const ext = path.extname(file).toLowerCase();
      const buf = fs.readFileSync(file);
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Content-Length': buf.length, 'Cache-Control': 'no-store' });
      res.end(buf);
      return;
    }
    if (p === '/favicon.ico') { res.writeHead(204); res.end(); return; }

    if (p === '/mock/reset' && req.method === 'POST') {
      GAMES.clear(); LOG.length = 0;
      sendJson(res, 200, { ok: true });
      return;
    }
    if (p === '/mock/log' && req.method === 'GET') {
      const games = {};
      for (const [room, g] of GAMES.entries()) games[room] = { status: g.status, revision: g.revision, completedOrders: g.completedOrders, earned: g.earned, deducted: g.deducted, eventBonus: g.eventBonus, net: round2(g.earned + g.eventBonus - g.deducted), penaltyCount: g.penaltyCount, eventCount: g.incidents.filter((i) => i.status !== 'active').length, incidents: g.incidents.map((i) => ({ type: i.type, status: i.status, bonus: i.bonus, awarded: i.awarded })), actionCount: g.actionSeq };
      sendJson(res, 200, { ok: true, actions: LOG, games });
      return;
    }
    if (p === '/mock/set-deadline' && req.method === 'POST') {
      const body = await readBody(req);
      const secs = Number(body.seconds);
      let changed = null;
      for (const g of GAMES.values()) {
        if (g.status !== 'Playing') continue;
        const inc = g.incidents.find((i) => i.type === 'rush' && i.status === 'active');
        if (inc) {
          inc.deadlineMs = Date.now() + Math.max(0, secs) * 1000;
          inc.deadlineSeconds = Math.max(0, secs);
          g.revision += 1;
          changed = { room: g.roomCode, deadlineUtc: iso(inc.deadlineMs), deadlineSeconds: inc.deadlineSeconds };
        }
      }
      sendJson(res, 200, changed ? Object.assign({ ok: true }, changed) : { ok: false, message: 'no active rush incident' });
      return;
    }

    // ---------- API ----------
    if (p === '/PackSort/api/scan/join' && req.method === 'POST') {
      const body = await readBody(req);
      const roomCode = String(body.roomCode || '').trim().toUpperCase();
      const key = String(body.key || '').trim();
      const def = ROOMS[roomCode];
      if (!def || def.key !== key) { sendJson(res, 404, { ok: false, message: '房间不存在或设备密钥不匹配，请重新扫描显示端的连接二维码。' }); return; }
      let g = GAMES.get(roomCode);
      if (!g) { g = newGame(roomCode); GAMES.set(roomCode, g); }
      if (g.status === 'Lobby') {
        g.status = 'Playing'; g.startedAt = Date.now(); g.activeOrderId = g.orders[0].id; g.orders[0].stage = 'awaiting_order';
        g.revision += 1;
        // order 1 has no incident; if it did, trigger here
        triggerIncident(g, g.orders[0], []);
      }
      sendJson(res, 200, { ok: true, state: publicState(g), sessionId: g.sid, roomCode: g.roomCode });
      return;
    }
    let m = /^\/PackSort\/api\/sessions\/([^/]+)\/state$/.exec(p);
    if (m && req.method === 'GET') {
      const g = Array.from(GAMES.values()).find((x) => x.sid === m[1]);
      const key = String(u.searchParams.get('k') || '');
      if (!g || g.key !== key) { sendJson(res, 404, { ok: false, message: '工位不存在或已失效。' }); return; }
      sendJson(res, 200, publicState(g));
      return;
    }
    m = /^\/PackSort\/api\/sessions\/([^/]+)\/action$/.exec(p);
    if (m && req.method === 'POST') {
      const body = await readBody(req);
      const g = Array.from(GAMES.values()).find((x) => x.sid === m[1]);
      if (!g || g.key !== String(body.key || '')) { sendJson(res, 404, { ok: false, message: '工位不存在或设备密钥无效。' }); return; }
      if (!body.actionId) { sendJson(res, 400, { ok: false, outcome: 'ignored', message: '缺少操作编号。' }); return; }
      if (g.cache.has(body.actionId)) {
        const prev = g.cache.get(body.actionId);
        sendJson(res, 200, { ok: true, duplicate: true, outcome: prev.outcome, message: prev.message, events: [], event: null, state: publicState(g) });
        return;
      }
      g.revision += 1;
      const result = handleAction(g, body);
      g.revision += 1;
      logAction(g, body, result);
      const state = publicState(g);
      const top = { ok: result.ok, outcome: result.outcome, message: result.message, duplicate: false, events: result.events, event: result.events.length ? result.events[result.events.length - 1] : null, state };
      g.cache.set(body.actionId, { outcome: top.outcome, message: top.message });
      sendJson(res, 200, top);
      return;
    }
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('not found');
  } catch (err) {
    try { sendJson(res, 500, { ok: false, message: 'mock error: ' + (err && err.message ? err.message : String(err)) }); } catch (e) { /* ignore */ }
  }
});
server.listen(PORT, '127.0.0.1', () => {
  console.log('[mock-r3] listening http://127.0.0.1:' + PORT + ' rooms=' + Object.keys(ROOMS).join(','));
});
