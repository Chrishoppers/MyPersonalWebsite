/* Round 3 display E2E run configurations. Selected via run.json ({ "names": [...] }). */
const MASTER_INC = [
  { kind: 'bulletin', seq: 2, status: 'success' },
  { kind: 'rush', seq: 4, status: 'success' },
  { kind: 'audit', seq: 6, status: 'failed' },
  { kind: 'bulletin', seq: 7, status: 'success' },
  { kind: 'rush', seq: 9, status: 'success' }
];
const ADV_INC = [
  { kind: 'bulletin', seq: 2, status: 'success' },
  { kind: 'rush', seq: 4, status: 'success' },
  { kind: 'audit', seq: 5, status: 'failed' },
  { kind: 'bulletin', seq: 7, status: 'success' }
];
const BASIC_INC = [
  { kind: 'bulletin', seq: 2, status: 'success' },
  { kind: 'rush', seq: 5, status: 'success' }
];
/* 390 端：机器人每单要截图/滚动/布局审计，45s 加急时限内可能超时 → rush 结果以服务端真实判定为准（success|failed 均接受，自洽性由 flow 断言）。 */
const anyRush = (arr) => arr.map((x) => (x.kind === 'rush' ? { ...x, status: 'any' } : x));

export const CONFIGS = {
  'basic-digital': { diff: 'basic', mode: 'digital', tag: 'r3-basic-digital', wrongSpecSeq: 3, wrongNumericSeq: 4, expectKinds: ['bulletin', 'rush'], expectIncidents: BASIC_INC, labelShotSeq: 2, shotOrders: [1, 2, 5], afterFinish: 'playAgain' },
  'advanced-digital': { diff: 'advanced', mode: 'digital', tag: 'r3-advanced-digital', wrongSpecSeq: 5, wrongNumericSeq: 6, expectKinds: ['bulletin', 'rush', 'audit'], expectIncidents: ADV_INC, labelShotSeq: 2, shotOrders: [1, 2, 4, 5], afterFinish: 'playAgain' },
  'master-digital': { diff: 'master', mode: 'digital', tag: 'r3-master-digital', wrongSpecSeq: 6, wrongNumericSeq: 8, expectKinds: ['bulletin', 'rush', 'audit'], expectIncidents: MASTER_INC, labelShotSeq: 4, shotOrders: [1, 2, 4, 6, 9], afterFinish: 'playAgain' },
  'basic-physical': { diff: 'basic', mode: 'physical', tag: 'r3-basic-physical', wrongSpecSeq: 3, wrongNumericSeq: 4, expectKinds: ['bulletin', 'rush'], expectIncidents: BASIC_INC, labelShotSeq: 2, shotOrders: [1, 2, 5], afterFinish: 'home' },
  'advanced-physical': { diff: 'advanced', mode: 'physical', tag: 'r3-advanced-physical', wrongNumericSeq: 5, wrongSpecSeq: 6, expectKinds: ['bulletin', 'rush', 'audit'], expectIncidents: ADV_INC, labelShotSeq: 5, shotOrders: [1, 2, 5], afterFinish: 'playAgain' },
  'master-physical': { diff: 'master', mode: 'physical', tag: 'r3-master-physical', wrongSpecSeq: 6, wrongNumericSeq: 8, expectKinds: ['bulletin', 'rush', 'audit'], expectIncidents: MASTER_INC, labelShotSeq: 4, shotOrders: [1, 2, 4, 9], afterFinish: 'playAgain' },
  'master-digital-390': { diff: 'master', mode: 'digital', mobile: true, tag: 'r3-mobile-master-digital', wrongSpecSeq: 6, wrongNumericSeq: 8, expectKinds: ['bulletin', 'rush', 'audit'], expectIncidents: anyRush(MASTER_INC), labelShotSeq: 4, shotOrders: [1, 2, 4, 6, 9], afterFinish: 'home' },
  'master-physical-390': { diff: 'master', mode: 'physical', mobile: true, tag: 'r3-mobile-master-physical', wrongSpecSeq: 6, wrongNumericSeq: 8, expectKinds: ['bulletin', 'rush', 'audit'], expectIncidents: anyRush(MASTER_INC), labelShotSeq: 4, shotOrders: [1, 2, 4, 9], afterFinish: 'playAgain' },
  'basic-physical-390': { diff: 'basic', mode: 'physical', mobile: true, tag: 'r3-mobile-basic-physical', wrongSpecSeq: 3, wrongNumericSeq: 4, expectKinds: ['bulletin', 'rush'], expectIncidents: anyRush(BASIC_INC), labelShotSeq: 2, shotOrders: [1, 2, 5], afterFinish: 'home' }
};
