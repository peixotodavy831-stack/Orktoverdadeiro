"""Gera as telas de abertura (splash) do app Android a partir de public/icons/icon-512.png.

Uso: python3 scripts/android-splash.py
Fundo #0B0B0B (o mesmo do ícone) com o símbolo do ORKTO no centro.
"""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent
RES = ROOT / "android" / "app" / "src" / "main" / "res"
ICON = Image.open(ROOT / "public" / "icons" / "icon-512.png").convert("RGBA")
BG = (11, 11, 11, 255)

for splash in sorted(RES.glob("drawable*/splash.png")):
    w, h = Image.open(splash).size
    side = int(min(w, h) * 0.38)
    canvas = Image.new("RGBA", (w, h), BG)
    logo = ICON.resize((side, side), Image.LANCZOS)
    canvas.paste(logo, ((w - side) // 2, (h - side) // 2), logo)
    canvas.convert("RGB").save(splash)
    print(splash.relative_to(ROOT), (w, h))
