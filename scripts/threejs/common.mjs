// Shared Three.js and Playwright rendering for the manuscript figures.

import fs from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const PAPER_ROOT = path.resolve(__dirname, "../..");
const FIG_DIR = path.join(PAPER_ROOT, "figures");
const SCENE = new URL("./scene.html", import.meta.url).href;

export const PALETTE = {
  bloqRedX: "#FF7F7F",
  bloqBlueZ: "#7396FF",
  bloqYellowH: "#FFFF65",
  bloqGreenY: "#63C676",
  bloqPortGray: "#DDDDDD",
  bloqBlack: "#000000",
  blueZ: "#1D4ED8",
  yellowH: "#FFFF65",
  yellowHDark: "#854D0E",
  purpleTwist: "#9333EA",
  ink: "#111827",
  slate: "#374151",
  muted: "#6B7280",
  lineGray: "#D1D5DB",
};

const BROWSER_ARGS = [
  "--use-gl=angle",
  "--use-angle=swiftshader",
  "--enable-webgl",
  "--ignore-gpu-blocklist",
  "--allow-file-access-from-files",
];

export async function launchBrowser() {
  const chromeCandidates = [
    process.env.CHROME_BIN,
    "/usr/sbin/chromium",
    "/usr/bin/chromium",
    "/usr/bin/google-chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  ].filter((p) => p && fs.existsSync(p));
  return chromium.launch({
    executablePath: chromeCandidates[0],
    args: BROWSER_ARGS,
  });
}

export const sub = s => `<tspan dy="2.6" font-size="9.5">${s}</tspan><tspan dy="-2.6">​</tspan>`;
export const math = s => `<tspan font-family="Liberation Serif" font-style="italic">${s}</tspan>`;
export const text = (x,y,s,size=11,anchor="start",color=PALETTE.ink,weight=400) =>
  `<text x="${x}" y="${y}" font-size="${size}" text-anchor="${anchor}" fill="${color}" font-weight="${weight}">${s}</text>`;
export const line = (x,y,u,v,color=PALETTE.lineGray,sw=1) =>
  `<line x1="${x}" y1="${y}" x2="${u}" y2="${v}" stroke="${color}" stroke-width="${sw}"/>`;
export const dot = (x,y,r,fill,stroke="none",sw=1) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
export const rect = (x,y,w,h,fill,stroke="none",sw=1) =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" stroke="${stroke}" stroke-width="${sw}"/>`;
export const image = (x,y,w,h,url) => `<image x="${x}" y="${y}" width="${w}" height="${h}" href="${url}"/>`;
export function svg(height,body) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="672" height="${height}" viewBox="0 0 672 ${height}" style="display:block;font-family:Liberation Sans,sans-serif"><defs><marker id="arrow" viewBox="0 0 6 6" markerWidth="5" markerHeight="5" refX="5" refY="3" orient="auto"><path d="M0 0L6 3L0 6Z" fill="${PALETTE.slate}"/></marker></defs>${body}</svg>`;
}

// Both the concept diagrams and the benchmark insets use the same renderer.
export async function render(browser, width, height, params) {
  const page = await browser.newPage({viewport: {width, height}, deviceScaleFactor: 4});
  try {
    await page.goto(SCENE);
    return await page.evaluate(args => window.renderScene(args),
      {width, height, palette: PALETTE, params});
  } finally {
    await page.close();
  }
}

// Preserve PDF byte offsets while removing variable metadata and Chromium
// tags that xdvipdfmx cannot embed. Snap the 7-inch diagrams to the SVG height.
function normalizePdf(outPdf, widthIn, heightIn) {
  let str = fs.readFileSync(outPdf, "latin1");
  // Remove the browser title and creation and modification dates.
  str = str.replace(/\/(?:Title|CreationDate|ModDate)\s*\([^()]*\)/g, m => " ".repeat(m.length));
  str = str.replace(/\/MarkInfo\s*<<[^<>]*>>/g, (m) => " ".repeat(m.length));
  str = str.replace(/\/StructTreeRoot\s+\d+\s+\d+\s+R/g, (m) => " ".repeat(m.length));
  if (widthIn === 7) {
    const height=Number((heightIn*72).toFixed(3));
    const box=/\/MediaBox \[0 0 504 ([\d.]+)\]/;
    const match=str.match(box);
    if(!match || Math.abs(Number(match[1])-height)>1)
      throw new Error("Unexpected page dimensions in "+outPdf);
    if(Number(match[1])!==height) {
      const exact=`/MediaBox [0 0 504 ${height}]`;
      if(exact.length>match[0].length) throw new Error("MediaBox field is too short");
      str = str.replace(box,exact.padEnd(match[0].length));
    }
  }
  fs.writeFileSync(outPdf, str, "latin1");
}

export async function exportFigurePdf({
  browser, outBaseName, heightIn, widthIn = 7, bodyHtml, extraCss = "",
}) {
  fs.mkdirSync(FIG_DIR, {recursive: true});
  const outPdf = path.join(FIG_DIR, outBaseName + ".pdf");
  const widthPx = Math.round(widthIn * 96);
  const heightPx = Math.round(heightIn * 96);
  const fullHtml = `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<style>
  @page { size: ${widthIn}in ${heightIn}in; margin: 0; }
  * { box-sizing: border-box; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  html, body {
    margin: 0;
    padding: 0;
    width: ${widthPx}px;
    height: ${heightPx}px;
    background: #ffffff;
    color: #111827;
    font-family: "Liberation Sans", "Helvetica Neue", Helvetica, Arial, sans-serif;
    overflow: hidden;
  }
  ${extraCss}
</style>
</head>
<body>
${bodyHtml}
</body>
</html>`;
  const page = await browser.newPage({
    viewport: {width: widthPx, height: heightPx},
    deviceScaleFactor: 3,
  });
  try {
    await page.setContent(fullHtml);
    await page.pdf({
      path: outPdf,
      width: `${widthIn}in`,
      height: `${heightIn}in`,
      printBackground: true,
      margin: { top: "0in", right: "0in", bottom: "0in", left: "0in" },
      pageRanges: "1",
    });
  } finally {
    await page.close();
  }
  normalizePdf(outPdf, widthIn, heightIn);
  console.log("Exported " + outPdf);
}
