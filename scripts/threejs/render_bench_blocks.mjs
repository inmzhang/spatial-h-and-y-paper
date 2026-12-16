// Paired block layouts at the same scale, read from the sampled BLOG inputs.

import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { PAPER_ROOT, launchBrowser, render } from "./common.mjs";
import { experiments, surface } from "./correlation.mjs";

const OUT_DIR = path.join(PAPER_ROOT, "build/bench_blocks");

// BoxGeometry face index in world (x, t, -y): +I=0, -I=1, +K=2, -K=3, -J=4, +J=5
export function faceIndex(axis, dirSign) {
  if (axis === "I") return dirSign > 0 ? 0 : 1;
  if (axis === "K") return dirSign > 0 ? 2 : 3;
  return dirSign > 0 ? 5 : 4;
}

function stepCoord([i, j, k], axis, delta = 1) {
  if (axis === "I") return [i + delta, j, k];
  if (axis === "J") return [i, j + delta, k];
  return [i, j, k + delta];
}

// Normalize signed BLOG edges so all pipes use the lower endpoint as their origin.
function benchmarkModel(name) {
  const filename = path.join(PAPER_ROOT, "circuits/graphs", name + ".blog");
  const nodes = new Map();
  const pipes = [];
  for (const line of fs.readFileSync(filename, "utf8").split("\n")) {
    const row = line.trim();
    if (!/^\d/.test(row)) continue;
    const node = row.match(/^(\d+): (Port|Y|[XZ]{3}) \[([\d,-]+)\](?: <(?:In|Out)>)?$/);
    if (node) {
      const [, id, kind, xyz] = node;
      nodes.set(id, { kind, coord: xyz.split(",").map(Number), open: [] });
      continue;
    }
    const [, id, wall, end] = row.match(/^(\d+) -(H?)> ([+-][XYZ]|\d+)$/);
    let a = nodes.get(id);
    const offset = end.startsWith("-") ? -1 : 1;
    let b = /^[+-]/.test(end)
      ? [...nodes.values()].find(n => n.coord.join() ===
          stepCoord(a.coord, "IJK"["XYZ".indexOf(end[1])], offset).join())
      : nodes.get(end);
    if (a.coord.some((x,i) => x > b.coord[i])) [a,b] = [b,a];
    const axis = [..."IJK"].find(dir => stepCoord(a.coord, dir).join() === b.coord.join());
    if (!axis) throw new Error("Invalid edge in " + name + ": " + row);
    a.open.push(faceIndex(axis, 1));
    b.open.push(faceIndex(axis, -1));
    if (a.kind === "Y") Object.assign(a, { temporal: axis === "K", sign: -1 });
    if (b.kind === "Y") Object.assign(b, { temporal: axis === "K", sign: 1 });
    const kindM = a.kind.length === 3 ? a.kind : b.kind;
    pipes.push({ from: a.coord, axis, hasH: Boolean(wall), kindM, kindP: b.kind });
  }
  const blocks = [...nodes.values()];
  const active = blocks.filter(n => n.kind !== "Port");
  const range = i => [Math.min(...active.map(n => n.coord[i])), Math.max(...active.map(n => n.coord[i]))];
  const [iMin, iMax] = range(0);
  const [jMin, jMax] = range(1);
  const [kMin, kMax] = range(2);
  const half = k => active.filter(n => n.coord[2] === k).every(n => n.temporal);
  return {
    cubes: blocks.filter(n => n.kind.length === 3),
    yBlocks: blocks.filter(n => n.kind === "Y"),
    portBlocks: blocks.filter(n => n.kind === "Port"),
    pipes,
    bbox: { iMin, iMax, jMin, jMax, kMin, kMax, topIsHalfYOnly: half(kMax), botIsHalfYOnly: half(kMin) },
  };
}

export function computeProjectedBounds(model, eye, stride = 3.0, showBounds = true) {
  const [ex, ey, ez] = eye;
  const elen = Math.hypot(ex, ey, ez);
  const fwd = [-ex / elen, -ey / elen, -ez / elen];
  const worldUp = [0, 1, 0];
  let rx = fwd[1] * worldUp[2] - fwd[2] * worldUp[1];
  let ry = fwd[2] * worldUp[0] - fwd[0] * worldUp[2];
  let rz = fwd[0] * worldUp[1] - fwd[1] * worldUp[0];
  const rlen = Math.hypot(rx, ry, rz);
  rx /= rlen; ry /= rlen; rz /= rlen;
  const ux = ry * fwd[2] - rz * fwd[1];
  const uy = rz * fwd[0] - rx * fwd[2];
  const uz = rx * fwd[1] - ry * fwd[0];

  const pts = [];
  const toWorld = ([i, j, k]) => [i * stride, k * stride, -j * stride];
  const pushBox = (c, sx, sy, sz) => {
    for (const dx of [-sx / 2, sx / 2])
      for (const dy of [-sy / 2, sy / 2])
        for (const dz of [-sz / 2, sz / 2])
          pts.push([c[0] + dx, c[1] + dy, c[2] + dz]);
  };
  for (const c of model.cubes) pushBox(toWorld(c.coord), 1.08, 1.08, 1.08);
  for (const y of model.yBlocks) {
    const c = toWorld(y.coord);
    if (y.temporal) {
      const cy = c[1] + (y.sign > 0 ? -0.25 : 0.25);
      pushBox([c[0], cy, c[2]], 1.08, 0.58, 1.08);
    } else {
      pushBox(c, 1.08, 1.08, 1.08);
    }
  }
  for (const p of model.portBlocks) pushBox(toWorld(p.coord), 1.08, 1.08, 1.08);

  const b = model.bbox;
  const xLo = b.iMin * stride - 0.62;
  const xHi = b.iMax * stride + 0.62;
  const yLo = b.kMin * stride - (b.botIsHalfYOnly ? 0.12 : 0.62);
  const yHi = b.kMax * stride + (b.topIsHalfYOnly ? 0.12 : 0.62);
  const zLo = -b.jMax * stride - 0.62;
  const zHi = -b.jMin * stride + 0.62;
  if (showBounds) pushBox([(xLo + xHi) / 2, (yLo + yHi) / 2, (zLo + zHi) / 2], xHi - xLo, yHi - yLo, zHi - zLo);

  let uMin = 1e9, uMax = -1e9, vMin = 1e9, vMax = -1e9;
  for (const p of pts) {
    const u = p[0] * rx + p[1] * ry + p[2] * rz;
    const v = p[0] * ux + p[1] * uy + p[2] * uz;
    if (u < uMin) uMin = u;
    if (u > uMax) uMax = u;
    if (v < vMin) vMin = v;
    if (v > vMax) vMax = v;
  }
  const uMid = (uMin + uMax) / 2;
  const vMid = (vMin + vMax) / 2;
  const cMid = [(xLo + xHi) / 2, (yLo + yHi) / 2, (zLo + zHi) / 2];
  const cu = cMid[0] * rx + cMid[1] * ry + cMid[2] * rz;
  const cv = cMid[0] * ux + cMid[1] * uy + cMid[2] * uz;
  const du = uMid - cu;
  const dv = vMid - cv;
  const target = [
    cMid[0] + du * rx + dv * ux,
    cMid[1] + du * ry + dv * uy,
    cMid[2] + du * rz + dv * uz,
  ];
  return { uSpan: uMax - uMin, vSpan: vMax - vMin, target };
}

const GROUPS = [
  { keys: ["pipe_h", "pipe_reg4"], eye: [3, 2.8, 7] },
  { keys: ["xxz_h", "xxz_reg5"], eye: [-6, 5, 7] },
  { keys: ["ymem_spat", "xmem_spat", "zmem_spat"], eye: [3.8, 3.3, 6.4] },
  { keys: ["closed_s_spat", "closed_s_temp"], eye: [4, 3.2, 6.2] },
  { keys: ["closed_sz_spat", "closed_sz_temp"], eye: [4, 3.2, 6.2] },
];

async function renderAll() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const browser = await launchBrowser();
  const stride = 3.0;
  try {
    for (const grp of GROUPS) {
      const width = 178, height = 210;
      const aspect = width / height;
      const models = grp.keys.map(benchmarkModel);
      const bounds = models.map(model => computeProjectedBounds(model, grp.eye, stride, false));
      const reqSpan = (b) => Math.max(b.vSpan, b.uSpan / aspect);
      const sharedSpan = Math.max(...bounds.map(reqSpan)) * 1.04;

      await Promise.all(
        grp.keys.map(async (k, idx) => {
          const b = bounds[idx];
          const dataUrl = await render(browser, width, height, {
            model: models[idx], span: sharedSpan, target: b.target, eye: grp.eye,
            stride, showBounds: false
          });
          const b64 = dataUrl.replace(/^data:image\/png;base64,/, "");
          const outPath = path.join(OUT_DIR, `${k}.png`);
          fs.writeFileSync(outPath, Buffer.from(b64, "base64"));
          for (const [label,word] of Object.entries(experiments(k))) {
            const sheets = surface(models[idx],label,word,stride);
            const view = await render(browser, width, height, {
              model:models[idx], span:sharedSpan, target:b.target, eye:grp.eye,
              stride, showBounds:false, sheets,
            });
            fs.writeFileSync(path.join(OUT_DIR, k+"_"+label+".png"),
              Buffer.from(view.split(",")[1], "base64"));
          }
          console.log(`Rendered ${outPath} (${width}x${height}@4x, span=${sharedSpan.toFixed(2)})`);
        })
      );
    }
  } finally {
    await browser.close();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await renderAll();
}
