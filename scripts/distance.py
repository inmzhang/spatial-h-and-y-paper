"""Check graphlike distances and raw logical witnesses, optionally proving minimality."""

import argparse
import csv
import hashlib
from pathlib import Path

import stim

ROOT = Path(__file__).resolve().parents[1]


def check_witness(raw, row):
    indices = list(map(int, row["witness"].split()))
    if len(set(indices)) != len(indices) or len(indices) != int(row["exact"]):
        raise ValueError(f"{row['circuit']}: invalid witness weight")
    parity = set()
    for i in indices:
        if not 0 <= i < len(raw) or raw[i].type != "error":
            raise ValueError(f"{row['circuit']}: invalid raw error index {i}")
        parity.symmetric_difference_update(raw[i].targets_copy())
    if not parity or not all(t.is_logical_observable_id() for t in parity):
        raise ValueError(
            f"{row['circuit']}: witness is not an undetected logical error"
        )


def prove_lower_bound(path, distance):
    # TropiDist loads the undecomposed model, counting each hyperedge once.
    from cdist import problem, search

    full = problem.load_dem_problem(str(path))
    result = search.distance(full, k_table=1, kmax=distance - 1)
    if result["lower_bound"] != distance:
        raise ValueError(f"{path.stem}: shorter faults not excluded: {result['runs']}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("circuits", nargs="*", help="circuit stems, default all")
    parser.add_argument(
        "--exact", action="store_true", help="rerun costly TropiDist lower bounds"
    )
    args = parser.parse_args()
    with (ROOT / "data/distances.csv").open() as f:
        records = {row["circuit"]: row for row in csv.DictReader(f)}
    for name in args.circuits or records:
        if name not in records:
            parser.error(f"unknown circuit {name}")
        row = records[name]
        path = ROOT / f"build/circuits/{name}.stim"
        if hashlib.sha256(path.read_bytes()).hexdigest() != row["stim_sha256"]:
            raise ValueError(f"{name}: compiled circuit changed")
        circuit = stim.Circuit.from_file(path)
        check_witness(circuit.detector_error_model(flatten_loops=True), row)
        graph = circuit.detector_error_model(
            decompose_errors=True,
            block_decomposition_from_introducing_remnant_edges=True,
        )
        if len(graph.shortest_graphlike_error()) != int(row["graphlike"]):
            raise ValueError(f"{name}: graphlike distance changed")
        if args.exact:
            prove_lower_bound(path, int(row["exact"]))
        print(
            f"{name}: graphlike {row['graphlike']}, raw {'=' if args.exact else '<='} {row['exact']}",
            flush=True,
        )


if __name__ == "__main__":
    main()
