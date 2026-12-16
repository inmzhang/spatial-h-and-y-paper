"""Resample one recorded setting and print its counts as CSV."""

import argparse
import csv
import sys

import numpy as np
import pymatching
import stim
from round_results import ROOT, counts


def sample(template, p, shots, seed):
    path = ROOT / "build/circuits" / f"{template['family']}_d{template['d']}.stim"
    # All stochastic operations in the uniform-noise templates use p = 0.001.
    raw = path.read_text()
    if "(0.001)" not in raw:
        raise ValueError(f"Expected a noisy circuit in {path}")
    circuit = stim.Circuit(raw.replace("(0.001)", f"({p})"))
    if circuit.num_observables != (2 if template["parity_x"] else 1):
        raise ValueError(f"Wrong number of observables in {path}")
    dem = circuit.detector_error_model(
        decompose_errors=True, block_decomposition_from_introducing_remnant_edges=True
    )
    matcher = pymatching.Matching.from_detector_error_model(
        dem, enable_correlations=False
    )
    sampler = circuit.compile_detector_sampler(seed=seed)
    failures = np.zeros(4, dtype=np.int64)
    for start in range(0, shots, 16384):
        dets, obs = sampler.sample(
            min(shots - start, 16384), separate_observables=True, bit_packed=True
        )
        pred = matcher.decode_batch(
            dets, bit_packed_shots=True, bit_packed_predictions=True
        )
        failures += np.bincount((obs ^ pred)[:, 0], minlength=4)

    correct, l0, l1, both = map(int, failures)
    result = dict(template, shots=shots, errors=shots - correct)
    if template["parity_x"]:
        # Each elbow arm crosses a wall in xxz_h. Its hub X is port Z (L1).
        if template["parity_x"] == "ZZ":
            l0, l1 = l1, l0
        result.update(errors_x=l0 + both, errors_z=l1 + both, both=both)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("family")
    parser.add_argument("d", type=int)
    parser.add_argument("p", type=float)
    parser.add_argument("--shots", type=int, help="default: recorded shot count")
    parser.add_argument("--seed", type=int, help="unsigned 64-bit Stim seed")
    args = parser.parse_args()
    row = counts().get((args.family, args.d, args.p))
    if row is None:
        parser.error("Choose a setting from data/benchmarks/counts.csv")
    if args.shots is not None and args.shots < 1:
        parser.error("--shots must be positive")
    result = sample(row, args.p, args.shots or row["shots"], args.seed)
    writer = csv.DictWriter(sys.stdout, fieldnames=list(result), lineterminator="\n")
    writer.writeheader()
    writer.writerow(result)


if __name__ == "__main__":
    main()
