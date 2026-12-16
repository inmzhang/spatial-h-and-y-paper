"""Check the recorded counts and derive the rates and likelihood bands."""

import csv
from itertools import product
from math import expm1, inf, log, log1p, sqrt
from pathlib import Path

from scipy.optimize import brentq

ROOT = Path(__file__).resolve().parents[1]
COUNTS = ROOT / "data/benchmarks/counts.csv"
GRID = (
    0.0005,
    0.0007,
    0.001,
    0.0014,
    0.002,
    0.0028,
    0.004,
    0.005,
    0.006,
    0.007,
    0.0085,
    0.01,
)
MEMORIES = ("xmem_spat", "ymem_spat", "zmem_spat")
# Columns X and Z refer to the left input of a straight pipe or the elbow hub.
PARITIES = {
    "pipe_h": ("XZ", "ZX"),
    "pipe_reg4": ("XX", "ZZ"),
    "pipe_reg5": ("XX", "ZZ"),
    "xxz_h": ("ZZ", "XX"),
    "xxz_reg5": ("XX", "ZZ"),
}
FAMILIES = (
    *PARITIES,
    *MEMORIES,
    *(
        f"closed_{gate}_{kind}"
        for gate in ("s", "sz")
        for kind in ("spat", "temp4", "temp5")
    ),
)


def width_points():
    # The width sweep reuses the full-width memory samples at w = d.
    for d in (3, 5, 7):
        for w in range(2, d + 2):
            yield w, ("ymem_spat" if w == d else f"ymem_spat_w{w}", d, 0.001)


def counts():
    samples = {}
    with COUNTS.open(newline="") as f:
        for row in csv.DictReader(f):
            family = row["family"]
            row["d"] = int(row["d"])
            key = family, row["d"], float(row["p"])
            for field in ("shots", "errors", "errors_x", "errors_z", "both"):
                if row[field]:
                    row[field] = int(row[field])
            n, k = row["shots"], row["errors"]
            if key in samples or n <= 0 or not 0 <= k <= n:
                raise ValueError(f"Duplicate or invalid counts for {key}")
            if (row["parity_x"], row["parity_z"]) != PARITIES.get(family, ("", "")):
                raise ValueError(f"Unexpected parity labels for {key}")
            x, z, both = row["errors_x"], row["errors_z"], row["both"]
            if family in PARITIES:
                if not 0 <= both <= min(x, z) or x + z - both != k:
                    raise ValueError(f"Inconsistent joint counts for {key}")
            elif (x, z, both) != ("", "", ""):
                raise ValueError(f"Unexpected joint counts for {key}")
            samples[key] = row
    expected = set(product(FAMILIES, range(3, 12, 2), GRID))
    expected.update((family, 13, 0.001) for family in MEMORIES)
    expected.update(key for _, key in width_points())
    if expected != samples.keys():
        raise ValueError(f"Unexpected or missing settings: {expected ^ samples.keys()}")
    return samples


def likelihood_band(k, n):
    """Binomial rates with likelihood at least 1/1000 of the maximum."""
    cutoff = log(1000)
    if k == 0:
        return 0.0, -expm1(-cutoff / n)
    if k == n:
        return 1 + expm1(-cutoff / n), 1.0
    rate = k / n

    def residual(q):
        if q == 0 or q == 1:
            return -inf
        # Take a ratio before the logarithm to resolve rare events at large n.
        return cutoff + k * log(q / rate) + (n - k) * log1p((rate - q) / (1 - rate))

    return brentq(residual, 0, rate, xtol=1e-24), brentq(residual, rate, 1, xtol=1e-24)


def sum_band(samples):
    """Profile the product of two independent binomials at fixed q_X + q_Z.

    At the extremal sum the two log likelihoods have the same slope.
    For a common tilt t, maximize log L(q) + t*q separately in each sample.
    The score equation is q - k/n = (t/n)*q*(1-q).
    """

    def profile(t):
        total = drop = 0.0
        for k, n in samples:
            p, a = k / n, t / n
            disc = sqrt((1 - a) ** 2 + 4 * a * p)
            # Use the root with no cancellation on each side of a=1.
            q = 2 * p / (1 - a + disc) if a < 1 else (a - 1 + disc) / (2 * a)
            total += q
            if k:
                drop += k * log(p / q)
            if k < n:
                drop += (n - k) * log1p((q - p) / (1 - q))
        return total, drop

    def endpoint(sign):
        if all(k == (0 if sign < 0 else n) for k, n in samples):
            return 0.0 if sign < 0 else 2.0
        bound = sign * max(n for _, n in samples)
        while profile(bound)[1] < log(1000):
            bound *= 2
        t = brentq(lambda x: profile(x)[1] - log(1000), *sorted([0, bound]))
        return profile(t)[0]

    return endpoint(-1), endpoint(1)


def rates():
    samples = counts()
    for row in samples.values():
        for suffix in ("", "_x", "_z"):
            k, n = row["errors" + suffix], row["shots"]
            if k != "":
                row["rate" + suffix] = k / n
                row["lo_mlf1000" + suffix], row["hi_mlf1000" + suffix] = (
                    likelihood_band(k, n)
                )
    for d in range(3, 14, 2):
        x, z = (samples[f, d, 0.001] for f in ("xmem_spat", "zmem_spat"))
        lo, hi = sum_band([(r["errors"], r["shots"]) for r in (x, z)])
        samples["sum", d, 0.001] = {
            "family": "sum",
            "d": d,
            "p": "0.001",
            "rate": x["rate"] + z["rate"],
            "lo_mlf1000": lo,
            "hi_mlf1000": hi,
        }
    return samples


def write_table(name, rows):
    path = ROOT / "build" / name
    path.parent.mkdir(exist_ok=True)
    fields = dict.fromkeys(k for row in rows for k in row)
    with path.open("w", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=list(fields), lineterminator="\n")
        writer.writeheader()
        writer.writerows(rows)


if __name__ == "__main__":
    data = rates()
    plotted = [r for r in data.values() if r["family"] in FAMILIES]
    sums = [r for r in data.values() if r["family"] == "sum"]
    widths = [dict(width=w, **data[key]) for w, key in width_points()]
    write_table("rates.csv", plotted + sums)
    write_table("widths.csv", widths)
    print(
        f"{len(plotted)} plotted settings, {sum(r['shots'] for r in plotted):,} shots"
    )
    print(
        f"{len(widths)} widths, {sum(r['shots'] for r in widths if r['width'] != r['d']):,} additional shots"
    )
