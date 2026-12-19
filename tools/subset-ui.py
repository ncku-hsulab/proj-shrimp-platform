# /// script
# requires-python = ">=3.11"
# dependencies = ["fonttools[woff]==4.69.1"]
# ///
"""Subset the Google Fonts variable face to the Traditional Chinese UI strings."""
from pathlib import Path
import argparse
import hashlib
import re

from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument("font", type=Path)
args = parser.parse_args()
if hashlib.sha256(args.font.read_bytes()).hexdigest() != "864727d210d54f2537bbe23b3a839436c3992af72de9322af5270897246bd44f":
    raise ValueError("Use the recorded Noto Sans TC source (see docs/design.md)")
characters = set()
for folder in ("apps/dashboard/src", "packages/ui/src", "apps/api/internal"):
    for source in (ROOT / folder).rglob("*"):
        if (source.suffix not in {".ts", ".tsx", ".go", ".css"} or
                ".test." in source.name or "_test." in source.name):
            continue
        characters.update(re.findall(r"[\u3000-\u30ff\u3400-\u9fff\uff00-\uffef]", source.read_text()))
options = Options()
options.hinting = False
options.layout_features = []
options.recalc_timestamp = False
options.name_IDs += [13,14]
font = TTFont(args.font, recalcTimestamp=False)
subset = Subsetter(options)
subset.populate(text="".join(sorted(characters)))
subset.subset(font)
font.flavor = "woff2"
target = ROOT / "packages/ui/src/type/noto-tc-ui.woff2"
font.save(target)
print(len(font.getBestCmap()), "glyphs", target.stat().st_size, "bytes")
