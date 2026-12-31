(() => {
  const g = (id) => document.getElementById(id);
  const vis = (el) => {
    if (!el) return false;
    if (el.hidden) return false;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || Number(cs.opacity) === 0) return false;
    return el.getClientRects().length > 0;
  };
  const txt = (el) => (el ? String(el.textContent || '').replace(/\s+/g, ' ').trim() : '');
  const qa = (sel) => Array.from(document.querySelectorAll(sel));
  const oc = g('orderCard');
  const fin = g('viewFinish');
  const modal = g('numericModal');
  const imgs = qa('img').map((i) => ({ src: i.getAttribute('src') || '', complete: i.complete, nw: i.naturalWidth, vis: vis(i), cls: i.className || '' }));
  const brokenImgs = qa('img').filter((i) => i.complete && i.naturalWidth === 0).map((i) => ({ src: i.getAttribute('src') || '(inline)', cls: i.className || '' }));
  const rawText = document.body ? (document.body.innerText || '') : '';
  const voiceLog = Array.isArray(window.__psVoiceLog) ? window.__psVoiceLog.slice(-80) : [];
  const played = Array.isArray(window.__played) ? window.__played.slice(-30) : [];
  const numInputs = qa('#numericFields .num-input');
  const activeEl = document.activeElement;
  return {
    view: document.body ? (document.body.dataset.view || '') : '',
    bodyCls: document.body ? document.body.className : '',
    isGoods: document.body ? document.body.classList.contains('is-goods') : false,
    isPhysical: document.body ? document.body.classList.contains('is-physical') : false,
    ready: document.readyState,
    url: location.href,
    scrollY: window.scrollY,
    scrollH: document.documentElement.scrollHeight,
    innerH: window.innerHeight,
    maxScroll: Math.max(0, document.documentElement.scrollHeight - window.innerHeight),
    overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    fb: {
      open: vis(g('feedbackBar')),
      tone: g('feedbackBar') ? (g('feedbackBar').dataset.tone || '') : '',
      title: txt(g('fbTitle')), msg: txt(g('fbMsg')),
      amount: vis(g('fbAmount')) ? txt(g('fbAmount')) : '',
    },
    modal: {
      open: vis(modal),
      error: g('numericCard') ? g('numericCard').classList.contains('is-error') : false,
      status: txt(g('numericStatus')), title: txt(g('numericTitle')),
      orderNo: txt(g('numericOrderNo')), orderName: txt(g('numericOrderName')),
      fields: numInputs.map((el) => {
        const wrap = el.closest('.num-field');
        return { key: el.dataset.key || '', value: el.value, maxLength: el.maxLength, active: !!wrap && wrap.classList.contains('is-active'), readOnly: el.readOnly, focused: activeEl === el };
      }),
      confirmAria: g('numericConfirm') ? g('numericConfirm').getAttribute('aria-disabled') : '',
      reopen: vis(g('numericReopen')),
      penaltyVisible: vis(g('numericPenalty')), penaltyAmount: vis(g('numericPenalty')) ? txt(g('numericPenalty')) : '',
    },
    order: {
      id: oc ? (oc.dataset.orderId || '') : '',
      no: oc ? txt(oc.querySelector('.order-no')) : '',
      name: oc ? txt(oc.querySelector('.order-name')) : '',
      goodsBadge: oc ? txt(oc.querySelector('.order-goods')) : '',
      physicalBadge: oc ? txt(oc.querySelector('.order-physical')) : '',
      hasBarcodeImg: oc ? !!oc.querySelector('img[src*="Barcode"], img[src*="barcode"]') : false,
      thumb: qa('#orderCard .order-thumb img').map((i) => ({ src: i.getAttribute('src') || '', nw: i.naturalWidth, complete: i.complete })),
      lchips: qa('#orderCard .lchip').map((el) => ({ text: txt(el), extra: el.classList.contains('is-extra'), done: el.classList.contains('is-done') })),
      extraNote: oc && oc.querySelector('.label-extra-note') ? txt(oc.querySelector('.label-extra-note')) : '',
      numericText: oc && oc.querySelector('.order-numeric') ? txt(oc.querySelector('.order-numeric')) : '',
      textLen: oc ? txt(oc).length : 0,
    },
    stage: {
      stage: g('stagePanel') ? (g('stagePanel').dataset.stage || '') : '',
      title: txt(g('stageTitle')), desc: txt(g('stageDesc')), tag: txt(g('stageTag')),
      count: txt(g('stageCount')), steps: txt(g('stageSteps')),
    },
    hud: {
      timedOpen: vis(g('hudTimed')),
      timedCls: g('hudTimed') ? (g('hudTimed').className || '') : '',
      timedHidden: g('hudTimed') ? !!g('hudTimed').hidden : true,
      timedLimit: txt(g('hudTimedLimit')), timedLabel: txt(g('hudTimedLabel')),
      timedValue: txt(g('hudTimedValue')), timedNote: txt(g('hudTimedNote')),
      timedFill: g('hudTimedFill') ? (g('hudTimedFill').style.width || '') : '',
      timedOverflow: g('hudTimed') ? (g('hudTimed').scrollWidth - g('hudTimed').clientWidth) : 0,
      timedRect: g('hudTimed') ? (() => { const r = g('hudTimed').getBoundingClientRect(); return { left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width), top: Math.round(r.top), bottom: Math.round(r.bottom) }; })() : null,
      timedText: txt(g('hudTimed')),
      completed: txt(g('hudCompleted')), total: txt(g('hudTotal')), net: txt(g('hudNet')),
      deduct: txt(g('hudDeduct')), time: txt(g('hudTime')),
      diffHidden: g('hudDiff') ? (g('hudDiff').hidden || getComputedStyle(g('hudDiff')).display === 'none') : true,
      stationTitle: txt(g('hudStationTitle')),
    },
    manual: {
      placeholder: g('manualInput') ? (g('manualInput').placeholder || '') : '',
      hint: txt(g('manualHintText')),
      chipVisible: vis(g('manualModeChip')), chipText: txt(g('manualModeChip')),
      value: g('manualInput') ? g('manualInput').value : '',
    },
    overlay: { completeOpen: vis(g('completeOverlay')), completeAmount: txt(g('completeAmount')), completeName: txt(g('completeName')) },
    finish: {
      open: vis(fin),
      eyebrow: txt(g('finishEyebrow')),
      timedOpen: vis(g('finishTimed')),
      timedHidden: g('finishTimed') ? !!g('finishTimed').hidden : true,
      timedState: g('finishTimed') ? (g('finishTimed').dataset.state || '') : '',
      timedText: txt(g('finishTimed')),
      pill: txt(g('finishTimedPill')), line: txt(g('finishTimedLine')), note: txt(g('finishTimedNote')),
      grade: txt(g('finishGrade')), badge: txt(g('finishBadgeText')), title: txt(g('finishTitle')), sub: txt(g('finishSub')),
      net: txt(g('finishNet')), earned: txt(g('finishEarned')), bonus: txt(g('finishEventBonus')),
      bonusZero: g('finishEventBonus') ? g('finishEventBonus').classList.contains('is-zero') : false,
      deducted: txt(g('finishDeducted')), orders: txt(g('finishOrders')), accuracy: txt(g('finishAccuracy')),
      penalties: txt(g('finishPenalties')), time: txt(g('finishTime')),
      eventsOpen: vis(g('finishEvents')), eventsSummary: txt(g('finishEventSummary')),
    },
    sound: {
      pressed: g('soundToggle') ? g('soundToggle').getAttribute('aria-pressed') : '',
      label: g('soundToggle') ? (g('soundToggle').getAttribute('aria-label') || '') : '',
      psSoundEnabled: !!(window.PS && PS.sound && PS.sound.isEnabled && PS.sound.isEnabled()),
    },
    rects: (() => {
      const r = (id) => { const el = g(id); if (!el) return null; const b = el.getBoundingClientRect(); return { top: Math.round(b.top + window.scrollY), h: Math.round(b.height), vtop: Math.round(b.top), vbottom: Math.round(b.bottom) }; };
      return { order: r('orderCard'), stage: r('stagePanel'), manual: r('manualInput'), orderForm: r('manualForm'), numericFields: r('numericFields'), numericCard: r('numericCard') };
    })(),
    brokenImgs,
    imgCount: imgs.length,
    imgs: imgs.map((i) => ({ src: i.src.split('/').slice(-1)[0], nw: i.nw, vis: i.vis, cls: i.cls })),
    rawTextLeak: /PSORD:|PSSKU:|PSSPEC:|PSLABEL:|PSNUM:/.test(rawText),
    hasUndefined: /\bundefined\b/.test(rawText) || /\bNaN\b/.test(rawText),
    voiceLog,
    spoken: Array.isArray(window.__spoken) ? window.__spoken.slice(-30) : [],
    speakStubErr: window.__speakStubErr || '',
    played,
  };
})()
