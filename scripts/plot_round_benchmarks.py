"""Matched logical-observable error rates for the two-port and closed benchmarks."""

from collections import defaultdict
from math import nan

import matplotlib
import numpy as np

matplotlib.use("Agg")
import matplotlib.pyplot as plt
from controls import CONTROL_GRAPHS
from matplotlib.lines import Line2D
from matplotlib.patches import Rectangle
from matplotlib.ticker import LogLocator, NullFormatter
from round_results import GRID as NOISE
from round_results import ROOT
from round_results import rates as benchmark_rates

# Same distance palette and likelihood shading as the BSD benchmarks.
COLORS = {3: "#4477AA", 5: "#228833", 7: "#CCAA22", 9: "#EE6677", 11: "#AA3377"}
BLOCKS = ROOT / "build/bench_blocks"
MEMORY_DISTANCES = (*COLORS, 13)

# The controls share their block graph, even when their gate schedules differ.
H_LAYOUTS = [
    ("Straight pipe", "pipe_h", "pipe_reg5", "pipe_reg4"),
    ("Spatial corner", "xxz_h", "xxz_reg5"),
]
Y_LAYOUTS = [
    ("Memory dual", "ymem_spat", "xmem_spat", "zmem_spat"),
    ("Logical $S$ gate", "closed_s_spat", "closed_s_temp5", "closed_s_temp4"),
    ("Logical $S$ gate", "closed_sz_spat", "closed_sz_temp5", "closed_sz_temp4"),
]
STYLES = [
    {
        "ls": "-",
        "lw": 1.35,
        "marker": "s",
        "ms": 4.1,
        "markeredgecolor": "white",
        "markeredgewidth": 0.45,
    },
    {
        "ls": "--",
        "lw": 1.3,
        "marker": "o",
        "ms": 4.5,
        "markerfacecolor": "white",
        "markeredgewidth": 1.15,
    },
    {
        "ls": ":",
        "lw": 1.3,
        "marker": "^",
        "ms": 4.7,
        "markeredgecolor": "white",
        "markeredgewidth": 0.45,
    },
]
SUM_STYLE = {
    "ls": "-.",
    "lw": 1.3,
    "marker": "D",
    "ms": 4.2,
    "markerfacecolor": "white",
    "markeredgewidth": 1.1,
}
STYLE = {
    "font.family": "serif",
    "mathtext.fontset": "stix",
    "font.size": 8.2,
    "axes.titlesize": 8.8,
    "axes.labelsize": 8.2,
    "xtick.labelsize": 7.3,
    "ytick.labelsize": 7.3,
    "legend.fontsize": 7.3,
    "legend.frameon": False,
    "legend.handlelength": 2.35,
    "legend.handletextpad": 0.45,
    "axes.linewidth": 0.78,
    "axes.axisbelow": True,
    "pdf.fonttype": 42,
}


def rates():
    curves = defaultdict(list)
    for (family, d, _), row in sorted(benchmark_rates().items()):
        curves[family, d].append(row)
    return curves


def draw_curve(ax, points, field, color, style, *, x_key="p"):
    x, y, lower, upper = [], [], [], []
    suffix = field.removeprefix("errors")
    for row in points:
        position = float(row[x_key])
        rate = float(row["rate" + suffix])
        lo = float(row["lo_mlf1000" + suffix])
        hi = float(row["hi_mlf1000" + suffix])
        if "shots" in row:
            assert 0 <= lo <= rate == int(row[field]) / int(row["shots"]) <= hi <= 1
        else:
            assert 0 <= lo <= rate <= hi <= 2
        x.append(position)
        y.append(rate if rate else nan)
        lower.append(max(lo, 1e-12))
        upper.append(hi)
        if not rate:
            ax.plot(
                position,
                max(1e-9, hi),
                marker=r"$\downarrow$",
                color=color,
                ms=8,
                clip_on=False,
            )
    # Several distance-scan bands are narrower than a conventional 1 pt line.
    # Keep the exact likelihood limits and increase contrast on that panel.
    alpha = 0.46 if x_key == "d" else 0.20
    ax.fill_between(x, lower, upper, color=color, alpha=alpha, linewidth=0, zorder=2)
    # The end points of noise sweeps sit exactly on the two vertical spines.
    ax.plot(x, y, color=color, clip_on=False, zorder=3, **style)


def grid(ax):
    for axis in (ax.xaxis, ax.yaxis):
        if axis.get_scale() != "log":
            continue
        axis.set_minor_locator(LogLocator(base=10, subs=range(2, 10), numticks=100))
        axis.set_minor_formatter(NullFormatter())
    ax.tick_params(length=2.5)
    ax.tick_params(which="minor", length=1.35, width=0.45)
    ax.grid(True, which="major", lw=0.45, color="#cccccc", alpha=0.75)
    ax.grid(True, which="minor", ls=":", lw=0.35, color="#dddddd", alpha=0.55)


def memory_detail(ax, curves):
    """Compare the three memory experiments and their X + Z sum at fixed p."""
    ax.set(xlim=(2.5, 13.5), yscale="log", ylim=(2e-7, 3e-2))
    ax.set_xticks(MEMORY_DISTANCES)
    ax.set_yticks([10.0 ** (-k) for k in range(2, 7)])
    ax.set_xlabel("Code distance $d$", labelpad=1.5)
    grid(ax)
    # An open diamond keeps the Y marker visible when Y approaches the sum.
    for key, label, color, style in [
        ("xmem_spat", "$P_X$", "#1f77b4", {**STYLES[1], "ms": 3.6, "ls": "-"}),
        ("ymem_spat", "$P_Y$", "#ed7609", {**STYLES[0], "ms": 3.2}),
        ("zmem_spat", "$P_Z$", "#238b45", {**STYLES[2], "ms": 4, "ls": "-"}),
        (
            "sum",
            "$P_X+P_Z$",
            "#555555",
            {**SUM_STYLE, "ms": 3.6, "ls": "--", "markerfacecolor": "none"},
        ),
    ]:
        points = []
        for d in MEMORY_DISTANCES:
            (point,) = [r for r in curves[key, d] if float(r["p"]) == 0.001]
            points.append(point)
        style.update(lw=0.30, label=label, markeredgewidth=0.7)
        draw_curve(ax, points, "errors", color, style, x_key="d")
    legend = ax.legend(loc="lower left", labelspacing=0.35)
    for line in legend.get_lines():
        line.set_linewidth(1.1)


def panel(ax, curves, families, field):
    ax.set(xscale="log", yscale="log", xlim=(NOISE[0], NOISE[-1]), ylim=(1e-9, 1))
    ax.set_xticks(
        [5e-4, 1e-3, 2e-3, 5e-3, 1e-2],
        labels=[
            r"$5\!\times\!10^{-4}$",
            r"$10^{-3}$",
            r"$2\!\times\!10^{-3}$",
            r"$5\!\times\!10^{-3}$",
            r"$10^{-2}$",
        ],
    )
    ax.set_yticks([10.0 ** (-k) for k in range(10)])
    grid(ax)
    for i, family in reversed(list(enumerate(families))):
        for d, color in COLORS.items():
            draw_curve(ax, curves[family, d], field, color, STYLES[i])


def cropped(key):
    view = plt.imread(BLOCKS / f"{key}.png")
    y, x = np.where(view[:, :, :3].min(axis=2) < 0.99)
    return view[y.min() : y.max() + 1, x.min() : x.max() + 1]


def inset(ax, row, column):
    """Show the measured sheets, including both sides of every Hadamard."""
    key = row[1]
    if key == "ymem_spat":
        box = [0.68, 0.03, 0.30, 0.31]
        items = [f"{f}_{f[0].upper()}" for f in row[1:]]
    elif key.startswith("closed"):
        box = [0.47, 0.035, 0.51, 0.33]
        suffix = "ZZ" if key.startswith("closed_sz") else "XY"
        items = [f"{key}_{suffix}", f"{CONTROL_GRAPHS[row[2]]}_{suffix}"]
    else:
        box = [0.415, 0.025, 0.565, 0.245]
        suffix = "XZ"[column]
        regular = CONTROL_GRAPHS.get(row[2], row[2])
        items = [f"{key}_{suffix}", f"{regular}_{suffix}"]
    x, y, w, h = box
    ax.add_patch(
        Rectangle(
            (x, y),
            w,
            h,
            transform=ax.transAxes,
            facecolor="white",
            alpha=0.96,
            edgecolor="none",
            zorder=4,
        )
    )
    for j, path in enumerate(items):
        if key == "ymem_spat":
            top = y + (2.5 - j) * h / 3
            panel = ax.inset_axes(
                [x + 0.02, top - h * 0.145, w - 0.04, h * 0.29], zorder=5
            )
        else:
            center = x + (j + 0.5) * w / 2
            panel = ax.inset_axes(
                [center - 0.23 * w, y + 0.02, 0.46 * w, h - 0.04], zorder=5
            )
        panel.imshow(cropped(path))
        panel.axis("off")


def layouts(fig, y, height, group, index, hadamard):
    row = group[0]
    title, variant = row[:2]
    anchor = 0.115
    fig.text(0.012, y + height, chr(index + 65), va="center", weight="bold", size=9)
    fig.text(anchor, y + height, title, ha="center", va="center", weight="bold", size=9)
    if variant == "ymem_spat":
        for j, key in enumerate(row[1:]):
            by = y + height * (0.72 - j * 0.28)
            ax = fig.add_axes([anchor - 0.074, by, 0.148, height * 0.21])
            ax.imshow(cropped(key))
            ax.axis("off")
            basis = key[0].upper()
            label = f"$P_{basis}$ (padded)" if key == "xmem_spat" else f"$P_{basis}$"
            handle = Line2D([], [], color="#333333", label=label, **STYLES[j])
            fig.legend(
                handles=[handle],
                loc="upper center",
                bbox_to_anchor=(anchor, by),
                borderaxespad=0,
            )
        handle = Line2D([], [], color="#333333", label="$P_X + P_Z$", **SUM_STYLE)
        fig.legend(
            handles=[handle],
            loc="upper center",
            bbox_to_anchor=(anchor, y + 0.03 * height),
            borderaxespad=0,
        )
        return
    if hadamard:
        regular = "Regular, padded" if variant == "pipe_h" else "Regular"
        labels = ["Spatial $H$", regular, "Regular"]
    else:
        labels = ["Spatial $Y$", "Temporal $Y$, padded", "Temporal $Y$"]
    for j in range(2):
        by = y + height * (0.585 - j * 0.5)
        # Keep the two different closed-S endpoints in the same order as the plots.
        width = 0.15 / len(group)
        for k, layout in enumerate(group):
            key = layout[j + 1]
            ax = fig.add_axes([anchor - 0.075 + k * width, by, width, height * 0.35])
            ax.imshow(plt.imread(BLOCKS / f"{CONTROL_GRAPHS.get(key, key)}.png"))
            ax.axis("off")
        keys = [0] if j == 0 else range(1, len(row) - 1)
        handles = [
            Line2D([], [], color="#333333", label=labels[k], **STYLES[k]) for k in keys
        ]
        fig.legend(
            handles=handles,
            loc="upper center",
            bbox_to_anchor=(anchor, by),
            borderaxespad=0,
        )


@plt.rc_context(STYLE)
def benchmark_figure(curves, *, hadamard):
    cases = (
        [(row,) for row in H_LAYOUTS] if hadamard else [Y_LAYOUTS[:1], Y_LAYOUTS[1:]]
    )
    height = 6.25
    fig = plt.figure(figsize=(7, height))
    keys = [Line2D([], [], color=c, label=f"$d={d}$", lw=2) for d, c in COLORS.items()]
    fig.legend(handles=keys, ncol=5, loc="upper center", bbox_to_anchor=(0.5, 1.005))
    left, right, gutter = 0.30, 0.97, 0.074
    gap = 0.31 if hadamard else 0.60
    step = (height - 0.42 - 0.40 + gap) / len(cases)
    for i, group in enumerate(cases):
        row = group[0]
        y = (0.42 + step * (len(cases) - 1 - i)) / height
        h = (step - gap) / height
        layouts(fig, y, h, group, i, hadamard)
        if hadamard:
            columns = [(None, "errors_" + basis, row[1:]) for basis in "xz"]
        elif i == 0:
            columns = [
                (None, "errors", row[1:]),
                (None, "errors", None),
            ]
        else:
            columns = [
                (title, "errors", layout[1:])
                for title, layout in zip(
                    (r"$X_L \to Y_L$", r"$Z_L \to Z_L$"), group, strict=True
                )
            ]
        width = (right - left - (len(columns) - 1) * gutter) / len(columns)
        for j, (label, field, families) in enumerate(columns):
            ax = fig.add_axes([left + j * (width + gutter), y, width, h])
            if families is None:
                memory_detail(ax, curves)
            else:
                panel(ax, curves, families, field)
                inset(ax, group[j] if len(group) > 1 else row, j)
            if label:
                ax.set_title(label, pad=5)
            if i < len(cases) - 1 and row[1] != "ymem_spat":
                ax.tick_params(labelbottom=False)
            if not j:
                ax.set_ylabel("Logical error rate $P_L$")
            if i == len(cases) - 1:
                ax.set_xlabel("Physical error rate $p$", labelpad=2)
    return fig


if __name__ == "__main__":
    plt.rcParams.update(STYLE)
    data = rates()
    (ROOT / "figures").mkdir(exist_ok=True)
    for hadamard, name in [(True, "fig_same_side_h"), (False, "fig_y_controls")]:
        fig = benchmark_figure(data, hadamard=hadamard)
        fig.savefig(
            ROOT / "figures" / f"{name}.pdf",
            dpi=450,
            metadata={"CreationDate": None, "ModDate": None},
        )
        plt.close(fig)
