"""Verify the two fixed-port layout comparisons using LaSsynth's LaSRe convention.

The solver checks the recorded layouts with their pipes and colors fixed.
For each smaller box it searches over *all* admissible geometries. The SAT
encoding tracks unsigned Pauli correlations. Stim checks the signs separately.
"""

import argparse
import json
import subprocess
from collections import defaultdict
from dataclasses import dataclass
from functools import reduce
from itertools import product
from pathlib import Path

import numpy as np
import stim
import z3

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "data/lassynth_benchmarks"
AXES = "IJK"


@dataclass
class Pipe:
    axis: int
    exists: z3.BoolRef
    colors: tuple
    flows: list

    @property
    def wall(self):
        return self.colors[0] != self.colors[1]


def planar_spider(ends, n_stabilizers):
    """A regular cube is planar. One local bit is copied and the other has even parity."""
    planes = []
    spider_z = z3.FreshBool()
    for missing in range(3):
        constraints = []
        row_bits = [[] for _ in range(n_stabilizers)]
        copied = [z3.FreshBool() for _ in range(n_stabilizers)]
        for p, side, _ in ends:
            if p.axis == missing:
                constraints.append(z3.Not(p.exists))
                continue
            first = int(p.axis == (missing + 1) % 3)
            color = spider_z if first else z3.Not(spider_z)
            constraints.append(z3.Implies(p.exists, p.colors[side] == color))
            for row, bits in enumerate(p.flows):
                constraints.append(z3.Implies(p.exists, bits[first] == copied[row]))
                row_bits[row].append(z3.And(p.exists, bits[1 - first]))
        constraints.extend(z3.Not(reduce(z3.Xor, bits)) for bits in row_bits if bits)
        planes.append(z3.And(*constraints))
    return z3.Or(*planes)


def fits(spec, spatial, witness=None):
    """Solve the planar spider, cap and correlation constraints for one box."""
    dims = tuple(spec["max_" + axis] for axis in "ijk")
    cubes = list(product(*(range(n) for n in dims)))
    allowed = set(cubes) - set(map(tuple, spec.get("forbidden_cubes", [])))
    stabs = spec["stabilizers"]
    roots = {tuple(p["location"]) for p in spec["ports"]}
    ports = {}
    for port, paulis in zip(spec["ports"], zip(*stabs), strict=True):
        sign, axis = port["direction"]
        d = AXES.index(axis)
        start = port["location"].copy()
        start[d] -= sign == "-"
        color = (AXES.index(port["z_basis_direction"]) - d) % 3 - 1
        ports[tuple(start), d] = (sign, color, paulis)

    solver = z3.Solver()
    cap = {u: z3.FreshBool() for u in cubes}
    rank = {u: z3.FreshInt() for u in cubes}
    incident = defaultdict(list)
    for u in cubes:
        i, j, k = u
        if witness:
            solver.add(cap[u] == bool(witness["NodeY"][i][j][k]))
        if u not in allowed or u in roots:
            solver.add(z3.Not(cap[u]))
        for d, axis in enumerate(AXES):
            v = tuple(x + (a == d) for a, x in enumerate(u))
            port = ports.pop((u, d), None)
            active = witness and witness["Exist" + axis][i][j][k]
            if not port and (
                u not in allowed or v not in allowed or u in roots or v in roots
            ):
                if active:
                    return False
                continue
            pipe = Pipe(
                d,
                z3.FreshBool(),
                (z3.FreshBool(), z3.FreshBool()),
                [(z3.FreshBool(), z3.FreshBool()) for _ in stabs],
            )
            incident[u].append((pipe, 0, v))
            incident[v].append((pipe, 1, u))
            if v in cap:
                solver.add(z3.Not(z3.And(pipe.exists, cap[u], cap[v])))
            if witness:
                solver.add(pipe.exists == bool(active))
                if active:
                    for side, bit in zip("MP", pipe.colors):
                        solver.add(bit == bool(witness["Color" + axis + side][i][j][k]))
            if d < 2 and (not spatial or port):
                solver.add(z3.Not(pipe.wall))
            if port:
                sign, color, paulis = port
                solver.add(pipe.exists, pipe.colors[int(sign == "-")] == bool(color))
                for bits, pauli in zip(pipe.flows, paulis):
                    solver.add(
                        bits[color] == (pauli in "XY"),
                        bits[1 - color] == (pauli in "ZY"),
                    )
    # A side port may itself be higher than a candidate box.
    if ports:
        return False

    for u in allowed - roots:
        ends = incident[u]
        edges = [p.exists for p, _, _ in ends]
        # A strictly decreasing path to a port excludes disconnected components.
        parents = []
        for p, _, v in ends:
            parents.append(
                p.exists
                if v in roots
                else z3.And(p.exists, z3.Not(cap[v]), rank[v] < rank[u])
            )
            if not spatial and p.axis < 2:
                solver.add(z3.Not(z3.And(cap[u], p.exists)))
            solver.add(
                z3.Implies(
                    z3.And(cap[u], p.exists),
                    z3.And(z3.Not(p.wall), *(a == b for a, b in p.flows)),
                )
            )
        solver.add(z3.Implies(z3.Or(*edges), z3.Or(*parents)))
        # A Y boundary terminates exactly one pipe. Search over logical
        # geometries and check physical schedules only for the witnesses.
        leaf = z3.PbEq([(e, 1) for e in edges], 1) if edges else False
        solver.add(cap[u] == leaf)
        solver.add(z3.Or(cap[u], planar_spider(ends, len(stabs))))

    result = solver.check()
    if result == z3.unknown:
        raise RuntimeError(solver.reason_unknown())
    return result == z3.sat


def pipes(witness):
    """Yield each positive-axis pipe and the color at each end."""
    bounds = tuple(range(witness["n_" + a]) for a in "ijk")
    for u in product(*bounds):
        i, j, k = u
        for d, axis in enumerate(AXES):
            if not witness["Exist" + axis][i][j][k]:
                continue
            v = tuple(x + (a == d) for a, x in enumerate(u))
            c, e = (witness["Color" + axis + side][i][j][k] for side in "MP")
            yield u, v, d, c, e


def blog(spec, witness):
    """Translate the plotted geometry into an open-port Bloq module."""
    cubes = defaultdict(lambda: list("XZX"))
    links = []
    for u, v, axis, c, e in pipes(witness):
        for pos, color in ((u, c), (v, e)):
            cubes[pos][(axis + 1) % 3] = "ZX"[color]
            cubes[pos][(axis + 2) % 3] = "XZ"[color]
        links.append((u, v, "-H>" if c != e else "->"))

    ids = {pos: i for i, pos in enumerate(cubes)}
    lines = ["BLOG 1.0", "module main {"]
    roles = {}
    for i, port in enumerate(spec["ports"]):
        pos = tuple(port["location"])
        # Only output ports terminate on the upper temporal face.
        output = port["direction"] == "-K"
        roles[pos] = "output" if output else "input"
        lines.append(f"  {'out' if output else 'in'} q_{i}: data = {ids[pos]}")
    for pos, bases in cubes.items():
        if pos in roles:
            kind = f"Port {list(pos)} role={roles[pos]}"
        else:
            i, j, k = pos
            label = "Y" if witness["NodeY"][i][j][k] else "".join(bases)
            kind = f"{label} {list(pos)}"
        lines.append(f"  {ids[pos]}: {kind}")
    lines.extend(f"  {ids[u]} {arrow} {ids[v]}" for u, v, arrow in links)
    return "\n".join([*lines, "}", ""])


def check_compilation(exporter, path, nports):
    for d in (3, 5, 7):
        raw = subprocess.check_output([exporter, path, str(d)])
        circuit = stim.Circuit(raw.decode())
        dem = circuit.detector_error_model(
            decompose_errors=True,
            block_decomposition_from_introducing_remnant_edges=True,
        )
        if (
            circuit.num_observables != nports
            or len(dem.shortest_graphlike_error()) != d
        ):
            raise ValueError(
                f"Unexpected logical observables or distance for {path} at d={d}"
            )


def contract(spec, witness, depth):
    """Contract the ZX diagram by preparing spiders and projecting Bell pairs."""
    sim = stim.TableauSimulator()
    legs = defaultdict(list)
    pairs = []
    for u, v, d, c, e in pipes(witness):
        a, b = 2 * len(pairs), 2 * len(pairs) + 1
        legs[u].append((a, d, c))
        legs[v].append((b, d, e))
        pairs.append((a, b, c != e))
    outputs = []
    for port in spec["ports"]:
        q, _, _ = legs.pop(tuple(port["location"]))[0]
        outputs.append(q ^ 1)  # Keep the qubit at the interior end.
    box = tuple(max(axis) - min(axis) + 1 for axis in zip(*legs))
    if box != (spec["max_i"], spec["max_j"], depth):
        raise ValueError(f"Unexpected interior bounding box {box}")
    for (i, j, k), ends in legs.items():
        if witness["NodeY"][i][j][k]:
            # Pick the same Y eigenstate on every dangling tensor leg.
            # The frame corrections in the specification refer to this branch.
            for q, _, _ in ends:
                sim.h(q)
                sim.s_dag(q)
            continue
        head, axis, color = ends[0]
        sim.h(head)
        for q, _, _ in ends[1:]:
            sim.cx(head, q)
        missing = next(iter(set(range(3)) - {d for _, d, _ in ends}))
        if color != (axis == (missing + 1) % 3):
            sim.h(*(q for q, _, _ in ends))

    for a, b, wall in pairs:
        if wall:
            sim.h(b if b in outputs else a)
        if a not in outputs and b not in outputs:
            sim.cx(a, b)
            sim.postselect_x(a, desired_value=False)
            sim.postselect_z(b, desired_value=False)

    stabs = [stim.PauliString(s.replace(".", "_")) for s in spec["stabilizers"]]
    for stab in stabs:
        obs = stim.PauliString(sim.num_qubits)
        for port, qubit in enumerate(outputs):
            obs[qubit] = stab[port]
        sign = sim.peek_observable_expectation(obs)
        if not sign:
            raise ValueError(f"Missing port stabilizer {stab}")
        stab *= sign
    return stim.Tableau.from_stabilizers(stabs).to_state_vector(endian="big")


def check_operation(name, state, frame):
    """Check the operation and return the corrected tensor before resource injection."""
    correction = stim.PauliString(frame).to_unitary_matrix(endian="big")
    inputs = 4 if name == "catalyzed_ccz_to_2t" else 3
    tensor = np.einsum("xy,iyj->ixj", correction, state.reshape(2**inputs, 8, -1))
    t = np.array([1, np.exp(1j * np.pi / 4)]) / np.sqrt(2)
    if name == "catalyzed_ccz_to_2t":
        ccz = np.ones(8) / np.sqrt(8)
        ccz[-1] *= -1
        actual = np.kron(ccz, t) @ tensor[:, :, 0]
        expected = np.kron(np.kron(t, t), t)
    else:
        # Inputs, outputs, then four T states.
        tt = np.kron(t, t)
        actual = (tensor @ np.kron(tt, tt)).T
        expected = np.diag(
            [1j ** (a * (b + c)) for a, b, c in product(range(2), repeat=3)]
        )
    np.testing.assert_allclose(
        actual / actual.flat[0], expected / expected.flat[0], atol=1e-6
    )
    return tensor


def verify(name, exporter=None):
    directory = DATA / name
    spec = json.loads((directory / "spec.json").read_text())
    # Controlled-S reserves the bottom plane for +K input stubs.
    base = int(any(p["direction"] == "+K" for p in spec["ports"]))
    tensors = []
    for mode, depth in [("raw", 3), ("spatial_hy", 2)]:
        witness = json.loads((directory / (mode + ".lasre.json")).read_text())
        dims = witness["n_i"], witness["n_j"], witness["n_k"]
        if dims != (spec["max_i"], spec["max_j"], base + depth):
            raise ValueError(f"Unexpected grid {dims}")
        for layers in range(1, depth + 1):
            spec["max_k"] = base + layers
            for port in spec["ports"]:
                if port["direction"] == "-K":
                    port["location"][2] = spec["max_k"]
            fixed = layers == depth
            if fits(spec, mode == "spatial_hy", witness if fixed else None) != fixed:
                raise ValueError(
                    f"Unexpected SAT result for {name}, {mode}, {layers} layers"
                )
        state = contract(spec, witness, depth)
        tensors.append(check_operation(name, state, spec["output_frame"][mode]))
        if exporter:
            path = ROOT / "build/layouts" / f"{name}_{mode}.blog"
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(blog(spec, witness))
            check_compilation(exporter, path, len(spec["ports"]))
        print(f"{name} ({mode}): verified minimum depth {depth} and logical operation")
    np.testing.assert_allclose(abs(np.vdot(*tensors)), 1, atol=1e-6)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--exporter", type=Path, help="Also compile the layouts with bloq-export"
    )
    args = parser.parse_args()
    verify("catalyzed_ccz_to_2t", args.exporter)
    verify("controlled_parallel_s", args.exporter)
