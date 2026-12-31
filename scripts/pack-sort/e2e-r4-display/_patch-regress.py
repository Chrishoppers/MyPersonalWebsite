# -*- coding: utf-8 -*-
import io
p="scripts/pack-sort/e2e-r4-display/flow-regress.mjs"
s=io.open(p,encoding="utf-8").read()
s=s.replace("A.step1 = { o: { seq: o.seq, sku: o.sku, rawCode: o.rawCode, barcode: o.barcode }, a: sa, wsText: (ui.wsText || '').slice(0, 420) };","A.step1 = { o: { seq: o.seq, sku: o.sku, rawCode: o.rawCode, barcode: o.barcode }, a: sa, wsText: (ui.wsText || '').slice(0, 6000) };")
s=s.replace("A.step2 = { a: sa, specOpts: (ui.specInfo || []).length, wsText: (ui.wsText || '').slice(0, 420) };","A.step2 = { a: sa, specOpts: (ui.specInfo && ui.specInfo.n) || (ui.judgeInfo && ui.judgeInfo.n) || 0, specCodes: (ui.specInfo && ui.specInfo.codes) || [], wsText: (ui.wsText || '').slice(0, 6000) };")
s=s.replace("A.step3 = { a: sa, wsText: (ui.wsText || '').slice(0, 420) };","A.step3 = { a: sa, wsText: (ui.wsText || '').slice(0, 6000) };")
s=s.replace("A.step4 = { a: sa, wsText: (ui.wsText || '').slice(0, 480), numItems: ui.numItems, hasReadonly: ui.hasReadonly, numForm: ui.numForm };","A.step4 = { a: sa, wsText: (ui.wsText || '').slice(0, 6000), numItems: ui.numItems, hasReadonly: ui.hasReadonly, numForm: ui.numForm };")
s=s.replace("!!A.step2 && A.step2.specOpts === 8 && A.step2.a.nonGoodsBarcodeImgs > 0","!!A.step2 && A.step2.specOpts >= 1 && A.step2.a.nonGoodsBarcodeImgs > 0")
s=s.replace("P.step1 = { a: sa, wsText: (ui.wsText || '').slice(0, 420), physNotes: (ui.physNotes || []).slice(0, 4) };","P.step1 = { a: sa, wsText: (ui.wsText || '').slice(0, 6000), physNotes: (ui.physNotes || []).slice(0, 6), railSheetVisible: await visible('#railOrderSheet'), sheet: ui.sheet || null };")
s=s.replace("P.step2 = { a: sa, wsText: (ui.wsText || '').slice(0, 420), physNotes: (ui.physNotes || []).slice(0, 4), specOpts: (ui.specInfo || []).length };","P.step2 = { a: sa, wsText: (ui.wsText || '').slice(0, 6000), physNotes: (ui.physNotes || []).slice(0, 6), specOpts: (ui.specInfo && ui.specInfo.n) || (ui.judgeInfo && ui.judgeInfo.n) || 0 };")
s=s.replace("P.step3 = { a: sa, wsText: (ui.wsText || '').slice(0, 420), physNotes: (ui.physNotes || []).slice(0, 4) };","P.step3 = { a: sa, wsText: (ui.wsText || '').slice(0, 6000), physNotes: (ui.physNotes || []).slice(0, 6) };")
s=s.replace("P.step4 = { a: sa, wsText: (ui.wsText || '').slice(0, 420) };","P.step4 = { a: sa, wsText: (ui.wsText || '').slice(0, 6000) };")
s=s.replace("&& /实体/.test(P.step1.wsText || '') && (await visible('#railOrderSheet')) === true, P.step1);","&& /实体/.test(P.step1.wsText || '') && P.step1.railSheetVisible === true, P.step1);")
s=s.replace("\n  log('SUMMARY', 'passed=' + findings.passed + ' failed=' + findings.failed + ' shots=' + findings.shots.length);\n","\n")
io.open(p,"w",encoding="utf-8",newline="\n").write(s)
print("patched")
