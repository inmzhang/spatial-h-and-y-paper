# Fixed-port layouts

Run `just audit` from the repository root. It compiles the four layouts
shown in the figure as open-port Bloq modules at distances 3, 5 and 7
and checks their observable counts and graphlike distances. The generated
modules are in `build/layouts/`.

For just the logical checks, run `python scripts/verify_layouts.py` with
Z3, Stim and NumPy installed.

Each `spec.json` fixes the port order, orientations, spatial footprint and
stabilizer generators for both layouts. The top ports move with the upper
face of the box. For controlled operations the bottom input stubs occupy a
separate plane that is excluded from the active volume.

The witnesses use the lattice-surgery representation of
[Tan, Niu and Gidney](https://arxiv.org/abs/2404.18369). The arrays index
the two spatial coordinates I and J, then time K. `Exist` records pipes in
the positive direction along an axis. Different colors at the two ends
(`M`, `P`) encode a Hadamard wall. `NodeY` marks a Y endpoint.
`raw.lasre.json` restricts these operations to time. The
`spatial_hy.lasre.json` layout also allows them in space.

For each input the verifier checks the witness and excludes smaller
depths by solving for the geometry, colors and Pauli correlations with
the same fixed ports. In the catalysis example a side port already
excludes depth one. The verifier independently contracts each ZX diagram
using Stim, retaining the signs of the stabilizers. It uses the negative
Y eigenstate on each dangling Y leg. The three letters of `output_frame`
give the Pauli corrections on the ordered outputs for this branch. After
these corrections the two layouts must agree up to global phase even
before the resource states are inserted.

- For [CCZ catalysis](https://arxiv.org/abs/2605.30455) the inputs are a
  CCZ state and a T catalyst. The check requires three T states at the
  output, including the returned catalyst.
- For controlled parallel S the check contracts four T states and compares
  the full operator with the diagonal phase `i^(a*(b+c))` on inputs
  `a, b, c`, up to an overall scalar.
