// Logical Pauli sheets in the x, y, t coordinates of a BLOG graph.
// Enumerate the half-edge supports of these small Clifford experiments.
import assert from "node:assert/strict";

const flip = p => ({I:"I", X:"Z", Z:"X", Y:"Y"})[p];
const has = (p,b) => p === b || p === "Y";
const axis = pipe => "IJK".indexOf(pipe.axis);
const normal = kind => [...kind].findIndex(b => kind.indexOf(b) === kind.lastIndexOf(b));
const move = (pos, j, step) => pos.map((v,i) => i === j ? v + step : v);
const origin = (pos, stride) => pos.map(v => v * stride);

// The two port letters are left/right or east/north. The elbow's label
// denotes the Pauli at the shared hub, before crossing either wall.
export function experiments(key) {
  if (key === "pipe_h") return {X:"XZ", Z:"ZX"};
  if (key === "xxz_h") return {X:"ZZ", Z:"XX"};
  if (key === "pipe_reg4" || key === "xxz_reg5") return {X:"XX", Z:"ZZ"};
  if (["ymem_spat", "xmem_spat", "zmem_spat"].includes(key)) {
    return {[key[0].toUpperCase()]:""};
  }
  if (["closed_s_spat", "closed_s_temp"].includes(key)) return {XY:""};
  if (["closed_sz_spat", "closed_sz_temp"].includes(key)) return {ZZ:""};
  return {};
}

function allowed(node, legs) {
  if (node.kind === "Port") return true;
  if (node.kind === "Y") return ["I", "Y"].includes(legs[0]);
  const cross = node.kind[normal(node.kind)];
  const broadcast = flip(cross);
  return legs.every(p => has(p,broadcast) === has(legs[0],broadcast)) &&
    legs.filter(p => has(p,cross)).length % 2 === 0;
}

export function surface(model, label, portWord, stride=3) {
  const nodes = [...model.cubes, ...model.yBlocks, ...model.portBlocks];
  const at = pos => nodes.find(n => n.coord.join() === pos.join());
  const links = model.pipes.map(p => ({
    a:at(p.from), b:at(move(p.from,axis(p),1)), i:axis(p), h:p.hasH,
  }));
  assert.equal(portWord.length,model.portBlocks.length);
  const solutions = [];
  for (let bits=1;bits<4**links.length;bits++) {
    const incident = new Map(nodes.map(n=>[n,[]]));
    for (const [j,e] of links.entries()) {
      const pauli = "IXZY"[(bits >> (2*j)) & 3];
      incident.get(e.a).push(pauli);
      incident.get(e.b).push(e.h ? flip(pauli) : pauli);
    }
    if (!nodes.every(n=>allowed(n,incident.get(n)))) continue;
    if (model.portBlocks.some((n,i)=>incident.get(n)[0]!==portWord[i])) continue;
    const hub = model.cubes.find(n=>n.kind==="XXZ");
    if (hub) assert(incident.get(hub).every(p=>p===label));
    if (!portWord && label.length===1) {
      assert([...incident.values()].flat().every(p=>p===label));
    } else if (!portWord) {
      // Check the main temporal wire and the auxiliary Y leg separately.
      for (const [j,e] of links.entries()) {
        const expected = e.i===2 && e.a.coord[0]===0
          ? label[e.a.coord[2]+1] : (label==="XY" ? "Y" : "I");
        assert.equal("IXZY"[(bits >> (2*j)) & 3],expected);
      }
    }
    solutions.push(bits);
  }
  assert.equal(solutions.length,1);
  const sheets = [];
  const covered = new Set();
  function sheet(center,perp,b,along=-1,length=1) {
    const size = [0,1,2].map(j=>j===perp ? 0.026 : j===along ? length : 1);
    sheets.push({center,size,b});
  }
  for (const [j,e] of links.entries()) {
    const pauli = "IXZY"[(solutions[0] >> (2*j)) & 3];
    for (const b of "XZ") {
      if (!has(pauli,b)) continue;
      // The support extends to the boundaries of its own Pauli type.
      const kind = e.a.kind.length===3 ? e.a.kind : e.b.kind;
      const perp = [...kind].findIndex((v,k)=>k!==e.i && v===flip(b));
      assert(perp>=0);
      for (const [n,dir] of [[e.a,1],[e.b,-1]]) {
        const local = dir<0 && e.h ? flip(b) : b;
        const center = origin(n.coord,stride);
        const half = (stride-1)/2;
        sheet(move(center,e.i,dir*(.5+half/2)),perp,local,e.i,half);
        if (n.kind==="Y") continue;
        if (n.kind!=="Port") {
          assert.equal(n.kind[perp],flip(local));
          const k = normal(n.kind);
          if (n.kind[k]!==local) {
            const id = n.coord.join()+local;
            if (!covered.has(id)) sheet(center,k,local);
            covered.add(id);
            continue;
          }
        }
        sheet(move(center,e.i,.25*dir),perp,local,e.i,.5);
      }
    }
  }
  return sheets;
}
