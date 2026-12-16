"""Extract gate coordinates and detector slices from the compiled circuits."""

from __future__ import annotations

import json
import math
import re
import xml.etree.ElementTree as ET
from pathlib import Path

import stim

PAPER_ROOT = Path(__file__).resolve().parents[1]
CIRC_DIR = PAPER_ROOT / "build" / "circuits"

SVG = "http://www.w3.org/2000/svg"
ET.register_namespace("", SVG)

URL_ID_RE = re.compile(r"""url\(\s*(['"]?)#([^)'"\s]+)\1\s*\)""")


def prefix_svg_ids(root: ET.Element, prefix: str) -> None:
    ids = {el.attrib["id"] for el in root.iter() if "id" in el.attrib}
    if not ids:
        return
    for el in root.iter():
        for key, value in list(el.attrib.items()):
            if key == "id":
                el.set(key, f"{prefix}{value}")
            else:
                new_val = URL_ID_RE.sub(
                    lambda m: (
                        f"url(#{prefix}{m.group(2)})"
                        if m.group(2) in ids
                        else m.group(0)
                    ),
                    value,
                )
                if new_val.startswith("#") and new_val[1:] in ids:
                    new_val = f"#{prefix}{new_val[1:]}"
                if new_val != value:
                    el.set(key, new_val)


def y_up(circuit: stim.Circuit) -> stim.Circuit:
    out = stim.Circuit()
    for op in circuit.flattened():
        args = op.gate_args_copy()
        if op.name in {"QUBIT_COORDS", "DETECTOR"} and len(args) >= 2:
            args[1] = -args[1]
        out.append(op.name, op.targets_copy(), args, tag=op.tag)
    return out


def active_physical_ticks(c: stim.Circuit) -> list[int]:
    ticks = []
    t = 0
    has_phys = False
    has_mpp = False
    for op in c.flattened():
        if op.name == "TICK":
            if has_phys and not has_mpp:
                ticks.append(t)
            t += 1
            has_phys = False
            has_mpp = False
        elif op.name == "MPP":
            has_mpp = True
        elif op.name not in {
            "QUBIT_COORDS",
            "SHIFT_COORDS",
            "DETECTOR",
            "OBSERVABLE_INCLUDE",
        }:
            has_phys = True
    if has_phys and not has_mpp:
        ticks.append(t)
    return ticks


def export_gates(circuit: stim.Circuit, path: Path) -> None:
    """Give the diagram renderers physical targets by coordinate, one list per tick."""
    coords = circuit.get_final_qubit_coordinates()
    layers = [[]]
    for op in circuit.flattened():
        if op.name == "TICK":
            layers.append([])
        elif op.name in {"RX", "R", "MX", "MY", "M", "CX", "CZ"}:
            for group in op.target_groups():
                if all(q.is_qubit_target for q in group):
                    layers[-1].append([op.name, *(coords[q.value] for q in group)])
    path.write_text(json.dumps(layers))


def compose_grid(circuit: stim.Circuit, cuts: list[int], columns: int) -> str:
    reflected = y_up(circuit.with_inlined_feedback())
    out = ET.Element(f"{{{SVG}}}svg")
    gap = 12
    for i, tick in enumerate(cuts):
        raw = reflected.diagram("detslice-with-ops-svg", tick=tick, filter_coords=[()])
        panel = ET.fromstring(str(raw))
        prefix_svg_ids(panel, f"p{i}-")
        _, _, width, height = map(float, panel.get("viewBox").split())
        # Keep all slices at the same scale, including an incomplete last row.
        w, h = width - 80, height - 80
        row, col = divmod(i, columns)
        x = 1 + col * (w + gap)
        y = 1 + row * (h + gap)
        box = {
            "x": str(x),
            "y": str(y),
            "width": str(w),
            "height": str(h),
        }
        panel.attrib.update(box, viewBox=f"40 40 {w} {h}")
        out.append(panel)
        ET.SubElement(
            out,
            f"{{{SVG}}}rect",
            box,
            fill="none",
            stroke="#767676",
            **{"stroke-width": "1.4"},
        )
    rows = math.ceil(len(cuts) / columns)
    out.set(
        "viewBox",
        f"0 0 {columns * (w + gap) - gap + 2} {rows * (h + gap) - gap + 2}",
    )
    return ET.tostring(out, encoding="unicode")


def load(name: str) -> stim.Circuit:
    return stim.Circuit.from_file(CIRC_DIR / f"{name}.stim").without_noise()


def main() -> None:
    for name in ("pipe_d7", "open_d5"):
        export_gates(load(name), CIRC_DIR / f"{name}.json")

    # Readout of the previous round, reset, five gate layers, readout.
    for key, name, start, columns in [
        ("h_pipe", "pipe_d7", 6, 2),
        ("h_elbow", "xxz_d7", 6, 3),
        ("spatial_y", "open_d7", 20, 2),
    ]:
        circuit = load(name)
        ticks = active_physical_ticks(circuit)
        assert len(ticks) == 7 * 7
        grid = compose_grid(circuit, ticks[start : start + 8], columns)
        (CIRC_DIR / f"{key}.svg").write_text(grid)


if __name__ == "__main__":
    main()
