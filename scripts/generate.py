"""Compile the paper's block graphs into uniform-noise templates at p = 0.001."""

import csv
import subprocess

import stim
from controls import CONTROL_GRAPHS, pad
from round_results import ROOT, counts

GRAPHS = ROOT / "circuits/graphs"
EXPORT = ROOT / "build/cargo/release/bloq-export"
OUT = ROOT / "build/circuits"


def generate(name):
    variant, distance = name.rsplit("_d", 1)
    family, _, width = variant.partition("_w")
    graph = CONTROL_GRAPHS.get(family, family)
    cmd = [EXPORT, GRAPHS / f"{graph}.blog", distance]
    if width:
        cmd.append(width)
    raw = subprocess.check_output(cmd)
    path = OUT / f"{name}.stim"
    if family in {"pipe_reg5", "xmem_spat", "closed_s_temp5", "closed_sz_temp5"}:
        pad(stim.Circuit(raw.decode()), split=family.endswith("temp5")).to_file(path)
    else:
        path.write_bytes(raw)


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    with (ROOT / "data/distances.csv").open() as f:
        names = {row["circuit"] for row in csv.DictReader(f)}
    sampled = {f"{family}_d{d}" for family, d, _ in counts()}
    if missing := sampled - names:
        raise ValueError(f"Missing sampled circuits: {sorted(missing)}")
    for name in sorted(names):
        generate(name)
    print(f"Compiled {len(names)} templates, including {len(sampled)} used in sampling")
