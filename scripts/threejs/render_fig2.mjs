import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  PALETTE as P, launchBrowser, exportFigurePdf, math, sub, text, line, dot, rect, svg,
} from "./common.mjs";
import { mixedCheck } from "./render_fig_mixed_stabilizer.mjs";

// Number wall rows from the bottom. Use coordinates so that an export can
// renumber qubits without changing which gate lies on each diagram wire.
const file = new URL("../../build/circuits/pipe_d7.json", import.meta.url);
const firstRound = JSON.parse(readFileSync(file, "utf8")).slice(2, 7);
function extract(row) {
  const y = 2*row;
  const lanes = [[13,y+1],[13,y-1],[14,y],[15,y-1],[16,y],[17,y+1],[17,y-1]];
  const wire = (x,v) => lanes.findIndex(([a,b]) => a===x && b===v);
  const xData = row%2 ? [0,1] : [5,6];
  const slots = Array.from({length:5}, () => []);
  for (const [t, layer] of firstRound.entries()) {
    for (const [gate, [x1,y1], [x2,y2]] of layer) {
      const a = wire(x1,y1), b = wire(x2,y2);
      if (![a,b].some(q => q>=2 && q<=4)) continue;
      assert(a >= 2 && a <= 4 && b >= 0);
      assert.equal(gate, (b >= 2 && b <= 4) || xData.includes(b) ? "CX" : "CZ");
      slots[t].push([a,b]);
    }
  }
  for (const gates of slots) {
    assert.equal(new Set(gates.flat()).size, gates.length * 2);
    gates.sort(([a],[b]) => a-b);
  }
  return slots;
}
const star = extract(1), meter = extract(2);
assert.deepEqual([star, meter].map(s => s.flat().length), [8, 6]);
for (let r=3; r<=6; r++) assert.deepEqual(extract(r), r%2 ? star : meter);
// The end meter visits its only data pair in layer four.
assert.deepEqual(extract(7), [[], [], [[2,3]], [[2,1],[4,6]], [[4,3]]]);

function drawBoundaryCap(ax, ay, bx, by, nx, ny, pitch, fill, stroke = P.slate) {
  const mx = (ax + bx) / 2 + nx * pitch * 0.85;
  const my = (ay + by) / 2 + ny * pitch * 0.85;
  return `<path d="M${ax},${ay} Q${mx},${my} ${bx},${by} Z" fill="${fill}" stroke="${stroke}" stroke-width="0.65"/>`;
}

function link(x, y, flagged) {
  return flagged
    ? rect(x - 3.5, y - 3.5, 7, 7, P.yellowH, P.ink, 1.1)
    : dot(x, y, 3.7, "white", P.ink, 1.1);
}

// Panel A: both patches have a Z check at the upper left.
function latticeD7() {
  const parts = [];
  const d = 7;
  const pitch = 20;
  const startX = 22;
  const topY = 54;
  // Data column i in 0..14 (i=7 is vacated seam); data row j in 0..6 (j=6 is top, j=0 is bottom)
  const coord = (i, j) => [startX + i * pitch, topY + (d - 1 - j) * pitch];

  // 1. Both fixed-bulk patches: startCol=0 (Left ZXZ patch, cols 0..5) and startCol=8 (Right XZX patch, cols 8..13)
  // Top-left bulk plaquette has local col=0, row=5 -> (col + row) % 2 === 1 -> BLUE (Z) on BOTH patches!
  for (const startCol of [0, 8]) {
    for (let col = 0; col < d - 1; col++) {
      for (let row = 0; row < d - 1; row++) {
        const [x, y] = coord(startCol + col, row + 1);
        const isX = (col + row) % 2 === 0;
        parts.push(rect(x, y, pitch, pitch, isX ? P.bloqRedX : P.bloqBlueZ, "white", 0.7));
      }
    }
  }

  // Outer 2-body boundary semicircles matching pipe_d7.stim
  // Left patch (ZXZ): left boundary Z (blue) at rows 0, 2, 4; top boundary X (red) at cols 0, 2, 4; bottom boundary X (red) at cols 1, 3, 5
  for (const row of [0, 2, 4]) {
    const [x0, y0] = coord(0, row + 1);
    const [x1, y1] = coord(0, row);
    parts.push(drawBoundaryCap(x0, y0, x1, y1, -1, 0, pitch, P.bloqBlueZ, "white"));
  }
  for (const col of [0, 2, 4]) {
    const [x0, y0] = coord(col, d - 1);
    const [x1, y1] = coord(col + 1, d - 1);
    parts.push(drawBoundaryCap(x0, y0, x1, y1, 0, -1, pitch, P.bloqRedX, "white"));
  }
  for (const col of [1, 3, 5]) {
    const [x0, y0] = coord(col, 0);
    const [x1, y1] = coord(col + 1, 0);
    parts.push(drawBoundaryCap(x0, y0, x1, y1, 0, 1, pitch, P.bloqRedX, "white"));
  }
  // Right patch (XZX): right boundary X (red) at rows 0, 2, 4; top boundary Z (blue) at cols 1, 3, 5; bottom boundary Z (blue) at cols 0, 2, 4
  for (const row of [0, 2, 4]) {
    const [x0, y0] = coord(14, row + 1);
    const [x1, y1] = coord(14, row);
    parts.push(drawBoundaryCap(x0, y0, x1, y1, 1, 0, pitch, P.bloqRedX, "white"));
  }
  for (const col of [1, 3, 5]) {
    const [x0, y0] = coord(8 + col, d - 1);
    const [x1, y1] = coord(8 + col + 1, d - 1);
    parts.push(drawBoundaryCap(x0, y0, x1, y1, 0, -1, pitch, P.bloqBlueZ, "white"));
  }
  for (const col of [0, 2, 4]) {
    const [x0, y0] = coord(8 + col, 0);
    const [x1, y1] = coord(8 + col + 1, 0);
    parts.push(drawBoundaryCap(x0, y0, x1, y1, 0, 1, pitch, P.bloqBlueZ, "white"));
  }

  // Use the same mixed plaquettes as Fig. 1B. The shortened XZ check at
  // the north end only visits the south data site on each arm.
  const [sx] = coord(d, 0);
  for (let row = 0; row < d; row++) {
    const [, y] = coord(d, row);
    const top = row === d - 1;
    const xLeft = row % 2 === 0;
    if (top) {
      parts.push(
        `<path d="M${sx-pitch},${y} q${pitch/2},${-pitch/2} ${pitch},${-pitch/2} v${pitch/2}Z" fill="${P.bloqRedX}"/>`,
        `<path d="M${sx},${y-pitch/2} q${pitch/2},0 ${pitch},${pitch/2} h${-pitch}Z" fill="${P.bloqBlueZ}"/>`,
        `<path d="M${sx-pitch},${y} q${pitch},${-pitch} ${2*pitch},0" fill="none" stroke="${P.ink}"/>`
      );
    } else {
      parts.push(mixedCheck(sx-pitch, y-pitch, 2*pitch, pitch,
        xLeft ? P.bloqRedX : P.bloqBlueZ, xLeft ? P.bloqBlueZ : P.bloqRedX));
    }
    for (const dir of [-1, 1]) {
      const ax = sx + dir*pitch/2, ay = y-pitch/2;
      for (const ty of top ? [y] : [y, y-pitch]) {
        parts.push(line(ax, ay, sx+dir*pitch, ty, P.ink, 1.05));
      }
      parts.push(line(ax, ay, sx, y, P.ink, 1.05), dot(ax, ay, 2.6, P.yellowH, P.ink, 1));
    }
    parts.push(link(sx, y, !top && xLeft));
  }

  // Data qubit dots on both patches
  for (let i = 0; i <= 14; i++) {
    if (i === 7) continue;
    for (let j = 0; j < d; j++) {
      parts.push(dot(...coord(i, j), 1.95, P.ink));
    }
  }

  parts.push(
    dot(44, 211, 2.6, P.yellowH, P.ink, 1), text(52, 215, "Arm", 10.5),
    link(105, 211, true), text(114, 215, "Flagged star", 10.5),
    link(215, 211, false), text(224, 215, "Parity meter", 10.5)
  );
  return parts.join("");
}

// Draw a left-to-right 2D quantum circuit timeline with inline reset/measurement boxes
function drawCircuitTimeline({ x0, y0, slots, flagged }) {
  const parts = [];
  const wireGap = 15;
  const ys = Array.from({ length: 7 }, (_, i) => y0 + 28 + i * wireGap);

  const xDataStart = x0 + 28;
  const xReset = x0 + 50;
  const slotXs = slots.map((_, s) => x0 + 87 + s * 38);
  const xMeas = x0 + 272;
  const xFb = x0 + 312;
  const xDataEnd = flagged ? x0 + 299 : x0 + 332;

  // Wire labels on the left
  const leftBasis = flagged ? "X" : "Z";
  const rightBasis = flagged ? "Z" : "X";
  const wireLabels = [
    math(leftBasis),
    math(leftBasis),
    math("a") + sub(0),
    "ℓ",
    math("a") + sub(1),
    math(rightBasis),
    math(rightBasis),
  ];

  const resets = flagged ? ["RZ", "RX", "RZ"] : ["RX", "RZ", "RX"];
  const meas = flagged ? ["MZ", "MX", "MZ"] : ["MX", "MZ", "MX"];
  const outNotes = flagged
    ? [math("F") + sub("0"), "syndrome", math("F") + sub("1")]
    : [math("x") + sub("0"), math("b"), math("x") + sub("1")];

  // A band groups gates even when their symbols are staggered to clear a wire.
  for (const slot of [1, 3]) {
    parts.push(rect(slotXs[slot] - 18, ys[0] - 18, 36, ys[6] - ys[0] + 24, "#f2f5f9"));
  }

  // Horizontal qubit wires
  for (let w = 0; w < ys.length; w++) {
    const y = ys[w];
    const isAnc = w >= 2 && w <= 4;
    const xL = isAnc ? xReset : xDataStart;
    const xR = isAnc ? xMeas : xDataEnd;
    parts.push(
      text(x0 + 20, y + 3.5, wireLabels[w], 10.5, "end", isAnc ? P.yellowHDark : P.slate, isAnc ? 600 : 400),
      line(xL, y, xR, y, isAnc ? "#8B7355" : "#9CA3AF", isAnc ? 1.15 : 1.0)
    );
  }

  // Subtle slot index ticks above top wire for Slots 1..5
  for (let s = 0; s < slots.length; s++) {
    parts.push(text(slotXs[s], ys[0] - 9.5, String(s + 1), 10, "middle", P.slate));
  }

  // Multi-gate column horizontal stagger so two simultaneous gates in the same slot never overlap visually
  slots.forEach((pairs, sIdx) => {
    const baseX = slotXs[sIdx];
    pairs.forEach(([from, to], pIdx) => {
      const gx = pairs.length === 2 ? baseX + (pIdx === 0 ? -5.5 : 5.5) : baseX;
      const y1 = ys[from];
      const y2 = ys[to];
      const isData = to < 2 || to > 4;
      const basisColor = to < 2 ? (flagged ? "#B91C1C" : P.blueZ) : (flagged ? P.blueZ : "#B91C1C");
      const color = isData ? basisColor : P.yellowHDark;
      const isCZ = isData && ((flagged && to > 4) || (!flagged && to < 2));

      parts.push(line(gx, y1, gx, y2, color, 1.55));
      parts.push(dot(gx, y1, 2.8, color));
      if (isCZ) {
        parts.push(dot(gx, y2, 2.8, color));
      } else {
        parts.push(
          dot(gx, y2, 4.3, "white", color, 1.35),
          line(gx - 3.3, y2, gx + 3.3, y2, color, 1.2),
          line(gx, y2 - 3.3, gx, y2 + 3.3, color, 1.2)
        );
      }
    });
  });

  // Inline Reset boxes (left) and Measurement boxes (right) directly on ancilla wires 2, 3, 4
  const bw = 20, bh = 12.2;
  for (let k = 0; k < 3; k++) {
    const w = k + 2;
    const y = ys[w];
    const rLbl = resets[k];
    const mLbl = meas[k];
    // Reset box
    parts.push(
      `<rect x="${xReset - bw / 2}" y="${y - bh / 2}" width="${bw}" height="${bh}" rx="2" fill="white" stroke="${P.ink}" stroke-width="1"/>`,
      text(xReset, y + 3.3, rLbl, 9.3, "middle", P.ink, 700)
    );
    // Measurement box
    parts.push(
      `<rect x="${xMeas - bw / 2}" y="${y - bh / 2}" width="${bw}" height="${bh}" rx="2" fill="${P.ink}" stroke="${P.ink}" stroke-width="1"/>`,
      text(xMeas, y + 3.3, mLbl, 9.3, "middle", "white", 700)
    );
    if (outNotes[k]) {
      parts.push(text(xMeas + bw / 2 + 5, y + 3.5, outNotes[k], 10.5, "start", P.yellowHDark, 600));
    }
  }

  // Classical b-conditioned ZZ Pauli feedback on the top two data wires of the parity meter
  if (!flagged) {
    const yLink = ys[3];
    const xClassicalStart = xMeas + bw / 2 + 14;
    // Double-line classical control wire from outcome b up to the two Z data wires
    parts.push(
      line(xClassicalStart, yLink - 1.0, xFb - 1.0, yLink - 1.0, P.blueZ, 0.9),
      line(xClassicalStart, yLink + 1.0, xFb + 1.0, yLink + 1.0, P.blueZ, 0.9),
      line(xFb - 1.0, yLink - 1.0, xFb - 1.0, ys[0], P.blueZ, 0.9),
      line(xFb + 1.0, yLink + 1.0, xFb + 1.0, ys[0], P.blueZ, 0.9)
    );
    const gw = 13.5, gh = 11.8;
    for (const w of [0, 1]) {
      const y = ys[w];
      parts.push(
        `<rect x="${xFb - gw / 2}" y="${y - gh / 2}" width="${gw}" height="${gh}" rx="2" fill="white" stroke="${P.blueZ}" stroke-width="1.2"/>`,
        text(xFb, y + 3.4, math("Z"), 9.6, "middle", P.blueZ, 700)
      );
    }
  }
  return parts.join("");
}

async function main() {
  const browser = await launchBrowser();
  try {
    const panel = (x, y, letter) => text(x, y, letter, 12, "start", P.ink, 700);
    const parts = [
      panel(8, 18, "A"), latticeD7(),
      panel(325, 18, "B"), link(345, 14, true),
      drawCircuitTimeline({ x0: 325, y0: 0, slots: star, flagged: true }),
      panel(325, 148, "C"), link(345, 144, false),
      drawCircuitTimeline({ x0: 325, y0: 130, slots: meter, flagged: false }),
    ];
    await exportFigurePdf({
      outBaseName: "fig2_spatial_h_circuit",
      heightIn: 260/96,
      bodyHtml: svg(260, parts.join("")),
      browser,
    });
  } finally {
    await browser.close();
  }
}
await main();
