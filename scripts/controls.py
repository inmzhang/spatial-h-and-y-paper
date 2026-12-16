"""Five-slot comparison circuits built from Bloq's noisy four-slot controls."""

from itertools import pairwise

import stim

# Each pair of controls shares a graph. Slot counts distinguish schedules.
CONTROL_GRAPHS = {
    "pipe_reg5": "pipe_reg4",
    "closed_s_temp4": "closed_s_temp",
    "closed_s_temp5": "closed_s_temp",
    "closed_sz_temp4": "closed_sz_temp",
    "closed_sz_temp5": "closed_sz_temp",
}


def pad(circuit: stim.Circuit, *, split: bool) -> stim.Circuit:
    """Match the sampled baselines without modifying any spatial H or Y gates."""
    c = circuit.flattened()
    coords = c.get_final_qubit_coordinates()
    # Each of these layouts is one patch high on Bloq's doubled grid.
    d = int(max(y for x, y in coords.values()) / 2)
    cuts = [0] + [i + 1 for i, op in enumerate(c) if op.name == "TICK"]
    out = stim.Circuit()
    rounds = 0
    for start, end in pairwise(cuts):
        layer = c[start:end]
        if any(op.name in {"R", "RX"} for op in layer):
            rounds += 1
            if not split:
                # The reset and idle noise targets together are all live qubits.
                noise = [
                    op
                    for op in layer
                    if op.name in {"X_ERROR", "Z_ERROR", "DEPOLARIZE1"}
                ]
                live = sorted(t.value for op in noise for t in op.targets_copy())
                out += layer
                out.append("DEPOLARIZE1", live, noise[0].gate_args_copy())
                out.append("TICK")
                continue

        # The temporal S control splits the last CNOT layer of each join
        # round by ancilla row, leaving preparation and readout untouched.
        if (
            split
            and d < rounds <= 2 * d
            and layer[0].name == "CX"
            and c[end].name in {"M", "MX"}
        ):
            cx, pairs, idle, tick = layer
            assert pairs.name == "DEPOLARIZE2" and idle.name == "DEPOLARIZE1"
            active = [t.value for t in cx.targets_copy()]
            live = set(active) | {t.value for t in idle.targets_copy()}
            groups = ([], [])
            for a, b in zip(active[::2], active[1::2], strict=True):
                ancilla = a if coords[a][0] % 2 == 0 else b
                groups[int(coords[ancilla][1] // 2) % 2].extend((a, b))
            for gates in groups:
                out.append("CX", gates)
                out.append("DEPOLARIZE2", gates, pairs.gate_args_copy())
                out.append(
                    "DEPOLARIZE1", sorted(live.difference(gates)), idle.gate_args_copy()
                )
                out.append(tick)
        else:
            out += layer
    out += c[cuts[-1] :]
    assert out.num_ticks == c.num_ticks + d
    return out
