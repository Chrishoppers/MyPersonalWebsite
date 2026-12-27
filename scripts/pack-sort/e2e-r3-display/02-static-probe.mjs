/* static probe: which Index build is live on 5088, what static assets it references */
const BASE = 'http://127.0.0.1:5088';
const task = await useTaskSpace('pack-sort-r3-display');
const page = task.page('p1');
await page.goto(BASE + '/PackSort');
await page.waitForFunction(() => document.querySelectorAll('#difficultyCards .diff-card').length === 3, undefined, { timeout: 20000 });
await page.waitForTimeout(500);
const out = await page.evaluate(async () => {
  const html = await (await fetch('/PackSort', { cache: 'no-store' })).text();
  const ids = ['heroAiBadge', 'heroAiMode', 'heroEventBonus', 'heroEventSub', 'materialModeSection', 'materialModeOptions', 'materialModeHint', 'btnLobbyOrderSheet', 'shiftAiBadge', 'shiftAiMode', 'shiftModeBadge', 'shiftModeText', 'statEventBonus', 'railOrderSheet', 'finishEventRow', 'finishEventBonus', 'finishEventCount', 'finishEventKpi', 'btnFinishOrderSheet', 'difficultySection', 'heroSpecBadge'];
  const scripts = [...html.matchAll(/<script[^>]+src="([^"]+)"/g)].map((m) => m[1]);
  const css = [...html.matchAll(/<link[^>]+href="([^"]+\.css[^"]*)"/g)].map((m) => m[1]);
  const jsUrl = scripts.find((s) => s.indexOf('display.js') >= 0);
  const cssUrl = css.find((s) => s.indexOf('display.css') >= 0);
  const js = jsUrl ? await (await fetch(jsUrl, { cache: 'no-store' })).text() : '';
  const cs = cssUrl ? await (await fetch(cssUrl, { cache: 'no-store' })).text() : '';
  return {
    ids: ids.map((id) => id + ':' + (html.indexOf('id="' + id + '"') >= 0 ? 'Y' : '-')),
    scripts, css, jsUrl, cssUrl,
    jsMarkers: { incidentPanelHtml: js.indexOf('function incidentPanelHtml') >= 0, physicalOrder: js.indexOf('orderSheetHref') >= 0, r3Events: js.indexOf('event_alert') >= 0, finishSheet: js.indexOf('btnFinishOrderSheet') >= 0, bytes: js.length },
    cssMarkers: { aiPanel: cs.indexOf('.ai-panel') >= 0, materialMode: cs.indexOf('.material-mode') >= 0, incident: cs.indexOf('.incident-card') >= 0, bytes: cs.length },
    doc: { w: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth },
  };
});
console.log(JSON.stringify(out, null, 1));
