# Monte Carlo counts

[counts.csv](counts.csv) contains one row per independently sampled setting.
The two benchmark figures use 843 settings and 433,360,800,000 shots. The
memory width sweep adds 12 settings and 46,000,000 shots. It reuses the three
full-width memory samples at `d = 3, 5, 7` and `p = 0.001`.

| Family | Experiment |
| --- | --- |
| `pipe_h`, `pipe_reg4`, `pipe_reg5` | Straight Hadamard pipe and regular controls with four or five slots |
| `xxz_h`, `xxz_reg5` | Hadamard and regular corner junctions |
| `xmem_spat`, `ymem_spat`, `zmem_spat` | Spacelike X, Y and Z memories |
| `ymem_spat_wN` | Spacelike Y memory with both extensions of width N |
| `closed_s_*`, `closed_sz_*` | Logical S on X → Y and Z → Z, respectively. The suffix selects spatial Y (`spat`) or temporal Y (`temp4`, `temp5`) |

`d` is the code distance and `p` is the physical error probability.
`errors` counts shots with at least one wrong logical prediction. The
two-observable experiments also record the measured input parities and
failure counts for the X and Z columns. Both counts include `both`, so
`errors = errors_x + errors_z - both`. The columns refer to the left input
of a straight pipe or the hub of a corner junction. In `xxz_h`, both arms
cross a Hadamard wall, so hub X corresponds to input ZZ and hub Z to XX.

From the repository root, run `python scripts/round_results.py` to check the
grid and generate `build/rates.csv` and `build/widths.csv`. The likelihood
limits enclose rates with at least 1/1000 of the maximum binomial likelihood.
For the six `sum` rows at fixed physical error rate, the script profiles the
product of the independent X and Z likelihoods at fixed sum.

After generating the circuits, run a small independent sample with

```sh
python scripts/sample_rounds.py xxz_h 3 0.001 --shots 10000 --seed 42
```

Use any `family d p` triple in the CSV. Omitting `--shots` requests the full
recorded count, up to 100 billion shots for a single setting. The sampler
prints a CSV row to standard output and leaves the recorded data untouched.
Stim samples in batches, and PyMatching decodes with correlations disabled.
Expect statistical fluctuations across runs.
