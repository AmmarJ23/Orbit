"""Round two: takes on Craft, and Craft combined with the visor, planet and trail. Writes round2.html."""
from build import hexa, slot, trail, BLUE
P=lambda d,o=1:f'<path fill="currentColor" fill-rule="evenodd"{"" if o==1 else f" fill-opacity=\"{o}\""} d="{d}"/>'
G=lambda body,s=.86,r=24,x=128,y=128:f'<g transform="translate({x} {y}) rotate({r}) scale({s}) translate(-128 -128)">{body}</g>'
HULL='M128 6 L178 84 V176 L128 206 L78 176 V84Z'
FINS='M192 118 L246 178 V240 L192 206Z M64 118 L10 178 V240 L64 206Z'
WIDE='M128 2 L192 78 V174 L128 211 L64 174 V78Z'
WFINS='M206 124 L252 176 V238 L206 204Z M50 124 L4 176 V238 L50 204Z'
C={
 '1':('Bold craft',G(P(HULL)+P(FINS),.9,24,158,110)),
 '2':('Faceted craft',G(P('M128 6 L78 84 L128 112Z M64 118 L10 178 V240 L64 206Z')+P('M128 6 L178 84 L128 112Z M78 84 L128 112 V206 L78 176Z',.82)+P('M178 84 L128 112 V206 L178 176Z M192 118 L246 178 V240 L192 206Z',.58),.9,24,158,110)),
 '3':('Glider',G(P(f'M128 6 L232 214 L166 190 L128 236 L90 190 L24 214Z {hexa(128,132,27)}'),1,24,163,123)),
 '4':('Solid craft',G(P(f'M128 4 L178 82 V136 L230 192 V230 L166 206 H90 L26 230 V192 L78 136 V82Z {hexa(128,104,25)}')+P('M104 220 H152 L128 254Z'),.92,24,148,118)),
 '5':('Visor craft',G(P(f'{WIDE} {slot(128,104,16,29,0)} {hexa(140,104,14)}')+P(WFINS),.88,24,158,110)),
 '6':('Pilot',P(f'{hexa(128,104,98)} {slot(132,98,35,33)} {hexa(157,87,16)}')+P('M30 170 L106 214 V248 L30 206Z M226 170 L150 214 V248 L226 206Z',.62)),
 '7':('Craft in planet',P(hexa(128,128,122)+' M146 46')+''),
 '8':('Craft in orbit',P(hexa(153,150,38))+P(trail(100,-200,-205,28))+G(P(HULL)+P(FINS),.42,45,84,74)),
}
# 7: the craft is cut out of the planet, so transform its points into the same path.
import math,re
def moved(d,s,r,x,y):
    c,n=math.cos(math.radians(r)),math.sin(math.radians(r)); out=[]; px=py=0
    for k,args in re.findall(r'([MLVZ])([^MLVZ]*)',d):
        v=[float(q) for q in args.split()]
        if k=='Z': out.append('Z'); continue
        px,py=(px,v[0]) if k=='V' else v
        a,b=(px-128)*s,(py-128)*s; out.append(f'{"M" if k=="M" else "L"}{x+a*c-b*n:.1f} {y+a*n+b*c:.1f}')
    return ' '.join(out)
C['7']=('Craft in planet',P(hexa(128,128,122)+' '+moved(HULL+' '+FINS,.56,24,144,118)))
def svg(k,size,color=BLUE): return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="{size}" height="{size}" style="color:{color}">{C[k][1]}</svg>'
if __name__=='__main__':
    style=open('sheet.html').read().split('<section>')[0]
    cards=''
    for k,(name,_) in C.items():
        open(f'round2-{k}-{name.lower().replace(" ","-")}.svg','w').write(svg(k,256).replace(' width="256" height="256"',''))
        cards+=f'<section><h2>{k} · {name}</h2><div class="big">{svg(k,132)}</div><div class="sizes">{"".join(f"<span>{svg(k,s)}<i>{s}</i></span>" for s in (48,30,20,16))}</div><div class="scr"><div class="t">{svg(k,24)}<b>Settings agent tab</b></div><p>No task · Orbit ⌥ main</p></div><div class="dlg">{svg(k,20)}<b>Launch an agent</b></div></section>'
    open('round2.html','w').write(style+cards)
