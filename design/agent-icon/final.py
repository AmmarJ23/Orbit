"""Writes the chosen agent icon, 2 (faceted craft), to the app with its final coordinates and solid colours."""
from round2 import moved
LIT,MID,SHADE='#79bfff','#67a2d9','#517ba6'
FACETS=[('M64 118 L10 178 V240 L64 206Z',LIT),('M78 84 L128 112 V206 L78 176Z',MID),('M128 6 L78 84 L128 112Z',LIT),
        ('M128 6 L178 84 L128 112Z',MID),('M178 84 L128 112 V206 L178 176Z',SHADE),('M192 118 L246 178 V240 L192 206Z',SHADE)]
paths=''.join(f'\n  <path fill="{c}" stroke="{c}" d="{moved(d,.9,24,158,110)}"/>' for d,c in FACETS)
open('../../desktop/src/assets/agent-mark.svg','w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" stroke-width="2" stroke-linejoin="round">{paths}\n</svg>\n')
