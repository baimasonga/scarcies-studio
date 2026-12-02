"""Generates the bundled, project-owned fabric and motif artwork (SVG).

Run from the repository root:  python3 scripts/make-assets.py
"""
import math
import os

FAB = 'src/assets/fabrics'
MOT = 'src/assets/motifs'
os.makedirs(FAB, exist_ok=True)
os.makedirs(MOT, exist_ok=True)

# 1. Sunburst wax print: 400x400 seamless tile
s = ['<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400">', '<rect width="400" height="400" fill="#e0662a"/>']
for cx, cy in [(0, 0), (400, 0), (0, 400), (400, 400), (200, 200)]:
    for r, c in [(150, '#1d3b6b'), (120, '#f4c542'), (95, '#7a1f1f'), (70, '#f6ead2'), (45, '#1d3b6b'), (22, '#f4c542')]:
        s.append(f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="{c}"/>')
    for k in range(16):
        a = 2 * math.pi * k / 16
        s.append(f'<circle cx="{cx+58*math.cos(a):.1f}" cy="{cy+58*math.sin(a):.1f}" r="6" fill="#e0662a"/>')
for cx, cy in [(200, 0), (0, 200), (400, 200), (200, 400)]:
    s.append(f'<circle cx="{cx}" cy="{cy}" r="28" fill="#f6ead2"/><circle cx="{cx}" cy="{cy}" r="14" fill="#2e7d4f"/>')
s.append('</svg>')
open(f'{FAB}/sunburst-wax.svg', 'w').write('\n'.join(s))

# 2. Indigo resist (adire-inspired): 300x300 tile
s = ['<svg xmlns="http://www.w3.org/2000/svg" width="300" height="300" viewBox="0 0 300 300">', '<rect width="300" height="300" fill="#1c2f5e"/>', '<g fill="none" stroke="#dfe6f2" stroke-width="5">']
for x, y in [(0, 0), (150, 0), (0, 150), (150, 150)]:
    for k in range(1, 5):
        s.append(f'<rect x="{x+k*15}" y="{y+k*15}" width="{150-2*k*15}" height="{150-2*k*15}" transform="rotate(45 {x+75} {y+75})" opacity="{1-k*0.15}"/>')
s.append('</g><g fill="#dfe6f2">')
for x in range(0, 301, 50):
    for y in range(0, 301, 50):
        if (x + y) % 100 == 0:
            s.append(f'<circle cx="{x}" cy="{y}" r="5"/>')
s.append('</g></svg>')
open(f'{FAB}/indigo-resist.svg', 'w').write('\n'.join(s))

# 3. Strip-woven stripe: 240x240 tile
s = ['<svg xmlns="http://www.w3.org/2000/svg" width="240" height="240" viewBox="0 0 240 240">', '<rect width="240" height="240" fill="#f2b705"/>']
for x, w, c in [(0, 30, '#0b6e4f'), (30, 10, '#111'), (40, 40, '#c1121f'), (80, 10, '#111'), (90, 30, '#0b6e4f'), (150, 20, '#c1121f'), (170, 10, '#111')]:
    s.append(f'<rect x="{x}" y="0" width="{w}" height="240" fill="{c}"/>')
for y in range(0, 240, 40):
    s.append(f'<rect x="120" y="{y}" width="30" height="20" fill="#111"/><rect x="180" y="{y+20}" width="60" height="20" fill="#0b6e4f"/>')
s.append('</svg>')
open(f'{FAB}/strip-stripe.svg', 'w').write('\n'.join(s))

# Motif: embroidered medallion, transparent background
s = ['<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="-200 -200 400 400">', '<g fill="none" stroke="#d4a017" stroke-linecap="round">']
for k in range(24):
    a = 360 * k / 24
    s.append(f'<path d="M0,-60 C25,-110 15,-160 0,-190 C-15,-160 -25,-110 0,-60Z" transform="rotate({a})" stroke-width="5" fill="#d4a01733"/>')
s.append('<circle r="55" stroke-width="8"/><circle r="35" stroke-width="5"/><circle r="12" fill="#d4a017"/>')
for k in range(12):
    a = 2 * math.pi * k / 12
    s.append(f'<circle cx="{45*math.cos(a):.1f}" cy="{45*math.sin(a):.1f}" r="4" fill="#d4a017"/>')
s.append('</g></svg>')
open(f'{MOT}/medallion.svg', 'w').write('\n'.join(s))

# Trim: gold braid, 200x40 tile repeating along its length
s = ['<svg xmlns="http://www.w3.org/2000/svg" width="200" height="40" viewBox="0 0 200 40">', '<rect width="200" height="40" fill="#7a1f1f"/>', '<rect y="3" width="200" height="4" fill="#d4a017"/><rect y="33" width="200" height="4" fill="#d4a017"/>', '<g fill="none" stroke="#d4a017" stroke-width="4">']
for x in range(0, 200, 40):
    s.append(f'<path d="M{x},20 L{x+10},10 L{x+20},20 L{x+30},30 L{x+40},20"/><circle cx="{x+20}" cy="20" r="4" fill="#d4a017"/>')
s.append('</g></svg>')
open(f'{MOT}/gold-braid.svg', 'w').write('\n'.join(s))
print('assets written')
