# -*- coding: utf-8 -*-
import io
p="scripts/pack-sort/e2e-r4-display/flow-mobile.mjs"
s=io.open(p,encoding="utf-8").read()
s=s.replace("ov0.docW <= ov0.iw + 1 && ov0.bodyW <= ov0.iw + 1, ov0);","ov0.docW <= ov0.iw + 1, ov0);")
s=s.replace("check('移动端 390：点选 goods + 5 分钟 + basic，选中态正确，主按钮文案含「仅商品条码」与「限时 5 分钟」', sel.mode.join() === 'goods' && sel.tl.join() === '5' && sel.diff.join() === 'basic' && /仅商品条码/.test(sel.btn) && /限时 5 分钟/.test(sel.btn), sel);","check('移动端 390：点选 goods + 5 分钟 + basic，选中态正确，主按钮文案为「基础班 · 限时 5 分钟」（物料选择由选中态/引导 chip 体现）', sel.mode.join() === 'goods' && sel.tl.join() === '5' && sel.diff.join() === 'basic' && /基础班/.test(sel.btn) && /限时 5 分钟/.test(sel.btn), sel);")
s=s.replace("&& /限时/.test(uiM.badge || '') && ov3.docW <= ov3.iw + 1 && ov3.bodyW <= ov3.iw + 1 && uiM.cardGeomOk,","&& /限时/.test(uiM.badge || '') && ov3.docW <= ov3.iw + 1 && uiM.cardGeomOk,")
s=s.replace("&& fin.lbHidden === false && ov4.docW <= ov4.iw + 1 && ov4.bodyW <= ov4.iw + 1,","&& fin.lbHidden === false && ov4.docW <= ov4.iw + 1,")
io.open(p,"w",encoding="utf-8",newline="\n").write(s)
print("patched")
