/* Quick probe: current overview.activeSession* and leaderboard summary (read-only). */
import { getPage, call, sleep, BASE } from './lib.mjs';
const page = await getPage(1440, 900);
await page.goto(BASE + '/PackSort');
await sleep(1800);
const r = await call(page, 'GET', '/PackSort/api/overview');
const o = r.data || {};
const lb5 = await call(page, 'GET', '/PackSort/api/leaderboard?timeLimit=5&difficulty=all&limit=10');
const lb10 = await call(page, 'GET', '/PackSort/api/leaderboard?timeLimit=10&difficulty=all&limit=10');
console.log('OVERVIEW', JSON.stringify({ status: r.status, activeSessionId: o.activeSessionId, activeSessionStatus: o.activeSessionStatus, activeDiff: o.activeSessionDifficulty, activeMode: o.activeSessionMaterialMode, activeTl: o.activeSessionTimeLimitMinutes, keys: Object.keys(o) }));
console.log('LB5', JSON.stringify({ total: lb5.data && lb5.data.total, myRank: lb5.data && lb5.data.myRank, rows: (lb5.data && lb5.data.rows || []).map((x) => x.rank + ':' + x.sessionId.slice(0, 6) + ':' + x.difficulty + ':' + x.materialMode + ':' + x.net + ':' + x.completedOrders + '/' + x.totalOrders + (x.timedOut ? ':TO' : '') + (x.isMe ? ':me' : '')) }));
console.log('LB10', JSON.stringify({ total: lb10.data && lb10.data.total, myRank: lb10.data && lb10.data.myRank, rows: (lb10.data && lb10.data.rows || []).map((x) => x.rank + ':' + x.sessionId.slice(0, 6) + ':' + x.difficulty + ':' + x.net + ':' + x.completedOrders + '/' + x.totalOrders + (x.timedOut ? ':TO' : '')) }));
process.exit(0);
