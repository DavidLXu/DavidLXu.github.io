#!/usr/bin/env python3
"""Rebuild the static design collection from a local Stringers checkout.

git clone https://github.com/komako-workshop/stringers.git /tmp/stringers
git -C /tmp/stringers checkout 3d00b5b1a5b7fa57a1fcadd166fe948af12f7a1a
python3 scripts/build_design_index.py /tmp/stringers
"""

import argparse
import json
import re
from pathlib import Path


OUTPUT = Path(__file__).resolve().parents[1] / "assets/apps/design"
CATEGORIES = {
    "Hardware & Tech": "hardware",
    "Dev & AI": "dev",
    "Productivity": "productivity",
    "Lifestyle & Commerce": "lifestyle",
    "Media & Entertainment": "media",
    "Mobility & Travel": "travel",
    "Health & Fitness": "health",
    "Fintech & Payments": "finance",
}
ROW = re.compile(
    r"\| \*\*(.+?)\*\* \| (?:Light|Dark) \| `(#[\da-fA-F]{6})` \| "
    r"\[`design-md/([a-z0-9-]+)/DESIGN\.md`\]\(\./\3/DESIGN\.md\) \| "
    r"\[Preview ↗\]\(https://stringers\.io/en/brands/\?s=\3\) \|"
)
HEX = re.compile(r"#[0-9A-Fa-f]{6}(?![0-9A-Fa-f])")

# Some specs lead with logo colors or use a contrasting background for
# panels. Keep these choices in sync with the named roles in their DESIGN.md.
SWATCHES = {
    "apple": "F3F4F6 FFFFFF 111114 63636A",
    "playstation": "030817 0F1C36 F4F7FB 0A3A8C",
    "valve-steam": "1B2838 233C51 C7D5E0 8F98A0",
    "raycast": "07080A 111217 F4F4F6 C2C7CA",
    "supabase": "121212 171717 EDEDED A0A0A0",
    "shopify": "F1F1F1 FFFFFF 303030 616161",
    "clerk": "F7F7F8 FFFFFF 131316 747686",
    "github": "0D1117 151B23 F0F6FC 9198A1",
    "arc": "FFFCEC FFFFFF 000354 3D45FF",
    "granola": "F7F7F2 FFFFFF 292929 4E4D4B",
    "slack": "FFFFFF 4A154B 1D1C1D 616061",
    "airbnb": "FFFFFF F7F7F7 222222 6A6A6A",
    "ikea": "FFFFFF F5F5F5 111111 0058A3",
    "twg-tea": "F0BC22 16110A 1A1309 6A4E14",
    "le-labo": "C6A87E F4F0E6 1D1B18 4A3C2B",
    "field-notes": "B9946A F3EDE0 1C1916 6B5F51",
    "pinterest": "FFFFFF F1F1F1 111111 767676",
    "criterion": "FFFFFF F6F6F6 252525 8E8E8E",
    "penguin-classics": "F1EADB FBF8F1 1C1A17 6B6358",
    "wimbledon": "F6F4EC 0E3B26 10261A 6B7A6E",
    "xiaohongshu": "F5F5F5 FFFFFF 333333 8A8A8A",
    "lufthansa": "FFFFFF F2F3F6 05164D 5D6789",
}


def brightness(color):
    r, g, b = bytes.fromhex(color[1:])
    return 0.299 * r + 0.587 * g + 0.114 * b


def palette(slug, markdown, accent):
    # Prefer the first token of each table row or YAML color declaration.
    # Some brands use prose or lists, so also consider the rest of the spec.
    tokens = []
    for line in markdown.splitlines():
        if line.startswith("|") or re.match(r"^  +[\w-]+:", line):
            match = HEX.search(line)
            if match:
                tokens.append(match.group().upper())
    colors = list(dict.fromkeys(tokens + HEX.findall(markdown.upper())))
    if accent not in colors or len(colors) < 4:
        raise ValueError(f"Insufficient palette or missing accent in {slug}")
    colors.remove(accent)
    if slug in SWATCHES:
        chosen = ["#" + value for value in SWATCHES[slug].split()]
        if len(set(chosen)) != 4 or not set(chosen).issubset(colors):
            raise ValueError(f"Recheck custom swatches for {slug}")
    else:
        background = colors.pop(0)
        light = brightness(background) >= 128

        def depth(color):
            value = brightness(color)
            return 255 - value if light else value

        # Favor a nearby surface, high-contrast text and a mid-tone.
        chosen = [background]
        for low, high in [(0, 80), (175, 255), (80, 175)]:
            if not colors:
                break
            fallback = max(colors, key=depth) if low == 175 else colors[0]
            color = next((c for c in colors if low <= depth(c) <= high), fallback)
            colors.remove(color)
            chosen.append(color)
    return chosen + [accent]


def build(root):
    source = root / "design-md"
    license_text = (root / "LICENSE").read_bytes()
    if not license_text.startswith(b"MIT License"):
        raise ValueError("Review the upstream license before importing")
    specs = {category: {} for category in CATEGORIES.values()}
    catalog, names, slugs = [], set(), set()
    category = None
    for line in (source / "README.md").read_text(encoding="utf-8").splitlines():
        if line.startswith("## "):
            category = CATEGORIES.get(line[3:])
        if not line.startswith("| **"):
            continue
        row = ROW.fullmatch(line)
        if not row or not category:
            raise ValueError(f"Unexpected design index row: {line}")
        name, accent, slug = row.groups()
        if not name.strip() or name.casefold() in names or slug in slugs:
            raise ValueError(f"Invalid or duplicate entry for {slug} ({name})")
        names.add(name.casefold())
        slugs.add(slug)
        markdown = (source / slug / "DESIGN.md").read_bytes().decode("utf-8")
        specs[category][slug] = markdown
        accent = accent.upper()
        colors = palette(slug, markdown, accent)
        # The upstream index labels every entry Light, including dark-only
        # designs such as Linear. Classify the actual canvas instead.
        mode = "light" if brightness(colors[0]) >= 128 else "dark"
        catalog.append(dict(slug=slug, name=name, category=category,
                            mode=mode, accent=accent, colors=colors))

    files = {path.parent.name for path in source.glob("*/DESIGN.md")}
    if files != slugs or not all(specs.values()):
        raise ValueError(f"Missing category or unmatched designs: {files ^ slugs}")

    (OUTPUT / "specs").mkdir(parents=True, exist_ok=True)
    lines = [json.dumps(item, ensure_ascii=False) for item in catalog]
    (OUTPUT / "catalog.json").write_text("[\n" + ",\n".join(lines) + "\n]\n", encoding="utf-8")
    for category, group in specs.items():
        data = json.dumps(group, ensure_ascii=False, indent=2)
        (OUTPUT / "specs" / f"{category}.json").write_text(data + "\n", encoding="utf-8")
    (OUTPUT / "STRINGERS-LICENSE.txt").write_bytes(license_text)
    print(f"Imported {len(catalog)} designs in {len(specs)} categories")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path, help="Root directory of the Stringers checkout")
    build(parser.parse_args().root)
