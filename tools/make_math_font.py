"""Build fonts/GveretLevin-Math.ttf: the signs Gveret Levin lacks.

Every sign is composed from the font's own strokes (O, U, C, v, −, =, /),
so it matches the handwriting instead of falling back to a different
typeface. The font sits in the CSS stack right after Gveret Levin and only
ever supplies these code points.

    ≤ ≥ ≠      comparisons
    Θ Ω        asymptotic notation (O and o are in the font already)
    ∈ ⊆        set membership and containment
    ∨ ∧ ¬      the logic of a CNF formula
    ∞          an unreached distance in a shortest-path table

    python3 tools/make_math_font.py

Gveret Levin is SIL OFL 1.1 without a Reserved Font Name; the derived font stays OFL.
"""
import os

from fontTools import subset
from fontTools.pens.reverseContourPen import ReverseContourPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
SRC = os.path.join(ROOT, "fonts", "GveretLevin-Regular.ttf")
OUT = os.path.join(ROOT, "fonts", "GveretLevin-Math.ttf")

# code point: (glyph name, [(source glyph, (xx, xy, yx, yy, dx, dy)), ...], advance)
# A TransformPen matrix maps x' = xx*x + yx*y + dx, y' = xy*x + yy*y + dy, so a
# negative yy flips a stroke over (Ω is a flipped U, ∧ a flipped v).
COMPOSED = {
    0x2264: ("lessequal", [("less", (1, 0, 0, 0.9, 0, 135)), ("minus", (0.92, 0.06, 0, 1, 20, -215))], 500),
    0x2265: ("greaterequal", [("greater", (1, 0, 0, 0.9, 0, 125)), ("minus", (0.92, -0.06, 0, 1, 20, -205))], 500),
    0x2260: ("notequal", [("equal", (1, 0, 0, 1, 0, 0)), ("slash", (1, 0, 0, 1, 60, 0))], 500),
    # Θ: the font's O with a bar across the middle.
    0x0398: ("Theta", [("O", (1, 0, 0, 1, 0, 0)), ("minus", (0.86, 0.03, 0, 1, 110, 50))], 713),
    # Ω: the font's U turned over, standing on two short feet.
    0x03A9: ("Omega", [("U", (0.95, 0, 0, -0.95, 60, 660)),
                       ("minus", (0.58, 0.05, 0, 1, -60, -232)),
                       ("minus", (0.58, -0.05, 0, 1, 520, -215))], 800),
    # ∈: a C with a bar across it, the way the hand writes an epsilon.
    0x2208: ("element", [("C", (0.92, 0, 0, 0.88, 0, 30)), ("minus", (0.70, 0.04, 0, 1, 80, 45))], 580),
    # ⊆: a flattened C over a bar.
    0x2286: ("subsetequal", [("C", (1, 0, 0, 0.70, 0, 170)), ("minus", (1.12, 0.03, 0, 1, -8, -256))], 620),
    0x2228: ("logicalor", [("v", (1.12, 0, 0, 1.12, 0, 20))], 580),
    0x2227: ("logicaland", [("v", (1.12, 0, 0, -1.12, 0, 620))], 580),
    # ¬: a bar with a short stroke dropping from its right end.
    0x00AC: ("logicalnot", [("minus", (1, 0, 0, 1, 0, 110)),
                            ("minus", (0, 0.55, -1, 0, 762, 180))], 540),
    # ∞: two of the font's o's, overlapping.
    0x221E: ("infinity", [("o", (0.95, 0, 0, 0.92, -10, 10)), ("o", (0.95, 0, 0, 0.92, 395, 10))], 900),
}

def main():
    font = TTFont(SRC)
    glyphs = font.getGlyphSet()
    glyf, hmtx = font["glyf"], font["hmtx"]
    order = font.getGlyphOrder()
    for cp, (name, parts, advance) in COMPOSED.items():
        pen = TTGlyphPen(None)
        for source, matrix in parts:
            # A mirrored stroke (negative determinant) comes out wound the other way,
            # and where it overlaps an upright one the fill cancels and leaves a hole.
            xx, xy, yx, yy = matrix[:4]
            target = ReverseContourPen(pen) if xx * yy - xy * yx < 0 else pen
            glyphs[source].draw(TransformPen(target, matrix))
        glyph = pen.glyph()
        order.append(name)
        font.setGlyphOrder(order)
        glyf[name] = glyph
        glyph.recalcBounds(glyf)
        hmtx[name] = (advance, glyph.xMin)
        for table in font["cmap"].tables:
            if table.isUnicode():
                table.cmap[cp] = name

    opts = subset.Options()
    opts.layout_features = []
    opts.name_IDs = ["*"]
    opts.notdef_outline = True
    opts.hinting = False
    sub = subset.Subsetter(opts)
    sub.populate(unicodes=list(COMPOSED))
    sub.subset(font)
    family = "Gveret Levin Math"
    for rec in font["name"].names:
        if rec.nameID in (1, 16):
            rec.string = family
        elif rec.nameID == 4:
            rec.string = f"{family} Regular"
        elif rec.nameID == 6:
            rec.string = "GveretLevinMath-Regular"
    font.save(OUT)
    print(OUT, "".join(chr(c) for c in COMPOSED), os.path.getsize(OUT), "bytes")


if __name__ == "__main__":
    main()
