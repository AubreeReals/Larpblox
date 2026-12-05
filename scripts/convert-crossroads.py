#!/usr/bin/env python3
"""Convert the supplied Roblox XML place into compact static-scene JSON."""

from __future__ import annotations

import json
import math
import re
from pathlib import Path
import argparse
import xml.etree.ElementTree as ET


ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / "artifacts/crossroads-2006/public/game/crossroads-place.json"
INVALID_XML_REFERENCE = re.compile(r"&#x([0-9a-fA-F]+);|&#([0-9]+);")


def child(item: ET.Element, name: str) -> ET.Element | None:
    props = item.find("Properties")
    if props is None:
        return None
    return next((prop for prop in props if prop.get("name") == name), None)


def text_value(item: ET.Element, name: str, default: str = "") -> str:
    prop = child(item, name)
    return default if prop is None or prop.text is None else prop.text.strip()


def number(item: ET.Element, name: str, default: float = 0.0) -> float:
    try:
        return float(text_value(item, name))
    except ValueError:
        return default


def vector(item: ET.Element, name: str) -> list[float]:
    prop = child(item, name)
    if prop is None:
        return [1.0, 1.0, 1.0]
    return [float(prop.findtext(axis, "0")) for axis in ("X", "Y", "Z")]


def frame(item: ET.Element) -> tuple[list[float], list[float]]:
    prop = child(item, "CFrame")
    if prop is None:
        return [0.0, 0.0, 0.0], [1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0]
    position = [float(prop.findtext(axis, "0")) for axis in ("X", "Y", "Z")]
    rotation = [
        float(prop.findtext(f"R{row}{column}", "0"))
        for row in range(3)
        for column in range(3)
    ]
    return position, rotation


def part_color(item: ET.Element) -> int:
    packed_color = text_value(item, "Color3uint8")
    if packed_color:
        # Roblox stores Color3uint8 as 0xFFRRGGBB.
        return int(packed_color) & 0xFFFFFF

    color = child(item, "Color")
    if color is not None:
        channels = [
            max(0, min(255, round(float(color.findtext(axis, "0")) * 255)))
            for axis in ("R", "G", "B")
        ]
        return (channels[0] << 16) | (channels[1] << 8) | channels[2]

    return 0


def color_value(item: ET.Element, name: str, default: int) -> int:
    prop = child(item, name)
    if prop is None:
        return default
    channels = [
        max(0, min(255, round(float(prop.findtext(axis, "0")) * 255)))
        for axis in ("R", "G", "B")
    ]
    return (channels[0] << 16) | (channels[1] << 8) | channels[2]


def lighting_data(root: ET.Element) -> dict[str, object] | None:
    lighting = next(
        (item for item in root.iter("Item") if item.get("class") == "Lighting"),
        None,
    )
    if lighting is None:
        return None
    return {
        "ambient": color_value(lighting, "Ambient", 0xFFFFFF),
        "outdoorAmbient": color_value(lighting, "OutdoorAmbient", 0xFFFFFF),
        "brightness": number(lighting, "Brightness", 1.0),
        "fogColor": color_value(lighting, "FogColor", 0x8CAEC0),
        "fogStart": number(lighting, "FogStart"),
        "fogEnd": number(lighting, "FogEnd", 100000.0),
        "globalShadows": text_value(lighting, "GlobalShadows", "true") == "true",
    }


def descendants(node: ET.Element, path: tuple[str, ...] = ()):
    for item in node.findall("Item"):
        class_name = item.get("class", "")
        name = text_value(item, "Name", class_name)
        next_path = path + (name,)
        if class_name in ("Part", "SpawnLocation"):
            position, rotation = frame(item)
            size = vector(item, "size")
            if class_name == "SpawnLocation":
                size = vector(item, "size")
            yield {
                "name": name,
                "path": list(next_path),
                "position": position,
                "rotation": rotation,
                "size": size,
                "color": part_color(item),
                "brickColor": int(number(item, "BrickColor", 194)),
                "material": int(number(item, "Material", 256)),
                "shape": int(number(item, "shape", 1)),
                "transparency": number(item, "Transparency"),
                "reflectance": number(item, "Reflectance"),
                "canCollide": text_value(item, "CanCollide", "true") == "true",
                "className": class_name,
            }
        yield from descendants(item, next_path)


def spawn_records(workspace: ET.Element) -> list[dict[str, object]]:
    spawns = []
    for item in workspace.iter("Item"):
        if item.get("class") != "SpawnLocation":
            continue
        position, rotation = frame(item)
        spawns.append(
            {
                "name": text_value(item, "Name", "SpawnLocation"),
                "position": position,
                "rotation": rotation,
                "size": vector(item, "size"),
                "teamColor": int(number(item, "TeamColor", 194)),
                "neutral": text_value(item, "Neutral", "true") == "true",
                "enabled": text_value(item, "Enabled", "true") == "true",
            }
        )
    if not spawns:
        raise RuntimeError("The place file has no SpawnLocation.")
    return spawns


def parse_xml(source: Path) -> ET.Element:
    content = source.read_text(encoding="utf-8")

    def sanitize_reference(match: re.Match[str]) -> str:
        codepoint = int(match.group(1), 16) if match.group(1) else int(match.group(2))
        if (codepoint < 32 and codepoint not in (9, 10, 13)) or codepoint > 0x10FFFF:
            return ""
        if 0xD800 <= codepoint <= 0xDFFF:
            return ""
        return match.group(0)

    return ET.fromstring(INVALID_XML_REFERENCE.sub(sanitize_reference, content))


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Convert a decoded Roblox XML place export into the Crossroads scene data."
    )
    parser.add_argument(
        "source",
        type=Path,
        help="Decoded .rbxlx export. Binary .rbxl files must first be decoded to XML.",
    )
    parser.add_argument("--output", type=Path, default=OUTPUT)
    parser.add_argument(
        "--source-place",
        default="Crossroads_1791745887238.rbxl",
        help="Name of the original binary place file for the scene metadata.",
    )
    parser.add_argument(
        "--format",
        default="roblox-crossroads-place-v2",
        help="Scene-data format identifier stored in the output.",
    )
    args = parser.parse_args()
    source = args.source.resolve()
    output = args.output.resolve()

    if not source.is_file():
        raise FileNotFoundError(f"Decoded place file not found: {source}")

    root = parse_xml(source)
    workspace = next(
        (item for item in root.findall("Item") if item.get("class") == "Workspace"),
        None,
    )
    if workspace is None:
        raise RuntimeError("The place file has no Workspace.")

    parts = list(descendants(workspace))
    spawns = spawn_records(workspace)
    bounds = [[math.inf, math.inf, math.inf], [-math.inf, -math.inf, -math.inf]]
    for part in parts:
        x, y, z = part["position"]
        sx, sy, sz = part["size"]
        radius_x = (
            abs(part["rotation"][0]) * sx / 2
            + abs(part["rotation"][1]) * sy / 2
            + abs(part["rotation"][2]) * sz / 2
        )
        radius_y = (
            abs(part["rotation"][3]) * sx / 2
            + abs(part["rotation"][4]) * sy / 2
            + abs(part["rotation"][5]) * sz / 2
        )
        radius_z = (
            abs(part["rotation"][6]) * sx / 2
            + abs(part["rotation"][7]) * sy / 2
            + abs(part["rotation"][8]) * sz / 2
        )
        for axis, center, radius in zip(range(3), (x, y, z), (radius_x, radius_y, radius_z)):
            bounds[0][axis] = min(bounds[0][axis], center - radius)
            bounds[1][axis] = max(bounds[1][axis], center + radius)

    models = [
        text_value(item, "Name", "Model")
        for item in workspace.findall("Item")
        if item.get("class") == "Model"
    ]
    payload = {
        "format": args.format,
        "sourcePlace": args.source_place,
        "sourcePartCount": len(parts),
        "sourceScripts": [
            text_value(item, "Name")
            for item in workspace.iter("Item")
            if item.get("class") == "Script"
        ],
        "topLevelModels": models,
        "spawn": spawns[0],
        "spawns": spawns,
        "lighting": lighting_data(root),
        "bounds": bounds,
        "parts": parts,
    }

    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(json.dumps(payload, separators=(",", ":")), encoding="utf-8")
    print(
        f"Wrote {len(parts)} world parts and "
        f"{len(payload['sourceScripts'])} script references and "
        f"{len(spawns)} spawn points to {output}"
    )


if __name__ == "__main__":
    main()
