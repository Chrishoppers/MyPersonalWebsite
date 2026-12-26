"""Generate the handwritten overture partial from the ArtierEN vectors.

The original outline remains the filled artwork.  Every pen stroke is a white
luminance mask travelling along the extracted medial axis; the glyph is only
visible where the stroke has already passed through its own outline.
"""
from pathlib import Path
from lxml import etree
import json, math, re
import numpy as np
ROOT=Path(__file__).resolve().parent
SITE=ROOT.parent
strokes=json.loads((ROOT/'strokes.json').read_text(encoding='utf-8'))
logo=etree.parse(str(SITE/'wwwroot/images/brand/chris-hopper-logo-on-dark.svg')).getroot()
ns={'s':'http://www.w3.org/2000/svg'}
word=logo.find('s:g',ns); paths=list(word)
# skeleton keys map to the real paths, including both p's and the final r.
key_for_src={0:'0',1:'1',2:'2',3:'3',4:'4',6:'5',7:'6',8:'7',9:'7',10:'9',11:'10'}
svg_path=[]
masks=[]

# Per-glyph local pixel bounds/offset from analyze_glyphs.py: localX = 2*x + ox; localY = -(2*y + oy).
# Mapping by stroke key to the (single) glyph's own ox/oy.
CROP={'0':(-8,-806),'1':(597,-876),'2':(1146,-556),'3':(1620,-876),'4':(1874,-524),'5':(2677,-836),'6':(3330,-520),'7':(3720,-556),'9':(4950,-519.57),'10':(5348,-556)}

cursor=0.0; previous_key=None; stroke_rows=[]
for src_index,p in enumerate(paths):
    d=p.get('d','')
    if not d: continue
    if src_index not in key_for_src:
        continue
    key=key_for_src[src_index]
    transform=p.get('transform')
    off=float(re.search(r'translate\(([\d.-]+)',transform).group(1))
    ox,oy=CROP[key]
    # The second p reuses the first p's traced gestures at its own advance.
    if src_index==9: ox+=590
    mask_paths=[]
    for item in strokes[key]:
        pts=[]
        for x,y in item['points']:
            # ox already contains the original glyph translation; add it only once.
            ax=2*float(x)+ox
            ay=-(2*float(y)+oy)
            pts.append((round(ax,1),round(ay,1)))
        plen=sum(math.hypot(pts[i+1][0]-pts[i][0],pts[i+1][1]-pts[i][1]) for i in range(len(pts)-1))
        # Pressure follows the thick body of the stroke. The glyph outline clips the
        # round pen mask, so thin terminals stay sharp rather than ballooning.
        width=round(float(np.percentile(item['widths'],75))+10,1)
        dur=round(max(82,44+plen*.12))
        if previous_key is not None:
            gap=24 if len(mask_paths)>0 else (110 if key=='5' else 48)
            cursor+=gap
        delay=round(cursor)
        dpath='M'+' L'.join(f'{x:.1f} {y:.1f}' for x,y in pts)
        style=f'stroke-dasharray:{plen+1.5:.1f};stroke-dashoffset:{plen+1.5:.1f}'
        mask_paths.append(f'      <path class="ch-intro__ink-stroke" d="{dpath}" fill="none" stroke="#fff" stroke-width="{width:.1f}" stroke-linecap="round" stroke-linejoin="round" style="{style}" data-ch-delay="{delay}" data-ch-duration="{dur}" data-ch-length="{plen+1.5:.1f}" />')
        stroke_rows.append(dict(glyph=key,offset=off,src=src_index,delay=delay,duration=dur,end=delay+dur,length=round(plen,1),width=round(width,1)))
        cursor+=dur
    previous_key=key
    # Masks live in the artwork's native user space. One mask per glyph unions its pen strokes.
    masks.append('\n'.join([
        # Local glyph space includes negative y for descending tails (p) and small overshoots.
        f'    <mask id="chIntroInkMask{src_index}" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse" x="-96" y="-520" width="6320" height="1560" style="mask-type:luminance">',
        *mask_paths,
        '    </mask>'
    ]))
    svg_path.append(f'    <g mask="url(#chIntroInkMask{src_index})"><path d="{d}" transform="{transform}"/></g>')

TOTAL=cursor
STAR_DELAY=round(TOTAL+22)
print('ink total',round(TOTAL),'star delay',STAR_DELAY,'ends',STAR_DELAY+620,'launch',STAR_DELAY+620)
print('\n'.join(f"{r['glyph']:>2} #{r['src']:>2} {r['delay']:>4}–{r['end']:>4} ({r['duration']:>3}ms) len {r['length']:>6} width {r['width']}" for r in stroke_rows))
(ROOT/'timeline.json').write_text(json.dumps(dict(strokes=stroke_rows,total=round(TOTAL),starDelay=STAR_DELAY),ensure_ascii=False,indent=2),encoding='utf-8')
HEADER='''@* Handwritten ArtierEN overture. The original outlines are revealed in stroke order by
   medial-axis ink masks. With JS/reduced motion disabled, the normal page remains visible. *@
<div class="ch-intro" id="chHomeIntro" role="dialog" aria-modal="true" aria-label="Chris Hopper 首页开场">
    <div class="ch-intro__veil" aria-hidden="true"></div>
    <div class="ch-intro__masthead" aria-hidden="true">
        <span class="ch-intro__sign"><i>✦</i> CHRIS HOPPER <em>/ DIGITAL CONSTELLATION</em></span>
        <span class="ch-intro__edition">EDITION III <i></i> 落笔成章</span>
    </div>
    <div class="ch-intro__center">
        <p class="ch-intro__whisper" aria-hidden="true"><span></span>一笔一划<span></span></p>
        <div class="ch-intro__stage">
<svg class="ch-intro__art" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 6151 1208" width="6151" height="1208" aria-hidden="true" focusable="false">
  <defs>
    <linearGradient id="chIntroInk" gradientUnits="userSpaceOnUse" x1="16" y1="880" x2="5857" y2="880"><stop offset="0" stop-color="#72C6FF"/><stop offset=".25" stop-color="#42A2FF"/><stop offset=".50" stop-color="#247FF7"/><stop offset=".75" stop-color="#1D62E8"/><stop offset="1" stop-color="#3E76F5"/></linearGradient>
    <linearGradient id="chIntroStar" gradientUnits="userSpaceOnUse" x1="5899.5" y1="214.5" x2="6135.5" y2="450.5"><stop offset="0" stop-color="#EFFBFF"/><stop offset="1" stop-color="#7DDBFF"/></linearGradient>
    <radialGradient id="chIntroBurst" cx="50%" cy="50%" r="50%"><stop offset="0" stop-color="#F5FBFF" stop-opacity=".95"/><stop offset=".25" stop-color="#A8D8FF" stop-opacity=".72"/><stop offset=".58" stop-color="#42A2FF" stop-opacity=".28"/><stop offset="1" stop-color="#247FF7" stop-opacity="0"/></radialGradient>
'''
FOOTER='''
  </defs>
  <g fill="url(#chIntroInk)" transform="translate(12 880) scale(1 -1)">
    <!--FILLED-->
  </g>
  <circle class="ch-intro__burst" cx="6017.5" cy="332.5" r="185" fill="url(#chIntroBurst)"/>
  <g transform="rotate(8 6017.5 332.5) translate(6017.5 332.5) scale(8.274647887323944) translate(-16 -16)">
    <g class="ch-intro__star">
      <path fill="url(#chIntroStar)" d="M16 1.8c.7 7.3 3.4 10.9 14.2 14.2C19.4 19.3 16.7 22.9 16 30.2 15.3 22.9 12.6 19.3 1.8 16 12.6 12.7 15.3 9.1 16 1.8Z"/>
    </g>
  </g>
</svg>
        </div>
        <div class="ch-intro__loader">
            <div class="ch-intro__track" aria-hidden="true">
                <span class="ch-intro__track-rail"></span>
                <i class="ch-intro__track-flow"></i>
                <i class="ch-intro__track-tip"></i>
            </div>
            <div class="ch-intro__status" role="status" aria-live="polite">
                <span class="ch-intro__status-cn"><i></i><span data-ch-status>正在落笔</span></span>
                <span class="ch-intro__status-en" data-ch-status-en>ONE STROKE AFTER ANOTHER</span>
            </div>
        </div>
    </div>
    <button type="button" class="ch-intro__skip" aria-label="跳过开场动画">跳过 <span>ESC</span></button>
</div>
'''
out=HEADER+'\n'.join(masks)+FOOTER.replace('<!--FILLED-->','\n'.join(svg_path))
# Expose timings to the motion script without duplicating a magic number.
out=out.replace('<svg class="ch-intro__art"',f'<svg class="ch-intro__art" data-ch-ink-total="{round(TOTAL)}" data-ch-star-delay="{STAR_DELAY}"')
(SITE/'Views/Shared/_BrandOverture.cshtml').write_text(out,encoding='utf-8')
print('wrote partial',len(out),'chars')
