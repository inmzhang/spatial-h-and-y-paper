# Efficient spatial access to the surface code Hadamard and Y basis

The [manuscript](src/main.tex) uses the [figure PDFs](figures/) in this
repository. To build the paper, install [just](https://just.systems/) and
[Tectonic](https://tectonic-typesetting.github.io/) and run `just build`.
The output is `build/main/main.pdf`. Tectonic downloads its [TeX bundle](Tectonic.toml)
on the first build.

## Reproduce the results

The [sample counts](data/benchmarks/counts.csv) are sufficient to reproduce the
benchmark plots and likelihood bands. They cover 843 plotted settings and
12 extra width settings, totaling 433,406,800,000 shots. See the
[column definitions and sampling instructions](data/benchmarks/README.md)
for the observables, joint failures and independent reruns.

To regenerate all figures and check the results, use Python 3.13, Rust 1.98
or newer with Cargo, a C++ compiler, Node.js 20 or newer with npm, Chromium
and the Liberation fonts. Set `CHROME_BIN` if Chromium is outside the usual
system locations. Run these commands from the repository root.

```sh
python3.13 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
npm ci --prefix scripts/threejs
just reproduce
```

The first run fetches the pinned Bloq source and builds its Rust dependencies.
Generated files go under `build/` except for the figure PDFs, which are replaced
in `figures/`. The following commands also work separately.

| Command | Result |
| --- | --- |
| `just rates` | Check the counts and write `build/rates.csv` and `build/widths.csv` using Python and SciPy. |
| `just circuits` | Compile the [block graphs](circuits/graphs/) into 107 Stim templates in `build/circuits/`. |
| `just audit` | Regenerate circuits and rates. Check hashes, graphlike distances and logical witnesses. Verify and compile the [four layouts](data/lassynth_benchmarks/README.md). |
| `just figures` | Regenerate the circuits and all figures, including the detector slices and the benchmark plots. |

## Circuits and controls

The [exporter](circuits/export.rs) calls [Bloq at revision 8f98f30](https://github.com/inmzhang/bloq/tree/8f98f30c8ffc2ce23d2ee4a053f1966544306395)
with uniform depolarizing noise at `p = 0.001`. Bloq supplies the spatial
Hadamard and spatial Y schedules, including the time-reversed opposing block.
The sampler changes only the physical error probability. The drawings use
the same compiled circuits with noise removed.

`pipe` and `xxz` show transfers between input and output ports. The benchmark
graphs `pipe_h` and `xxz_h` put both ports on the input side. The
[comparison controls](scripts/controls.py) reproduce the sampled five-slot
cycles. The regular straight pipe and X memory add an idle slot after reset.
The temporal S controls split the last CNOT slot by ancilla-row parity during
the join. The regular corner and Z memory already use five slots.

## Fault distance

[distances.csv](data/distances.csv) lists every circuit, its SHA-256 digest,
the graphlike and exact distances, and a logical witness. The witness gives
zero-based instruction indices in Stim's flattened, undecomposed detector
error model. The default audit checks that their detector parities cancel
and a logical parity flips. This establishes an upper bound. The reported
lower bounds come from cut, exhaustive and signed-cycle searches.

For an independent lower-bound search, use [TropiDist](https://github.com/Fanerst/tropidist)
with a C compiler. After `just circuits`, the following example rules out all
smaller faults for three small circuits.

```sh
git clone https://github.com/Fanerst/tropidist.git build/tropidist
git -C build/tropidist checkout --detach b03ec2d4077f287f89f97b5c2c16ce5ce17c2c58
PYTHONPATH=build/tropidist .venv/bin/python scripts/distance.py --exact pipe_h_d3 open_w2_d3 ymem_spat_d5
```

Omitting the circuit names runs every case and can be expensive. Full-width
cases omit the `_wN` suffix. At distances 3, 5 and 7 the width sweep tests
`w = 2` through `d + 1` for both the open S gate and the opposed Y memory.
Only the memory has width-dependent Monte Carlo counts. In the closed S tests,
the exact distance drops below the graphlike distance for X → Y starting at
`d = 7`. The Z → Z tests retain full distance.

## Citation

If you use these results, please cite the [paper](https://arxiv.org/abs/2612.26673):

```bibtex
@misc{zhang2026spatial,
  title = {Efficient spatial access to the surface code {Hadamard} and {Y} basis},
  author = {Zhang, Yiming},
  year = {2026},
  eprint = {2612.26673},
  archivePrefix = {arXiv},
  primaryClass = {quant-ph},
  url = {https://arxiv.org/abs/2612.26673}
}
```
