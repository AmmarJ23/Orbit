"""Agent icon concepts. Writes one SVG per concept and sheet.html (real sizes, on the app's colours)."""
import math
def hexa(cx,cy,r): return 'M'+' L'.join(f'{cx+r*math.sin(math.radians(60*i)):.1f} {cy-r*math.cos(math.radians(60*i)):.1f}' for i in range(6))+'Z'
def slot(cx,cy,half,r,deg=-24):
    c,s=math.cos(math.radians(deg)),math.sin(math.radians(deg))
    p=lambda x,y:f'{cx+x*c-y*s:.1f} {cy+x*s+y*c:.1f}'
    return f'M{p(-half,-r)} L{p(half,-r)} A{r} {r} 0 0 1 {p(half,r)} L{p(-half,r)} A{r} {r} 0 0 1 {p(-half,-r)}Z'
H=hexa(128,128,116)
# Close orbit: the craft's fading trail around the planet, thick at the craft and thin at the tail.
def trail(r,head,sweep,wide):
    n=48; p=lambda a,q:f'{128+q*math.cos(math.radians(a)):.1f} {128+q*math.sin(math.radians(a)):.1f}'
    out=[p(head+sweep*i/n,r+wide/2*(1-i/n)) for i in range(n+1)]; inn=[p(head+sweep*i/n,r-wide/2*(1-i/n)) for i in range(n,-1,-1)]
    return 'M'+' L'.join(out+inn)+'Z'
AT=28
CX,CY=128+96*math.cos(math.radians(AT)),128+96*math.sin(math.radians(AT))
C={
 'a-visor':('Visor',f'<path fill="currentColor" fill-rule="evenodd" d="{H} {slot(133,121,42,39)} {hexa(163,108,19)}"/>'),
 'b-prompt':('Prompt',f'<path fill="currentColor" fill-rule="evenodd" d="{H} M70 82 L96 66 L142 128 L96 190 L70 174 L104 128Z M142 164 H194 V192 H142Z"/>'),
 'c-close-orbit':('Close orbit',f'<path fill="currentColor" d="{hexa(122,122,54)}"/><path fill="currentColor" d="{trail(98,AT+30,215,32)}"/><path fill="currentColor" d="{hexa(CX,CY,34)}"/>'),
 'd-craft':('Craft',f'<g transform="translate(19 15) scale(.86) rotate(24 128 128)"><path fill="currentColor" d="M128 8 L172 78 V158 L128 184 L84 158 V78Z"/><path fill="currentColor" fill-opacity=".62" d="M186 104 L240 168 V222 L186 184Z M70 104 L16 168 V222 L70 184Z M106 190 L128 203 L150 190 V222 L128 244 L106 222Z"/></g>'),
}
def svg(k,size,color):
    body=C[k][1].replace('"m"',f'"m{k}{size}{color[1:]}"').replace('#m)',f'#m{k}{size}{color[1:]})')
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="{size}" height="{size}" style="color:{color}">{body}</svg>'
BLUE,AMBER='#79bfff','#d97757'
cols=''
for i,k in enumerate(C):
    open(k+'.svg','w').write(svg(k,256,BLUE).replace(' width="256" height="256"',''))
    def screen(color): return f'<div class="scr"><div class="t">{svg(k,24,color)}<b>Settings agent tab</b></div><p>No task · Orbit ⌥ main</p><hr><p class="f">└ src/control-room.js</p></div>'
    cols+=f'''<section><h2>{"ABCD"[i]} · {C[k][0]}</h2><div class="big">{svg(k,132,BLUE)}</div>
<div class="sizes">{"".join(f"<span>{svg(k,s,BLUE)}<i>{s}</i></span>" for s in (48,30,20,16))}</div>{screen(BLUE)}{screen(AMBER)}
<div class="dlg">{svg(k,20,BLUE)}<b>Launch an agent</b></div></section>'''
open('sheet.html','w').write('''<!doctype html><meta charset="utf-8"><style>*{box-sizing:border-box}body{margin:0;width:1280px;padding:24px;background:#0c1222;color:#eef1f6;font-family:"SF Mono",Menlo,monospace;display:grid;grid-template-columns:repeat(4,1fr);gap:18px}
h2{font-size:17px;margin:0 0 12px}.big{height:190px;display:grid;place-items:center;background:#151e32;border-radius:8px}.sizes{display:flex;justify-content:space-around;align-items:end;height:84px;margin-bottom:14px}.sizes span{display:grid;justify-items:center;gap:6px}i{font:11px Menlo;color:#a9b3c4}
.scr,.dlg{background:#151d2a;padding:14px;margin-bottom:12px;border-radius:6px}.t,.dlg{display:flex;align-items:center;gap:10px;white-space:nowrap}.t b{font-size:18px}.dlg b{font-size:16px}p{font-size:13px;color:#a9b3c4;margin:9px 0}.f{color:#7f8aa0;margin-bottom:0}hr{border:0;border-top:1px solid #34405a}</style>'''+cols)
