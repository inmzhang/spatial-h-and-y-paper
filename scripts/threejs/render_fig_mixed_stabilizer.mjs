import { PALETTE as P, dot, rect } from "./common.mjs";

// Panels A and B use the same coordinates. Rows run from north to south.
const d = 5, pitch = 26, top = 27;
const X = P.bloqRedX, Z = P.bloqBlueZ;

function cap(x, y, dx, dy, nx, ny, fill) {
  const cx = x + pitch * (dx / 2 + .85 * nx);
  const cy = y + pitch * (dy / 2 + .85 * ny);
  return `<path d="M${x},${y} Q${cx},${cy} ${x + pitch*dx},${y + pitch*dy}Z"
    fill="${fill}" stroke="white" stroke-width=".85"/>`;
}

// The middle of a mixed check is a color change, not a data site.
export function mixedCheck(x, y, w, h, left = X, right = Z, stroke = 1) {
  return `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${left}"/>
    <rect x="${x+w/2}" y="${y}" width="${w/2}" height="${h}" fill="${right}"/>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="${P.ink}" stroke-width="${stroke}"/>`;
}

function wall(cx) {
  const x = cx - pitch, h = .425 * pitch;
  // The shortened top check acts on one data qubit on either side.
  const parts = [
    `<path d="M${x},${top} q${pitch/2},${-h} ${pitch},${-h} v${h}Z" fill="${X}"/>`,
    `<path d="M${cx},${top-h} q${pitch/2},0 ${pitch},${h} h${-pitch}Z" fill="${Z}"/>`,
    `<path d="M${x},${top} q${pitch},${-2*h} ${2*pitch},0" fill="none" stroke="${P.ink}"/>`,
  ];
  for (let r = 0; r < d-1; r++) {
    parts.push(mixedCheck(x, top + r*pitch, 2*pitch, pitch, r%2 ? X : Z, r%2 ? Z : X));
  }
  return parts.join("");
}

export function drawPatchRow() {
  const parts = [];
  for (const [cx, joined] of [[168, false], [504, true]]) {
    const y = r => top + r*pitch;
    for (const right of [false, true]) {
      const x = c => cx + ((right ? 1 : -d) + c)*pitch;
      for (let r = 0; r < d-1; r++) {
        for (let c = 0; c < d-1; c++) {
          parts.push(rect(x(c), y(r), pitch, pitch, (c+r)%2 ? X : Z, "white", .9));
        }
      }
      // The two patches have opposite boundary types but identical bulk checks.
      const horizontal = right ? Z : X, vertical = right ? X : Z;
      for (let k = 0; k < d-1; k += 2) {
        parts.push(cap(x(right ? k+1 : k), y(0), 1,0, 0,-1, horizontal));
        parts.push(cap(x(right ? k : k+1), y(d-1), 1,0, 0,1, horizontal));
        parts.push(cap(x(right ? d-1 : 0), y(k+1), 0,1, right ? 1 : -1,0, vertical));
        if (!joined) parts.push(cap(x(right ? 0 : d-1), y(k), 0,1, right ? -1 : 1,0, vertical));
      }
      if (!joined) {
        parts.push(`<rect x="${x(-.5)}" y="${y(-.5)}" width="${d*pitch}" height="${d*pitch}"
          fill="none" stroke="${P.slate}" stroke-width="1.15" stroke-dasharray="4,2.5"/>`);
      }
    }

    if (joined) {
      parts.push(wall(cx));
    } else {
      parts.push(rect(cx-10, y(-.5), 20, d*pitch, "#FFF1C2"));
      for (let r = 0; r < d; r++) parts.push(dot(cx, y(r), 2.35, P.ink));
    }
    for (let c = -d; c <= d; c++) {
      if (c === 0) continue;
      for (let r = 0; r < d; r++) parts.push(dot(cx+c*pitch, y(r), 2.35, P.ink));
    }
  }
  return parts.join("");
}
