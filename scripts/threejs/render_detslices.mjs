// Use the same Chromium PDF backend for the Stim grids and the block diagrams.
import { readFileSync } from "node:fs";
import { exportFigurePdf, launchBrowser } from "./common.mjs";

const browser = await launchBrowser();
try {
  for (const key of ["h_pipe", "h_elbow", "spatial_y"]) {
    const file = new URL(`../../build/circuits/${key}.svg`, import.meta.url);
    const svg = readFileSync(file, "utf8");
    const [, w, h] = svg.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/);
    await exportFigurePdf({
      outBaseName: "fig_detslice_" + key,
      browser,
      widthIn: (Math.ceil(w / 2) + 2) / 96,
      heightIn: (Math.ceil(h / 2) + 2) / 96,
      extraCss: `body > svg { display:block; width:${w / 2}px; height:${h / 2}px }`,
      bodyHtml: svg,
    });
  }
} finally {
  await browser.close();
}
