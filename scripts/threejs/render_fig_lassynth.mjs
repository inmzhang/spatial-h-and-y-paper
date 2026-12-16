// Render LaSsynth before/after comparison figure.
// in the exact bloq 3D block-graph rendering style (bloq_utils/src/color.rs & bloq_graph/src/gltf.rs):
//   - Regular cubes & pipes: #FF7F7F (X), #7396FF (Z), #FFFF65 (Hadamard strip), pipe_length = 2, stride = 3
//   - Temporal Y: half-height solid green cube (#63C676, 1 x 1 x 0.5 flush against its K pipe)
//   - Spatial Y:  full-size solid green cube (#63C676, 1 x 1 x 1)
//   - External ports: full-length pipe + opaque light-gray cube

import fs from "node:fs";
import path from "node:path";
import {
  PAPER_ROOT, PALETTE as P, launchBrowser, render, text, image, svg, exportFigurePdf,
} from "./common.mjs";
import { computeProjectedBounds, faceIndex } from "./render_bench_blocks.mjs";

const BENCH_ROOT = path.join(PAPER_ROOT, "data/lassynth_benchmarks");

// Convert a verified (spec, lasre) pair into bloq geometric primitives for Three.js
function extractGeometryModel(spec, lasre) {
  const { n_i, n_j, n_k, ExistI, ExistJ, ExistK, NodeY } = lasre;
  const { ColorIM, ColorIP, ColorJM, ColorJP, ColorKM, ColorKP } = lasre;
  // Keep the outputs on the top face as the number of layers changes.
  const portCubes = spec.ports.map(({ location, direction }) =>
    direction === "-K" ? [location[0], location[1], n_k] : location
  );
  const portCubeSet = new Set(portCubes.map((c) => c.join(",")));

  const inGrid = (i, j, k) => i >= 0 && i < n_i && j >= 0 && j < n_j && k >= 0 && k < n_k;
  const isY = (i, j, k) => inGrid(i, j, k) && Boolean(NodeY[i][j][k]);
  const isPortCube = (i, j, k) => portCubeSet.has(`${i},${j},${k}`);

  const cubes = [];
  const pipes = [];
  const yBlocks = [];
  const portBlocks = [];
  const activeCoords = [];

  // Face bases for pipe axis & color (Three.js world: x=I, t=K, z=-J)
  // I: c=0 => y=Z, t=X; c=1 => y=X, t=Z
  // J: c=0 => t=Z, x=X; c=1 => t=X, x=Z
  // K: c=0 => x=Z, y=X; c=1 => x=X, y=Z
  const pipeKind = (axis, c) => {
    if (axis === "I") return c === 0 ? "XZX" : "XXZ";
    if (axis === "J") return c === 0 ? "XXZ" : "ZXX";
    return c === 0 ? "ZXX" : "XZX";
  };

  // 1. Collect all Y blocks (degree-1 temporal or spatial)
  for (let i = 0; i < n_i; i++) {
    for (let j = 0; j < n_j; j++) {
      for (let k = 0; k < n_k; k++) {
        if (!isY(i, j, k)) continue;
        const inc = [];
        if (i > 0 && ExistI[i - 1][j][k]) inc.push({ axis: "I", sign: 1 });
        if (ExistI[i][j][k]) inc.push({ axis: "I", sign: -1 });
        if (j > 0 && ExistJ[i][j - 1][k]) inc.push({ axis: "J", sign: 1 });
        if (ExistJ[i][j][k]) inc.push({ axis: "J", sign: -1 });
        if (k > 0 && ExistK[i][j][k - 1]) inc.push({ axis: "K", sign: 1 });
        if (ExistK[i][j][k]) inc.push({ axis: "K", sign: -1 });
        if (inc.length === 0) continue;
        activeCoords.push([i, j, k]);
        const p = inc[0]; // Every verified benchmark has degree-1 Y caps
        yBlocks.push({
          coord: [i, j, k],
          temporal: p.axis === "K",
          // sign is host -> NodeY; pipe enters NodeY from direction -sign along p.axis
          axis: p.axis,
          sign: p.sign,
          open: [faceIndex(p.axis, -p.sign)],
        });
      }
    }
  }

  // 2. Collect all regular non-Y, non-port active cubes
  for (let i = 0; i < n_i; i++) {
    for (let j = 0; j < n_j; j++) {
      for (let k = 0; k < n_k; k++) {
        if (isPortCube(i, j, k) || isY(i, j, k)) continue;
        const open = [];
        let bx = null, by = null, bt = null;
        let deg = 0;
        if (ExistI[i][j][k]) {
          deg++; open.push(0);
          const c = ColorIM[i][j][k];
          by = c === 0 ? "Z" : "X"; bt = c === 0 ? "X" : "Z";
        }
        if (i > 0 && ExistI[i - 1][j][k]) {
          deg++; open.push(1);
          const c = ColorIP[i - 1][j][k];
          by = c === 0 ? "Z" : "X"; bt = c === 0 ? "X" : "Z";
        }
        if (ExistK[i][j][k]) {
          deg++; open.push(2);
          const c = ColorKM[i][j][k];
          bx = c === 0 ? "Z" : "X"; by = c === 0 ? "X" : "Z";
        }
        if (k > 0 && ExistK[i][j][k - 1]) {
          deg++; open.push(3);
          const c = ColorKP[i][j][k - 1];
          bx = c === 0 ? "Z" : "X"; by = c === 0 ? "X" : "Z";
        }
        if (j > 0 && ExistJ[i][j - 1][k]) {
          deg++; open.push(4);
          const c = ColorJP[i][j - 1][k];
          bx = c === 0 ? "X" : "Z"; bt = c === 0 ? "Z" : "X";
        }
        if (ExistJ[i][j][k]) {
          deg++; open.push(5);
          const c = ColorJM[i][j][k];
          bx = c === 0 ? "X" : "Z"; bt = c === 0 ? "Z" : "X";
        }
        if (deg === 0) continue;
        activeCoords.push([i, j, k]);
        bx = bx || "X";
        by = by || "Z";
        bt = bt || "X";
        cubes.push({ coord: [i, j, k], kind: `${bx}${by}${bt}`, open });
      }
    }
  }

  // 3. Collect all external port cubes.
  for (const [index, { direction }] of spec.ports.entries()) {
    portBlocks.push({
      coord: portCubes[index],
      open: [faceIndex(direction[1], direction[0] === "+" ? 1 : -1)],
    });
  }

  // 4. Collect ALL pipes (internal, Y-attached, AND port pipes) at full bloq pipe_length = 2.0
  for (let i = 0; i < n_i; i++) {
    for (let j = 0; j < n_j; j++) {
      for (let k = 0; k < n_k; k++) {
        for (const [axis, ex, cM, cP] of [
          ["I", ExistI, ColorIM, ColorIP],
          ["J", ExistJ, ColorJM, ColorJP],
          ["K", ExistK, ColorKM, ColorKP],
        ]) {
          if (!ex[i][j][k]) continue;
          const cm = cM[i][j][k];
          const cp = cP[i][j][k];
          pipes.push({
            from: [i, j, k],
            axis,
            kindM: pipeKind(axis, cm),
            kindP: pipeKind(axis, cp),
            hasH: cm !== cp,
          });
        }
      }
    }
  }

  // Tight active interior bounding box (regular active cubes + Y blocks, excluding external Port cubes)
  let iMin = 1e9, iMax = -1e9, jMin = 1e9, jMax = -1e9, kMin = 1e9, kMax = -1e9;
  for (const [i, j, k] of activeCoords) {
    if (i < iMin) iMin = i;
    if (i > iMax) iMax = i;
    if (j < jMin) jMin = j;
    if (j > jMax) jMax = j;
    if (k < kMin) kMin = k;
    if (k > kMax) kMax = k;
  }

  return {
    cubes,
    pipes,
    yBlocks,
    portBlocks,
    bbox: { iMin, iMax, jMin, jMax, kMin, kMax },
  };
}

async function renderPairPanel(browser, benchDir, panelW, panelH, eye) {
  const fullDir = path.join(BENCH_ROOT, benchDir);
  const spec = JSON.parse(fs.readFileSync(path.join(fullDir, "spec.json"), "utf8"));
  const rawLasre = JSON.parse(fs.readFileSync(path.join(fullDir, "raw.lasre.json"), "utf8"));
  const spatLasre = JSON.parse(fs.readFileSync(path.join(fullDir, "spatial_hy.lasre.json"), "utf8"));

  const rawModel = extractGeometryModel(spec, rawLasre);
  const spatModel = extractGeometryModel(spec, spatLasre);

  const stride = 3.0;
  const aspect = panelW / panelH;
  const rawB = computeProjectedBounds(rawModel, eye, stride);
  const spatB = computeProjectedBounds(spatModel, eye, stride);

  // Match 1:1 physical scale across Baseline (left) and Spatial (right)
  const reqSpan = (b) => Math.max(b.vSpan, b.uSpan / aspect);
  const sharedSpan = Math.max(reqSpan(rawB), reqSpan(spatB)) * 1.045;

  const renderOne = (model, target) => render(browser, panelW, panelH, {
    model, target, span: sharedSpan, eye, stride, showBounds: true
  });

  const [rawUrl, spatUrl] = await Promise.all([
    renderOne(rawModel, rawB.target),
    renderOne(spatModel, spatB.target),
  ]);

  return { rawUrl, spatUrl };
}

async function main() {
  const browser = await launchBrowser();
  try {
    // Face the Y cap and both walls in A. Keep the side ports visible in B.
    const rows = [
      ["A", "catalyzed_ccz_to_2t", [2.35, 2.8, 6]],
      ["B", "controlled_parallel_s", [2.0, 1.4, -6]],
    ];
    const parts = [];
    const width = 304, height = 178, rowHeight = 186;
    for (const [i, [panel, dir, eye]] of rows.entries()) {
      const top = 4 + i * rowHeight;
      const { rawUrl, spatUrl } = await renderPairPanel(browser, dir, width, height, eye);
      parts.push(
        text(8, top + 14, panel, 12, "start", P.ink, 700),
        image(16, top, width, height, rawUrl),
        image(352, top, width, height, spatUrl),
      );
    }
    const totalHeight = 372;
    await exportFigurePdf({
      outBaseName: "fig_lassynth",
      heightIn: totalHeight / 96,
      bodyHtml: svg(totalHeight, parts.join("")),
      browser,
    });
  } finally {
    await browser.close();
  }
}

await main();
