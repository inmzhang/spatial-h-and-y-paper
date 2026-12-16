import {
  PALETTE as P, launchBrowser, render, exportFigurePdf,
  math, text, dot, rect, image, svg,
} from "./common.mjs";
import { drawPatchRow, mixedCheck } from "./render_fig_mixed_stabilizer.mjs";

function triad(x,y) {
  return [[0,-22,"t",0,-26],[18,9,"x",22,13],[16,-11,"y",20,-13]].map(
    ([dx,dy,label,lx,ly]) => {
      return `<path d="M${x},${y}l${dx},${dy}" stroke="${P.slate}" marker-end="url(#arrow)"/>` +
        text(x+lx,y+ly,math(label),10,"middle");
    }).join("");
}

async function main(){
  const browser=await launchBrowser();
  try {
    const panel=(x,y,letter)=>text(x,y,letter,12,"start",P.ink,700);
    const parts=[panel(8,18,"A"),panel(344,18,"B"),drawPatchRow(),
      '<g transform="translate(0 152)">',panel(8,18,"C")];
    const views=[
      ["timeHPipe",   15, 26, 138, 100, "Temporal "+math("H")],
      ["spaceHPipe", 166, 26, 162, 100, "Spatial "+math("H")],
      ["timeY",      328, 26, 146, 100, "Temporal "+math("Y")+" block"],
      ["spaceY",     475, 26, 152, 100, "Spatial "+math("Y")+" block"],
    ];
    for(const [kind,x,y,w,h,label] of views) {
      parts.push(text(x+w/2, y-8, label, 12.5, "middle", P.ink, 700));
      parts.push(image(x, y, w, h, await render(browser, w, h, kind)));
    }
    parts.push(triad(638, 108),'</g>','<g transform="translate(0 300)">');
    const sample=await render(browser,24,6,"sample");
    parts.push(
      dot(30,0,2.35,P.ink), text(39,4,"Data qubit",10.5),
      rect(114,-5,10,10,P.bloqRedX,P.slate,.7), text(130,4,math("X")+" stabilizer",10.5),
      rect(212,-5,10,10,P.bloqBlueZ,P.slate,.7), text(228,4,math("Z")+" stabilizer",10.5),
      mixedCheck(310,-5,17,10,P.bloqRedX,P.bloqBlueZ,.8), text(333,4,"Mixed-basis stabilizer",10.5),
      rect(459,-5,15,10,P.bloqYellowH,P.yellowHDark,.8), text(480,4,"Hadamard wall",10.5),
      image(570,-3,24,6,sample), text(598,4,"Twist defect",10.5), '</g>'
    );
    await exportFigurePdf({
      outBaseName: "fig1_spacetime_symmetry",
      heightIn: 320/96,
      bodyHtml: svg(320, parts.join("")),
      browser,
    });
  } finally {
    await browser.close();
  }
}
await main();
