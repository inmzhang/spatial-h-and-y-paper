// Browser-side geometry for the paper's orthographic views.
import * as THREE from "./node_modules/three/build/three.module.min.js";

// Model coordinates are (x, t, -y), with t vertical in every orthographic view.
function studio(T, P, width, height, span, target=[0,0,0], eye=[4,3.3,6]) {
  const scene = new T.Scene();
  const aspect = width/height;
  const camera = new T.OrthographicCamera(-span*aspect/2,span*aspect/2,span/2,-span/2,0.01,100);
  camera.position.fromArray(eye).multiplyScalar(3).add(new T.Vector3(...target));
  camera.lookAt(...target);
  scene.add(new T.AmbientLight(0xffffff, 1.55));
  const sun = new T.DirectionalLight(0xffffff, 1.65);
  sun.position.set(-3, 6, 4);
  scene.add(sun);

  function rod(from,to,r,color,material=new T.MeshBasicMaterial({color})) {
    const p=new T.Vector3(...from), v=new T.Vector3(...to).sub(p);
    const mesh=new T.Mesh(new T.CylinderGeometry(r,r,v.length(),24),material);
    mesh.position.copy(p).addScaledVector(v,0.5);
    mesh.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),v.normalize());
    scene.add(mesh);
    return mesh;
  }

  const twistRadius=.038;
  const violet=new T.MeshPhongMaterial({color:P.purpleTwist,shininess:33,specular:0x645475});

  function frame(pos,size,twistAxis) {
    const edges=new T.EdgesGeometry(new T.BoxGeometry(...size));
    // Each X/Z corner carries a twist through the wall. Leave the rims black.
    const vertices=edges.attributes.position;
    const origin=new T.Vector3(...pos);
    const point=i=>new T.Vector3().fromBufferAttribute(vertices,i).add(origin).toArray();
    for(let i=0;i<vertices.count;i+=2) {
      const a=point(i), b=point(i+1);
      if(a[twistAxis]!==b[twistAxis]) twist([a,b],twistRadius,violet);
      else rod(a,b,.3*span/height,P.bloqBlack);
    }
  }

  function boundary(color) {
    return new T.MeshLambertMaterial({
      color,
      polygonOffset:true, polygonOffsetFactor:1, polygonOffsetUnits:1
    });
  }

  function box(pos,size,kind,open) {
    const colors={X:P.bloqRedX,Z:P.bloqBlueZ,H:P.bloqYellowH,Y:P.bloqGreenY,I:P.bloqPortGray};
    const geometry=new T.BoxGeometry(...size);
    const bases=[kind[0],kind[0],kind[2],kind[2],kind[1],kind[1]];
    const materials=bases.map(basis=>boundary(colors[basis]));
    geometry.groups=geometry.groups.filter(g=>!open.includes(g.materialIndex));
    const mesh=new T.Mesh(geometry,materials);
    mesh.position.set(...pos);
    scene.add(mesh);
    return mesh;
  }

  function pipe(axis,source,destination) {
    const section=(lo,hi)=>{
      const pos=[0,0,0], size=[1,1,1];
      pos[axis]=(lo+hi)/2;
      size[axis]=hi-lo;
      return [pos,size];
    };
    // A pipe has four boundary walls and no faces normal to its axis.
    const open=[2*axis,2*axis+1];
    const segments=[[.5,1.39,source],[1.39,1.61,"HHH"],[1.61,2.5,destination]];
    for(const [lo,hi,kind] of segments) {
      const outer=box(...section(lo,hi),kind,open);
      // The same X/Z walls are visible from inside. Shade them progressively
      // towards the middle of the pipe, where less light enters from either rim.
      const inner=outer.clone();
      const vertices=inner.geometry.attributes.position;
      const shade=new T.BufferAttribute(new Float32Array(vertices.count*3),3);
      for(let i=0;i<vertices.count;i++) {
        const u=(lo+hi)/2+vertices.getComponent(i,axis);
        const light=.3+.56*Math.abs(u-1.5);
        shade.setXYZ(i,light,light,light);
      }
      inner.geometry.setAttribute("color",shade);
      inner.material=outer.material.map(m=>Object.assign(m.clone(),{side:T.BackSide,vertexColors:true}));
      scene.add(inner);
    }
    frame(...section(.5,2.5),axis);
  }

  function polygon(points,material) {
    const center=new T.Vector3();
    const vertices=points.map(p=>new T.Vector3(...p));
    for(const v of vertices) center.add(v);
    center.divideScalar(vertices.length);
    const g=new T.BufferGeometry().setFromPoints(vertices.map(v=>v.sub(center)));
    g.setIndex(points.length===3?[0,1,2]:[0,1,2,0,2,3]);
    g.computeVertexNormals();
    material.side=T.DoubleSide;
    const mesh=new T.Mesh(g,material);
    mesh.position.copy(center);
    scene.add(mesh);
    return mesh;
  }

  function face(points,color,opacity) {
    const mesh=polygon(points,new T.MeshBasicMaterial({
      color,opacity,transparent:true,depthWrite:false
    }));
    mesh.renderOrder=1;
    return mesh;
  }

  const purple=new T.MeshLambertMaterial({color:P.purpleTwist,transparent:true});
  function twist(points,r=.041,material=purple,highlight=null) {
    const draw=mesh=>{
      mesh.renderOrder=2;
      if(highlight) {
        const detail=mesh.clone();
        detail.material=highlight;
        detail.renderOrder=3;
        scene.add(detail);
      }
    };
    for(const [i,p] of points.entries()) {
      if(i) draw(rod(points[i-1],p,r,P.purpleTwist,material));
      const joint=new T.Mesh(new T.SphereGeometry(r,24,16),material);
      joint.position.set(...p);
      draw(joint);
      scene.add(joint);
    }
  }

  // A narrow shadow along each rim gives the translucent sheets depth at print size.
  function rimShadow() {
    const n=64, pixels=new Uint8Array(4*n*n);
    for(let j=0;j<n;j++) for(let i=0;i<n;i++) {
      const x=(i+.5)/n, y=(j+.5)/n;
      const distance=Math.min(x,y,1-x,1-y);
      const gray=Math.round(255*(1-.58*Math.exp(-14*distance)));
      pixels.set([gray,gray,gray,255],4*(j*n+i));
    }
    const map=new T.DataTexture(pixels,n,n);
    map.magFilter=T.LinearFilter;
    map.needsUpdate=true;
    return map;
  }

  function yCap(temporal,center,inletLength,opacity=1,radius=twistRadius) {
    function point([u,y,v]) {
      return [center[0]+(temporal?.5-v:u-.5),
              center[1]+(temporal?u-.5:v-.5),center[2]+.5-y];
    }
    // In both views the camera sees the u=1 end and the y=0 and v=1 sides.
    // Draw the far faces first. All sheets respect the depth of the frame and twists.
    const shadow=rimShadow();
    function sheet(corners,color,frontOpacity) {
      const tint=new T.Color(color).offsetHSL(color===P.bloqBlueZ ? .009 : 0,0,-.087);
      const material=new T.MeshPhongMaterial({
        color:tint,specular:0x363646,shininess:18,vertexColors:true,
        transparent:true,opacity:(frontOpacity ?? .12)*opacity,depthWrite:false
      });
      const panel=polygon(corners.map(point),material);
      const shade=corners.flatMap(([u,,v])=>{
        const light=u===0 ? .76 : v===0 ? .78 : 1;
        return [light,light,light];
      });
      panel.geometry.setAttribute("color",new T.Float32BufferAttribute(shade,3));
      if(corners.length===4) {
        material.map=shadow;
        panel.geometry.setAttribute("uv",new T.Float32BufferAttribute([0,0,1,0,1,1,0,1],2));
      }
      panel.renderOrder=frontOpacity ? 1 : 0;
    }
    const inlet=-inletLength;
    for(const [lo,hi,cap] of [[inlet,0,false],[0,1,true]]) {
      sheet([[lo,0,0],[hi,0,0],[hi,1,0],[lo,1,0]],P.bloqRedX);
      sheet([[lo,0,1],[hi,0,1],[hi,1,1],[lo,1,1]],cap?P.bloqBlueZ:P.bloqRedX,.65);
      sheet([[lo,0,0],[hi,0,0],[hi,0,1],[lo,0,1]],P.bloqBlueZ,.56);
      sheet([[lo,1,0],[hi,1,0],[hi,1,1],[lo,1,1]],cap?P.bloqRedX:P.bloqBlueZ);
    }
    if(temporal) {
      sheet([[1,0,0],[1,1,0],[1,1,1]],P.bloqRedX,.65);
      sheet([[1,0,0],[1,0,1],[1,1,1]],P.bloqBlueZ,.65);
    } else {
      sheet([[1,0,0],[1,1,0],[1,1,1],[1,0,1]],P.bloqBlueZ,.73);
    }

    const wall=face([[0,1,0],[0,1,1],[0,0,1]].map(point),P.bloqYellowH,.85*Math.sqrt(opacity));
    wall.renderOrder=2;
    wall.material.vertexColors=true;
    wall.geometry.setAttribute("color",new T.Float32BufferAttribute([.87,.74,.3,1,1,1,1,.93,.5],3));

    const edge=(a,b,rear=false)=>{
      rod(point(a),point(b),(rear ? .22 : .28)*span/height,rear?0x64748b:0x14182a);
    };
    const rim=[[0,0],[1,0],[1,1],[0,1]];
    for(const [i,corner] of rim.entries()) {
      edge([inlet,...corner],[1,...corner]);
      for(const u of [inlet,0,1]) edge([u,...corner],[u,...rim[(i+1)%4]],u<1 && i<2);
    }

    // Restore some purple through the blue glass only where the twist itself
    // won the depth test. The frame still occludes the rear sections.
    const highlight=violet.clone();
    highlight.setValues({depthFunc:T.EqualDepth,depthWrite:false,transparent:true,opacity:.51});
    const path=corners=>twist(corners.map(point),radius,violet,highlight);
    path([[inlet,1,0],[0,1,0],[0,0,1],[inlet,0,1]]);
    path(temporal
      ? [[inlet,0,0],[1,0,0],[1,1,1],[inlet,1,1]]
      : [[inlet,0,0],[1,0,0],[1,1,0],[1,1,1],[inlet,1,1]]
    );
  }

  return {scene,camera,pipe,yCap,twist};
}

function checkFraming(T,model) {
  const {scene,camera}=model;
  scene.updateMatrixWorld();
  camera.updateMatrixWorld();
  const view=new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
  const point=new T.Vector3();
  scene.traverse(mesh=>{
    if(!mesh.isMesh && !mesh.isLineSegments) return;
    const projection=new T.Matrix4().multiplyMatrices(view,mesh.matrixWorld);
    const vertices=mesh.geometry.attributes.position;
    for(let i=0;i<vertices.count;i++) {
      point.fromBufferAttribute(vertices,i).applyMatrix4(projection);
      if(Math.max(Math.abs(point.x),Math.abs(point.y),Math.abs(point.z))>=1)
        throw new Error("Cropped geometry: "+mesh.geometry.type);
    }
  });
  return model;
}

function concept(T,P,w,h,kind) {
  if(kind==="sample") {
    const s=studio(T,P,w,h,1.1,[0,0,0],[0,.4,6]);
    s.twist([[-1.8,0,0],[1.8,0,0]],.39);
    return s;
  }
  if(kind==="timeHPipe" || kind==="spaceHPipe") {
    const temporal=kind==="timeHPipe";
    const target=temporal?[0,1.5,0]:[1.5,0,0];
    const s=studio(T,P,w,h,temporal?2.66:2.1,target,[4,4.2,7]);
    if(temporal) s.pipe(1,"XZX","ZXX");
    else s.pipe(0,"ZXZ","XZX");
    return s;
  }
  const temporal=kind==="timeY";
  const inletLength=2;
  const target=temporal?[0,-inletLength/2,0]:[-inletLength/2,0,0];
  const eye=temporal?[-3.5,6,7]:[6,3.5,7];
  const s=studio(T,P,w,h,temporal?3.48:2.2,target,eye);
  s.yCap(temporal,[0,0,0],inletLength);
  return s;
}

function buildBenchScene(T, P, w, h, params) {
  const { model, span, target, eye, stride } = params;
  const scene = new T.Scene();
  const aspect = w / h;
  const camera = new T.OrthographicCamera(
    (-span * aspect) / 2,
    (span * aspect) / 2,
    span / 2,
    -span / 2,
    0.01,
    300
  );
  const eyeVec = new T.Vector3(...eye).normalize().multiplyScalar(60);
  camera.position.copy(eyeVec).add(new T.Vector3(...target));
  camera.lookAt(...target);

  // Keep the key light on the camera side for views from either end.
  scene.add(new T.AmbientLight(0xffffff, 1.55));
  const sun = new T.DirectionalLight(0xffffff, 1.65);
  sun.position.set(-3 * Math.sign(eye[0]), 6, 4 * Math.sign(eye[2]));
  scene.add(sun);

  const toWorld = ([i, j, k]) => [i * stride, k * stride, -j * stride];

  function frame(pos, size) {
    const edges = new T.EdgesGeometry(new T.BoxGeometry(...size));
    if (params.sheets) {
      // WebGL lines are one pixel, too thin to survive an inset at print scale.
      const attr = edges.getAttribute("position");
      const ink = new T.MeshBasicMaterial({color:"#748196"});
      const radius = span * .0019;
      for (let i=0;i<attr.count;i+=2) {
        const a = new T.Vector3().fromBufferAttribute(attr,i);
        const b = new T.Vector3().fromBufferAttribute(attr,i+1);
        const side = b.clone().sub(a);
        const edge = new T.Mesh(new T.CylinderGeometry(radius,radius,side.length(),8),ink);
        edge.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),side.normalize());
        edge.position.copy(a).lerp(b,.5).add(new T.Vector3(...pos));
        scene.add(edge);
      }
      return;
    }
    const lines = new T.LineSegments(edges, new T.LineBasicMaterial({ color: P.bloqBlack }));
    lines.position.set(...pos);
    scene.add(lines);
  }

  function dashedBoxBounds(xLo, xHi, yLo, yHi, zLo, zHi) {
    const cx = (xLo + xHi) / 2;
    const cy = (yLo + yHi) / 2;
    const cz = (zLo + zHi) / 2;
    const edges = new T.EdgesGeometry(new T.BoxGeometry(xHi - xLo, yHi - yLo, zHi - zLo));
    const mat = new T.LineDashedMaterial({
      color: P.muted,
      dashSize: 0.42,
      gapSize: 0.30,
    });
    const lines = new T.LineSegments(edges, mat);
    lines.computeLineDistances();
    lines.position.set(cx, cy, cz);
    scene.add(lines);
  }

  const colors = {
    X: P.bloqRedX,
    Z: P.bloqBlueZ,
    H: P.bloqYellowH,
    Y: P.bloqGreenY,
    I: P.bloqPortGray,
  };

  function box(pos, size, kind, open = [], outline = true) {
    const geometry = new T.BoxGeometry(...size);
    const bases = [kind[0], kind[0], kind[2], kind[2], kind[1], kind[1]];
    const materials = bases.map(
      (basis) =>
        new T.MeshLambertMaterial({
          color: colors[basis],
          ...(params.sheets ? {
            transparent:true, depthWrite:false,
            opacity: basis === "Y" ? .75 : basis === "H" ? .72 : basis === "I" ? .28 : .13,
          } : {}),
          polygonOffset: true,
          polygonOffsetFactor: 1,
          polygonOffsetUnits: 1,
        })
    );
    geometry.groups = geometry.groups.filter((g) => !open.includes(g.materialIndex));
    const mesh = new T.Mesh(geometry, materials);
    mesh.position.set(...pos);
    scene.add(mesh);
    if (outline) frame(pos, size);
  }

  function pipe(fromCoord, axis, kindM, kindP, hasH) {
    const base = toWorld(fromCoord);
    const axisIdx = axis === "I" ? 0 : axis === "K" ? 1 : 2;
    const dir = axis === "J" ? -1 : 1;
    const open = [2 * axisIdx, 2 * axisIdx + 1];
    const section = (lo, hi) => {
      const pos = [...base];
      const size = [1, 1, 1];
      pos[axisIdx] += dir * ((lo + hi) / 2);
      size[axisIdx] = hi - lo;
      return [pos, size];
    };
    if (!hasH) {
      box(...section(0.5, 2.5), kindM, open, true);
    } else {
      box(...section(0.5, 1.39), kindM, open, false);
      box(...section(1.39, 1.61), "HHH", open, false);
      box(...section(1.61, 2.5), kindP, open, false);
      frame(...section(0.5, 2.5));
    }
  }

  // 1. Subtle dashed active interior bounding box
  const b = model.bbox;
  if (params.showBounds) dashedBoxBounds(
    b.iMin * stride - 0.59,
    b.iMax * stride + 0.59,
    b.kMin * stride - (b.botIsHalfYOnly ? 0.09 : 0.59),
    b.kMax * stride + (b.topIsHalfYOnly ? 0.09 : 0.59),
    -b.jMax * stride - 0.59,
    -b.jMin * stride + 0.59
  );

  // 2. Regular cubes
  for (const c of model.cubes) {
    box(toWorld(c.coord), [1, 1, 1], c.kind, c.open);
  }

  // 3. Connecting pipes
  for (const p of model.pipes) {
    pipe(p.from, p.axis, p.kindM, p.kindP, p.hasH);
  }

  // 4. Temporal Y (half-height green) & Spatial Y (full-size green)
  for (const y of model.yBlocks) {
    const pos = toWorld(y.coord);
    if (y.temporal) {
      const shifted = [pos[0], pos[1] + (y.sign > 0 ? -0.25 : 0.25), pos[2]];
      box(shifted, [1, 0.5, 1], "YYY", y.open);
    } else {
      box(pos, [1, 1, 1], "YYY", y.open);
    }
  }

  // Opaque ports occlude rear outlines and the pipes behind them.
  for (const pb of model.portBlocks) {
    box(toWorld(pb.coord), [1, 1, 1], "III", pb.open);
  }

  for (const {center,size,b} of params.sheets ?? []) {
    const geometry = new T.BoxGeometry(size[0],size[2],size[1]);
    const material = new T.MeshLambertMaterial({color:b === "X" ? "#f4262b" : "#1455ef"});
    const sheet = new T.Mesh(geometry,material);
    sheet.position.set(center[0],center[2],-center[1]);
    scene.add(sheet);
  }

  return { scene, camera };
}

window.renderScene = ({width, height, palette, params}) => {
  const build = typeof params === "string" ? concept : buildBenchScene;
  const {scene, camera} = checkFraming(THREE, build(THREE, palette, width, height, params));
  const renderer = new THREE.WebGLRenderer({antialias: true, preserveDrawingBuffer: true});
  renderer.setPixelRatio(4);
  renderer.setSize(width, height);
  renderer.setClearColor(0xffffff);
  renderer.render(scene, camera);
  return renderer.domElement.toDataURL("image/png");
};
