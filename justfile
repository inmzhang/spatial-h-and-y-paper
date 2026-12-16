export SOURCE_DATE_EPOCH := "946684800"
python := env_var_or_default("PYTHON", if path_exists(".venv/bin/python") == "true" { ".venv/bin/python" } else { "python3" })
node := env_var_or_default("NODE", "node")

build:
    mkdir -p build/main
    bash -o pipefail -c 'env -u SOURCE_DATE_EPOCH tectonic -X build --keep-logs 2>&1 | tee build/main/build.log'
    ! grep -Ein '^warning:|warnings were issued' build/main/build.log
    ! grep -Ein 'warning:|warning--|warning \(|overfull|underfull|missing character|undefined references' build/main/main.log build/main/main.blg

circuits:
    cargo build --locked --release --manifest-path circuits/Cargo.toml --target-dir build/cargo
    {{python}} scripts/generate.py

rates:
    {{python}} scripts/round_results.py

audit: circuits rates
    {{python}} scripts/distance.py
    {{python}} scripts/verify_layouts.py --exporter build/cargo/release/bloq-export

figures: circuits
    {{python}} scripts/render_detslices.py
    {{node}} scripts/threejs/render_fig1.mjs
    {{node}} scripts/threejs/render_fig2.mjs
    {{node}} scripts/threejs/render_fig5.mjs
    {{node}} scripts/threejs/render_detslices.mjs
    {{node}} scripts/threejs/render_fig_lassynth.mjs
    {{node}} scripts/threejs/render_bench_blocks.mjs
    {{python}} scripts/plot_round_benchmarks.py

reproduce: audit figures build
