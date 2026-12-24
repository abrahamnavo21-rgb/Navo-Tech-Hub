"""Draws the anatomy illustration as SVG (torso.svg, heart.svg).

Units: 900 = distance between the shoulder joints. (700, 200) = the midpoint
between them. Render to PNG with render_art.js after changing this file.
"""
import math
import random
from pathlib import Path

HERE = Path(__file__).parent
CX, CY, W = 700, 200, 900
random.seed(4)


def p(u, v):
    return f"{CX + u * W:.1f} {CY + v * W:.1f}"


def ribs(back):
    out = []
    widths = [.17, .235, .285, .32, .345, .36, .37, .37, .36, .34]
    for i, w in enumerate(widths):
        top = .015 + .073 * i
        side = top + .10 + .012 * i
        for s in (-1, 1):
            if back:
                d = (f"M{p(s*.03, top)} C{p(s*w*.55, top-.05)} {p(s*w*1.0, top)} {p(s*w, side)}")
            else:
                end_u, end_v = (.045, top + .15 + .012 * i) if i < 7 else (.10 + .05 * (i - 7), .70 + .05 * (i - 7))
                d = (f"M{p(s*w, side)} C{p(s*w*.99, side+.09)} {p(s*w*.55, end_v+.055)} {p(s*end_u, end_v)}")
            out.append(f'<path d="{d}"/>')
    return "".join(out)


def bronchi(x, y, ang, length, width, depth, out, side):
    if depth == 0:
        return
    x2, y2 = x + math.cos(ang) * length, y + math.sin(ang) * length
    u, v = abs(x2 - CX) / W, (y2 - CY) / W
    if not (.05 < u < .30 and .04 < v < .62):
        return
    out.append(f'<path d="M{x:.1f} {y:.1f}L{x2:.1f} {y2:.1f}" stroke-width="{width:.1f}"/>')
    for turn in (-1, 1):
        bronchi(x2, y2, ang + turn * random.uniform(.32, .62), length * random.uniform(.74, .88),
                max(width * .72, 1.6), depth - 1, out, side)


def torso():
    tree = []
    for s in (-1, 1):
        a = math.pi / 2 - s * .75
        x0, y0 = CX + s * .055 * W, CY + .20 * W
        tree.append(f'<path d="M{p(0, .145)}L{x0:.1f} {y0:.1f}" stroke-width="17"/>')
        for da in (-.75, 0, .6):
            bronchi(x0, y0, a + da, 70, 10, 7, tree, s)
    spine = "".join(
        f'<rect x="{CX-24-i*.7:.1f}" y="{CY-.30*W+i*47:.1f}" width="{48+i*1.4:.1f}" height="33" rx="9"/>'
        f'<path d="M{CX-46-i*.8:.1f} {CY-.30*W+i*47+17:.1f}h{92+i*1.6:.1f}" stroke-width="9"/>' for i in range(27))
    rings = "".join(f'<path d="M{CX-17} {CY-.20*W+i*19:.1f}q17 7 34 0"/>' for i in range(16))
    lung_r = (f"M{p(-.09,-.005)} C{p(-.15,-.03)} {p(-.23,.06)} {p(-.285,.23)} C{p(-.33,.38)} {p(-.345,.50)} {p(-.335,.62)}"
              f" C{p(-.26,.55)} {p(-.14,.53)} {p(-.055,.58)} C{p(-.045,.45)} {p(-.05,.32)} {p(-.045,.20)} C{p(-.045,.10)} {p(-.05,.02)} {p(-.09,-.005)}Z")
    lung_l = (f"M{p(.09,-.005)} C{p(.15,-.03)} {p(.23,.06)} {p(.285,.23)} C{p(.33,.38)} {p(.345,.50)} {p(.335,.64)}"
              f" C{p(.27,.57)} {p(.22,.56)} {p(.17,.585)} C{p(.19,.50)} {p(.15,.38)} {p(.06,.30)} C{p(.045,.24)} {p(.045,.02)} {p(.09,-.005)}Z")
    clav = "".join(f'<path d="M{p(s*.04,.015)} C{p(s*.16,-.045)} {p(s*.26,.02)} {p(s*.44,-.055)}"/>' for s in (-1, 1))
    arm = "".join(
        f'<circle cx="{CX+s*.475*W:.0f}" cy="{CY+.02*W:.0f}" r="38" fill="url(#bone)"/>'
        f'<path d="M{p(s*.485,.05)} C{p(s*.50,.35)} {p(s*.515,.6)} {p(s*.53,.95)}" stroke-width="38"/>' for s in (-1, 1))
    vess = lambda o: (
        f'<path d="M{p(o,.10)} C{p(.05+o,-.05)} {p(.045+o,-.15)} {p(.075+o,-.30)}"/><path d="M{p(o,.10)} C{p(-.05+o,-.05)} {p(-.045+o,-.15)} {p(-.075+o,-.30)}"/>'
        + "".join(f'<path d="M{p(s*.03+o,.05)} C{p(s*.18,-.03+o)} {p(s*.34,.02+o)} {p(s*.42,.16+o)} S{p(s*.45+o,.6)} {p(s*.485+o,.95)}"/>' for s in (-1, 1))
        + f'<path d="M{p(.012+o,.5)} L{p(.012+o,1.2)}"/>')
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1400 1400">
<defs>
<linearGradient id="bone" x1="0" x2="1" y2="1"><stop stop-color="#f4fbff"/><stop offset="1" stop-color="#a9c6d8"/></linearGradient>
<radialGradient id="lung" cx=".5" cy=".45" r=".75"><stop stop-color="#2b8fb0" stop-opacity=".30"/><stop offset=".7" stop-color="#3fb4d2" stop-opacity=".50"/><stop offset="1" stop-color="#9be8f7" stop-opacity=".85"/></radialGradient>
<clipPath id="in"><path d="{lung_r}"/><path d="{lung_l}"/><path d="M{p(-.07,.1)}H{CX+.07*W:.0f}V{CY+.3*W:.0f}H{CX-.07*W:.0f}Z"/></clipPath>
</defs>
<g fill="none" stroke="#c9dfeb" stroke-linecap="round" stroke-linejoin="round">
<g opacity=".55"><g fill="#c9dfeb" stroke="#c9dfeb">{spine}</g></g>
<g stroke-width="15" opacity=".38">{ribs(True)}</g>
<g stroke="#5f8fe8" stroke-width="9" opacity=".85">{vess(.022)}</g>
<g stroke="#ff6a5c" stroke-width="9" opacity=".9">{vess(0)}</g>
<g fill="url(#lung)" stroke="#aef0fb" stroke-width="4"><path d="{lung_r}"/><path d="{lung_l}"/></g>
<g stroke="#d9fbff" opacity=".8" clip-path="url(#in)">{"".join(tree)}</g>
<g stroke="#d9fbff" stroke-width="7"><path d="M{CX-17} {CY-.22*W:.0f}V{CY+.13*W:.0f}M{CX+17} {CY-.22*W:.0f}V{CY+.13*W:.0f}" stroke-width="4"/>{rings}</g>
<g stroke="url(#bone)" stroke-width="16" opacity=".72">{ribs(False)}</g>
<path d="M{p(-.035,.03)}L{p(.035,.03)}L{p(.026,.12)}L{p(.034,.42)}L{p(0,.53)}L{p(-.034,.42)}L{p(-.026,.12)}Z" fill="#dcebf3" fill-opacity=".5" stroke="#eef8fd" stroke-width="4"/>
<g stroke="url(#bone)" stroke-width="25">{clav}{arm}</g>
</g></svg>'''


def heart():
    # 400 x 400, centre of the heart at (200, 215)
    return '''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400">
<defs><radialGradient id="h" cx=".38" cy=".32" r=".8"><stop stop-color="#ff9c86"/><stop offset=".5" stop-color="#e8443c"/><stop offset="1" stop-color="#8d1622"/></radialGradient></defs>
<g stroke-linecap="round" stroke-linejoin="round" fill="none">
<path d="M126 190V62" stroke="#4d78cf" stroke-width="30"/>
<path d="M172 170C160 92 178 52 214 54C250 56 256 92 254 128" stroke="#d63a35" stroke-width="32"/>
<path d="M186 56V22M212 50V16M236 58V26" stroke="#d63a35" stroke-width="13"/>
<path d="M208 178C214 138 226 124 268 116" stroke="#5f8fe8" stroke-width="28"/>
<path d="M118 178C146 142 196 158 214 160C262 148 306 178 316 232C326 290 312 334 292 344C246 344 164 322 122 268C96 234 98 200 118 178Z" fill="url(#h)" stroke="#ffc2b3" stroke-width="4"/>
<path d="M208 166C222 214 256 280 290 330" stroke="#ffd9a8" stroke-width="7"/>
<path d="M222 206C200 222 188 242 186 268M238 238C224 254 220 272 222 290M226 212C254 214 276 230 284 252M246 250C264 254 278 268 284 286" stroke="#ffd9a8" stroke-width="4"/>
<path d="M132 204C136 236 152 262 176 280" stroke="#8fb0f0" stroke-width="5"/>
</g></svg>'''


(HERE / "torso.svg").write_text(torso())
(HERE / "heart.svg").write_text(heart())
