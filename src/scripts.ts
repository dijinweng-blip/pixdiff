import type { Board } from "./core/session";
export const listScript = `const sketch = require('sketch')
const boards = []
for (const doc of sketch.getDocuments()) {
    for (const page of doc.pages) {
        for (const layer of page.layers) {
            if (layer.type === 'Artboard' || layer.isFrame) {
                boards.push({document:doc.id,board:layer.id,name:layer.name,documentName:(doc.path || doc.id).split('/').pop(),pageId:page.id,pageName:page.name,width:layer.frame.width,height:layer.frame.height})
            }
        }
    }
}
console.log(encodeURIComponent(JSON.stringify({ok:true,boards})))`;

export function properties(target: Board) {
  return `const sketch = require('sketch')
const doc = sketch.getDocuments().find(d => d.id === ${JSON.stringify(target.document)})
const board = doc && doc.getLayerWithID(${JSON.stringify(target.board)})
if (!board || !(board.type === 'Artboard' || board.isFrame)) throw Error('画板已关闭')
const boxes = []
function visit(layer,x,y,skip) {
    if (layer.hidden) return
    const f = layer.frame
    if (!f || f.width <= 0 || f.height <= 0) return
    const kind=layer.type
    if (kind==='ShapePath' && f.width*f.height < 16) return
    if (boxes.length>=30000) throw Error('画板有效图层超过 30000 个，请按模块拆分')
    const style = kind==='Text' ? JSON.parse(JSON.stringify(layer.style.toJSON())) : layer.style || {}
    const t = layer.transform || {}
    const ignored = !!(skip || t.rotation || t.flippedHorizontally || t.flippedVertically)
    const b = {key:layer.id,x:x+f.x,y:y+f.y,width:f.width,height:f.height,ignored}
    const role = String(layer.name || '').match(/按钮|标题|导航|链接|输入框|页脚|插图|下载区|卡片|页头|列表|标签|选项卡/)
    if (role) b.role = role[0]
    const graphic=kind==='Image'||kind==='Bitmap'||kind==='Shape'||kind==='ShapeGroup'||kind==='SymbolInstance'||layer.isGraphicFrame
    b.kind=kind==='Text'?'text':graphic?(Math.max(f.width,f.height)<=96?'icon':'image'):'container'
    if(kind==='Group' && Math.max(f.width,f.height)<=96 && layer.layers && layer.layers.some(c=>c.type==='Image'||c.type==='Shape'||c.type==='ShapePath') && !layer.layers.some(c=>c.type==='Text')) b.kind='icon'
    if(kind==='ShapePath' && /icon|图标/i.test(layer.name)) b.kind='icon'
    if (layer.type === 'Text') {
        const content=String(layer.text||'').trim().replace(/\\s+/g,' ')
        if(content.length>2048 && Array.from(content).length>2048)b.textOmitted=true
        else b.text=content
        b.fontSize=Number.isFinite(style.fontSize) ? style.fontSize : undefined; b.color=style.textColor
        const w=style.fontWeight
        b.fontWeight=w>=100&&w<=900?w:({0:100,1:100,2:200,3:300,4:300,5:400,6:500,7:500,8:600,9:700,10:800,11:800,12:900,13:900,14:900,15:900})[w]
        if(style.lineHeight>0)b.lineHeight=style.lineHeight
        if(Number.isFinite(style.kerning))b.letterSpacing=style.kerning
    }
    const fills = (style.fills || []).filter(fill=>fill.enabled)
    if (fills.length===1 && fills[0].fillType==='Color') b.background=fills[0].color
    const strokes = (style.borders || []).filter(border=>border.enabled)
    if(strokes.length===1 && strokes[0].fillType==='Color'){
      b.borderWidth=strokes[0].thickness
      b.borderColor=strokes[0].color
    }
    const radii=style.corners && style.corners.radii
    if (radii && radii.length && radii.every(v=>v===radii[0])) b.radius=radii[0]
    if (b.width>0 && b.height>0) boxes.push(b)
    if (kind!=='Shape' && kind!=='ShapePath' && kind!=='Text' && kind!=='Image') for (const child of layer.layers || []) visit(child,b.x,b.y,ignored)
}
for (const layer of board.layers) visit(layer,0,0,false)
console.log(encodeURIComponent(JSON.stringify({ok:true,width:board.frame.width,height:board.frame.height,boxes})))`;
}
