import * as fontkit from 'fontkit';
const font=fontkit.openSync('./source/ArtierEN/ArtierEN-2.ttf');
const cp=new Set(font.characterSet);
console.log(JSON.stringify({postscriptName:font.postscriptName,familyName:font.familyName,subfamilyName:font.subfamilyName,unitsPerEm:font.unitsPerEm,ascent:font.ascent,descent:font.descent,lineGap:font.lineGap,capHeight:font.capHeight,xHeight:font.xHeight,numGlyphs:font.numGlyphs,bbox:font.bbox,italicAngle:font.italicAngle,glyphsCovered:{middleDot:cp.has(0x00b7),bullet:cp.has(0x2022),period:cp.has(0x2e),amp:cp.has(0x26),digits:[...'0123456789'].map(c=>cp.has(c.codePointAt(0))),upper:[...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'].every(c=>cp.has(c.codePointAt(0))),lower:[...'abcdefghijklmnopqrstuvwxyz'].every(c=>cp.has(c.codePointAt(0)))}},null,2));
for(const text of ['Chris Hopper','CH','Chris','Hopper','Build · Play · Reflect','BUILD · PLAY · REFLECT','Curious by nature']){
 const run=font.layout(text);let cursor=0,minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;const glyphs=[];
 for(let i=0;i<run.glyphs.length;i++){const g=run.glyphs[i],p=run.positions[i];const b=g.bbox;if(g.id!==0){minX=Math.min(minX,cursor+p.xOffset+b.minX);minY=Math.min(minY,p.yOffset+b.minY);maxX=Math.max(maxX,cursor+p.xOffset+b.maxX);maxY=Math.max(maxY,p.yOffset+b.maxY);}glyphs.push({ch:text[i],id:g.id,name:g.name,adv:p.xAdvance,bbox:b});cursor+=p.xAdvance+p.xOffset;}
 console.log(JSON.stringify({text,advance:cursor,bounds:{minX,minY,maxX,maxY,w:maxX-minX,h:maxY-minY},glyphs}));
}
