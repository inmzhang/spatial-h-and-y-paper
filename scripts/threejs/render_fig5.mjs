import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  PALETTE as P, launchBrowser, exportFigurePdf, dot as circle, math, rect, svg, text,
} from "./common.mjs";
import { mixedCheck } from './render_fig_mixed_stabilizer.mjs';

const d = 5, w = 5;
const pitch = 31, redTile = P.bloqRedX, blueTile = P.bloqBlueZ;

// Even-even coordinates are check ancillas. Odd-odd coordinates can change
// from data to links, so classify each interaction in its own round.
function readRounds() {
  const file = new URL('../../build/circuits/open_d5.json', import.meta.url);
  const ticks = JSON.parse(readFileSync(file, 'utf8'));
  function sites(layer) {
    const sites = new Map();
    for (const [op, [u,v]] of layer) {
      if (u%2 && v%2) sites.set([(u-1)/2,(v-1)/2].join(),op);
    }
    return sites;
  }
  return Array.from({length:d}, (_,t) => {
    const checks = new Map();
    for (let layer=1; layer<=5; layer++) {
      for (const [op,a,b] of ticks[7*t+1+layer]) {
        assert(['CX','CZ'].includes(op));
        const [[u,v],[x,y]] = a[0]%2 ? [b,a] : [a,b];
        assert.equal(Math.abs(u-x),1);
        assert.equal(Math.abs(v-y),1);
        const key = [u/2,v/2].join();
        if (!checks.has(key)) checks.set(key, []);
        const visits = checks.get(key);
        assert(!visits.some(g => g.layer === layer));
        const basis = op==='CZ' || a[0]%2 ? 'Z' : 'X';
        visits.push({x:(x-1)/2, y:(y-1)/2, layer, basis});
      }
    }
    const reset = sites(ticks[7*t+1]), measure = sites(ticks[7*t+7]), k = d-t;
    for (let x=d; x<d+w; x++) for (let y=0; y<d; y++) {
      const q=[x,y].join();
      const link = x===d && y>=k;
      const flagged = link && (d+y)%2 !== 0;
      assert.equal(reset.get(q),link ? (flagged?'RX':'R') : t===0 ? 'RX' : undefined);
      assert.equal(measure.get(q),link ? (flagged?'MX':'M') :
        x===d && y===k-1 ? 'MY' : t===d-1 && x>d ? 'M' : undefined);
    }
    return {checks,reset,measure};
  });
}
const rounds = readRounds();

function arrow(points) {
  const [x,y] = points.at(-1), [u,v] = points.at(-2);
  const angle = Math.atan2(y-v,x-u)*180/Math.PI;
  return `<polyline points="${points.join(' ')}" fill="none" stroke="${P.ink}" stroke-width="1" stroke-linejoin="round"/>` +
    `<path d="M1.2 0 L-3.2 -2.25 V2.25 Z" fill="${P.ink}" transform="translate(${x} ${y}) rotate(${angle})"/>`;
}

function digit(x,y,n) {
  return text(x,y+2.7,n,7.25,"middle",P.ink,600);
}

// Use the last two visits to check the hook orientation in each region.
function region(d,t,h,y,basis,visits) {
  const k=d-t;
  let sweeps='VH'; // X down columns, Z across rows (the ordinary junction).
  if (h>=2) {
    if (y>=k) sweeps='HV';
    else if (h+y>d) sweeps='VV';
  } else if (h>=0 && t>0 && y<k-1) {
    sweeps='HH';
  }
  const row=visits[2].y===visits[3].y;
  assert.equal(sweeps[basis==='X'?0:1],row?'H':'V');
  return sweeps;
}

// The moving boundary runs along a row of data sites. Put the fixed
// diagonal half a check spacing between h+y=d and h+y=d+1. The wider
// gap in each repeat keeps the pale dashes away from the corner numbers.
function straightCuts(regions,sx,sy,d,t) {
  const x0=d+1,x1=2*d-1,top=d-t-1,sum=2*d-.5;
  let marks='', diagonal=false;
  for (const [key,region] of regions) {
    const [x,y]=key.split(',').map(Number);
    if (x<d+2) continue;
    assert.equal(region,y>top?'HV':x+y<=2*d?'VH':'VV');
    if (region==='VV') diagonal=true;
  }
  if (t && top>0) {
    const p='M'+sx(x0)+' '+sy(top)+'H'+sx(x1);
    marks+='<path d="'+p+'" stroke="white" stroke-width="2.6"/>'+
      '<path d="'+p+'" stroke="#007753" stroke-width="1.55" stroke-dasharray="4.75 3" stroke-dashoffset="2.375"/>';
  }
  if (diagonal) {
    const start=Math.max(x0,sum-top);
    const p='M'+sx(start)+' '+sy(sum-start)+'L'+sx(x1)+' '+sy(.5);
    const step=pitch/Math.SQRT2;
    const pattern='4.3 1.8 4.3 1.8 4.3 '+(step-16.5);
    marks+='<g stroke-dasharray="'+pattern+'" stroke-dashoffset="8.25">'+
      '<path d="'+p+'" stroke="#805307" stroke-width="2.12" opacity=".64"/>'+
      '<path d="'+p+'" stroke="'+P.bloqYellowH+'" stroke-width="1.57"/></g>';
  }
  return marks;
}

// Stim-style gates on the data sites. Spell out Z even when Stim uses M.
function gate(x,y,op) {
  const basis=op[1] ?? 'Z';
  return rect(x-5,y-4.8,10,9.6,'black','white',.48)+
    `<text x="${x}" y="${y+2.5}" text-anchor="middle" fill="white" font-family="Liberation Mono,monospace" font-weight="bold" font-size="8.2">${op[0]}<tspan dy="1.1" font-size="6.1">${basis}</tspan></text>`;
}

const OBS_FILL = {X:'#EE2E2E', Y:'#2AC852', Z:'#2068EB'};

// Incoming Pauli support of Y_L -> X_L at the start of round t.
function observableSupport(t) {
  const obs = new Map();
  if (t === 0) {
    for (let x = 0; x < d - 1; x++) obs.set([x, 0].join(), 'X');
    obs.set([d - 1, 0].join(), 'Y');
    for (let y = 1; y < d; y++) obs.set([d - 1, y].join(), 'Z');
  } else {
    for (let x = 0; x < d; x++) obs.set([x, 0].join(), 'X');
    for (let y = 0; y <= d - 1 - t; y++) obs.set([d, y].join(), 'Y');
  }
  return obs;
}

function pauliCircle(cx, cy, basis) {
  return circle(cx, cy, 5.4, 'white') +
    `<circle cx="${cx}" cy="${cy}" r="4.4" fill="${OBS_FILL[basis]}" stroke="${P.ink}" stroke-width="0.7"/>` +
    circle(cx, cy, 1.35, P.ink);
}

function retiringRing(cx, cy, basis) {
  return `<circle cx="${cx}" cy="${cy}" r="7.0" fill="none" stroke="white" stroke-width="2.7"/>` +
    `<circle cx="${cx}" cy="${cy}" r="7.0" fill="none" stroke="${OBS_FILL[basis]}" stroke-width="1.7"/>`;
}

function lattice(t, originX, originY) {
  const k=d-t, sx=x=>originX+x*pitch, sy=y=>originY-y*pitch;
  const {checks,reset,measure}=rounds[t];
  const obs=observableSupport(t);
  const regions=new Map();
  let tiles='', orders='', sites='';
  let links=0, mz=0, my=0, rx=0;
  const isLink=(x,y)=>x===d && y>=k;
  const hasRing=({x,y})=>!isLink(x,y) && obs.has([x,y].join()) && measure.has([x,y].join());
  const labelled=({x,y})=>!isLink(x,y) && (reset.has([x,y].join()) || measure.has([x,y].join()) || obs.has([x,y].join()));
  for (const [key,visits] of checks) {
    const [h,y]=key.split(',').map(Number);
    const cx=sx(h-.5), cy=sy(y-.5);
    const basis=(h+y)%2 === 0 ? 'X' : 'Z';
    const fill=basis==='X' ? redTile : blueTile;
    const mixed=(h===d || h===d+1) && y>=k && y<d;
    assert(visits.every(g=>(mixed && g.x===d) || g.basis===basis));
    if (mixed) {
      const dir=h===d ? -1 : 1;
      const data=visits.filter(g=>g.x!==d);
      const link=visits.filter(g=>g.x===d);
      const flagged=measure.get([d,y].join())==='MX';
      assert.equal(data.length,2);
      assert(link.every(g=>g.y===y));
      assert.equal(link.length,flagged?2:1);
      if (dir===-1) {
        const left=flagged ? blueTile : redTile;
        const right=flagged ? redTile : blueTile;
        tiles+=mixedCheck(sx(d-1),sy(y),2*pitch,pitch,left,right,1);
      }
      for (const g of data) orders+=digit(cx+dir*(labelled(g) ? 8.1 : 10.2),cy+(sy(g.y)-cy)*.61,g.layer);
    } else if (visits.length===2) {
      const [[a,b],[u,v]]=visits.map(g=>[sx(g.x),sy(g.y)]);
      const mx=(a+u)/2, my=(b+v)/2;
      tiles+=`<path d="M${a},${b} Q${2*cx-mx},${2*cy-my} ${u},${v} Z" fill="${fill}" stroke="white" stroke-width=".7"/>`;
      const at=(g,f)=>[mx+(sx(g.x)-mx)*f+(cx-mx)*.36,my+(sy(g.y)-my)*f+(cy-my)*.36];
      orders+=arrow(visits.map(g=>at(g,.26)));
      for (const g of visits) orders+=digit(...at(g,hasRing(g) ? .41 : labelled(g) ? .5 : .59),g.layer);
    } else {
      assert.equal(visits.length,4);
      const [first,second,third] = visits;
      assert.equal(first.y,y);
      assert(second.x!==third.x && second.y!==third.y);
      regions.set(key,region(d,t,h-d,y,basis,visits));
      tiles+=rect(cx-pitch/2,cy-pitch/2,pitch,pitch,fill,"white",.7);
      const at=(g,f)=>[cx+(sx(g.x)-cx)*f,cy+(sy(g.y)-cy)*f];
      orders+=arrow(visits.map(g=>at(g,.298)));
      for (const g of visits) orders+=digit(...at(g,hasRing(g) ? .48 : labelled(g) ? .525 : .63),g.layer);
    }
  }
  for (let x=0; x<d+w; x++) for (let y=0; y<d; y++) {
    if (isLink(x,y)) {
      links++;
      continue;
    }
    const cx=sx(x), cy=sy(y), q=[x,y].join();
    const prep=reset.get(q), read=measure.get(q), pauli=obs.get(q);
    if (pauli && (prep || read)) {
      assert.equal(pauli, 'Y');
      assert.equal(read, 'MY');
      assert.equal(prep, undefined);
      sites+=retiringRing(cx, cy, pauli);
    }
    if (prep) {
      assert.equal(prep,'RX');
      // The first site is reset and measured in the opening round.
      sites+=gate(cx,cy-(read?10:0),prep);
      rx++;
    }
    if (read) {
      assert(['MY','M'].includes(read));
      sites+=gate(cx,cy,read);
      if (read==='MY') my++; else mz++;
    }
    if (!prep && !read) {
      sites+=pauli ? pauliCircle(cx,cy,pauli) : circle(cx,cy,1.85,P.ink);
    }
  }
  assert.equal(links,t);
  assert.equal(rx,t===0?d*w:0);
  assert.equal(my,1);
  assert.equal(mz,t===d-1?d*(w-1):0);
  const cuts=straightCuts(regions,sx,sy,d,t);
  return tiles+cuts+orders+sites;
}

async function main(browser) {
  const parts=[];
  for (let t=0; t<d; t++) {
    const center=t===d-1 ? 336 : 168+336*(t%2), top=180*Math.floor(t/2);
    parts.push(text(center,top+12,math('t')+' = '+t,12,'middle'),
      lattice(t,center-(d+w-1)*pitch/2,top+157));
  }
  const height=534;
  return exportFigurePdf({
    outBaseName:'fig5_spatial_y_evolution',heightIn:height/96,
    browser,bodyHtml:svg(height,parts.join('')),
  });
}
const browser=await launchBrowser();
try {
  await main(browser);
} finally {
  await browser.close();
}
