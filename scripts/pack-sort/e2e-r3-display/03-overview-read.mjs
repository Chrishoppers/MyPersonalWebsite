const task = await useTaskSpace("pack-sort-r3-display");
const page = task.page("p1");
const out = await page.evaluate(async () => {
  const r = await fetch("/PackSort/api/overview", { cache: "no-store" });
  const o = await r.json();
  return {
    activeSessionId: o.activeSessionId,
    activeStatus: o.activeSessionStatus || o.activeSessionState || null,
    activeDifficulty: o.activeSessionDifficulty,
    activeMaterialMode: o.activeSessionMaterialMode,
    keys: Object.keys(o).filter(k => /active|totalEvent|totalRound|totalNet/i.test(k)),
    history: (o.recentRounds || []).slice(0, 3).map(r => ({ d: r.difficulty, m: r.materialMode, net: r.net, ev: r.eventBonus, evc: r.eventCount, keys: Object.keys(r) })),
    ai: o.aiMode || o.aiIntensity || null,
    diffs: (o.difficulties || []).map(d => ({ c: d.code, unlocked: d.unlocked, completed: d.completed, hint: d.unlockHint, orderCount: d.orderCount, tagline: d.tagline })),
  };
});
console.log(JSON.stringify(out, null, 1));
