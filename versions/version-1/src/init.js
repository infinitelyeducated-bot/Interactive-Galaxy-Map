/* ===================================================================== */

function init(){
const D2R = Math.PI/180, TAU = Math.PI*2, R_SKY = 1000, R_STAR = 900, R_LINE = 895, R_DSO = 880, R_BODY = 870;
const coarse = matchMedia('(pointer:coarse)').matches;
const AU_KM = 149597870.7, DAY = 86400000, J2000 = Date.UTC(2000,0,1,12,0,0), OBL = 23.43928*D2R, C_AU_S = 299792.458/AU_KM;
const V3 = THREE.Vector3;

/* Equatorial (RA hours, Dec degrees) to sky-sphere space.
   Celestial north = +Y. RA 0h = +X, RA 6h = -Z, so east appears to the left
   when you look out from the center with north up, as on the real sky. */
function radec(raH, dec, r){
  const a = raH*15*D2R, d = dec*D2R;
  return new V3(r*Math.cos(d)*Math.cos(a), r*Math.sin(d), -r*Math.cos(d)*Math.sin(a));
}
/* Standard J2000 equatorial -> galactic rotation matrix (rows: toward galactic center, l=90°, north galactic pole). */
const EQ2GAL = [[-0.0548755604,-0.8734370902,-0.4838350155],[0.4941094279,-0.4448296300,0.7469822445],[-0.8676661490,-0.1980763734,0.4559837762]];

/* ---------- Renderer, two scenes, two cameras ----------
   scene/camera: the celestial sphere seen from Earth (sky view, and the backdrop of the solar system view).
   solar/fcam:   the solar system in AU, ecliptic plane horizontal, for free flight. */
const cv = $('#c');
const renderer = new THREE.WebGLRenderer({canvas:cv, antialias:true, powerPreference:'high-performance', logarithmicDepthBuffer:true});
const PR = Math.min(window.devicePixelRatio||1, coarse?1.5:2);   // keeps the sky shader fast on phones
renderer.setPixelRatio(PR); renderer.autoClear = false;
const scene = new THREE.Scene(), solar = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, 1, 1, 3000); camera.rotation.order = 'YXZ';
const fcam = new THREE.PerspectiveCamera(60, 1, 1e-7, 1e6); fcam.rotation.order = 'YXZ';
let W = 1, H = 1;
function resize(){ W = innerWidth; H = innerHeight; renderer.setSize(W, H, false); for(const c of [camera,fcam]){ c.aspect = W/H; c.updateProjectionMatrix(); } }
addEventListener('resize', resize); resize();

/* ---------- Sky sphere: procedural Milky Way in true galactic orientation ----------
   The artifact host blocks remote images, so the panorama is generated on the GPU.
   Each pixel's direction is rotated into galactic coordinates; brightness follows
   galactic latitude and longitude, with fractal noise for star clouds and dust. */
const skyMat = new THREE.ShaderMaterial({
  uniforms:{ uMW:{value:1}, uG:{value:new THREE.Matrix3().set(...EQ2GAL.flat())} },
  vertexShader:`varying vec3 vDir; void main(){ vDir=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
  fragmentShader:`
    varying vec3 vDir; uniform float uMW; uniform mat3 uG;
    float hash(vec3 p){ p=fract(p*0.3183099+vec3(0.1,0.2,0.3)); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
    float vnoise(vec3 x){ vec3 i=floor(x), f=fract(x); f=f*f*(3.0-2.0*f);
      return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x),mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
                 mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x),mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y),f.z); }
    float fbm(vec3 p){ float v=0.0,a=0.5; for(int i=0;i<5;i++){ v+=a*vnoise(p); p=p*2.03+vec3(1.7,9.2,3.1); a*=0.5; } return v; }
    void main(){
      vec3 d=normalize(vDir);
      vec3 eq=vec3(d.x,-d.z,d.y);            // back to standard equatorial axes
      vec3 g=uG*eq;                           // galactic unit vector
      float b=asin(clamp(g.z,-1.0,1.0));      // galactic latitude
      float l=atan(g.y,g.x);                  // galactic longitude, 0 at the center
      float width=0.085+0.07*exp(-l*l/0.9);
      float band=exp(-(b*b)/(width*width))*(0.35+0.65*exp(-l*l/2.2));
      float halo=exp(-(b*b)/0.09)*0.18*(0.5+0.5*exp(-l*l/3.0));
      float bulge=exp(-(l*l)/0.10-(b*b)/0.030);
      float n=fbm(g*5.0), n2=fbm(g*16.0+3.0);
      float clouds=band*(0.35+1.25*n*n2*1.8);
      float dust=smoothstep(0.42,0.72,fbm(g*8.0+11.0))*exp(-((b-0.012)*(b-0.012))/0.0025);
      float rift=(1.0-smoothstep(0.0,1.1,abs(l-0.75)))*exp(-((b-0.01)*(b-0.01))/0.0036)*smoothstep(0.35,0.6,fbm(g*6.0+4.0));
      float lum=(clouds+bulge*0.85+halo)*(1.0-0.75*dust)*(1.0-0.8*rift);
      vec3 warm=vec3(1.0,0.80,0.58), cool=vec3(0.62,0.70,0.95);
      vec3 col=mix(cool,warm,clamp(bulge*1.6+exp(-l*l/1.2)*0.45,0.0,1.0));
      vec3 sky=vec3(0.006,0.008,0.018)+col*lum*0.30*uMW;
      sky+=vec3(0.020,0.008,0.030)*smoothstep(0.55,0.8,fbm(g*3.0+7.0))*0.6*uMW;   // faint nebulosity
      sky+=(hash(d*1000.0)-0.5)/255.0;          // dither against banding
      gl_FragColor=vec4(sky,1.0);
    }`,
  side:THREE.BackSide, depthWrite:false, depthTest:false
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(R_SKY, 64, 32), skyMat);
sky.renderOrder = 0; scene.add(sky);

/* ---------- Star shader shared by catalog stars, background stars and sky-view planets ---------- */
const starMat = new THREE.ShaderMaterial({
  uniforms:{ uScale:{value:1}, uPR:{value:PR}, uGlow:{value:1} },
  vertexShader:`attribute float size; attribute float spike; attribute vec3 acol;
    uniform float uScale; uniform float uPR; uniform float uGlow; varying vec3 vC; varying float vS; varying float vK;
    void main(){ vC=acol; vS=spike; float px=size*uScale; vK=1.0+0.8*uGlow*smoothstep(7.0,17.0,px);
      gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_PointSize=px*uPR*vK; }`,
  fragmentShader:`varying vec3 vC; varying float vS; varying float vK;
    void main(){ vec2 c0=gl_PointCoord*2.0-1.0; float r0=dot(c0,c0); if(r0>1.0) discard;
      vec2 c=c0*vK; float r2=dot(c,c);
      float core=exp(-r2*22.0), halo=exp(-r2*5.0)*0.32;
      float sp=vS*(exp(-abs(c.x)*40.0)+exp(-abs(c.y)*40.0))*max(0.0,1.0-sqrt(r2))*0.6;
      float bloom=(vK-1.0)*exp(-r0*3.2)*(1.0-r0)*0.42;   // soft glow around the brightest stars and planets
      float a=core+halo+sp+bloom; gl_FragColor=vec4(mix(vC,vec3(1.0),core*0.55),a); }`,
  transparent:true, depthWrite:false, depthTest:false, blending:THREE.AdditiveBlending
});
const SPC = {O:[150,175,255],B:[165,190,255],A:[205,218,255],F:[250,246,240],G:[255,236,205],K:[255,196,140],M:[255,160,95]};
const spRGB = sp => (SPC[sp[0]]||SPC.G).map(v=>v/255);
const starPx = mag => Math.max(1.6, Math.min(18, 2.2 + (6.8-mag)*1.55));
function pointCloud(list, dynamic){
  const n=list.length, pos=new Float32Array(n*3), col=new Float32Array(n*3), size=new Float32Array(n), spike=new Float32Array(n);
  list.forEach((s,i)=>{ pos.set([s.v.x,s.v.y,s.v.z],i*3); col.set(s.rgb,i*3); size[i]=s.px; spike[i]=s.spike||0; });
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.BufferAttribute(pos,3)); g.setAttribute('acol',new THREE.BufferAttribute(col,3));
  g.setAttribute('size',new THREE.BufferAttribute(size,1)); g.setAttribute('spike',new THREE.BufferAttribute(spike,1));
  if(dynamic){ g.attributes.position.setUsage(THREE.DynamicDrawUsage); g.attributes.size.setUsage(THREE.DynamicDrawUsage); }
  const p=new THREE.Points(g,starMat); p.frustumCulled=false; return p;
}

/* Seeded random numbers so the procedural art is the same on every visit. */
function rng(seed){ return ()=>{ seed=seed+0x6D2B79F5|0; let t=Math.imul(seed^seed>>>15,1|seed); t=t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; }; }
const gauss = R => Math.sqrt(-2*Math.log(R()+1e-9))*Math.cos(2*Math.PI*R());

/* ---------- Faint background stars, concentrated toward the galactic plane ---------- */
{
  const R=rng(7), list=[], N=coarse?6000:10000, cls='BAAFFGGKKKMM';
  for(let i=0;i<N;i++){
    const l=(R()<0.12? gauss(R)*0.5 : R()*2*Math.PI);
    const b=R()<0.6? gauss(R)*0.17 : Math.asin(2*R()-1);
    const g=[Math.cos(b)*Math.cos(l),Math.cos(b)*Math.sin(l),Math.sin(b)];
    const e=[0,1,2].map(k=>EQ2GAL[0][k]*g[0]+EQ2GAL[1][k]*g[1]+EQ2GAL[2][k]*g[2]);   // galactic -> equatorial (transpose)
    const mag=7.6-3.1*Math.pow(R(),2.2), k=Math.min(1,0.3+Math.pow(10,-0.4*(mag-4.6))*0.7);
    list.push({v:new V3(e[0]*R_STAR,e[2]*R_STAR,-e[1]*R_STAR), rgb:spRGB(cls[(R()*cls.length)|0]).map(c=>c*k*0.8), px:Math.max(1.2,1.1+(7.6-mag)*1.15)});
  }
  const bg=pointCloud(list); bg.renderOrder=1; scene.add(bg);
}

/* ---------- Catalog stars ---------- */
const CLASSW = {O:'hot blue',B:'blue-white',A:'white',F:'yellow-white',G:'yellow',K:'orange',M:'red'};
function starDesc(s){
  if(STAR_INFO[s.id]) return STAR_INFO[s.id];
  const m=s.sp.match(/\d(?:\.\d)?(Iab|Ia|Ib|III|II|IV|V|I)/);
  const lum=m?({Iab:'supergiant',Ia:'supergiant',Ib:'supergiant',I:'supergiant',II:'bright giant',III:'giant',IV:'subgiant',V:'main-sequence star'})[m[1]]:'star';
  const w=CLASSW[s.sp[0]]||''; const phrase=(w+' '+lum).trim();
  return (/^[aeiou]/i.test(phrase)?'An ':'A ')+phrase+' in '+(CON_NAMES[s.con]||s.con)+'.';
}
const stars = STARS.map(a=>{
  const s={kind:'star',id:a[0],name:a[1],des:a[2],con:a[3],ra:a[4],dec:a[5],mag:a[6],sp:a[7],dist:a[8]};
  s.u=radec(s.ra,s.dec,1); s.v=s.u.clone().multiplyScalar(R_STAR); s.rgb=spRGB(s.sp); s.px=starPx(s.mag);
  s.spike=s.mag<0.7?Math.min(1,(0.7-s.mag)/1.6+0.35):0; return s; });
const starById = Object.fromEntries(stars.map(s=>[s.id,s]));
const starPts = pointCloud(stars); starPts.renderOrder=4; scene.add(starPts);

/* ---------- Constellation figures ---------- */
const lineBase = new THREE.Color(0.42,0.60,0.95), lineHl = new THREE.Color(0.75,0.90,1.0);
const cons = Object.entries(FIGURES).map(([key,f])=>{
  const pos=[], segs=[], ids=new Set();
  for(const [a,b] of f.l){
    const A=starById[a], B=starById[b]; if(!A||!B){ console.warn('Missing star',a,b); continue; }
    ids.add(a); ids.add(b);
    const ang=A.u.angleTo(B.u), gap=Math.min(0.3,0.0065/ang);   // leave a small gap around each star
    const p=new V3().copy(A.u).lerp(B.u,gap).normalize().multiplyScalar(R_LINE);
    const q=new V3().copy(A.u).lerp(B.u,1-gap).normalize().multiplyScalar(R_LINE);
    pos.push(p.x,p.y,p.z,q.x,q.y,q.z); segs.push([p,q]);
  }
  const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  const mat=new THREE.LineBasicMaterial({color:lineBase.clone(),transparent:true,opacity:0,depthTest:false,depthWrite:false,blending:THREE.AdditiveBlending});
  const obj=new THREE.LineSegments(g,mat); obj.renderOrder=3; obj.frustumCulled=false; scene.add(obj);
  const members=[...ids].map(i=>starById[i]);
  const c=members.reduce((acc,s)=>acc.add(s.u),new V3()).normalize();
  const extent=Math.max(...members.map(s=>c.angleTo(s.u)))/D2R;
  const brightest=members.reduce((a,b)=>a.mag<b.mag?a:b);
  const dists=members.map(s=>s.dist);
  return {kind:'con',key,name:CON_NAMES[key],m:f.m,d:f.d,obj,mat,segs,members,u:c,v:c.clone().multiplyScalar(R_LINE),extent,brightest,dmin:Math.min(...dists),dmax:Math.max(...dists),op:0};
});
const conByKey = Object.fromEntries(cons.map(c=>[c.key,c]));

/* ---------- Canvas painting helpers ---------- */
function painter(N,M,seed){
  const c=document.createElement('canvas'); c.width=N; c.height=M||N;
  const g=c.getContext('2d'), R=rng(seed);
  const blob=(x,y,r,col,a)=>{ const gr=g.createRadialGradient(x,y,0,x,y,r); gr.addColorStop(0,`rgba(${col},${a})`); gr.addColorStop(1,`rgba(${col},0)`); g.fillStyle=gr; g.beginPath(); g.arc(x,y,r,0,7); g.fill(); };
  return {c,g,R,blob};
}

/* ---------- Deep-sky object art, painted on canvases ---------- */
function dsoTexture(style, seed, aspect){
  const N=256, h=N/2, {c,g,R,blob}=painter(N,N,seed);
  g.globalCompositeOperation='lighter';
  const dot=(x,y,r,col,a)=>{ blob(x,y,r*3.2,col,a*0.3); blob(x,y,r,col,a); };
  const cloud=(cols,n,spread,rMin,rMax,aMin,aMax,cx=h,cy=h)=>{ for(let i=0;i<n;i++){ const t=R()*6.283, rr=spread*Math.sqrt(R()); blob(cx+Math.cos(t)*rr,cy+Math.sin(t)*rr*(0.7+R()*0.3),rMin+R()*(rMax-rMin),cols[(R()*cols.length)|0],aMin+R()*(aMax-aMin)); } };
  switch(style){
    case 'nebula':  cloud(['255,85,120','255,120,140','255,170,120','120,180,255'],90,h*0.62,12,46,0.05,0.14); blob(h,h,h*0.32,'255,225,210',0.45); break;
    case 'nebula2': cloud(['255,80,110','255,110,150','220,90,160'],110,h*0.66,10,44,0.05,0.13); blob(h,h,h*0.22,'255,200,200',0.35); break;
    case 'nebula3': cloud(['255,150,90','255,190,120','120,160,255','90,130,230'],100,h*0.62,10,40,0.05,0.13);
                    g.globalCompositeOperation='source-over'; g.fillStyle='rgba(20,10,8,.55)'; g.beginPath(); g.moveTo(0,N); for(let x=0;x<=N;x+=8) g.lineTo(x,h+18+Math.sin(x*0.07)*14+R()*10); g.lineTo(N,N); g.fill(); break;
    case 'trifid':  blob(h,h+10,h*0.55,'255,80,120',0.55); blob(h,h-h*0.45,h*0.4,'110,160,255',0.4); cloud(['255,100,130'],30,h*0.4,10,30,0.05,0.1);
                    g.globalCompositeOperation='destination-out'; g.strokeStyle='rgba(0,0,0,.8)'; g.lineWidth=7; for(const a of [0.4,2.4,4.3]){ g.beginPath(); g.moveTo(h,h+10); g.lineTo(h+Math.cos(a)*h*0.6,h+10+Math.sin(a)*h*0.6); g.stroke(); } break;
    case 'galaxy': {
      g.save(); g.translate(h,h); g.scale(aspect,1);
      blob(0,0,h*0.9,'190,190,230',0.28);
      for(let arm=0;arm<2;arm++) for(let i=0;i<140;i++){ const t=i/140, th=t*Math.PI*2.6+arm*Math.PI, r=10+t*h*0.82;
        blob(Math.cos(th)*r+gauss(R)*5,Math.sin(th)*r+gauss(R)*5,4+R()*9,R()<0.15?'255,150,190':'170,195,255',0.08+0.12*(1-t)); }
      blob(0,0,h*0.28,'255,232,195',0.95); blob(0,0,h*0.08,'255,250,240',1); g.restore(); break; }
    case 'edgeon':
      g.save(); g.translate(h,h); g.rotate(Math.PI/2); g.scale(1,aspect*0.55);
      blob(0,0,h*0.92,'210,200,230',0.45); blob(0,0,h*0.45,'255,235,205',0.85);
      g.globalCompositeOperation='destination-out'; g.fillStyle='rgba(0,0,0,.75)'; g.fillRect(-h*0.9,6,h*1.8,14); g.restore(); break;
    case 'cluster': blob(h,h,h*0.7,'110,150,255',0.22); cloud(['130,170,255'],20,h*0.55,14,34,0.04,0.09);
      for(const [x,y,r] of [[0,0,3.4],[-30,-14,2.8],[22,-30,2.6],[-44,10,2.4],[34,16,2.6],[-8,34,2.2],[12,-6,2],[-20,40,1.8],[48,-8,1.6]]) dot(h+x,h+y,r,'220,232,255',0.95);
      for(let i=0;i<30;i++) dot(h+gauss(R)*38,h+gauss(R)*38,0.8+R(),'200,215,255',0.6); break;
    case 'sparse': for(let i=0;i<40;i++) dot(h+gauss(R)*48,h+gauss(R)*40,0.8+R()*1.4,R()<0.6?'255,215,170':'235,240,255',0.7); break;
    case 'globular': blob(h,h,h*0.6,'255,225,180',0.35);
      for(let i=0;i<1100;i++){ const r=Math.abs(gauss(R))*h*0.24, t=R()*6.283; dot(h+Math.cos(t)*r,h+Math.sin(t)*r,0.7+R()*0.7,R()<0.3?'255,205,160':'245,240,230',0.4); }
      blob(h,h,h*0.18,'255,245,225',0.8); break;
    case 'ring': { g.save(); g.translate(h,h); g.scale(1,aspect);
      const gr=g.createRadialGradient(0,0,0,0,0,h*0.8);
      gr.addColorStop(0,'rgba(70,170,220,.18)'); gr.addColorStop(0.42,'rgba(90,220,215,.55)'); gr.addColorStop(0.6,'rgba(255,170,110,.75)');
      gr.addColorStop(0.75,'rgba(255,90,90,.3)'); gr.addColorStop(1,'rgba(255,60,60,0)');
      g.fillStyle=gr; g.beginPath(); g.arc(0,0,h*0.8,0,7); g.fill(); g.restore(); dot(h,h,1.6,'255,255,255',1); break; }
    case 'snr': blob(h,h,h*0.5,'140,170,255',0.5);
      g.lineCap='round'; for(let i=0;i<70;i++){ let x=h+gauss(R)*30,y=h+gauss(R)*22; g.strokeStyle=`rgba(255,${120+((R()*70)|0)},80,0.35)`; g.lineWidth=1+R()*1.5; g.beginPath(); g.moveTo(x,y); for(let k=0;k<6;k++){ x+=gauss(R)*9; y+=gauss(R)*9; g.lineTo(x,y);} g.stroke(); }
      dot(h,h,1.4,'230,240,255',1); break;
    case 'dark': cloud(['255,70,100','255,100,120'],70,h*0.65,14,44,0.06,0.15);
      g.globalCompositeOperation='destination-out'; g.fillStyle='rgba(0,0,0,.9)';
      g.beginPath(); g.ellipse(h+8,h-14,22,32,-0.5,0,7); g.fill(); g.beginPath(); g.ellipse(h-14,h-30,15,12,0.4,0,7); g.fill(); g.fillRect(h-6,h,34,h); break;
    case 'pillars': cloud(['120,200,170','200,220,150','255,190,120'],80,h*0.66,12,42,0.05,0.13);
      g.globalCompositeOperation='destination-out'; g.fillStyle='rgba(0,0,0,.7)';
      for(const [x,w,t] of [[-38,20,-40],[4,16,10],[40,12,30]]){ g.save(); g.translate(h+x,N); g.rotate(-0.15); g.beginPath(); g.ellipse(0,-t-60,w,95,0,0,7); g.fill(); g.restore(); }
      g.globalCompositeOperation='lighter'; for(const [x,t] of [[-38,-40],[4,10],[40,30]]) blob(h+x-6,N-t-150,14,'255,220,170',0.5); break;
    case 'irregular': case 'irregular2':
      g.save(); g.translate(h,h); g.scale(1,aspect);
      for(let i=0;i<160;i++){ const x=gauss(R)*h*0.32, y=gauss(R)*h*0.16+x*0.15; blob(x,y,6+R()*16,R()<0.8?'200,212,255':'255,220,200',0.07); }
      if(style==='irregular') blob(-h*0.18,-h*0.05,12,'255,120,150',0.8);
      g.restore(); break;
    case 'deep': blob(h,h,h*0.55,'255,228,190',0.22);
      for(let i=0;i<80;i++){ const x=h+gauss(R)*h*0.42, y=h+gauss(R)*h*0.42; blob(x,y,1.4+R()*4,R()<0.5?'255,220,170':'175,200,255',0.35+R()*0.45); }
      for(const [x,y,r] of [[0,0,14],[-24,10,9],[19,-15,8],[8,24,6]]){ blob(h+x,h+y,r*2.4,'255,225,180',0.32); blob(h+x,h+y,r*0.5,'255,246,228',0.95); }
      g.lineCap='round'; for(let i=0;i<10;i++){ const rr=h*(0.3+R()*0.4), a0=R()*6.283, da=0.18+R()*0.3;
        g.strokeStyle=`rgba(${R()<0.65?'150,190,255':'255,175,135'},0.6)`; g.lineWidth=1.4+R()*2.2; g.beginPath(); g.arc(h+gauss(R)*6,h+gauss(R)*6,rr,a0,a0+da); g.stroke(); } break;
    case 'core': blob(h,h,h*0.75,'255,190,120',0.35); blob(h,h,h*0.3,'255,225,170',0.6); dot(h,h,2,'255,255,255',1); break;
  }
  // soft circular mask so no square edges ever show
  g.globalCompositeOperation='destination-in';
  const m=g.createRadialGradient(h,h,h*0.55,h,h,h); m.addColorStop(0,'rgba(0,0,0,1)'); m.addColorStop(1,'rgba(0,0,0,0)');
  g.fillStyle=m; g.fillRect(0,0,N,N);
  return new THREE.CanvasTexture(c);
}

/* ---------- Deep-sky objects as planes tangent to the sky, oriented to celestial north ---------- */
const dsos = DSOS.map((a,i)=>{
  const o={kind:'dso',id:a[0],name:a[1],cat:a[2],con:a[3],type:a[4],ra:a[5],dec:a[6],mag:a[7],dist:a[8],size:a[9],aspect:a[10],pa:a[11],style:a[12],desc:a[13]};
  o.u=radec(o.ra,o.dec,1); o.v=o.u.clone().multiplyScalar(R_DSO);
  o.dispDeg=Math.max(o.size/60*1.25,0.45);                 // tiny objects are drawn larger so they can be found
  const w=2*R_DSO*Math.tan(o.dispDeg*D2R/2);
  const mat=new THREE.MeshBasicMaterial({map:dsoTexture(o.style,i*977+13,o.aspect),transparent:true,depthWrite:false,depthTest:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,opacity:0.8});
  const m=new THREE.Mesh(new THREE.PlaneGeometry(w,w),mat);
  const ra=o.ra*15*D2R, de=o.dec*D2R;
  const north=new V3(-Math.sin(de)*Math.cos(ra),Math.cos(de),Math.sin(de)*Math.sin(ra));
  const z=o.u.clone().negate(), x=new V3().crossVectors(north,z).normalize();
  m.matrix.makeBasis(x,north,z); m.matrix.setPosition(o.v); m.matrixAutoUpdate=false;
  m.matrix.multiply(new THREE.Matrix4().makeRotationZ(o.pa*D2R));
  m.renderOrder=2; m.frustumCulled=false; scene.add(m); o.mesh=m; o.mat=mat; return o;
});
const dsoById = Object.fromEntries(dsos.map(o=>[o.id,o]));

/* ---------- Webb pictures and imaged star systems: points on the sky with their own markers ---------- */
const spotsGal = GALLERY.map(g=>{ const o=Object.assign({},g); o.cat=g.kind; o.kind='gal'; o.name=o.title; o.lbl=GAL_LBL[o.id]||o.target; o.dispDeg=0.8; return o; });
const spotsSys = SYSTEMS.map(g=>{ const o=Object.assign({},g); o.kind='sys'; o.lbl=o.name; o.dispDeg=0.5; return o; });
const spotsGxy = GALAXIES.map(g=>{ const o=Object.assign({},g); o.kind='gxy'; o.lbl=GXY_LBL[o.id]||o.name; o.dispDeg=0.6; return o; });
const spots = [...spotsGal,...spotsSys,...spotsGxy];
const gxyOn = o => state.gxy&&!(o.dso&&state.dso);   // a galaxy also in the deep-sky list shows one marker, not two
for(const o of spots){ o.u=radec(o.ra,o.dec,1); o.v=o.u.clone().multiplyScalar(R_DSO); }
const spotBy = Object.fromEntries(spots.map(o=>[o.kind+':'+o.id,o]));

/* =====================================================================
   EPHEMERIS: where things are at a given moment
   Ecliptic J2000 coordinates in AU: x toward the vernal equinox, z toward ecliptic north.
   Solar scene axes: (x, z, -y), so the ecliptic is the horizontal plane.
   ===================================================================== */
const Tof = ms => (ms-J2000)/DAY/36525;                     // Julian centuries since J2000
/* Kepler's equation, elliptic: E - e sin E = M. Newton steps kept inside a shrinking bracket, so it
   converges even for the near-parabolic comets. */
function kepE(M,e){
  M=((M%TAU)+TAU)%TAU; let lo=0, hi=TAU, E=e<0.8?M:Math.PI;
  for(let k=0;k<100;k++){ const f=E-e*Math.sin(E)-M; if(Math.abs(f)<1e-13) break; if(f>0) hi=E; else lo=E;
    let n=E-f/(1-e*Math.cos(E)); if(!(n>lo&&n<hi)) n=(lo+hi)/2; E=n; }
  return E;
}
/* Kepler's equation, hyperbolic: e sinh H - H = M. */
function kepH(M,e){
  const f=H=>e*Math.sinh(H)-H-M; let lo=-1, hi=1;
  while(f(hi)<0) hi*=2; while(f(lo)>0) lo*=2;
  let H=(lo+hi)/2;
  for(let k=0;k<200;k++){ const v=f(H); if(Math.abs(v)<1e-12*Math.max(1,Math.abs(M))) break; if(v>0) hi=H; else lo=H;
    let n=H-v/(e*Math.cosh(H)-1); if(!(n>lo&&n<hi)) n=(lo+hi)/2; H=n; }
  return H;
}
/* Rotate an orbit-plane point (x' toward perihelion) into the ecliptic frame. */
function orient(xp,yp,w,O,I,out){
  const cw=Math.cos(w),sw=Math.sin(w),cO=Math.cos(O),sO=Math.sin(O),cI=Math.cos(I),sI=Math.sin(I);
  out.x=(cw*cO-sw*sO*cI)*xp+(-sw*cO-cw*sO*cI)*yp;
  out.y=(cw*sO+sw*cO*cI)*xp+(-sw*sO+cw*cO*cI)*yp;
  out.z=(sw*sI)*xp+(cw*sI)*yp; return out;
}
const inShortTable=T=>T>=-2&&T<=0.5;   // 1800 to 2050
function elems(key,T){
  const long=!inShortTable(T)&&ELEMENTS_LONG[key], [b,r,x]=long||ELEMENTS[key], v=b.map((q,i)=>q+r[i]*T);
  const dM=x?(x[0]*T*T+x[1]*Math.cos(x[3]*T*D2R)+x[2]*Math.sin(x[3]*T*D2R))*D2R:0;
  return {a:v[0],e:v[1],I:v[2]*D2R,L:v[3]*D2R,peri:v[4]*D2R,node:v[5]*D2R,dM}; }
function planetEcl(key,T,out){
  const o=elems(key,T), E=kepE(o.L-o.peri+o.dM,o.e);
  return orient(o.a*(Math.cos(E)-o.e), o.a*Math.sqrt(1-o.e*o.e)*Math.sin(E), o.peri-o.node, o.node, o.I, out);
}
/* The Moon: the main terms of its motion (accurate to a fraction of a degree), geocentric, in AU. */
function moonEcl(ms,out){
  const d=(ms-J2000)/DAY;
  const L=(218.316+13.176396*d)*D2R, M=(134.963+13.064993*d)*D2R, F=(93.272+13.229350*d)*D2R;
  const lon=L+6.289*D2R*Math.sin(M), lat=5.128*D2R*Math.sin(F), r=(385001-20905*Math.cos(M))/AU_KM;
  return out.set(r*Math.cos(lat)*Math.cos(lon), r*Math.cos(lat)*Math.sin(lon), r*Math.sin(lat));
}
const GK = 0.01720209895;                                    // Gaussian gravitational constant, rad/day
function cometEcl(c,ms,out){
  const dt=(ms-c.T)/DAY; let xp, yp;
  if(c.e<1){ const a=c.q/(1-c.e), E=kepE(GK*dt/Math.pow(a,1.5),c.e); xp=a*(Math.cos(E)-c.e); yp=a*Math.sqrt(1-c.e*c.e)*Math.sin(E); }
  else { const a=c.q/(c.e-1), Hh=kepH(GK*dt/Math.pow(a,1.5),c.e); xp=a*(c.e-Math.cosh(Hh)); yp=a*Math.sqrt(c.e*c.e-1)*Math.sinh(Hh); }
  return orient(xp,yp,c.w,c.O,c.i,out);
}
/* Orbit outline from the true anomaly, clipped at rMax for very long or open orbits. */
function orbitPoints(q,e,w,O,I,rMax,n){
  const p=q*(1+e), pts=[]; let nuMax=Math.PI;
  if(e>=1||q*(1+e)/(1-e)>rMax){ const c=(p/rMax-1)/e; nuMax=Math.acos(Math.max(-1,Math.min(1,c))); if(e>=1) nuMax=Math.min(nuMax,Math.acos(-1/e)-1e-3); }
  const closed=nuMax>=Math.PI-1e-9;
  for(let k=0;k<=n;k++){ const nu=-nuMax+2*nuMax*k/n, r=p/(1+e*Math.cos(nu)); pts.push(toScene(orient(r*Math.cos(nu),r*Math.sin(nu),w,O,I,new V3()),new V3())); }
  return {pts,closed};
}
const toScene = (e,out) => out.set(e.x, e.z, -e.y);
/* Scene direction -> sky-sphere direction: a rotation by the obliquity about the equinox axis. */
const SKYQ = new THREE.Quaternion().setFromAxisAngle(new V3(1,0,0), OBL);
const parseDate = s => Date.parse(s.length<=10 ? s+'T00:00:00Z' : s);
function eqToEcl(raH,dec,dist){
  const a=raH*15*D2R, d=dec*D2R, x=Math.cos(d)*Math.cos(a), y=Math.cos(d)*Math.sin(a), z=Math.sin(d);
  return new V3(x, Math.cos(OBL)*y+Math.sin(OBL)*z, -Math.sin(OBL)*y+Math.cos(OBL)*z).multiplyScalar(dist);
}

/* ---------- Clock ---------- */
/* Clock speeds, in simulated seconds per real second. A month is a twelfth of a Julian year. */
const YR=31557600, SPEEDS=[[1,'Real time'],[10,'10 seconds'],[60,'1 minute'],[3600,'1 hour'],[43200,'12 hours'],[604800,'7 days'],[YR/12,'1 month'],[YR/2,'6 months'],
  [YR,'1 year'],[3*YR,'3 years'],[5*YR,'5 years'],[10*YR,'10 years'],[100*YR,'100 years']];
const RATES=[...SPEEDS.slice().reverse().map(s=>-s[0]),...SPEEDS.map(s=>s[0])];      // backward fastest ... backward real time, real time ... fastest
const RATE_LBL=RATES.map((r,i)=>{ const n=SPEEDS.find(s=>s[0]===Math.abs(r))[1]; return r<0?(r===-1?'Backward, real time':'Back '+n+' per second'):(r===1?'Real time':'+'+n+' per second'); });
const RT_IDX=SPEEDS.length;
const T_MIN=Date.UTC(1000,0,1), T_MAX=Date.UTC(3000,0,1);
const clk={ms:Date.now(), idx:RT_IDX, play:true};

/* =====================================================================
   SOLAR SYSTEM OBJECTS
   ===================================================================== */
const S = { scale:800 };
const bodies = BODY_DATA.map(([key,name,type,rkm,rot,tilt,moons,Hm,color,desc])=>({kind:'body',key,name,type,rkm,rot,tilt,moons,H:Hm,color,desc,
  ecl:new V3(), pos:new V3(), u:new V3(), v:new V3(), rS:0, rE:0, mag:0, px:0}));
const bodyByKey = Object.fromEntries(bodies.map(b=>[b.key,b]));
const comets = COMETS.map(a=>{ const x=a[11]||{}; return {kind:'comet',id:a[0],name:a[1],des:a[2],q:a[3],e:a[4],i:a[5]*D2R,O:a[6]*D2R,w:a[7]*D2R,T:parseDate(a[8]),desc:a[9],
  cls:x.cls||'comet',type:x.type,cc:x.cc,unc:x.unc,src:x.src,size:x.size,disc:x.disc,visited:x.visited,
  ecl:new V3(), pos:new V3(), u:new V3(), v:new V3(), rS:0, rE:0, events:[]}; });
const cometById = Object.fromEntries(comets.map(c=>[c.id,c]));
const crafts = CRAFT.map(([id,name,color,desc,wps,ref,extra])=>{
  const c={kind:'craft',id,name,color,desc,ecl:new V3(),pos:new V3(),rS:0,rE:0,events:[],on:false};
  c.wp=wps.map(([d,key,label])=>{ const t=parseDate(d), body=key.startsWith('c:')?cometById[key.slice(2)]:null;
    return {t,p:body?cometEcl(body,t,new V3()):planetEcl(key,Tof(t),new V3()),label,planet:true,body}; });
  if(ref){ c.wp.push({t:parseDate(ref.date),p:eqToEcl(ref.ra,ref.dec,ref.dist),label:null,planet:false}); c.speed=ref.speed; }
  else c.end=c.wp[c.wp.length-1].t;   // the drawn path stops here
  c.launch=c.wp[0].t; c.extra=extra; return c;
});
/* Spacecraft position: prograde arcs between planet flybys, then a straight run to the published position. */
function craftEcl(c,ms,out){
  const P=c.wp; if(ms<P[0].t||(c.end&&ms>c.end)) return null;
  for(let k=0;k<P.length-1;k++){ const A=P[k], B=P[k+1]; if(ms<=B.t){ const f=(ms-A.t)/(B.t-A.t);
    if(A.body&&A.body===B.body) return cometEcl(A.body,ms,out);   // staying with an asteroid or comet
    if(!B.planet) return out.copy(A.p).lerp(B.p,f);
    const ra=Math.hypot(A.p.x,A.p.y), rb=Math.hypot(B.p.x,B.p.y), la=Math.atan2(A.p.y,A.p.x); let dl=Math.atan2(B.p.y,B.p.x)-la; while(dl<0) dl+=TAU;
    // add whole turns round the Sun when the trip is long for its distance, as on an Earth-to-Earth loop
    const rm=(ra+rb)/2, turns=Math.round(((B.t-A.t)/(DAY*365.25)/Math.pow(rm,1.5)*TAU-dl)/TAU); if(turns>0) dl+=turns*TAU;
    const s=f*f*(3-2*f)*0.35+f*0.65, l=la+dl*s, r=ra+(rb-ra)*f; return out.set(r*Math.cos(l), r*Math.sin(l), A.p.z+(B.p.z-A.p.z)*f); } }
  const L=P[P.length-1], yrs=(ms-L.t)/(DAY*365.25); return out.copy(L.p).addScaledVector(L.p.clone().normalize(), c.speed*yrs);
}

/* Lights */
solar.add(new THREE.AmbientLight(0x3a4660, 0.42));
const sunLight = new THREE.PointLight(0xfff4e6, 1.55, 0, 0); solar.add(sunLight);

/* ---------- Planet surfaces (illustrative, painted on canvases) ---------- */
function planetTexture(key){
  const N=512, M=256, {c,g,R,blob}=painter(N*2,M*2,key.length*7919+key.charCodeAt(0)); g.scale(2,2);   // painted at 1024 x 512 for the close-up globe
  const fill=col=>{ g.fillStyle=col; g.fillRect(0,0,N,M); };
  const bands=(cols,wob,streak)=>{ for(let y=0;y<M;y++){ const t=y/M, k=t*(cols.length-1)+Math.sin(y*0.37)*wob*0.15, i=Math.max(0,Math.min(cols.length-1,Math.round(k)));
      g.fillStyle=cols[i]; g.fillRect(0,y,N,1); }
    for(let i=0;i<streak;i++){ const y=R()*M; g.fillStyle=`rgba(255,255,255,${0.03+R()*0.05})`; g.fillRect(R()*N,y,40+R()*200,1+R()*2); g.fillStyle=`rgba(80,40,20,${0.03+R()*0.05})`; g.fillRect(R()*N,R()*M,40+R()*200,1+R()*2); } };
  const blobsWrap=(n,rMin,rMax,col,aMin,aMax,yMin=0,yMax=M)=>{ for(let i=0;i<n;i++){ const x=R()*N, y=yMin+R()*(yMax-yMin), r=rMin+R()*(rMax-rMin), a=aMin+R()*(aMax-aMin); blob(x,y,r,col,a); if(x<r) blob(x+N,y,r,col,a); if(x>N-r) blob(x-N,y,r,col,a); } };
  const craters=(n,col)=>{ for(let i=0;i<n;i++){ const x=R()*N,y=20+R()*(M-40),r=1+Math.pow(R(),3)*14; g.strokeStyle=`rgba(${col},0.35)`; g.lineWidth=1; g.beginPath(); g.arc(x,y,r,0,7); g.stroke(); blob(x,y,r,'0,0,0',0.18); } };
  switch(key){
    case 'sun': fill('#ffb43c'); blobsWrap(900,2,6,'255,236,160',0.18,0.4); blobsWrap(60,6,22,'255,120,30',0.15,0.3); blobsWrap(8,2,5,'90,30,0',0.5,0.8,70,186); break;
    case 'mercury': fill('#8d877f'); blobsWrap(60,10,40,'60,55,50',0.15,0.3); blobsWrap(40,6,26,'190,185,175',0.1,0.25); craters(380,'220,215,205'); break;
    case 'venus': fill('#e3c98c'); bands(['#efd9a2','#e2c381','#d8b673','#e7cd92','#f0dca9'],1,120); blobsWrap(50,20,60,'255,245,215',0.08,0.16); break;
    case 'earth': fill('#1d4f91'); blobsWrap(40,30,70,'40,90,150',0.2,0.35);
      blobsWrap(70,8,34,'70,120,55',0.55,0.85,40,215); blobsWrap(40,6,26,'150,125,80',0.35,0.6,60,190);
      g.fillStyle='#f2f6fb'; g.fillRect(0,0,N,14); g.fillRect(0,M-18,N,18); blobsWrap(30,8,20,'242,246,251',0.7,0.95,8,22); blobsWrap(30,8,22,'242,246,251',0.7,0.95,M-26,M-10);
      blobsWrap(160,6,30,'255,255,255',0.18,0.45); break;
    case 'moon': fill('#9a9894'); blobsWrap(26,14,46,'55,55,58',0.35,0.6,60,180); craters(500,'225,225,220'); break;
    case 'mars': fill('#b4532e'); blobsWrap(70,10,46,'95,40,25',0.25,0.5,50,200); blobsWrap(60,8,30,'210,120,70',0.15,0.3);
      g.fillStyle='#f4ece4'; g.fillRect(0,0,N,10); g.fillRect(0,M-12,N,12); blobsWrap(20,6,14,'244,236,228',0.8,1,6,16); break;
    case 'jupiter': bands(['#d9c3a0','#b98d63','#efe1c6','#c48f5c','#f3e7d0','#a97a52','#ead9bd','#b58a63','#e6d2b4','#c9a47e','#d8c1a0'],1,260);
      g.save(); g.translate(N*0.32,M*0.64); g.scale(1.7,1); blob(0,0,14,'200,90,60',0.9); blob(0,0,20,'220,140,100',0.35); g.restore(); break;
    case 'saturn': bands(['#e7d7ac','#d8c08d','#f0e3c0','#cdb27e','#eadbb3','#d6bf8e','#efe2bf','#cfb787'],1,160); break;
    case 'uranus': bands(['#a6e1e6','#9fdbe2','#94d3dc','#9cd9e0','#a8e2e7'],0.5,30); break;
    case 'neptune': bands(['#4f73e3','#4566d6','#5a7fea','#3e5dcc','#5577e2'],0.8,90); g.save(); g.translate(N*0.6,M*0.62); g.scale(1.8,1); blob(0,0,10,'20,30,100',0.75); g.restore(); blobsWrap(10,4,10,'230,240,255',0.4,0.7,80,180); break;
    case 'pluto': fill('#b48d6a'); blobsWrap(50,10,40,'90,55,40',0.3,0.55,60,200); g.save(); g.translate(N*0.45,M*0.5); blob(-16,-10,30,'245,232,210',0.95); blob(16,-10,30,'245,232,210',0.95); blob(0,18,26,'245,232,210',0.9); g.restore(); craters(120,'230,210,190'); break;
  }
  const t=new THREE.CanvasTexture(c); t.anisotropy=4; return t;
}
function ringTexture(){
  const N=512, h=N/2, {c,g,R}=painter(N,N,99), inner=1.24/2.27, outer=1;
  for(let r=inner*h;r<=outer*h;r+=0.6){ const f=r/h;
    let a=0.55+0.35*Math.sin(f*90)*Math.sin(f*23)+(R()-0.5)*0.2;
    if(f>0.86&&f<0.89) a=0.05;                        // the Cassini Division
    if(f<0.66) a*=0.45;                               // the faint inner C ring
    const shade=f<0.86?'232,214,170':'210,196,160';
    g.strokeStyle=`rgba(${shade},${Math.max(0,Math.min(1,a))})`; g.lineWidth=1; g.beginPath(); g.arc(h,h,r,0,TAU); g.stroke(); }
  return new THREE.CanvasTexture(c);
}

/* ---------- Build the solar system scene ---------- */
const sphereGeo = new THREE.SphereGeometry(1, 64, 32);
for(const b of bodies){
  b.group=new THREE.Group(); b.tiltG=new THREE.Group(); b.tiltG.rotation.x=(b.key==='earth'?-1:1)*b.tilt*D2R;   // axial tilt about the vernal equinox line; Earth's north pole leans toward ecliptic longitude 90°
  const map=planetTexture(b.key);
  const mat=b.key==='sun'?new THREE.MeshBasicMaterial({map}):new THREE.MeshStandardMaterial({map,roughness:1,metalness:0});
  b.mesh=new THREE.Mesh(sphereGeo,mat); b.tiltG.add(b.mesh); b.group.add(b.tiltG); solar.add(b.group);
  if(b.key==='saturn'){
    const ring=new THREE.Mesh(new THREE.RingGeometry(1.24,2.27,160,1),new THREE.MeshBasicMaterial({map:ringTexture(),transparent:true,side:THREE.DoubleSide,depthWrite:false,color:0xd8ccb0}));
    ring.rotation.x=-Math.PI/2; b.tiltG.add(ring); b.ring=ring;
  }
}
/* Real surface maps, bundled with the page so they work offline and inside the Claude viewer.
   Earth (day, relief, night lights, clouds, ocean shine) and the Moon: three.js examples (MIT), made from NASA imagery.
   Sun and the other planets, and Saturn's rings: Solar System Scope (CC BY 4.0), from NASA data, as shipped in the Qt 3D
   planets example. Each file sits in the maps folder beside the page; the single-file version carries them inside it.
   "Load planet maps" can still replace any of them with image files you choose, kept in this browser. */
const C_TJS='map from the three.js examples (MIT license), made from NASA imagery',
  C_SSS='map by Solar System Scope (CC BY 4.0), made from NASA data',
  C_VEN='radar map of the surface under the clouds by Solar System Scope (CC BY 4.0), from NASA Magellan data, with a painted cloud veil',
  C_OWN='your loaded map';
const MAP_FILES={
  earth:{map:'earth_day.webp',normal:'earth_normal.webp',night:'earth_night.webp',clouds:'earth_clouds.webp',rough:'earth_rough.webp',credit:C_TJS},
  moon:{map:'moon.webp',credit:C_TJS},
  sun:{map:'sun.webp',credit:C_SSS}, mercury:{map:'mercury.webp',credit:C_SSS}, venus:{map:'venus.webp',veil:true,credit:C_VEN},
  mars:{map:'mars.webp',credit:C_SSS}, jupiter:{map:'jupiter.webp',credit:C_SSS},
  saturn:{map:'saturn.webp',ring:'saturn_ring.png',credit:C_SSS},
  uranus:{map:'uranus.webp',credit:C_SSS}, neptune:{map:'neptune.webp',credit:C_SSS}
};
const mapURL=f=>(window.UE_MAPS&&window.UE_MAPS[f])||('maps/'+f);
const texLoader=new THREE.TextureLoader(); texLoader.setCrossOrigin('anonymous');
const sunV=new V3(1,0,0);            // direction to the Sun in camera space, for Earth's night lights
const realState={};                   // body key -> 'bundled' or 'file'
for(const b of bodies) b.paintMap=b.mesh.material.map;
function radialRingGeo(){ const g=new THREE.RingGeometry(1.24,2.27,160,1), p=g.attributes.position, uv=g.attributes.uv;
  for(let i=0;i<p.count;i++){ const r=Math.hypot(p.getX(i),p.getY(i)); uv.setXY(i,(r-1.24)/(2.27-1.24),0.5); } return g; }
function nightShader(m,sv){
  m.onBeforeCompile=sh=>{ sh.uniforms.uSunV={value:sv||sunV};
    sh.fragmentShader=sh.fragmentShader.replace('void main() {','uniform vec3 uSunV;\nvoid main() {').replace('#include <emissivemap_fragment>',
`#ifdef USE_EMISSIVEMAP
  vec4 emissiveColor = texture2D( emissiveMap, vUv );
  emissiveColor.rgb = emissiveMapTexelToLinear( emissiveColor ).rgb;
  totalEmissiveRadiance *= emissiveColor.rgb * ( 1.0 - smoothstep( -0.2, 0.15, dot( normal, uSunV ) ) );
#endif`); };
  m.needsUpdate=true;
}
function applyTex(b,slot,tex,credit,src){
  try{ tex.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy()); }catch(err){}
  const m=b.mesh.material, std=!!m.isMeshStandardMaterial;
  if(slot==='map'){ m.map=tex; b.credit=credit; realState[b.key]=src; }
  else if(slot==='normal'&&std){ m.normalMap=tex; m.normalScale.set(0.8,0.8); }
  else if(slot==='night'&&std){ m.emissiveMap=tex; m.emissive.set(0xffd9a0); m.emissiveIntensity=1.3; nightShader(m); }
  else if(slot==='rough'&&std){ m.roughnessMap=tex; m.roughness=1; }
  else if(slot==='clouds'){
    if(!b.clouds){ b.clouds=new THREE.Mesh(sphereGeo,new THREE.MeshStandardMaterial({transparent:true,depthWrite:false,roughness:1,metalness:0})); b.clouds.scale.setScalar(1.012); b.mesh.add(b.clouds); }
    b.clouds.visible=true; b.clouds.material.map=tex; b.clouds.material.opacity=credit==='veil'?0.62:1; b.clouds.material.needsUpdate=true;
  }
  else if(slot==='ring'&&b.ring){ if(!b.ringRadial){ b.ring.geometry=radialRingGeo(); b.ringRadial=true; } b.ring.material.map=tex; b.ring.material.color.set(0xffffff); b.ring.material.needsUpdate=true; }
  m.needsUpdate=true; if(globe&&globe.key===b.key) globe.key=null;
}
function loadBundled(b){ const r=MAP_FILES[b.key]; if(!r) return;
  for(const slot of ['map','normal','night','clouds','rough','ring']){ const f=r[slot]; if(!f) continue;
    texLoader.load(mapURL(f),t=>{ if(realState[b.key]==='file') return;
      applyTex(b,slot,t,r.credit,'bundled');
      if(slot==='map'&&r.veil) applyTex(b,'clouds',b.paintMap,'veil','bundled'); },undefined,()=>{}); } }
for(const b of bodies) loadBundled(b);
/* Maps you load yourself: matched by file name, kept in this browser (IndexedDB) so they come back next time. */
const TEX_RULES=[[/saturn.*ring|ring.*saturn/i,'saturn','ring'],[/night|lights/i,'earth','night'],[/cloud/i,'earth','clouds'],[/normal|bump/i,'earth','normal'],
  [/specular|spec_|rough/i,'earth','rough'],[/mercury/i,'mercury','map'],[/venus/i,'venus','map'],[/earth|blue.?marble|day.?map/i,'earth','map'],[/moon|luna/i,'moon','map'],
  [/mars/i,'mars','map'],[/jupiter/i,'jupiter','map'],[/saturn/i,'saturn','map'],[/uranus/i,'uranus','map'],[/neptune/i,'neptune','map'],[/pluto/i,'pluto','map'],[/(^|[^a-z])sun([^a-z]|$)|_sun/i,'sun','map']];
const texMatch=name=>{ for(const [re,key,slot] of TEX_RULES) if(re.test(name)) return key?[key,slot]:null; return null; };
const texDB=(()=>{ let p=null;
  const open=()=>p||(p=new Promise((res,rej)=>{ try{ const r=indexedDB.open('ue-tex',1); r.onupgradeneeded=()=>r.result.createObjectStore('maps'); r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error); }catch(err){ rej(err); } }));
  const run=(mode,fn)=>open().then(db=>new Promise((res,rej)=>{ const t=db.transaction('maps',mode), out=fn(t.objectStore('maps')); t.oncomplete=()=>res(out&&out.result); t.onerror=()=>rej(t.error); }));
  return { put:(k,v)=>run('readwrite',st=>st.put(v,k)), clear:()=>run('readwrite',st=>st.clear()),
    all:()=>open().then(db=>new Promise((res,rej)=>{ const out=[], c=db.transaction('maps','readonly').objectStore('maps').openCursor();
      c.onsuccess=()=>{ const cur=c.result; if(cur){ out.push([cur.key,cur.value]); cur.continue(); } else res(out); }; c.onerror=()=>rej(c.error); })) };
})();
async function fileTex(blob,name,slot){
  const bmp=await createImageBitmap(blob), max=coarse?2048:4096, k=Math.min(1,max/bmp.width);
  const c=document.createElement('canvas'); c.width=Math.round(bmp.width*k); c.height=Math.round(bmp.height*k);
  const g=c.getContext('2d'); g.drawImage(bmp,0,0,c.width,c.height);
  if(slot==='rough'&&/spec/i.test(name)){   // a specular map: bright oceans become smooth, shiny ones
    const d=g.getImageData(0,0,c.width,c.height), a=d.data; for(let i=0;i<a.length;i+=4){ const v=255*(1-0.65*(a[i]+a[i+1]+a[i+2])/765); a[i]=a[i+1]=a[i+2]=v; } g.putImageData(d,0,0); }
  if(slot==='clouds'&&!/\.png$/i.test(name)){   // a grey cloud map: turn brightness into see-through white
    const d=g.getImageData(0,0,c.width,c.height), a=d.data; for(let i=0;i<a.length;i+=4){ const v=(a[i]+a[i+1]+a[i+2])/3; a[i]=a[i+1]=a[i+2]=255; a[i+3]=v; } g.putImageData(d,0,0); }
  return new THREE.CanvasTexture(c);
}
async function useFile(key,slot,blob,name){ const b=bodyByKey[key]; if(!b) return false; const t=await fileTex(blob,name,slot); applyTex(b,slot,t,C_OWN+' ('+name+')','file'); return true; }
texDB.all().then(list=>{ for(const [k,v] of list){ const [key,slot]=k.split(':'); useFile(key,slot,v.blob,v.name).catch(()=>{}); } }).catch(()=>{});
{
  const inp=$('#texFile');
  $('#texLoad').addEventListener('click',()=>inp.click());
  inp.addEventListener('change',async()=>{
    const files=[...inp.files].sort((a,b)=>(/atmos/i.test(a.name)?1:0)-(/atmos/i.test(b.name)?1:0)), done=[], skipped=[];
    for(const f of files){ const m=texMatch(f.name); if(!m){ skipped.push(f.name); continue; }
      try{ if(await useFile(m[0],m[1],f,f.name)){ done.push(bodyByKey[m[0]].name+(m[1]==='map'?'':' '+m[1])); texDB.put(m[0]+':'+m[1],{blob:f,name:f.name}).catch(()=>{}); } }catch(err){ skipped.push(f.name); } }
    inp.value='';
    toast((done.length?'Loaded: '+done.join(', ')+'.':'No maps matched.')+(skipped.length?' Not matched: '+skipped.slice(0,3).join(', ')+(skipped.length>3?' and more':'')+'. Put the planet name in the file name.':''));
  });
  $('#texForget').addEventListener('click',()=>{
    texDB.clear().catch(()=>{});
    for(const b of bodies){ if(realState[b.key]!=='file') continue; const m=b.mesh.material; m.map=b.paintMap; m.normalMap=null; m.roughnessMap=null; m.emissiveMap=null; m.emissive&&m.emissive.set(0); m.needsUpdate=true; if(b.clouds) b.clouds.visible=false; b.credit=null; realState[b.key]=null; if(globe&&globe.key===b.key) globe.key=null; loadBundled(b); }
    toast('Your loaded maps are removed. The built-in maps are back.');
  });
}

/* A soft glow around the Sun that stays visible from the outer system */
const glowTex=(()=>{ const N=512, h=256, {c,g,R,blob}=painter(N,N,7);
  g.globalCompositeOperation='lighter';
  blob(h,h,h,'255,180,100',0.30); blob(h,h,h*0.55,'255,210,145',0.55); blob(h,h,h*0.22,'255,238,205',0.9); blob(h,h,h*0.08,'255,253,245',1);
  for(let i=0;i<30;i++){ const a=R()*TAU, len=h*(0.4+R()*0.55), w=0.025+R()*0.05;   // soft coronal streamers
    const gr=g.createRadialGradient(h,h,h*0.05,h,h,len); gr.addColorStop(0,'rgba(255,226,175,0.20)'); gr.addColorStop(1,'rgba(255,200,140,0)');
    g.fillStyle=gr; g.beginPath(); g.moveTo(h,h); g.arc(h,h,len,a-w,a+w); g.closePath(); g.fill(); }
  return new THREE.CanvasTexture(c); })();
const sunGlow=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTex,blending:THREE.AdditiveBlending,depthWrite:false,transparent:true}));
solar.add(sunGlow);

/* Atmosphere glow: a thin shell around each planet with air, brightest at the edge and on the sunlit side.
   Written as a shader with the log depth chunks so it sorts correctly with the planets. */
const ATM={venus:[0xffe3a8,1.07,2.2],earth:[0x7cc0ff,1.045,3.0],mars:[0xff9f78,1.03,3.6],jupiter:[0xffe0bc,1.03,3.2],saturn:[0xffeac0,1.03,3.2],uranus:[0xa8ecff,1.04,3.0],neptune:[0x7aa8ff,1.04,3.0]};
const atmMats=[];
for(const b of bodies){ const A=ATM[b.key]; if(!A) continue;
  const m=new THREE.ShaderMaterial({
    uniforms:{uCol:{value:new THREE.Color(A[0])},uPow:{value:A[2]},uSun:{value:new V3(1,0,0)},uK:{value:1}},
    vertexShader:`#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vN; varying vec3 vV;
void main(){ vec4 mv=modelViewMatrix*vec4(position,1.0); vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv;
#include <logdepthbuf_vertex>
}`,
    fragmentShader:`#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 uCol; uniform float uPow; uniform vec3 uSun; uniform float uK; varying vec3 vN; varying vec3 vV;
void main(){
#include <logdepthbuf_fragment>
  vec3 n=normalize(vN); float f=pow(1.0-abs(dot(n,normalize(vV))),uPow);
  float lit=0.15+0.85*smoothstep(-0.35,0.55,dot(n,uSun));
  gl_FragColor=vec4(uCol*f*lit*1.7*uK,1.0); }`,
    transparent:true, blending:THREE.AdditiveBlending, depthWrite:false });
  const shell=new THREE.Mesh(sphereGeo,m); shell.scale.setScalar(A[1]); b.mesh.add(shell); b.atm=shell; atmMats.push([b,m]); }

/* Markers keep every object visible as a dot when it is too small to see */
function markerCloud(n,size,colors){
  const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(n*3),3));
  const col=new Float32Array(n*3); colors.forEach((c,i)=>{ const k=new THREE.Color(c); col.set([k.r,k.g,k.b],i*3); });
  g.setAttribute('color',new THREE.BufferAttribute(col,3)); g.attributes.position.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('size',new THREE.BufferAttribute(new Float32Array(n).fill(size),1)); g.attributes.size.setUsage(THREE.DynamicDrawUsage);
  // each dot has its own size, so one can be enlarged with Ctrl+Shift+Alt and the wheel
  const m=new THREE.ShaderMaterial({uniforms:{uPR:{value:PR}},vertexColors:true,transparent:true,depthWrite:false,
    vertexShader:`attribute float size; uniform float uPR; uniform float uBig; varying vec3 vC;
#include <common>
#include <logdepthbuf_pars_vertex>
void main(){ vC=color; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_PointSize=size*uBig*uPR;
#include <logdepthbuf_vertex>
}`,
    fragmentShader:`varying vec3 vC;
#include <common>
#include <logdepthbuf_pars_fragment>
void main(){
#include <logdepthbuf_fragment>
gl_FragColor=vec4(vC,1.0); }`});
  const p=new THREE.Points(g,m); p.frustumCulled=false; p.baseSize=size; solar.add(p); return p;
}
const bodyMarks=markerCloud(bodies.length,7,bodies.map(b=>b.color));
const cometMarks=markerCloud(comets.length,6,comets.map(c=>c.cls==='far'?'#ffb3a3':c.cls==='ast'?'#f0dcae':'#9ff3e0'));
const craftMarks=markerCloud(crafts.length,6,crafts.map(c=>c.color));

/* Planet orbit outlines (rebuilt only when the date moves by decades) */
/* Orbits are dashed. The dash pattern runs on screen distance, worked out each frame, so dashes stay the same size at every zoom. */
const DASH={value:13*PR}, dashLines=[];
function dashed(line){
  const m=line.material;
  m.onBeforeCompile=sh=>{ sh.uniforms.uDash=DASH;
    sh.vertexShader=sh.vertexShader.replace('void main() {','attribute float sd; varying float vSd;\nvoid main() {\n vSd=sd;');
    sh.fragmentShader=sh.fragmentShader.replace('void main() {','uniform float uDash; varying float vSd;\nvoid main() {\n if(fract(vSd/uDash)>0.56) discard;'); };
  m.customProgramCacheKey=()=>'dashed'; m.needsUpdate=true;
  const n=line.geometry.attributes.position.count; line.geometry.setAttribute('sd',new THREE.BufferAttribute(new Float32Array(n),1).setUsage(THREE.DynamicDrawUsage));
  dashLines.push(line); return line;
}
const _dm=new THREE.Matrix4(), _dv=new THREE.Vector4();
function updateDashes(){
  _dm.multiplyMatrices(fcam.projectionMatrix,fcam.matrixWorldInverse);
  const hw=W*PR/2, hh=H*PR/2;
  for(const L of dashLines){
    if(!L.visible) continue;
    let o=L, vis=true; while(o){ if(!o.visible){ vis=false; break; } o=o.parent; } if(!vis) continue;
    L.updateMatrixWorld(); const M=_dm.clone().multiply(L.matrixWorld);
    const pa=L.geometry.attributes.position, sa=L.geometry.attributes.sd, P=pa.array, S=sa.array, n=pa.count;
    let acc=0, px=0, py=0, have=false;
    for(let i=0;i<n;i++){
      _dv.set(P[i*3],P[i*3+1],P[i*3+2],1).applyMatrix4(M);
      if(_dv.w>1e-12){ const x=_dv.x/_dv.w*hw, y=_dv.y/_dv.w*hh; if(have) acc+=Math.min(Math.hypot(x-px,y-py),1e5); px=x; py=y; have=true; }
      else have=false;
      S[i]=acc;
    }
    sa.needsUpdate=true;
  }
}
const orbitMat=new THREE.LineBasicMaterial({color:0x6a86b8,transparent:true,opacity:0.42,depthWrite:false});
const orbits={}; let orbitT=null;
function buildOrbits(T){
  orbitT=T;
  for(const key of Object.keys(ELEMENTS)){
    const o=elems(key,T), {pts}=orbitPoints(o.a*(1-o.e),o.e,o.peri-o.node,o.node,o.I,1e9,360);
    if(orbits[key]){ orbits[key].geometry.setFromPoints(pts); }
    else { const b=bodyByKey[key]; const m=orbitMat.clone(); m.color=new THREE.Color(b.color).lerp(new THREE.Color(0x6a86b8),0.55);
      orbits[key]=dashed(new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts),m)); orbits[key].frustumCulled=false; solar.add(orbits[key]); }
  }
}
buildOrbits(Tof(clk.ms));
const moonOrbit=new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(Array.from({length:121},(_,k)=>new V3(Math.cos(k/120*TAU),0,Math.sin(k/120*TAU)))),orbitMat.clone());
dashed(moonOrbit); moonOrbit.material.opacity=0.3; moonOrbit.frustumCulled=false; solar.add(moonOrbit);

/* Comet orbits, tails and dated event markers */
const eventsAll=[];
for(const c of comets){
  const Q=c.e<1?c.q*(1+c.e)/(1-c.e):0, {pts,closed}=orbitPoints(c.q,c.e,c.w,c.O,c.i,c.cls==='comet'&&c.id!=='un271'?90:Math.min(1e5,Math.max(90,Q*1.001)),c.cls==='ast'?240:600);
  const mat=new THREE.LineBasicMaterial({color:c.cls==='far'?0xff9c86:c.cls==='ast'?0xd8c08e:c.e>1.05?0xff9fb4:0x7fdcc8,transparent:true,opacity:0.5,depthWrite:false});
  c.line=closed?new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(pts),mat):new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),mat);
  dashed(c.line); c.line.frustumCulled=false; solar.add(c.line);
  const tg=new THREE.BufferGeometry(); tg.setAttribute('position',new THREE.BufferAttribute(new Float32Array(6),3));
  tg.setAttribute('color',new THREE.BufferAttribute(new Float32Array([0.75,1,0.95, 0,0,0]),3));
  c.tail=new THREE.Line(tg,new THREE.LineBasicMaterial({vertexColors:true,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false}));
  c.tail.frustumCulled=false; solar.add(c.tail);
  const raw=COMETS.find(a=>a[0]===c.id)[10];
  for(const [d,label] of raw){ const t=parseDate(d); const ev={kind:'event',parent:c,t,date:d,label,name:c.name+': '+label,pos:toScene(cometEcl(c,t,new V3()),new V3())}; c.events.push(ev); eventsAll.push(ev); }
}
/* Spacecraft paths and their events */
const SIM_END=Date.UTC(2050,0,1);
for(const c of crafts){
  const pts=[], n=700;
  const tEnd=c.end||SIM_END, n2=c.end?400:n;
  for(let k=0;k<=n2;k++){ const t=c.launch+(tEnd-c.launch)*(c.end?k/n2:Math.pow(k/n2,1.6)); pts.push(toScene(craftEcl(c,t,new V3()),new V3())); }
  c.line=new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),new THREE.LineBasicMaterial({color:c.color,transparent:true,opacity:0.55,depthWrite:false}));
  c.line.frustumCulled=false; solar.add(c.line);
  const evs=[...c.wp.filter(w=>w.label).map(w=>[w.t,w.label]),...c.extra.map(([d,l])=>[parseDate(d),l])];
  for(const [t,label] of evs){ const ev={kind:'event',parent:c,t,date:new Date(t).toISOString().slice(0,10),label,name:c.name+': '+label,pos:toScene(craftEcl(c,t,new V3()),new V3())}; c.events.push(ev); eventsAll.push(ev); }
}
const evMarks=markerCloud(eventsAll.length,5,eventsAll.map(e=>e.parent.kind==='craft'?e.parent.color:e.parent.cls==='comet'?'#d9fff6':'#ffe6c8'));
eventsAll.forEach((e,i)=>evMarks.geometry.attributes.position.setXYZ(i,e.pos.x,e.pos.y,e.pos.z)); evMarks.geometry.attributes.position.needsUpdate=true;

/* ---------- Sizes picked with Ctrl+Shift+Alt and the wheel (saved in this browser, and in Claude when it can) ---------- */
const SKEY='ue-objsize-v1'; let osz={};
try{ osz=JSON.parse(localStorage.getItem(SKEY)||'{}')||{}; }catch(err){ osz={}; }
const objKey=o=>o.kind==='event'?'event:'+o.name+':'+o.t:o.kind+':'+(o.id||o.key||o.name);
const szOf=o=>osz[objKey(o)]||1;
function applyAllSizes(){
  const set=(cloud,list)=>{ const a=cloud.geometry.attributes.size; list.forEach((o,i)=>a.setX(i,Math.min(80,cloud.baseSize*szOf(o)))); a.needsUpdate=true; };
  set(bodyMarks,bodies); set(cometMarks,comets); set(craftMarks,crafts); set(evMarks,eventsAll);
  const ss=starPts.geometry.attributes.size; stars.forEach((st,i)=>{ if(st.px0==null) st.px0=st.px; st.px=st.px0*szOf(st); ss.setX(i,st.px); }); ss.needsUpdate=true;
  for(const o of dsos){ if(!o.m0){ o.m0=o.mesh.matrix.clone(); o.dispDeg0=o.dispDeg; } const k=szOf(o); o.mesh.matrix.copy(o.m0).multiply(new THREE.Matrix4().makeScale(k,k,1)); o.dispDeg=o.dispDeg0*k; }
  for(const o of spots){ const k=szOf(o); if(o.label) o.label.el.style.scale=k!==1?String(k):''; }
}

/* Asteroid belt: a representative swarm on random low-eccentricity orbits between 2.1 and 3.3 AU */
const belt=(()=>{ const R=rng(42), n=coarse?900:1600, list=[];
  for(let i=0;i<n;i++) list.push({a:2.1+R()*1.2,e:R()*0.18,i:Math.abs(gauss(R))*7*D2R,O:R()*TAU,w:R()*TAU,M0:R()*TAU});
  const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(n*3),3)); g.attributes.position.setUsage(THREE.DynamicDrawUsage);
  const p=new THREE.Points(g,new THREE.PointsMaterial({size:1.6,sizeAttenuation:false,color:0x8f8778,transparent:true,opacity:0.8,depthWrite:false}));
  p.frustumCulled=false; solar.add(p); return {list,p}; })();
const _e=new V3(), _s=new V3();
function updateBelt(ms){
  const d=(ms-J2000)/DAY, arr=belt.p.geometry.attributes.position;
  belt.list.forEach((o,i)=>{ const E=kepE(o.M0+GK*d/Math.pow(o.a,1.5),o.e); orient(o.a*(Math.cos(E)-o.e),o.a*Math.sqrt(1-o.e*o.e)*Math.sin(E),o.w,o.O,o.i,_e); toScene(_e,_s); arr.setXYZ(i,_s.x,_s.y,_s.z); });
  arr.needsUpdate=true;
  updateKuiper(d);
}

/* ---------- Edges of the solar system: Kuiper Belt, heliopause and the expected Oort Cloud ----------
   Each region is a glow drawn by a shader that measures how much of the shell a line of sight passes through,
   so it looks like a soft cloud from outside and a haze from inside. The Oort Cloud glows red: it is expected,
   not seen. */
const regionById={};
const ORIGIN=new V3();
function regionGlow(o,col,k,inner,flat,cyl){
  const m=new THREE.ShaderMaterial({
    uniforms:{uCam:{value:new V3()},uInner:{value:inner},uCyl:{value:cyl?1:0},uCol:{value:new THREE.Color(col)},uK:{value:0}},
    vertexShader:`#include <common>
#include <logdepthbuf_pars_vertex>
varying vec3 vL;
void main(){ vL=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
#include <logdepthbuf_vertex>
}`,
    fragmentShader:`#include <common>
#include <logdepthbuf_pars_fragment>
uniform vec3 uCam; uniform float uInner; uniform float uCyl; uniform vec3 uCol; uniform float uK; varying vec3 vL;
vec2 hit(vec3 o,vec3 d,float r){ float b=dot(o,d), c=dot(o,o)-r*r, h=b*b-c; if(h<0.0) return vec2(0.0); h=sqrt(h); return vec2(max(-b-h,0.0),max(-b+h,0.0)); }
vec2 hitCyl(vec3 o,vec3 d,float r){ vec2 p=o.xz, q=d.xz; float a=dot(q,q), b=dot(p,q), c=dot(p,p)-r*r;
  if(a<1e-8) return c<0.0?vec2(0.0,1e9):vec2(0.0);
  float h=b*b-a*c; if(h<0.0) return vec2(0.0); h=sqrt(h); return vec2(max((-b-h)/a,0.0),max((-b+h)/a,0.0)); }
void main(){
#include <logdepthbuf_fragment>
  vec3 d=normalize(vL-uCam); vec2 a=hit(uCam,d,1.0), b=uCyl>0.5?hitCyl(uCam,d,uInner):hit(uCam,d,uInner);
  float len=(a.y-a.x)-max(0.0,min(a.y,b.y)-max(a.x,b.x));   // the part of the line of sight inside the shell, less the hole
  float g=clamp(len*0.5,0.0,1.0);
  gl_FragColor=vec4(uCol*g*uK,1.0); }`,
    side:THREE.BackSide, transparent:true, blending:THREE.AdditiveBlending, depthWrite:false });
  const mesh=new THREE.Mesh(new THREE.SphereGeometry(1,64,40),m);
  mesh.scale.set(o.r1,o.r1*(flat||1),o.r1); mesh.frustumCulled=false; mesh.renderOrder=-2; solar.add(mesh);
  return {mesh,m,k};
}
const regionList=REGIONS.map(r=>{
  const o=Object.assign({kind:'region'},r), lo=r.lon*D2R, la=r.lat*D2R;
  o.pos=toScene(new V3(r.labelR*Math.cos(la)*Math.cos(lo),r.labelR*Math.cos(la)*Math.sin(lo),r.labelR*Math.sin(la)*(r.flat||1)),new V3());
  regionById[o.id]=o; return o; });
const rg={
  kuiper:regionGlow(regionById.kuiper,0x8fa6c4,0.35,30/50,0.16,true),   // a ring: the hole is a cylinder, so looking straight up from the planets shows nothing
  helio:regionGlow(regionById.helio,0x6fb2ff,0.34,90/120,1),
  oortIn:regionGlow(regionById.oortIn,0xff5a3c,0.55,2000/20000,0.6),
  oortOut:regionGlow(regionById.oortOut,0xff3f37,0.42,20000/100000,1)
};
// Kuiper Belt: a representative swarm. Most sit on calm orbits at 42 to 47.5 AU; some, like Pluto, at 39.4 AU; the rest spread from 30 to 50 AU
const kuiper=(()=>{ const R=rng(7), n=coarse?1200:2500, list=[];
  for(let i=0;i<n;i++){ const u=R(); let a,e,inc;
    if(u<0.62){ a=42+R()*5.5; e=R()*0.1; inc=Math.abs(gauss(R))*3; }
    else if(u<0.8){ a=39.4+(R()-0.5)*0.4; e=0.1+R()*0.2; inc=Math.abs(gauss(R))*10; }
    else { a=30+R()*20; e=R()*0.25; inc=Math.abs(gauss(R))*14; }
    list.push({a,e,i:inc*D2R,O:R()*TAU,w:R()*TAU,M0:R()*TAU}); }
  const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(n*3),3)); g.attributes.position.setUsage(THREE.DynamicDrawUsage);
  const p=new THREE.Points(g,new THREE.PointsMaterial({size:1.5,sizeAttenuation:false,color:0x9fb4cc,transparent:true,opacity:0.75,depthWrite:false}));
  p.frustumCulled=false; solar.add(p); return {list,p}; })();
function updateKuiper(d){
  const arr=kuiper.p.geometry.attributes.position;
  kuiper.list.forEach((o,i)=>{ const E=kepE(o.M0+GK*d/Math.pow(o.a,1.5),o.e); orient(o.a*(Math.cos(E)-o.e),o.a*Math.sqrt(1-o.e*o.e)*Math.sin(E),o.w,o.O,o.i,_e); toScene(_e,_s); arr.setXYZ(i,_s.x,_s.y,_s.z); });
  arr.needsUpdate=true;
}
// Oort Cloud: a sparse scatter of red points, thicker toward the plane in the inner part. Illustration only: none of these bodies has been seen
const oortPts=(()=>{ const R=rng(11), n=coarse?700:1600, pos=new Float32Array(n*3), v=new V3();
  for(let i=0;i<n;i++){ const inner=i<n*0.45, r0=inner?2000:20000, r1=inner?20000:100000;
    const r=Math.cbrt(r0*r0*r0+R()*(r1*r1*r1-r0*r0*r0)); v.set(gauss(R),gauss(R),gauss(R)).normalize().multiplyScalar(r); if(inner) v.y*=0.6;
    pos[i*3]=v.x; pos[i*3+1]=v.y; pos[i*3+2]=v.z; }
  const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(pos,3));
  const p=new THREE.Points(g,new THREE.PointsMaterial({size:1.4,sizeAttenuation:false,color:0xff7a66,transparent:true,opacity:0,depthWrite:false}));
  p.frustumCulled=false; solar.add(p); return p; })();
const smooth=(a,b,x)=>{ const t=Math.max(0,Math.min(1,(x-a)/(b-a))); return t*t*(3-2*t); };
const regionOn=o=>{ const d=fcam.position.length(); return state.regions&&d>=o.show[0]&&d<=o.show[1]; };
const _rc=new V3(), _rm=new THREE.Matrix4();
function updateRegions(dt){
  const dS=fcam.position.length(), on=state.regions;
  // fade by distance from the Sun, so a close look at a planet is never tinted
  const fade={kuiper:smooth(3,25,dS),helio:smooth(40,200,dS),oortIn:smooth(400,4000,dS),oortOut:smooth(1500,15000,dS)};
  for(const k in rg){ const R=rg[k], target=on?R.k*fade[k]:0;
    R.m.uniforms.uK.value+=(target-R.m.uniforms.uK.value)*(1-Math.exp(-dt*6)); R.mesh.visible=R.m.uniforms.uK.value>0.002;
    if(R.mesh.visible){ R.mesh.updateMatrixWorld(); _rc.copy(fcam.position).applyMatrix4(_rm.copy(R.mesh.matrixWorld).invert()); R.m.uniforms.uCam.value.copy(_rc); } }
  kuiper.p.visible=on;
  const op=on?0.85*smooth(600,6000,dS):0; oortPts.material.opacity+=(op-oortPts.material.opacity)*(1-Math.exp(-dt*6)); oortPts.visible=oortPts.material.opacity>0.01;
}

/* ---------- Solar flares ----------
   Each flare is drawn where the records put it on the Sun, as Earth saw it: a white-hot core and an arcade of
   glowing loops, like SDO's extreme-ultraviolet pictures, sized by class. It brightens to the peak minute and
   fades after the end. A flare with a recorded CME also sends out an expanding shell, like SOHO's coronagraph views.
   At fast clock speeds a flare is held on screen for about two seconds so it can be seen. */
const RESCALE_BEFORE=Date.UTC(2020,0,1);   // NOAA divided older GOES classes by 0.7 in 2020
const pd=s=>Date.parse(s.length<=16?s+':00Z':s+'Z');
const flares=FLARES.map(a=>{
  const f={kind:'flare',id:a[0],s:pd(a[1]),p:pd(a[2]),e:pd(a[3]),cls:a[4],ar:a[5],lat:a[6],lon:a[7],ps:a[8],ts:a[9],cme:a[10],note:a[11],
    pos:new V3(),nrm:new V3(),I:0,vis:false,built:null};
  f.n=parseFloat(f.cls.slice(1))*(f.cls[0]==='X'?1:f.cls[0]==='M'?0.1:0.01);
  f.n2=f.id==='carrington'||f.s>=RESCALE_BEFORE?f.n:f.n/0.7;   // on NOAA's current scale
  f.name=f.cls+' solar flare'; f.date=new Date(f.p).toISOString().slice(0,10);
  return f; });
const flareById=Object.fromEntries(flares.map(f=>[f.id,f]));
let arcGeo=null; const _fq=new THREE.Quaternion(), _fy=new V3(0,1,0);
function buildFlare(f){
  if(!arcGeo){ const pts=[]; for(let k=0;k<=24;k++){ const a=Math.PI*k/24; pts.push(new V3(-Math.cos(a),Math.sin(a)*0.85,0)); }
    arcGeo=new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),32,0.045,6,false); }
  const g=new THREE.Group(), arcs=[];
  const mats=[new THREE.MeshBasicMaterial({color:0xffcf6e,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false}),
              new THREE.MeshBasicMaterial({color:0x7fe9ff,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false})];
  for(let i=0;i<9;i++){ const m=new THREE.Mesh(arcGeo,mats[i%3===1?1:0]); const t=(i-4)/4;
    m.position.z=t*0.7; m.scale.setScalar(0.75+0.25*Math.cos(t*1.4)); m.rotation.y=t*0.12; g.add(m); arcs.push(m); }
  const core=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTex,color:0xfff4dc,blending:THREE.AdditiveBlending,depthWrite:false,depthTest:false,transparent:true}));
  core.renderOrder=6; solar.add(g); solar.add(core);
  let shell=null;
  if(f.cme){ const half=55*D2R;
    const m=new THREE.ShaderMaterial({uniforms:{uK:{value:0},uHalf:{value:half}},transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,
      vertexShader:`uniform float uHalf; varying float vT; varying vec3 vN; varying vec3 vV;
#include <common>
#include <logdepthbuf_pars_vertex>
void main(){ vT=acos(clamp(normal.y,-1.0,1.0))/uHalf; vec4 mv=modelViewMatrix*vec4(position,1.0); vN=normalize(normalMatrix*normal); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv;
#include <logdepthbuf_vertex>
}`,
      fragmentShader:`uniform float uK; varying float vT; varying vec3 vN; varying vec3 vV;
#include <common>
#include <logdepthbuf_pars_fragment>
void main(){
#include <logdepthbuf_fragment>
float rim=pow(1.0-abs(dot(normalize(vN),normalize(vV))),1.6); float edge=smoothstep(0.55,1.0,vT)*(1.0-smoothstep(0.93,1.0,vT));
float a=(0.18+0.55*rim+0.6*edge)*uK; gl_FragColor=vec4(vec3(0.85,0.92,1.0)*a,1.0); }`});
    shell=new THREE.Mesh(new THREE.SphereGeometry(1,48,18,0,TAU,0,half),m); shell.frustumCulled=false; solar.add(shell); }
  f.built={g,arcs,mats,core,shell}; return f.built;
}
const flareRate=()=>clk.play?Math.abs(RATES[clk.idx]):0;
function flareI(f,t,hold){
  const s=Math.min(f.s,f.p-hold), e=Math.max(f.e,f.p+hold), tail=e+Math.max(3600000,hold);
  if(t<s||t>tail) return 0;
  if(t<f.p) return 0.15+0.85*(t-s)/Math.max(1,f.p-s);
  if(t<e) return 1-0.45*(t-f.p)/Math.max(1,e-f.p);
  return 0.55*(1-(t-e)/(tail-e));
}
const flareOn=f=>state.flares&&f.vis&&f.I>0.04;
function updateFlares(){
  const sun=bodyByKey.sun, earth=bodyByKey.earth, t=clk.ms, hold=flareRate()*1000*2.2;
  const toE=_g.copy(earth.pos).sub(sun.pos); toE.y=0; toE.normalize();
  const camD=fcam.position.clone().sub(sun.pos);
  for(const f of flares){
    let I=state.flares?flareI(f,t,hold):0;
    const sel=selected===f; if(sel&&I<0.04&&Math.abs(t-f.p)<6*3600000) I=0.04;
    let cmeK=0, r=0;
    if(state.flares&&f.cme){ const t0=f.cme[2]?pd(f.cme[2]):f.s; if(t>=t0-600000){ r=sun.disp+Math.max(0,(t-t0)/1000)*f.cme[0]/AU_KM; cmeK=(t>=t0?1:0)*(1-smooth(1.2,1.9,r)); } }
    f.I=I;
    if(I<=0&&cmeK<=0){ if(f.built){ f.built.g.visible=false; f.built.core.visible=false; if(f.built.shell) f.built.shell.visible=false; } f.vis=false; continue; }
    const b=f.built||buildFlare(f);
    f.nrm.copy(toE).applyAxisAngle(_fy,f.lon*D2R).multiplyScalar(Math.cos(f.lat*D2R)).addScaledVector(_fy,Math.sin(f.lat*D2R)).normalize();
    f.pos.copy(sun.pos).addScaledVector(f.nrm,sun.disp*1.01);
    const k=szOf(f), size=sun.disp*(0.05+0.035*Math.log10(1+f.n2))*k;
    b.g.visible=I>0; b.g.position.copy(f.pos); _fq.setFromUnitVectors(_fy,f.nrm); b.g.quaternion.copy(_fq); b.g.rotateY(f.lat*0.03);
    b.g.scale.setScalar(size*(0.6+0.4*Math.min(1,I*1.5)));
    b.mats[0].opacity=Math.min(1,I*1.3); b.mats[1].opacity=Math.min(0.8,I*0.9);
    const facing=f.nrm.dot(_t.copy(camD).normalize());
    b.core.visible=I>0.02&&facing>-0.12; b.core.position.copy(sun.pos).addScaledVector(f.nrm,sun.disp*1.03);
    b.core.scale.setScalar(sun.disp*(0.16+0.16*Math.log10(1+f.n2))*k*Math.pow(I,0.7)); b.core.material.opacity=Math.min(1,I*1.4)*smooth(-0.12,0.15,facing);
    if(b.shell){ b.shell.visible=cmeK>0.002; if(b.shell.visible){ b.shell.position.copy(sun.pos); _fq.setFromUnitVectors(_fy,f.nrm); b.shell.quaternion.copy(_fq); b.shell.scale.setScalar(r); b.shell.material.uniforms.uK.value=cmeK*(0.55+0.45*(1-smooth(0.2,1.2,r))); } }
    f.vis=true;
  }
}

/* ---------- Space launches ----------
   Each listed launch flashes at its pad on Earth's globe on its date, with a trail climbing and bending east.
   Craft that left Earth then follow a simplified path to their target, timed by a typical trip length.
   The light layer adds a faint flash for every orbital launch attempt in McDowell's GCAT, counted per year
   and per launching country, spread evenly through each year, with a running count under the clock. */
const LSITES={bk15:[45.92,63.34,'Baikonur'],bk81:[46.07,62.98,'Baikonur'],cc26:[28.44,-80.57,'Cape Canaveral'],cc41:[28.58,-80.58,'Cape Canaveral'],
  k39a:[28.61,-80.60,'Kennedy Space Center'],k39b:[28.63,-80.62,'Kennedy Space Center'],wc:[19.61,110.95,'Wenchang'],kou:[5.24,-52.77,'Kourou, French Guiana'],
  tng:[30.40,130.97,'Tanegashima'],uch:[31.25,131.08,'Uchinoura'],xc:[28.25,102.03,'Xichang'],shar:[13.72,80.23,'Sriharikota'],
  pal:[31.88,34.68,'Palmachim'],sem:[35.23,53.92,'Semnan'],mah:[-39.26,177.86,'Mahia'],naro:[34.43,127.53,'Naro'],smk:[-2.94,40.21,'San Marco platform'],
  soh:[39.66,124.71,'Sohae'],sb:[25.9875,-97.1864,'Starbase, Texas'],woo:[-30.95,136.50,'Woomera'],alc:[-2.37,-44.40,'Alcântara'],sea:[0,-154,'Sea Launch, Pacific'],ple:[62.93,40.57,'Plesetsk']};
const STATE_SITE={US:'cc41',SU:'bk15',RU:'bk81',J:'tng',CN:'xc',F:'kou','I-ESA':'kou',IN:'shar',IL:'pal',IR:'sem',NZ:'mah',KR:'naro',I:'smk',KP:'soh','I-ELDO':'woo',UK:'woo',D:'kou',CYM:'sea',BR:'alc',AU:'woo'};
const DEST_NAME={earth:'Earth orbit',moon:'The Moon',venus:'Venus',mars:'Mars',mercury:'Mercury',jupiter:'Jupiter',saturn:'Saturn',neptune:'The outer planets',pluto:'Pluto and the Kuiper Belt',
  sun:'Close to the Sun',l1:'Sun–Earth L1',l2:'Sun–Earth L2',helio:'Orbit round the Sun',ast:'Asteroids',comet:'Comets'};
const OUTCOME={s:'Success',p:'Partly successful',f:'Failed',x:'Did not leave Earth orbit',u:'Not stated in the source list'};
const CRUISE_D={moon:4,l1:100,l2:30,sun:100,helio:180,venus:120,mercury:180,mars:200,comet:300,ast:600,jupiter:700,saturn:2300,neptune:4400,pluto:3460};
const GEO_DEST={moon:1,l1:1,l2:1};
const LCOL={earth:'#ffd27a',moon:'#e6e6ee',venus:'#f0d79a',mercury:'#c9c2b8',mars:'#ff9a6a',jupiter:'#e8c49a',saturn:'#f1dca6',neptune:'#7f9cff',pluto:'#d9bf9f',
  sun:'#ffcf6e',l1:'#ffe39a',l2:'#c9a8ff',helio:'#ffe39a',ast:'#f0dcae',comet:'#9ff3e0'};
function agencySite(ag,t){ const a=ag.split(/[ /(]/)[0], y=new Date(t).getUTCFullYear();
  if(a==='USSR') return 'bk15'; if(a==='Russia') return 'bk81'; if(a==='Japan') return y<2003?'uch':'tng'; if(a==='China') return y<2016?'xc':'wc';
  if(a==='India') return 'shar'; if(a==='ESA'||a==='France') return 'kou'; if(a==='UAE') return 'tng'; return 'cc41'; }
const launches=LAUNCHES.map(a=>{
  const timed=a[1].length>10, t=Date.parse(timed?a[1]+(a[1].length===16?':00':'')+'Z':a[1]+'T12:00:00Z');
  const L={kind:'launch',id:a[0],t,timed,name:a[2],ag:a[3],dest:a[4],o:a[5],desc:a[6],rocket:a[7],siteTxt:a[8],sk:a[9]||agencySite(a[3],t),page:a[10],craftId:a[11],
    ms:!!a[7],pos:new V3(),I:0,f:-1,vis:false,cruising:false,fl:typeof FLIGHTS!=='undefined'&&FLIGHTS[a[0]]||null};
  L.craft=L.craftId?crafts.find(c=>c.id===L.craftId):null;
  L.goes=L.dest!=='earth'&&L.o!=='x';
  L.cruise=L.fl&&L.fl.dep&&L.fl.dep.arr?Date.parse(L.fl.dep.arr)-t:(CRUISE_D[L.dest]||0)*DAY;
  L.date=new Date(t).toISOString().slice(0,10);
  return L; });
launches.sort((a,b)=>a.t-b.t);
const launchById=Object.fromEntries(launches.map(L=>[L.id,L]));
const lT=launches.map(L=>L.t);
const lowerBound=(arr,x)=>{ let lo=0,hi=arr.length; while(lo<hi){ const m=(lo+hi)>>1; if(arr[m]<x) lo=m+1; else hi=m; } return lo; };
// GCAT layer: one event per orbital launch attempt, spread evenly through its year for each launching state
const GCAT_END=Date.UTC(2026,10,16);   // GCAT update of 19 Nov 2026 lists launches to 15 Nov 2026
const gcatYear=y=>{ const y0=Date.UTC(y,0,1); return [y0,(y===2026?GCAT_END:Date.UTC(y+1,0,1))-y0]; };
const gcatEv=[];
for(const [ys,list] of Object.entries(GCAT_STATES)){ const [y0,len]=gcatYear(+ys); for(const [code,n] of list){ for(let k=0;k<n;k++) gcatEv.push([y0+(k+0.5)/n*len,STATE_SITE[code]||'cc41',code]); } }
gcatEv.sort((a,b)=>a[0]-b[0]); const gT=gcatEv.map(e=>e[0]);
function gcatCount(t){ let a=0,s=0; for(const [y,n,ok] of GCAT_YEARS){ const [y0,len]=gcatYear(y); if(t>=y0+len){ a+=n; s+=ok; } else if(t>y0){ const f=(t-y0)/len; a+=n*f; s+=ok*f; } } return [Math.floor(a),Math.floor(s)]; }
// site positions on the globe; the planet textures are painted, so the pad is placed by latitude and longitude on the sphere
const _lv=new V3(), _lu=new V3(), _le=new V3(), _lp=new V3(), _lq=new V3();
function siteWorld(sk,out,up,east){
  const s=LSITES[sk]||LSITES.cc41, th=(90-s[0])*D2R, ph=(s[1]+180)/360*TAU, earth=bodyByKey.earth;
  earth.group.updateMatrixWorld(true);
  out.set(-Math.cos(ph)*Math.sin(th),Math.cos(th),Math.sin(ph)*Math.sin(th)); earth.mesh.localToWorld(out);
  if(up){ up.copy(out).sub(earth.pos).normalize();
    if(east){ _lq.set(0,1,0); earth.mesh.localToWorld(_lq).sub(earth.pos).normalize(); east.crossVectors(_lq,up).normalize(); } }
  return out;
}
// cruise path: prograde arc from Earth to where the target is after a typical trip time (simplified)
const _ce=new V3(), _ct=new V3(), _cm=new V3();
function cruiseEnds(L){
  if(L.ends) return L.ends;
  const t1=L.t+L.cruise, e0=planetEcl('earth',Tof(L.t),new V3());
  let b=null, geo=false;
  if(GEO_DEST[L.dest]){ geo=true;
    if(L.dest==='moon') b=moonEcl(t1,new V3());
    else { const e1=planetEcl('earth',Tof(t1),new V3()).normalize(); b=e1.multiplyScalar(L.dest==='l1'?-0.01:0.01); }
  } else if(ELEMENTS[L.dest]) b=planetEcl(L.dest,Tof(t1),new V3());
  else { const r={sun:0.3,helio:1.06,ast:2.5,comet:0.9}[L.dest]||1.2, da={sun:100,helio:100,ast:160,comet:120}[L.dest]||120, l=Math.atan2(e0.y,e0.x)+da*D2R; b=new V3(r*Math.cos(l),r*Math.sin(l),0); }
  return L.ends={e0,b,geo};
}
function cruisePos(L,f,out){
  const E=cruiseEnds(L), earth=bodyByKey.earth, s=f*f*(3-2*f)*0.35+f*0.65;
  if(E.geo){ const k=S.scale>1?Math.max(1,S.scale/12):1, rb=Math.hypot(E.b.x,E.b.y)*k, lb=Math.atan2(E.b.y,E.b.x), ra=earth.disp*1.05, la=lb-Math.PI/2;
    const r=ra+(rb-ra)*f, l=la+(Math.PI/2)*s; _cm.set(r*Math.cos(l),r*Math.sin(l),E.b.z*k*f); return toScene(_cm,out).add(earth.pos); }
  const A=E.e0, B=E.b, ra=Math.hypot(A.x,A.y), rb=Math.hypot(B.x,B.y), la=Math.atan2(A.y,A.x); let dl=Math.atan2(B.y,B.x)-la; while(dl<0) dl+=TAU;
  const r=ra+(rb-ra)*f, l=la+dl*s; _cm.set(r*Math.cos(l),r*Math.sin(l),A.z+(B.z-A.z)*f); return toScene(_cm,out);
}
// drawing pools
const LF=16, LC=24, LTP=18, LCP=72;
const lFlash=[], lAsc=[], lPath=[];
for(let i=0;i<LF;i++){
  const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTex,color:0xffe2b0,blending:THREE.AdditiveBlending,depthWrite:false,depthTest:false,transparent:true}));
  sp.renderOrder=7; sp.visible=false; solar.add(sp); lFlash.push(sp);
  const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(LTP*3),3)); g.attributes.position.setUsage(THREE.DynamicDrawUsage);
  const ln=new THREE.Line(g,new THREE.LineBasicMaterial({color:0xffb46a,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false})); ln.frustumCulled=false; ln.visible=false; solar.add(ln); lAsc.push(ln);
}
for(let i=0;i<LC;i++){
  const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(LCP*3),3)); g.attributes.position.setUsage(THREE.DynamicDrawUsage);
  const ln=new THREE.Line(g,new THREE.LineBasicMaterial({color:0xffffff,transparent:true,opacity:0.55,depthWrite:false})); ln.frustumCulled=false; ln.visible=false; solar.add(ln); lPath.push(ln);
}
const lHeads=markerCloud(LC,7,new Array(LC).fill('#ffffff'));
const GN=64, gFlash=markerCloud(GN,5,new Array(GN).fill('#ffc78a'));
const launchRate=()=>clk.play?Math.abs(RATES[clk.idx]):0;
const launchOn=L=>state.launches&&L.vis;
let lastLaunchSel=null;
function updateLaunches(){
  const t=clk.ms, rate=launchRate(), W=Math.max(15*60000,rate*1000*2.2), earth=bodyByKey.earth, on=state.launches&&state.mode==='solar';
  for(const L of launches){ L.vis=false; L.cruising=false; L.I=0; }
  // flashes and ascent trails: the most recent launches inside the window
  let n=0;
  if(on){
    const hi=lowerBound(lT,t+1), act=[];
    for(let i=hi-1;i>=0&&act.length<LF;i--){ if(t-lT[i]>W) break; act.push(launches[i]); }
    if(selected&&selected.kind==='launch'&&!act.includes(selected)&&Math.abs(t-selected.t)<6*3600000) act.push(selected);
    for(const L of act.slice(0,LF)){
      const p=Math.max(0,Math.min(1,(t-L.t)/W)), I=t<L.t?0.25:(1-p)*(p<0.06?0.6+p/0.06*0.4:1);
      L.I=Math.max(I,selected===L?0.25:0);
      siteWorld(L.sk,L.pos,_lu,_le);
      const sp=lFlash[n], ln=lAsc[n]; n++;
      const camD=fcam.position.distanceTo(L.pos), facing=_lu.dot(_lv.copy(fcam.position).sub(L.pos).normalize());
      sp.visible=L.I>0.01; sp.position.copy(L.pos).addScaledVector(_lu,earth.disp*0.02);
      sp.scale.setScalar(Math.max(earth.disp*0.3,camD*0.03)*(0.45+0.55*L.I)*szOf(L)); sp.material.opacity=Math.min(1,L.I*1.3)*smooth(-0.35,0.1,facing);
      const h=earth.disp*0.9*Math.max(0.04,p), arr=ln.geometry.attributes.position;
      for(let k=0;k<LTP;k++){ const s=k/(LTP-1); _lp.copy(L.pos).addScaledVector(_lu,h*s).addScaledVector(_le,h*1.3*s*s); arr.setXYZ(k,_lp.x,_lp.y,_lp.z); }
      arr.needsUpdate=true; ln.visible=t>=L.t&&!L.fl; ln.material.opacity=Math.min(1,(1-p)*1.2+0.15);
      L.vis=true;
    }
  }
  for(let i=n;i<LF;i++){ lFlash[i].visible=false; lAsc[i].visible=false; }
  // cruise paths
  let m=0; const hs=lHeads.geometry.attributes.position, hz=lHeads.geometry.attributes.size, hc=lHeads.geometry.attributes.color;
  if(on){
    const hold=rate*1000*1.5, act=[];
    const hi=lowerBound(lT,t+1);
    for(let i=hi-1;i>=0&&act.length<LC;i--){ const L=launches[i]; if(!L.goes||L.craft||(L.fl&&GEO_DEST[L.dest])) continue; if(t-L.t<=L.cruise+hold) act.push(L); else if(t-L.t>40*365.25*DAY) break; }
    const sel=selected&&selected.kind==='launch'&&selected.goes&&!selected.craft&&!(selected.fl&&GEO_DEST[selected.dest])?selected:null;
    if(sel&&!act.includes(sel)&&t>=sel.t){ if(act.length>=LC) act.pop(); act.push(sel); }
    for(const L of act){
      const f=Math.min(1,(t-L.t)/L.cruise), arr=lPath[m].geometry.attributes.position, steps=Math.max(2,Math.ceil(f*(LCP-1)));
      for(let k=0;k<LCP;k++){ cruisePos(L,Math.min(k,steps-1)/(LCP-1)*(f*(LCP-1)/Math.max(1,steps-1)),_lp); arr.setXYZ(k,_lp.x,_lp.y,_lp.z); }
      arr.needsUpdate=true;
      const fade=f<1?1:Math.max(0,1-(t-L.t-L.cruise)/Math.max(1,hold)), keep=L===sel?1:fade;
      const ln=lPath[m]; ln.visible=keep>0.02; ln.material.color.set(LCOL[L.dest]||'#ffffff'); ln.material.opacity=(L===sel?0.9:0.5)*Math.max(keep,L===sel?1:0);
      cruisePos(L,f,L.pos); hs.setXYZ(m,L.pos.x,L.pos.y,L.pos.z); hz.setX(m,keep>0.02?7*szOf(L)*(L===sel?1.5:1):0);
      const c=new THREE.Color(LCOL[L.dest]||'#ffffff'); hc.setXYZ(m,c.r,c.g,c.b);
      L.cruising=keep>0.02; L.f=f; if(L.cruising) L.vis=true;
      m++;
    }
  }
  for(let i=m;i<LC;i++){ lPath[i].visible=false; hz.setX(i,0); }
  hs.needsUpdate=true; hz.needsUpdate=true; hc.needsUpdate=true;
  // GCAT light layer
  const gp=gFlash.geometry.attributes.position, gs=gFlash.geometry.attributes.size; let q=0;
  if(on){ const W2=Math.max(30*60000,rate*1000*0.6), hi=lowerBound(gT,t+1);
    for(let i=hi-1;i>=0&&q<GN;i--){ const e=gcatEv[i], age=t-e[0]; if(age>W2) break;
      siteWorld(e[1],_lp,_lu); _lp.addScaledVector(_lu,earth.disp*0.03); gp.setXYZ(q,_lp.x,_lp.y,_lp.z); gs.setX(q,(3+5*(1-age/W2))*szOf({kind:'gcat'})); q++; } }
  for(let i=q;i<GN;i++) gs.setX(i,0);
  gp.needsUpdate=true; gs.needsUpdate=true; gFlash.visible=on; lHeads.visible=on;
  updateFlights();
}
/* ---------- Flights of the milestone launches ----------
   The rocket, built from its real design (rockets.js), flies the path from flights.js: the real pad and heading, staging at
   the sourced moments, the parking orbit, the departure burn and the transfer. Positions are Earth-centred and inertial and
   are drawn in the same enlarged scale as the satellites; beyond them the scale eases into the one the Moon is drawn at,
   so a Moon transfer ends on the drawn Moon. */
const FLN=3, FLP=3000, flLines=[], flModels={}, _flq=new THREE.Quaternion(), _fa=new V3(), _fb=new V3(), _fc=new V3(), _fo={}, _fe=new V3();
for(let i=0;i<FLN;i++){ const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(FLP*3),3)); g.attributes.position.setUsage(THREE.DynamicDrawUsage);
  const ln=new THREE.Line(g,new THREE.LineBasicMaterial({color:0xffffff,transparent:true,opacity:0.8,depthWrite:false})); ln.frustumCulled=false; ln.visible=false; ln.renderOrder=5; solar.add(ln); flLines.push(ln); }
const e2q=(v,k)=>[v.x*k, (v.y*Math.cos(OBL)-v.z*Math.sin(OBL))*k, (v.y*Math.sin(OBL)+v.z*Math.cos(OBL))*k];
const FLENV={gst:ms=>SAT.gstime(new Date(ms)), moon:ms=>e2q(moonEcl(ms,new V3()),AU_KM), away:ms=>e2q(planetEcl('earth',Tof(ms),new V3()).normalize(),1)};
function flightOf(L){ if(!L.fl) return null; if(!L.R){ try{ L.R=FLY.build(L.fl,L.t,LSITES[L.sk]||LSITES.cc41,FLENV); }catch(e){ L.fl=null; return null; } } return L.R; }
// drawn distance from Earth's centre, in scene units, for a true distance r km
let flQ=1, flRM=384400;
function flDisp(r){ const sd=satDisp(r); if(S.scale<=1) return sd; const k=Math.max(1,S.scale/12);
  if(r>=flRM) return r/AU_KM*k; const w=smooth(0.35*flRM,flRM,r); return sd*(1+(flQ-1)*w); }
function flScene(p,out){ const r=Math.hypot(p[0],p[1],p[2])||1, d=flDisp(r)/r; return out.set(p[0]*d,p[2]*d,-p[1]*d).applyQuaternion(_flq).add(bodyByKey.earth.pos); }
function flDir(p,out){ return out.set(p[0],p[2],-p[1]).applyQuaternion(_flq).normalize(); }
const DROP_WITH={lvsa:'s1'};
function flDrops(L,R){ if(R.drops) return R.drops; const d={};
  for(const e of L.fl.ev){ if(e[2]&&typeof e[0]==='number'&&d[e[2]]==null) d[e[2]]=e[0]; }
  if(L.fl.dropMore) for(const [t,ids] of Object.entries(L.fl.dropMore)) for(const id of ids) d[id]=+t;
  if(L.fl.dropAtDep&&R.tDep!=null) d[L.fl.dropAtDep]=R.tDep+((L.fl.dep&&L.fl.dep.dur)||0)+600;
  for(const [a,b] of Object.entries(DROP_WITH)) if(d[a]==null&&d[b]!=null) d[a]=d[b];
  return R.drops=d; }
function flModel(L){ if(flModels[L.id]) return flModels[L.id]; if(typeof ROCKETS==='undefined'||!ROCKETS.LIST[L.fl.rk]) return null;
  const g=ROCKETS.build(L.fl.rk,{variant:L.fl.v,date:new Date(L.t).toISOString().slice(0,10)}); g.userData.size=g.userData.height;
  const root=new THREE.Group(); root.add(g); root.userData=g.userData; root.visible=false; solar.add(root);
  const fire=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTex,color:0xffb060,blending:THREE.AdditiveBlending,depthWrite:false,transparent:true}));
  fire.scale.setScalar(g.userData.height*0.35); fire.position.y=-g.userData.height*0.12; root.add(fire);
  const ret=new THREE.Group(); ret.visible=false; solar.add(ret);
  for(const s of g.userData.stages) s.home=s.obj.map(o=>({o,p:o.parent,y:o.position.y}));
  return flModels[L.id]={root,g,fire,ret}; }
const flActive=[];
function updateFlights(){
  const t=clk.ms, earth=bodyByKey.earth, on=state.launches&&state.mode==='solar', rate=launchRate(), hold=Math.max(30*60000,rate*1000*1.5);
  earth.tiltG.getWorldQuaternion(_flq);
  if(on){ const m=moonEcl(t,_fe); flRM=_fe.length()*AU_KM; flQ=(flRM/AU_KM*Math.max(1,S.scale/12))/satDisp(flRM); }
  flActive.length=0;
  if(on){ const near=fcam.position.distanceTo(earth.pos)<earth.disp*400;
    for(const L of launches){ if(!L.fl||t<L.t-20*60000) continue; if(L.t>t+20*60000) continue;
      const R=flightOf(L); if(!R) continue; if(t>L.t+R.tEnd*1000+hold) continue;
      if(near||selected===L) flActive.push(L); }
    flActive.sort((a,b)=>(b===selected)-(a===selected)||b.t-a.t); flActive.length=Math.min(flActive.length,FLN); }
  for(const id in flModels){ const M=flModels[id]; if(!flActive.some(L=>L.id===id)){ M.root.visible=false; M.ret.visible=false; } }
  flLines.forEach((ln,i)=>{ if(i>=flActive.length) ln.visible=false; });
  flActive.forEach((L,i)=>{
    const R=L.R, tf=(t-L.t)/1000, ln=flLines[i], arr=ln.geometry.attributes.position;
    // the path flown so far
    const T=R.sT; let n=lowerBound(T,Math.min(tf,R.tEnd)); const stride=Math.max(1,Math.ceil(n/(FLP-2))); let k=0;
    for(let j=0;j<n;j+=stride){ flScene(R.sP[j],_fa); arr.setXYZ(k++,_fa.x,_fa.y,_fa.z); }
    R.at(Math.max(0,Math.min(tf,R.tEnd)),_fo); flScene(_fo.r,_fa); arr.setXYZ(k++,_fa.x,_fa.y,_fa.z);
    ln.geometry.setDrawRange(0,k); arr.needsUpdate=true; ln.visible=tf>0&&k>1;
    const fade=tf>R.tEnd?Math.max(0,1-(tf-R.tEnd)*1000/hold):1;
    ln.material.color.set(LCOL[L.dest]||'#ffffff'); ln.material.opacity=(selected===L?0.95:0.6)*fade;
    // where the craft is now
    R.at(Math.min(tf,R.tEnd),_fo); flScene(_fo.r,L.pos); L.fs=_fo.phase; L.fh=_fo.h; L.fv=_fo.spd; L.ftf=tf;
    L.vis=fade>0.02; L.cruising=tf>0&&fade>0.02; L.I=Math.max(L.I,tf<0?0.25:0.6*fade); L.f=Math.min(1,Math.max(0,tf/R.tEnd));
    // the rocket
    const M=flModel(L); if(!M) return;
    const show=fade>0.02&&_fo.phase!=='end'&&state.models!==false;
    M.root.visible=show; if(!show){ M.ret.visible=false; return; }
    flDir(_fo.dir||_fo.r,_fb); flDir(_fo.r,_fc);
    orientModel(M.root,L.pos,_fb,_fc); const sz=modelScale(M.root,L,L.pos,earth.disp*0.05);
    const burning=tf>=0&&(tf<=R.tIns||(_fo.phase==='burn')||(L.fl.dep&&L.fl.dep.to!=='moon'&&L.fl.dep.to!=='l2'&&R.tDep!=null&&tf>=R.tDep&&tf<=R.tDep+120)||(L.fl.dep&&!L.fl.burns&&R.tDep===R.tIns&&tf<=R.tIns));
    M.fire.visible=burning; if(burning) M.fire.material.opacity=0.65+0.35*Math.sin(t*0.05);
    // staging: parts fall away behind the rocket and vanish; boosters that fly home are drawn on their way back to the pad
    const drops=flDrops(L,R), ret=L.fl.ret; let retOn=false;
    for(const s of M.g.userData.stages){ const td=drops[s.id];
      const back=ret&&ret.stage===s.id&&tf>=ret.sep&&tf<=ret.land+30;
      for(const h of s.home){ if(back){ if(h.o.parent!==M.ret) M.ret.add(h.o); } else if(h.o.parent!==h.p) h.p.add(h.o); }
      if(back){ retOn=true; for(const h of s.home){ h.o.visible=true; h.o.position.y=h.y; } continue; }
      for(const h of s.home){ if(td==null||tf<td){ h.o.visible=true; h.o.position.y=h.y; } else { const dt=tf-td; h.o.visible=dt<25; h.o.position.y=h.y-6*dt*dt; } } }
    M.ret.visible=retOn&&M.root.visible;
    if(retOn){ // from where it separated back to the pad, as a smooth arc fixed to the turning Earth
      const g0=FLENV.gst(L.t+ret.sep*1000), gn=FLENV.gst(t), a={}; R.at(ret.sep,a);
      const k2=Math.max(0,Math.min(1,(tf-ret.sep)/(ret.land-ret.sep))), s=k2*k2*(3-2*k2);
      const sep=[a.r[0],a.r[1],a.r[2]], pad=R.at(0), hS=Math.hypot(...sep)-FLY.RE;
      const rotz=(v,gg)=>[v[0]*Math.cos(gg)-v[1]*Math.sin(gg),v[0]*Math.sin(gg)+v[1]*Math.cos(gg),v[2]];
      const sepE=rotz(sep,-g0), padE=rotz(pad,-FLENV.gst(L.t)), u=[0,0,0]; for(let j=0;j<3;j++) u[j]=sepE[j]/Math.hypot(...sepE)*(1-s)+padE[j]/Math.hypot(...padE)*s;
      const h=hS*(1-s)+hS*0.6*4*s*(1-s), ul=Math.hypot(...u), p=rotz(u.map(x=>x/ul*(FLY.RE+Math.max(0,h))),gn);
      flScene(p,_fa); flDir(p,_fc); orientModel(M.ret,_fa,_fc,_fb); M.ret.scale.copy(M.root.scale); }
  });
}

const lchEl=$('#cLch');
let lchTxt='';
function updateLaunchCount(){
  const show=state.launches&&state.mode==='solar'&&clk.ms>=Date.UTC(1957,9,4);
  let s='';
  if(show){ const [a,ok]=gcatCount(clk.ms); s=a.toLocaleString('en-US')+' orbital launch attempts so far · '+ok.toLocaleString('en-US')+' reached orbit'+(clk.ms>GCAT_END?' (count stops 15 Nov 2026)':''); }
  if(s!==lchTxt){ lchTxt=s; lchEl.textContent=s; lchEl.hidden=!s; }
}

/* ---------- Tracked objects in Earth orbit ----------
   Element sets from CelesTrak, propagated with SGP4 (satellite.js). The file asks CelesTrak for fresh sets when it opens
   (at most once every 2 hours, as CelesTrak asks), then tries a GitHub mirror of CelesTrak, and otherwise uses the
   snapshot built in. Each object is drawn round Earth in the same enlarged scale as Earth; heights above 2,000 km are
   squeezed so the geostationary ring sits inside the Moon's drawn orbit. */
const ORB_CATS=[['t','Space stations','#ffffff'],['s','Starlink','#86b4ff'],['m','Other large constellations','#b9a2ff'],['v','Navigation satellites','#7fffc4'],
  ['g','Geostationary satellites','#ffd27a'],['o','Other satellites','#9ff3e0'],['d','Debris from four break-ups','#ff8f7f']];
const ORB_NAME=Object.fromEntries(ORB_CATS.map(c=>[c[0],c[1]]));
const DEB_NAME={d1:'Fengyun-1C debris (2007 anti-satellite test)',d2:'Cosmos 2251 debris (2009 collision)',d3:'Iridium 33 debris (2009 collision)',d4:'Cosmos 1408 debris (2021 anti-satellite test)'};
const SAT_SRC={snap:'the snapshot built into this file, read from a GitHub mirror of CelesTrak on 11 Dec 2026',ct:'CelesTrak, fetched when this page opened',gh:'a GitHub mirror of CelesTrak, fetched when this page opened'};
const satSet={src:'snap',fetched:Date.parse(TLE_SNAP.fetched+'T00:00:00Z'),recs:TLE_SNAP.data.split('\n'),parsed:0,list:[],byId:{},ready:false};
const RE_KM=6378.137;
const SAT_FRIENDLY={'25544':'International Space Station (ISS)','48274':'Tiangong space station','20580':'Hubble Space Telescope','25867':'Chandra X-ray Observatory','60133':'GOES 19 weather satellite'};
const epochMs=ep=>{ const y=+ep.slice(0,2), d=+ep.slice(2); return Date.UTC(y<57?2000+y:1900+y,0,1)+(d-1)*DAY; };
function satFromRec(r){
  const [id,c,n,ep,bs,inc,raan,ecc,argp,M,nn]=r.split('|');
  const l1='1 '+id+'U'+' '.repeat(10)+ep+'  .00000000  00000+0 '+bs.padStart(8)+' 0  9990';
  const l2='2 '+id+' '+inc.padStart(8)+' '+raan.padStart(8)+' '+ecc+' '+argp.padStart(8)+' '+M.padStart(8)+' '+nn.padStart(11);
  const rec=SAT.twoline2satrec(l1,l2), cat=c[0]==='d'?'d':c;
  const name=SAT_FRIENDLY[id]||(c==='s'?'STARLINK-'+n:c[0]==='d'?DEB_NAME[c].split(' (')[0]:n);
  return {kind:'sat',id,cat,sub:c,name,rec,ep:epochMs(ep),inc:+inc,n:+nn,ecc:+('0.'+ecc),eci:new V3(),pos:new V3(),ok:false,t:-1};
}
function tleToRecs(txt,cat){
  const L=txt.split(/\r?\n/), out=[];
  for(let i=0;i+2<L.length;i++){ const a=L[i+1], b=L[i+2]; if(!a.startsWith('1 ')||!b.startsWith('2 ')) continue;
    const id=a.slice(2,7).trim().padStart(5,'0'), nm=L[i].trim();
    let c=cat||(nm.startsWith('STARLINK')?'s':/^(ONEWEB|KUIPER|QIANFAN|HULIANWANG|GUOWANG)/.test(nm)?'m':(+b.slice(52,63)>0.9&&+b.slice(52,63)<1.1)?'g':'o');
    out.push([id,c,c==='s'?nm.replace('STARLINK-',''):c[0]==='d'?'':nm.replace(/\|/g,'/'),a.slice(18,32),a.slice(53,61).trim(),b.slice(8,16).trim(),b.slice(17,25).trim(),b.slice(26,33),b.slice(34,42).trim(),b.slice(43,51).trim(),b.slice(52,63).trim()].join('|')); i+=2; }
  return out;
}
// fetch fresh sets once, without blocking anything; any failure keeps the built-in snapshot
const SAT_CACHE='ue-tle-v1', SAT_GROUPS=[['stations','t'],['active',null],['fengyun-1c-debris','d1'],['cosmos-2251-debris','d2'],['iridium-33-debris','d3'],['cosmos-1408-debris','d4']];
let satFetchState='idle';
async function fetchSats(){
  if(satFetchState!=='idle') return; satFetchState='busy';
  try{ const c=JSON.parse(localStorage.getItem(SAT_CACHE)||'null'); if(c&&Date.now()-c.at<2*3600000&&c.recs&&c.recs.length>1000){ useRecs(c.recs,c.src,c.at); satFetchState='done'; return; } }catch(e){}
  const get=async(url)=>{ const ctl=typeof AbortController!=='undefined'?new AbortController():null, to=setTimeout(()=>ctl&&ctl.abort(),12000);
    try{ const r=await fetch(url,ctl?{signal:ctl.signal}:{}); if(!r.ok) throw new Error(r.status); return await r.text(); } finally{ clearTimeout(to); } };
  for(const [src,base] of [['ct',g=>'https://celestrak.org/NORAD/elements/gp.php?GROUP='+g+'&FORMAT=tle'],['gh',g=>'https://raw.githubusercontent.com/satvisorcom/satvisor-data/HEAD/celestrak/tle/'+g+'.tle']]){
    try{ const texts=await Promise.all(SAT_GROUPS.map(([g])=>get(base(g))));
      const seen=new Set(), recs=[];
      texts.forEach((t,i)=>{ for(const r of tleToRecs(t,SAT_GROUPS[i][1])){ const id=r.slice(0,5); if(seen.has(id)) continue; seen.add(id); recs.push(r); } });
      if(recs.length<1000) throw new Error('too few');
      useRecs(recs,src,Date.now()); try{ localStorage.setItem(SAT_CACHE,JSON.stringify({at:Date.now(),src,recs})); }catch(e){}
      satFetchState='done'; return;
    }catch(e){}
  }
  satFetchState='failed';
}
function satGet(id){ if(satSet.byId[id]) return satSet.byId[id]; const r=satSet.recs.find(x=>x.startsWith(id+'|')); if(!r) return null; const s=satFromRec(r); s.i=-1; satSet.byId[id]=s; return s; }
function useRecs(recs,src,at){ const was=satSet.ready; Object.assign(satSet,{src,fetched:at,recs,parsed:0,list:[],byId:{},ready:false}); satSel=selected&&selected.kind==='sat'?selected.id:null; if(was) satNeedsBuffers=true; }
// drawing
let satPts=null, satNeedsBuffers=true, satCursor=0, satSel=null, satKey='';
function satBuffers(){
  const n=satSet.recs.length, g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(n*3),3)); g.attributes.position.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('color',new THREE.BufferAttribute(new Float32Array(n*3),3)); g.setAttribute('size',new THREE.BufferAttribute(new Float32Array(n),1)); g.attributes.size.setUsage(THREE.DynamicDrawUsage);
  const m=new THREE.ShaderMaterial({uniforms:{uPR:{value:PR},uA:{value:1},uBig:{value:1}},vertexColors:true,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,
    vertexShader:`attribute float size; uniform float uPR; uniform float uBig; varying vec3 vC;
#include <common>
#include <logdepthbuf_pars_vertex>
void main(){ vC=color; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); gl_PointSize=size*uBig*uPR;
#include <logdepthbuf_vertex>
}`,
    fragmentShader:`uniform float uA; varying vec3 vC;
#include <common>
#include <logdepthbuf_pars_fragment>
void main(){
#include <logdepthbuf_fragment>
vec2 d=gl_PointCoord-0.5; float r=length(d); if(r>0.5) discard; gl_FragColor=vec4(vC*(1.0-smoothstep(0.25,0.5,r))*uA,1.0); }`});
  if(satPts){ solar.remove(satPts); satPts.geometry.dispose(); }
  satPts=new THREE.Points(g,m); satPts.frustumCulled=false; satPts.renderOrder=4; solar.add(satPts); satNeedsBuffers=false; satKey='';
}
const satColor=Object.fromEntries(ORB_CATS.map(c=>[c[0],new THREE.Color(c[2])]));
const _sq=new THREE.Quaternion(), _sv=new V3();
function satDisp(rkm){ const earth=bodyByKey.earth, x=rkm/RE_KM; if(S.scale<=1) return earth.disp*x;
  const h=rkm-RE_KM; return earth.disp*(h<2000?x:1+2000/RE_KM+0.758*Math.log(1+(h-2000)/2000)); }
// position around Earth before Earth's tilt is applied (the points object carries the tilt and Earth's place)
function satLocal(s,out){ const e=s.eci, r=e.length(); return out.set(e.x,e.z,-e.y).multiplyScalar(satDisp(r)/r); }
function satScene(s,out){ satLocal(s,_sv).applyQuaternion(_sq); return out.copy(bodyByKey.earth.pos).add(_sv); }
function propSat(s,date){ const pv=SAT.propagate(s.rec,date); if(pv&&pv.position&&isFinite(pv.position.x)){ s.eci.set(pv.position.x,pv.position.y,pv.position.z); s.vel=pv.velocity; s.ok=true; } else s.ok=false; s.t=date.getTime(); }
const SAT_WINDOW=120*DAY;
const satNear=()=>{ const e=bodyByKey.earth; return fcam.position.distanceTo(e.pos)<Math.max(e.disp*30,0.02)||(selected&&selected.kind==='sat'); };
const satDataEpoch=()=>{ let m=0; for(const s of satSet.list) if(s.ep>m) m=s.ep; return m||satSet.fetched; };
let satActive=false;
function updateSats(){
  const on=state.sats&&state.mode==='solar', near=on&&satNear(), dEp=Math.abs(clk.ms-satSet.fetched);
  satActive=near&&dEp<SAT_WINDOW;
  if(on&&satFetchState==='idle'&&typeof fetch==='function') fetchSats();
  if(!on&&selected&&selected.kind==='sat'){ selected=null; hideTip(); }
  if(!satActive){ if(satPts) satPts.visible=false; satLine.visible=false; return; }
  if(satNeedsBuffers) satBuffers();
  // parse a slice of the set each frame, so opening the view never freezes the page
  const t0=performance.now();
  while(satSet.parsed<satSet.recs.length&&performance.now()-t0<6){ const r=satSet.recs[satSet.parsed], s=satSet.byId[r.slice(0,5)]||satFromRec(r); s.i=satSet.parsed; satSet.list.push(s); satSet.byId[s.id]=s; satSet.parsed++;
    const c=satColor[s.cat]; satPts.geometry.attributes.color.setXYZ(s.i,c.r,c.g,c.b); }
  if(satSet.parsed>=satSet.recs.length&&!satSet.ready){ satSet.ready=true; satPts.geometry.attributes.color.needsUpdate=true; if(satSel&&satSet.byId[satSel]&&selected&&selected.kind==='sat'){ selected=satSet.byId[satSel]; if(fly.follow&&fly.follow.kind==='sat') fly.follow=selected; satSel=null; } }
  else if(!satSet.ready) satPts.geometry.attributes.color.needsUpdate=true;
  const earth=bodyByKey.earth; earth.tiltG.getWorldQuaternion(_sq);
  const date=new Date(clk.ms), list=satSet.list, N=list.length, pos=satPts.geometry.attributes.position, sz=satPts.geometry.attributes.size;
  // propagate a share of the objects each frame, in turn; the selected one every frame. Only the ones moved this frame are rewritten.
  const sel=selected&&selected.kind==='sat'?selected:null, cats=state.satCats;
  const key=S.scale+'|'+(sel?sel.id:'')+'|'+ORB_CATS.map(c=>cats[c[0]]?1:0).join('')+'|'+satSet.parsed+'|'+JSON.stringify(osz)+'|'+Object.keys(SAT_MODEL).filter(id=>satSet.byId[id]&&satSet.byId[id].model).join(',');
  const full=key!==satKey; satKey=key;
  const put=s=>{ satLocal(s,_sv); pos.setXYZ(s.i,_sv.x,_sv.y,_sv.z); };
  const sizeOf=s=>s.ok&&cats[s.cat]&&!s.model?(s.cat==='t'?5:s.cat==='d'?2:2.6)*(s===sel?2.4:1)*szOf(s):0;
  const t1=performance.now(), budget=satSet.ready?5:2; let k=0, szDirty=full;
  while(k<N&&performance.now()-t1<budget){ const s=list[satCursor%N]; satCursor++; k++; const was=s.ok; propSat(s,date); if(s.ok) put(s); if(was!==s.ok&&!full){ sz.setX(s.i,sizeOf(s)); szDirty=true; } }
  if(sel){ propSat(sel,date); if(sel.ok&&sel.i>=0) put(sel); }
  if(full) for(const s of list){ if(s.ok) put(s); sz.setX(s.i,sizeOf(s)); }
  satPts.position.copy(earth.pos); satPts.quaternion.copy(_sq);
  satPts.material.uniforms.uBig.value=Math.max(1,Math.min(2.2,0.9/Math.sqrt(Math.max(1e-6,fcam.position.distanceTo(earth.pos)/earth.disp))));
  if(sel&&sel.ok) satScene(sel,sel.pos);
  pos.needsUpdate=true; if(szDirty) sz.needsUpdate=true; satPts.visible=true;
  satPts.material.uniforms.uA.value=dEp<14*DAY?1:Math.max(0.35,1-(dEp-14*DAY)/(SAT_WINDOW-14*DAY));
  drawSatOrbit(sel,date);
}
// one revolution of the selected object's orbit
const SOP=181, satLine=new THREE.Line((()=>{ const g=new THREE.BufferGeometry(); g.setAttribute('position',new THREE.BufferAttribute(new Float32Array(SOP*3),3)); g.attributes.position.setUsage(THREE.DynamicDrawUsage); return g; })(),
  new THREE.LineBasicMaterial({color:0xffffff,transparent:true,opacity:0.55,depthWrite:false}));
satLine.frustumCulled=false; satLine.visible=false; solar.add(satLine); dashed(satLine);
let satLineKey='';
function drawSatOrbit(s,date){
  if(!s||!s.ok){ satLine.visible=false; return; }
  const per=TAU/(s.rec.no||0.06)*60000, t=date.getTime(), key=s.id+':'+Math.round(t/60000)+':'+S.scale;
  if(key!==satLineKey){ satLineKey=key; const a=satLine.geometry.attributes.position, tmp={eci:new V3()};
    for(let i=0;i<SOP;i++){ const pv=SAT.propagate(s.rec,new Date(t+(i/(SOP-1)-0.5)*per)); if(pv&&pv.position){ tmp.eci.set(pv.position.x,pv.position.y,pv.position.z); satScene(tmp,_lp); } a.setXYZ(i,_lp.x,_lp.y,_lp.z); }
    a.needsUpdate=true; }
  satLine.position.set(0,0,0); satLine.material.color.set(ORB_CATS.find(c=>c[0]===s.cat)[2]); satLine.visible=true;
}
function pickSat(px,py,k){
  if(!satActive||!satSet.list.length) return null; let best=null, bd=10*k;
  for(const s of satSet.list){ if(!s.ok||!state.satCats[s.cat]) continue; const p=projWith(fcam,satScene(s,s.pos)); if(!p) continue; const d=Math.hypot(p.x-px,p.y-py); if(d<bd){ bd=d; best=s; } }
  return best;
}
function satTip(s,row){
  const r=s.eci.length(), h=r-RE_KM, v=s.vel?Math.hypot(s.vel.x,s.vel.y,s.vel.z):0, per=TAU/(s.rec.no||1);
  const age=(clk.ms-s.ep)/DAY, ageTxt=Math.abs(age)<1?'less than a day':Math.round(Math.abs(age))+' days';
  return `<h2>${s.name}</h2><div class="sub o">${ORB_NAME[s.cat]}${s.cat==='d'?' · '+DEB_NAME[s.sub].split(' (')[1].replace(')',''):''} · NORAD ${s.id}</div><dl>${s.ok?row('Height',Math.round(h).toLocaleString('en-US')+' km')+row('Speed',v.toFixed(2)+' km/s'):row('Position','could not be computed for this date')}${row('One orbit',per<120?per.toFixed(1)+' minutes':(per/60).toFixed(1)+' hours')}${row('Inclination',s.inc.toFixed(1)+'°')}${row('Orbit data',fmtDay(s.ep)+', '+ageTxt+(age>=0?' before':' after')+' the clock')}</dl>`+
    `<p class="note">Shown far larger than true size, in the same enlarged scale as Earth${S.scale>1?'; heights above 2,000 km are squeezed':''}. Positions drift as the data ages, so they are shown only within 120 days of the orbit data.</p>`+
    (SAT_MODEL[s.id]?`<h3>The 3D model</h3><p>${MODELS.LIST[SAT_MODEL[s.id]].note}</p>`:'')+
    `<div class="credit">Orbit data: CelesTrak element sets (T.S. Kelso), from ${SAT_SRC[satSet.src]}. Positions computed with SGP4 (satellite.js, MIT licence).${SAT_MODEL[s.id]?' Model: '+MODELS.LIST[SAT_MODEL[s.id]].src:''}</div>`;
}
const satEl=$('#cSat'); let satTxt='';
function updateSatLine(){
  let s='';
  if(state.sats&&state.mode==='solar'&&satNear()){
    const d=Math.abs(clk.ms-satSet.fetched)/DAY;
    s=d>=SAT_WINDOW/DAY?'Tracked objects hidden: orbit data is from '+fmtDay(satSet.fetched)+'. Press Now to see them.':
      (satSet.ready?satSet.list.length.toLocaleString('en-US'):'Loading')+' tracked objects · orbit data '+(satSet.src==='snap'?'from '+fmtDay(satSet.fetched):'fetched '+fmtDay(satSet.fetched))+(d>=1?' ('+Math.round(d)+' days from the clock)':'');
  }
  if(s!==satTxt){ satTxt=s; satEl.textContent=s; satEl.hidden=!s; }
}

/* ---------- 3D models of the stations and telescopes ----------
   Hand-built from published sizes (models.js). Each is drawn at its tracked position, far larger than true size so it can be
   seen, and turned the way it flies: the top faces away from Earth and the front faces along its path. */
const SAT_MODEL={'25544':'iss','48274':'tiangong','20580':'hubble','25867':'chandra'};
const mdl={}, _mX=new V3(), _mY=new V3(), _mZ=new V3(), _mM=new THREE.Matrix4(), _mS=new V3();
function getModel(key){ if(!mdl[key]){ const g=MODELS.build(key); g.visible=false; g.traverse(o=>{ o.frustumCulled=false; }); solar.add(g); mdl[key]=g; } return mdl[key]; }
function modelScale(g,o,pos,cap){ const d=fcam.position.distanceTo(pos); const sizeAU=Math.max(g.userData.size/AU_KM/1000,Math.min(d*0.35,cap)*szOf(o)); g.scale.setScalar(sizeAU/g.userData.size); return sizeAU; }
function orientModel(g,pos,up,fwd){ _mY.copy(up).normalize(); _mX.copy(fwd).addScaledVector(_mY,-fwd.dot(_mY)); if(_mX.lengthSq()<1e-20) _mX.set(1,0,0).addScaledVector(_mY,-_mY.x); _mX.normalize(); _mZ.crossVectors(_mX,_mY);
  _mM.makeBasis(_mX,_mY,_mZ); g.quaternion.setFromRotationMatrix(_mM); g.position.copy(pos); }
const JWST={kind:'scope',key:'webb',id:'webb',name:'James Webb Space Telescope',pos:new V3(),on:false,arrive:Date.UTC(2022,0,24,19,0)};
const satModelOn=s=>{ const e=bodyByKey.earth; return satActive&&s&&s.ok&&state.satCats[s.cat]&&(selected===s||fcam.position.distanceTo(s.pos)<e.disp*2.5); };
function updateModels(){
  const earth=bodyByKey.earth, sun=bodyByKey.sun;
  for(const id in SAT_MODEL){
    const key=SAT_MODEL[id], s=satSet.byId[id]||(satActive?satGet(id):null); if(s&&s.ok) satScene(s,s.pos); const on=satModelOn(s);
    if(!on){ if(mdl[key]) mdl[key].visible=false; if(s) s.model=false; continue; }
    if(s.i<0||!satSet.list.includes(s)){ propSat(s,new Date(clk.ms)); satScene(s,s.pos); }
    const g=getModel(key); g.visible=true; s.model=true;
    const v=s.vel||{x:1,y:0,z:0}; _mS.set(v.x,v.z,-v.y).applyQuaternion(_sq);
    orientModel(g,s.pos,_mV.copy(s.pos).sub(earth.pos),_mS); modelScale(g,s,s.pos,earth.disp*0.05);
    if(key==='iss'){ g.updateMatrixWorld(true); const inv=_mM.copy(g.matrixWorld).invert(), sl=_mV.copy(sun.pos).applyMatrix4(inv);
      const th=Math.atan2(sl.y-3.6,sl.x); for(const a of g.userData.arrays) a.rotation.z=th; }
  }
  // Webb, near the Sun–Earth L2 point
  JWST.on=state.sats&&state.mode==='solar'&&clk.ms>=JWST.arrive;
  const g=JWST.on||mdl.webb?getModel('webb'):null;
  if(!JWST.on){ if(g) g.visible=false; return; }
  const k=S.scale>1?Math.max(1,S.scale/12):1, r=earth.ecl.length();
  toScene(_mV.copy(earth.ecl).multiplyScalar(1+0.01*k/r),JWST.pos);
  const near=selected===JWST||fcam.position.distanceTo(JWST.pos)<Math.max(earth.disp*60,0.05);
  g.visible=near; if(!near) return;
  orientModel(g,JWST.pos,_mS.copy(JWST.pos).sub(sun.pos),_mX.set(0,1,0)); modelScale(g,JWST,JWST.pos,earth.disp*0.08);
}
const _mV=new V3();
function webbTip(o,row){
  const e=bodyByKey.earth, d=o.pos.distanceTo(e.pos), M=MODELS.LIST.webb;
  return `<h2>${o.name}</h2><div class="sub o">Space telescope · Sun–Earth L2</div><dl>${row('Launched','25 Dec 2021, 12:20 UTC, Ariane 5 from Kourou')}${row('Where','Orbits round the Sun–Earth L2 point, about 1.5 million km from Earth on the side away from the Sun')}${row('Mirror','6.5 m, 18 gold-coated segments')}${row('Sunshield','21.2 m by 14.2 m, five layers')}</dl><p>${M.note}</p>`+
    `<p class="note">Drawn at the L2 point${S.scale>1?' in the same enlarged scale as the Moon’s orbit':''}, far larger than true size, with its sunshield facing the Sun. Its real halo orbit, 250,000 to 832,000 km round L2, is left out. Shown from its arrival at L2 in January 2022.</p>`+
    `<div class="credit">Model and facts: ${M.src}</div>`;
}

/* ---------- Sky-view markers for the Sun, Moon, planets and comets ---------- */
const skyObjs=[...bodies.filter(b=>b.key!=='earth'),...comets.filter(c=>c.cls==='comet')];
const skyPts=pointCloud(skyObjs.map(o=>({v:new V3(0,0,-R_BODY),rgb:new THREE.Color(o.color||'#9ff3e0').toArray(),px:0,spike:o.key==='sun'?1:(o.key==='venus'||o.key==='jupiter'||o.key==='moon')?0.5:0})),true);
skyPts.renderOrder=5; scene.add(skyPts);

/* ---------- Update every object's position for the clock time ---------- */
const _g=new V3(), _m=new V3(), _ph=new V3();
let lastBeltMs=null;
function updateEphemeris(ms){
  const T=Tof(ms);
  if(orbitT===null||Math.abs(T-orbitT)>0.25) buildOrbits(T);
  const earth=bodyByKey.earth;
  for(const b of bodies){ if(ELEMENTS[b.key]) planetEcl(b.key,T,b.ecl); }
  bodyByKey.sun.ecl.set(0,0,0);
  moonEcl(ms,_m); const moon=bodyByKey.moon; moon.ecl.copy(earth.ecl).add(_m);
  const moonK=S.scale>1?Math.max(1,S.scale/12):1;
  for(const b of bodies){
    b.rS=b.ecl.length(); b.rE=b.key==='moon'?_m.length():_g.copy(b.ecl).sub(earth.ecl).length();
    b.disp=b.rkm/AU_KM*(b.key==='sun'?Math.min(S.scale,25):S.scale)*szOf(b);
    if(b.key==='moon') toScene(_g.copy(earth.ecl).addScaledVector(_m,moonK),b.pos); else toScene(b.ecl,b.pos);
    b.group.position.copy(b.pos); b.mesh.scale.setScalar(b.disp);
    b.mesh.rotation.y=b.key==='earth'?SAT.gstime(new Date(ms)):((ms-J2000)/3600000/b.rot%1)*TAU;   // Earth turns by Greenwich sidereal time, so the map, pads and satellites line up
    // geocentric direction on the sky sphere
    if(b.key!=='earth'){ const geo=b.key==='moon'?_g.copy(_m):_g.copy(b.ecl).sub(earth.ecl); toScene(geo,b.u).applyQuaternion(SKYQ).normalize(); b.v.copy(b.u).multiplyScalar(R_BODY); }
    if(b.key==='sun') b.mag=-26.7; else if(b.key==='moon') b.mag=-12.7; else if(b.H!=null){ // distance term plus a simple phase term, so Venus and Mars dim when seen partly lit
      const ge=_ph.copy(b.ecl).sub(earth.ecl), cosA=b.rS*b.rE>0?b.ecl.dot(ge)/(b.rS*b.rE):1, alpha=Math.acos(Math.max(-1,Math.min(1,cosA)))/D2R;
      b.mag=b.H+5*Math.log10(Math.max(1e-6,b.rS*b.rE))+(b.key==='saturn'?0.044:0.02)*alpha*(b.key==='mercury'||b.key==='venus'||b.key==='mars'?1:0.3); }
  }
  moonOrbit.position.copy(earth.pos); moonOrbit.scale.setScalar(_m.length()*moonK);
  sunGlow.position.set(0,0,0);
  for(const c of comets){
    cometEcl(c,ms,c.ecl); c.rS=c.ecl.length(); c.rE=_g.copy(c.ecl).sub(earth.ecl).length(); toScene(c.ecl,c.pos);
    toScene(_g,c.u).applyQuaternion(SKYQ).normalize(); c.v.copy(c.u).multiplyScalar(R_BODY);
    // the tail points away from the Sun and grows as the comet nears it
    const len=c.cls==='comet'&&c.rS<5?Math.min(0.9,0.35/(c.rS*c.rS)):0, arr=c.tail.geometry.attributes.position;
    _s.copy(c.pos).normalize().multiplyScalar(len).add(c.pos);
    arr.setXYZ(0,c.pos.x,c.pos.y,c.pos.z); arr.setXYZ(1,_s.x,_s.y,_s.z); arr.needsUpdate=true; c.tail.visible=len>0&&state.comets;
  }
  for(const c of crafts){ c.on=!!craftEcl(c,ms,c.ecl); if(c.on){ c.rS=c.ecl.length(); c.rE=_g.copy(c.ecl).sub(earth.ecl).length(); toScene(c.ecl,c.pos); } }
  // markers
  const bm=bodyMarks.geometry.attributes.position; bodies.forEach((b,i)=>bm.setXYZ(i,b.pos.x,b.pos.y,b.pos.z)); bm.needsUpdate=true;
  const cm=cometMarks.geometry.attributes.position; comets.forEach((c,i)=>cm.setXYZ(i,c.pos.x,c.pos.y,c.pos.z)); cm.needsUpdate=true;
  const km=craftMarks.geometry.attributes.position; crafts.forEach((c,i)=>{ const p=c.on?c.pos:_s.set(0,1e6,0); km.setXYZ(i,p.x,p.y,p.z); }); km.needsUpdate=true;
  if(state.mode==='solar'&&(lastBeltMs===null||Math.abs(ms-lastBeltMs)>3600000)){ updateBelt(ms); lastBeltMs=ms; }
  skyEph(ms);
  // sky-view markers
  const sp=skyPts.geometry.attributes.position, ss=skyPts.geometry.attributes.size;
  skyObjs.forEach((o,i)=>{ sp.setXYZ(i,o.v.x,o.v.y,o.v.z);
    let px=0;
    if(o.kind==='body'){ if(state.planets) px=o.key==='sun'?34:o.key==='moon'?16:Math.min(16,starPx(o.mag)+1.5); }
    else if(state.comets&&o.rS<5) px=Math.max(3,8-o.rS*1.4);
    px*=szOf(o)*dayVis(o); o.px=px; ss.setX(i,px); });
  sp.needsUpdate=true; ss.needsUpdate=true;
}

/* ---------- Floating HTML labels ---------- */
const labelLayer=$('#labels'), labels=[], slabels=[];
function mkLabel(list,text,cls,obj,dx,dy,pri,center){
  const el=document.createElement('div'); el.className='lbl off '+cls; el.textContent=text; labelLayer.appendChild(el);
  const L={el,obj,dx,dy,pri,center,w:0,h:0,shown:false,x:0,y:0}; list.push(L); return L;
}
cons.forEach(c=>c.label=mkLabel(labels,c.name,'con',c,0,0,3,true));
dsos.forEach(o=>o.label=mkLabel(labels,o.name,'dso',o,0,14,2,true));
stars.forEach(s=>s.label=mkLabel(labels,s.name,'star',s,9,-7,1-s.mag/10,false));
skyObjs.forEach(o=>mkLabel(labels,o.name,o.kind==='comet'?'comet':'body',o,10,-8,o.kind==='body'?5:4,false));
spots.forEach(o=>{ o.label=mkLabel(labels,o.lbl,o.kind+' anchor',o,0,0,o.kind==='gal'?3.6:o.kind==='gxy'?3.4:3.5,false); o.label.anchor=true; });
labels.sort((a,b)=>b.pri-a.pri);
bodies.forEach(b=>mkLabel(slabels,b.name,'body',b,0,-16,b.key==='sun'?10:b.key==='moon'?6:8,true));
comets.forEach(c=>mkLabel(slabels,c.name,'comet',c,9,-7,5,false));
crafts.forEach(c=>mkLabel(slabels,c.name,'craft',c,9,-7,5,false));
eventsAll.forEach(e=>mkLabel(slabels,e.label+' · '+e.date,'event',e,8,6,4,false));
regionList.forEach(o=>o.label=mkLabel(slabels,o.name+(o.hyp?' (expected)':''),'region'+(o.hyp?' hyp':''),o,0,0,9,true));
flares.forEach(f=>f.label=mkLabel(slabels,f.cls+' flare · '+f.date,'flare',f,12,-10,6,false));
launches.forEach(L=>L.label=mkLabel(slabels,L.name,'launch',L,10,-9,L.ms?5.5:4.2,false));
slabels.sort((a,b)=>b.pri-a.pri);
function measure(){ for(const L of [...labels,...slabels]){ L.w=L.el.offsetWidth; L.h=L.el.offsetHeight; } }
measure(); if(document.fonts&&document.fonts.ready) document.fonts.ready.then(measure);

/* ---------- View state ---------- */
const state = { sats:true, satCats:Object.fromEntries(ORB_CATS.map(c=>[c[0],true])), mode:'sky', yaw:0, pitch:0, fov:70, tFov:70, vy:0, vp:0, lines:true, conNames:true, starNames:true, dso:true, mw:true, mwK:1,
  planets:true, comets:true, craft:true, orbits:true, regions:true, flares:true, launches:true, gal:true, sys:true, gxy:true, glow:true, glowK:1, hz:true, ground:true, dayK:0, sunAlt:-90, exo:true, showers:true, neo:true, issOn:true };
const HOME = radec(5.6, 0.5, 1);
/* Horizon frame: in the view from a place on Earth, yaw and pitch are compass bearing and height above the horizon.
   HQ turns that local frame (+Y up, -Z north, +X east) into the star sphere's frame. With the horizon off it is the identity. */
const HQ=new THREE.Quaternion(), HQi=new THREE.Quaternion(), ZEN=new V3(0,1,0), _lD=new V3();
function setDir(d){ _lD.copy(d).normalize().applyQuaternion(HQi); state.pitch=Math.asin(Math.max(-1,Math.min(1,_lD.y))); state.yaw=Math.atan2(-_lD.x,-_lD.z); }
function getLocalDir(){ const cp=Math.cos(state.pitch); return new V3(-Math.sin(state.yaw)*cp,Math.sin(state.pitch),-Math.cos(state.yaw)*cp); }
function getDir(){ return getLocalDir().applyQuaternion(HQ); }
setDir(HOME);
const FOV_MIN=5, FOV_MAX=75, PMAX=Math.PI/2-0.0015;
const clampFov=f=>Math.max(FOV_MIN,Math.min(FOV_MAX,f));
let slew=null, selected=null, hover=null;
function slewTo(u,fov){
  const from=getDir(), to=u.clone().normalize(), ang=from.angleTo(to);
  slew={from,to,ang,t0:performance.now(),dur:Math.min(2200,700+ang/D2R*12),f0:state.fov,f1:fov==null?state.fov:clampFov(fov)};
  state.vy=state.vp=0;
}

/* ---------- Free flight in the solar system ---------- */
const fly = { pos:new V3(0,6,14), yaw:0, pitch:-0.4, vel:new V3(), follow:null, dist:16, az:0.5, el:0.5, anim:null, started:false };
const UP=new V3(0,1,0), _q=new THREE.Quaternion(), _mx=new THREE.Matrix4();
const lookQ=(eye,at,out)=>out.setFromRotationMatrix(_mx.lookAt(eye,at,UP));
const objPos=o=>o.kind==='region'?ORIGIN:o.pos;
const minDist=o=>o.kind==='launch'&&o.fl?Math.max(bodyByKey.earth.disp*0.01,2e-8):o.kind==='body'?Math.max(o.disp*1.6,2e-5):o.kind==='region'?1:o.kind==='sat'||o.kind==='scope'?Math.max(bodyByKey.earth.disp*0.04,2e-7):0.002;
function flyTo(o){
  if(o.kind==='craft'&&!o.on){ toast(clk.ms<o.launch?o.name+' has not launched yet on this date.':o.name+'’s drawn path ends on '+fmtDay(o.end)+'. Pick an earlier date, or click one of its dated markers.'); return; }
  if(!(bodyByKey.earth.disp>0)) updateEphemeris(clk.ms);   // a jump made before the first frame
  const from=fcam.position.clone(), p=objPos(o).clone();
  const dir=from.clone().sub(p); if(dir.lengthSq()<1e-12) dir.set(0,0.4,1);
  dir.normalize(); dir.y+=0.25; dir.normalize();
  const d0=Math.max(from.distanceTo(p),minDist(o)*1.01), d1=o.kind==='region'?o.view:o.kind==='body'?(o.key==='sun'?Math.max(o.disp*5,0.6):Math.max(o.disp*5,0.0006)):0.05;
  fly.anim={o,dir,d0,d1,q0:fcam.quaternion.clone(),t0:performance.now(),dur:Math.min(3200,1400+Math.abs(Math.log(d0/d1))*160)};
  fly.follow=null; selected=o; fly.vel.set(0,0,0);
}
/* following a launch, the camera is held in the frame of the ground under the rocket (up, east, south), so the pad stays put
   under you while Earth turns and the view rides along through the climb, staging and the trip out */
const _lkU=new V3(), _lkE=new V3(), _lkS=new V3(), _lkA=new V3();
function localFrame(o){ const earth=bodyByKey.earth; earth.group.updateMatrixWorld(true);
  _lkU.copy(objPos(o)).sub(earth.pos); if(_lkU.lengthSq()<1e-30) _lkU.set(0,1,0); _lkU.normalize();
  _lkA.set(0,1,0); earth.mesh.localToWorld(_lkA).sub(earth.pos).normalize();
  _lkE.crossVectors(_lkA,_lkU); if(_lkE.lengthSq()<1e-12) _lkE.set(1,0,0); _lkE.normalize(); _lkS.crossVectors(_lkE,_lkU).normalize(); }
const lockable=o=>o&&o.kind==='launch'&&o.R&&state.mode==='solar';
function setFollow(o,dist,dir){ fly.follow=o; fly.dist=dist; fly.lock=false;
  if(lockable(o)){ localFrame(o); const x=dir.dot(_lkE), y=dir.dot(_lkU), z=dir.dot(_lkS); fly.lock=true; fly.az=Math.atan2(x,z); fly.el=Math.asin(Math.max(-1,Math.min(1,y))); return; }
  fly.az=Math.atan2(dir.x,dir.z); fly.el=Math.asin(Math.max(-1,Math.min(1,dir.y))); }
function leaveFollow(){ if(!fly.follow&&!fly.anim) return; fly.anim=null; fly.follow=null; fly.pos.copy(fcam.position);
  const d=new V3(0,0,-1).applyQuaternion(fcam.quaternion); fly.pitch=Math.asin(Math.max(-1,Math.min(1,d.y))); fly.yaw=Math.atan2(-d.x,-d.z); updateFreeBtn(); }
function overview(){ selected=null; hideTip(); const sun=bodyByKey.sun; flyTo(sun); fly.anim.d1=16; fly.anim.dir.set(0.35,0.55,0.76).normalize(); }
function nearestSurface(p){ let best=1e9; for(const b of bodies){ const d=p.distanceTo(b.pos)-b.disp; if(d<best) best=d; } return Math.max(best,1e-6); }

/* ---------- Mode switching ---------- */
function updateFreeBtn(){ const b=$('#zfree'); b.hidden=state.mode!=='solar'; b.textContent=fly.follow||fly.anim?'Free':'Orbit'; }
function setMode(m){
  if(m===state.mode) return;
  state.mode=m; document.body.classList.toggle('solar',m==='solar');
  $('#mSky').classList.toggle('on',m==='sky'); $('#mSol').classList.toggle('on',m==='solar');
  $('#mSky').setAttribute('aria-pressed',m==='sky'); $('#mSol').setAttribute('aria-pressed',m==='solar');
  selected=null; hover=null; hideTip(); slew=null;
  for(const L of labels){ if(L.shown){ L.shown=false; L.el.classList.add('off'); } }
  for(const L of slabels){ if(L.shown){ L.shown=false; L.el.classList.add('off'); } }
  skyPts.visible=m==='sky';
  if(m==='solar'){ lastBeltMs=null; if(!fly.started){ fly.started=true; fcam.position.set(0,7,15); fcam.lookAt(0,0,0); overview(); } }
  updateFreeBtn(); setHelp();
}
$('#mSky').addEventListener('click',()=>setMode('sky'));
$('#mSol').addEventListener('click',()=>setMode('solar'));

/* ---------- Projection helpers and picking ---------- */
const _v=new V3();
function projWith(cam,v){
  _v.copy(v).applyMatrix4(cam.matrixWorldInverse); if(_v.z>=0) return null;
  _v.applyMatrix4(cam.projectionMatrix); return {x:(_v.x+1)/2*W, y:(1-_v.y)/2*H};
}
const proj = v => projWith(camera,v);
const zoomScale = () => Math.pow(75/state.fov,0.3);
function segDist(px,py,a,b){ const dx=b.x-a.x, dy=b.y-a.y, L=dx*dx+dy*dy; let t=L?((px-a.x)*dx+(py-a.y)*dy)/L:0; t=Math.max(0,Math.min(1,t)); return Math.hypot(px-a.x-t*dx,py-a.y-t*dy); }
function pickSky(px,py,touch){
  const k=touch?1.7:1; let best=null, bs=1e9;
  for(const o of spots){ const L=o.label; if(L&&L.shown&&px>=L.x-3&&px<=L.x+L.w+3&&py>=L.y-3&&py<=L.y+L.h+3) return o; }   // a tap on a marker pill
  { const x=pickSky2(px,py,k); if(x) return x; }
  const tryPt=(o,p,r,w)=>{ if(!p||(o.v&&belowHz(o.v,1))) return; const d=Math.hypot(p.x-px,p.y-py); if(d<r&&d/r*w<bs){ bs=d/r*w; best=o; } };
  for(const o of spots) if(o.kind==='gal'?state.gal:o.kind==='sys'?state.sys:gxyOn(o)) tryPt(o,proj(o.v),12*k,0.85);
  for(const o of skyObjs) if(o.px>0) tryPt(o,proj(o.v),Math.max(13,o.px*zoomScale()*0.7)*k,0.9);
  for(const s of stars) tryPt(s,proj(s.v),Math.max(11,s.px*zoomScale()*0.6)*k,1);
  if(state.dso) for(const o of dsos) tryPt(o,proj(o.v),Math.max(14,o.dispDeg/2/state.fov*H*0.6)*k,1.15);
  if(best) return best;
  for(const c of cons){ const L=c.label; if(L.shown&&px>=L.x-4&&px<=L.x+L.w+4&&py>=L.y-4&&py<=L.y+L.h+4) return c; }
  if(state.lines) for(const c of cons) for(const [a,b] of c.segs){ const p=proj(a), q=proj(b); if(p&&q&&segDist(px,py,p,q)<(touch?12:6)) return c; }
  return null;
}
function screenRadius(o){ if(o.kind!=='body') return 0; const d=fcam.position.distanceTo(o.pos); return d>o.disp?Math.atan(o.disp/d)/(fcam.fov*D2R/2)*H/2:H; }
function pickSolar(px,py,touch){
  const k=touch?1.7:1; let best=null, bs=1e9;
  const tryPt=(o,p,r,w)=>{ if(!p) return; const d=Math.hypot(p.x-px,p.y-py); if(d<r&&d/r*w<bs){ bs=d/r*w; best=o; } };
  for(const b of bodies) tryPt(b,projWith(fcam,b.pos),Math.max(14,screenRadius(b))*k,0.9);
  if(state.comets) for(const c of comets) tryPt(c,projWith(fcam,c.pos),12*k,1);
  if(state.craft) for(const c of crafts) if(c.on) tryPt(c,projWith(fcam,c.pos),12*k,1);
  for(const e of eventsAll) if(eventVisible(e)) tryPt(e,projWith(fcam,e.pos),9*k,1.2);
  for(const o of regionList) if(regionOn(o)) tryPt(o,projWith(fcam,o.pos),(o.label?Math.max(18,o.label.w/2):30)*k,1.3);
  for(const f of flares) if(flareOn(f)&&f.nrm.dot(_t.copy(fcam.position).sub(bodyByKey.sun.pos).normalize())>-0.1) tryPt(f,projWith(fcam,f.pos),16*k,0.7);
  for(const L of launches) if(launchOn(L)) tryPt(L,projWith(fcam,L.pos),14*k,0.8);
  if(JWST.on&&mdl.webb&&mdl.webb.visible) tryPt(JWST,projWith(fcam,JWST.pos),16*k,0.8);
  for(const [o,r,wt] of solarPickables()) tryPt(o,projWith(fcam,o.pos),r*k,wt);
  { const s=pickSat(px,py,k); if(s&&(!best||best.key==='earth'||bs>0.5)) return s; }
  return best;
}
const pick=(x,y,t)=>state.mode==='sky'?pickSky(x,y,t):pickSolar(x,y,t);
const eventVisible=e=>(e.parent.kind==='comet'?state.comets:state.craft);

/* ---------- Tooltip ---------- */
const tip=$('#tip'), tipBody=$('#tipBody'), ring=$('#ring');
tipBody.addEventListener('click',e=>{ const b=e.target.closest&&e.target.closest('button[data-act]'); if(!b||!tipObj||tipObj.kind!=='launch') return; e.stopPropagation(); watchLaunch(tipObj,b.dataset.act==='trip'); });
let mouse={x:-1,y:-1,in:false};
const pad=(n,w=2)=>String(n).padStart(w,'0');
function fmtRA(h){ h=((h%24)+24)%24; const Hh=Math.floor(h), m=(h-Hh)*60, M=Math.floor(m), Sx=Math.floor((m-M)*60); return `${pad(Hh)}h ${pad(M)}m ${pad(Sx)}s`; }
function fmtDec(d){ const s=d<0?'−':'+'; d=Math.abs(d); const D=Math.floor(d), m=(d-D)*60, M=Math.floor(m), Sx=Math.floor((m-M)*60); return `${s}${pad(D)}° ${pad(M)}′ ${pad(Sx)}″`; }
function fmtDist(ly){ if(ly==null) return 'n/a'; if(ly>=1e9) return (ly/1e9).toFixed(ly>=1e10?0:1).replace(/\.0$/,'')+' billion ly'; if(ly>=1e6) return (ly/1e6).toFixed(ly>=1e7?0:1)+' million ly'; if(ly<100) return ly.toFixed(1)+' ly'; return Math.round(ly).toLocaleString('en-US')+' ly'; }
function fmtAU(au){ if(au<0.02) return Math.round(au*AU_KM).toLocaleString('en-US')+' km'; return (au<10?au.toFixed(3):au.toFixed(1))+' AU'; }
const fmtMag = m => m==null?'n/a':(m<0?'−':'')+Math.abs(m).toFixed(2);
const fmtDay = ms => new Date(ms).toLocaleDateString(undefined,{year:'numeric',month:'short',day:'numeric'});
const raOf = u => ((Math.atan2(-u.z,u.x)/D2R/15)+24)%24, decOf = u => Math.asin(Math.max(-1,Math.min(1,u.y)))/D2R;
const utc=ms=>new Date(ms).toISOString().slice(0,16).replace('T',' ')+' UTC';
const latlon=(la,lo)=>(la>=0?'N':'S')+String(Math.abs(la)).padStart(2,'0')+' '+(lo>=0?'W':'E')+String(Math.abs(lo)).padStart(2,'0');
function flareTip(f,row){
  const old=f.id!=='carrington'&&f.s<RESCALE_BEFORE, scaleTxt=old?f.cls+' as reported; X'+(f.n2<10?f.n2.toFixed(1):Math.round(f.n2))+' on NOAA’s 2020 scale':f.cls+(f.id==='carrington'?' (estimate)':'');
  const c=f.cme;
  const cme=c?row('CME',c[3]+(c[1]?'. Drawn at '+c[0].toLocaleString('en-US')+' km/s, a typical speed, because the source gives none':'')):row('CME','Not drawn: the SOHO CME catalog could not be reached to check');
  return `<h2>${f.name}</h2><div class="sub f">Solar flare · ${fmtDay(f.p)}</div><dl>${row('Start',utc(f.s))}${row('Peak',utc(f.p))}${row('End',utc(f.e))}${row('Class',scaleTxt)}${row('Active region',f.ar?'NOAA '+f.ar:'Not in the record')}${row('Where on the Sun',latlon(f.lat,f.lon)+' (as seen from Earth)')}${cme}</dl>${f.note?'<p>'+f.note+'</p>':''}`+
    `<p class="note">Drawn at the reported spot, sized by class, brightening to the peak and fading after the end, in the style of SDO’s extreme-ultraviolet pictures. The Sun’s tilt (up to 7°) is left out. At fast clock speeds it stays on screen for about two seconds.</p>`+
    `<div class="credit">Times: ${FLARE_SRC[f.ts]}. Position: ${FLARE_SRC[f.ps]}.${f.ps!=='O'&&f.ps!=='C'?' Read through the Heliophysics Events Knowledgebase (LMSAL).':''}${c?' CME: '+c[4]+'.':''}</div>`;
}
const wikiLink=pg=>'Wikipedia, “'+pg.replace(/_/g,' ')+'”';
function launchTip(L,row){
  if(L.fl&&flightOf(L)) return flightTip(L,row);
  const site=L.siteTxt?L.siteTxt:'Not in the source list. The flash is drawn at '+LSITES[L.sk][2]+', the agency’s usual site, so it may be in the wrong place.';
  const path=!L.goes?(L.dest==='earth'?'Stays in Earth orbit, so only the launch is drawn.':'It never left Earth orbit, so no path is drawn.'):L.craft?'Its real flight is drawn as the '+L.craft.name+' spacecraft path.':
    'Path simplified: a smooth arc to where '+(L.dest==='moon'?'the Moon':DEST_NAME[L.dest].replace(/^The /,'the '))+' is after a typical trip of '+Math.round(L.cruise/DAY).toLocaleString('en-US')+' days, not the real trajectory or arrival date.';
  return `<h2>${L.name}</h2><div class="sub l">Launch · ${fmtDay(L.t)}</div><dl>${row('Launched',L.timed?utc(L.t):L.date+' (time of day not in the source list)')}${row('Rocket',L.rocket||'Not in the source list')}${row('Launch site',site)}${row('Agency',L.ag)}${row('Going to',DEST_NAME[L.dest])}${row('Outcome',OUTCOME[L.o])}</dl><p>${L.desc}.</p>`+
    `<p class="note">The flash and the climbing trail are drawn at the pad on the globe, whose map is painted, so the place is approximate. ${path}</p>`+
    `<div class="credit">Date, agency and summary: Wikipedia, “Timeline of Solar System exploration”.${L.page?' Time, rocket and site: '+wikiLink(L.page)+'.':''}</div>`;
}
const fmtT=s=>{ s=Math.round(s); const d=Math.floor(s/86400), h=Math.floor(s%86400/3600), m=Math.floor(s%3600/60), x=s%60;
  return d>0?d+' d '+h+' h '+m+' min':h>0?h+' h '+String(m).padStart(2,'0')+' min':m+':'+String(x).padStart(2,'0'); };
const PHASE={pad:'On the pad',asc:'Climbing',kep:'In orbit',burn:'Departure burn',xfer:'On the way',esc:'Leaving Earth',down:'Coming down',end:'Flight shown has ended',conic:'On the way'};
function flightTip(L,row){
  const F=L.fl, R=L.R, M=typeof ROCKETS!=='undefined'&&ROCKETS.LIST[F.rk], tf=(clk.ms-L.t)/1000;
  const head=R.azHow==='src'?R.az.toFixed(3).replace(/0+$/,'').replace(/\.$/,'')+'° from north, from the mission article':R.azHow==='inc'?'about '+Math.round(R.az)+'° from north, worked out from the '+F.inc+'° orbit':R.azHow==='target'?'about '+Math.round(R.az)+'° from north, drawn in the plane that reaches '+(F.dep.to==='moon'?'the Moon':'L2'):'not in the sources; drawn due east';
  const now=tf<-1200||tf>R.tEnd+60?'':tf<0?'Liftoff in '+fmtT(-tf):`T+${fmtT(tf)} · ${PHASE[L.fs]||''} · ${Math.max(0,Math.round(L.fh||0)).toLocaleString('en-US')} km up · ${(L.fv||0).toFixed(2)} km/s`;
  const evs=F.ev.map(e=>{ const t=e[0]==='arr'?R.tArr:e[0]; return [t,e[1],e[3]]; }).sort((a,b)=>a[0]-b[0]);
  const li=evs.map(e=>`<li class="${tf>=e[0]?'done':''}"><b>${e[2]?'~':''}T+${fmtT(e[0])}</b> ${e[1]}</li>`).join('');
  const dest=F.arrTxt?row('Arrival',F.arrTxt):'';
  return `<h2>${L.name}</h2><div class="sub l">Launch · ${fmtDay(L.t)}</div><p class="live"${now?'':' hidden'}>${now}</p><button class="act" data-act="watch">Watch the launch</button>${F.dep&&GEO_DEST[L.dest]?' <button class="act" data-act="trip">Watch the whole trip</button>':''}`+
    `<dl>${row('Launched',utc(L.t))}${row('Rocket',L.rocket+(M?' · 3D model from its real design':''))}${M&&ROCKETS.flagFor?row('Flag',ROCKETS.FLAGNAME[ROCKETS.flagFor(F.rk,new Date(L.t).toISOString().slice(0,10))]||''):''}${row('Launch site',L.siteTxt)}${row('Heading',head)}${row('Agency',L.ag)}${row('Going to',DEST_NAME[L.dest])}${dest}${row('Outcome',OUTCOME[L.o])}</dl><p>${L.desc}.</p>`+
    `<h3>Flight</h3><ol class="flt">${li}</ol><p class="note">~ marks a time that is approximate. ${F.note} Shown far larger than true size, in the same enlarged scale as the satellites.</p>`+
    `<div class="credit">Flight times, orbits and rocket: Wikipedia: ${F.src}. Paths: two-body orbits worked out from those figures. Rocket model: ${M?M.src.replace(/^Wikipedia: /,'Wikipedia: '):'—'}.</div>`;
}
function flightLive(L){ // refresh only the live line and the ticks, so the buttons stay put
  const tf=(clk.ms-L.t)/1000, R=L.R, el=tipBody.querySelector('p.live');
  const txt=tf<-1200||tf>R.tEnd+60?'':tf<0?'Liftoff in '+fmtT(-tf):`T+${fmtT(tf)} · ${PHASE[L.fs]||''} · ${Math.max(0,Math.round(L.fh||0)).toLocaleString('en-US')} km up · ${(L.fv||0).toFixed(2)} km/s`;
  if(el){ el.textContent=txt; el.hidden=!txt; }
  const evs=L.fl.ev.map(e=>e[0]==='arr'?R.tArr:e[0]).sort((a,b)=>a-b);
  tipBody.querySelectorAll('ol.flt li').forEach((li,i)=>li.classList.toggle('done',tf>=evs[i]));
}
function watchLaunch(L,trip){
  const R=flightOf(L); if(!R) return; setMode('solar'); const earth=bodyByKey.earth;
  const sp=trip?(L.dest==='moon'?43200:604800):10, idx=RATES.indexOf(sp); if(idx>=0) clk.idx=idx; clk.play=false;
  setClock(trip?L.t:L.t-20000,trip?'Clock set to the launch of '+L.name+', running 12 hours a second.':'Clock set to 20 seconds before the launch of '+L.name+', running 10 seconds a second.');
  updateEphemeris(clk.ms); updateLaunches();
  if(trip){ siteWorld(L.sk,_lp,_lu,_le); flyTo(L); const k=S.scale>1?Math.max(1,S.scale/12):1; fly.anim.d1=(L.dest==='moon'?0.0026:0.01)*k*0.9; fly.anim.dir.copy(_lu).multiplyScalar(0.7).addScaledVector(_le,-0.7).normalize(); }
  else { siteWorld(L.sk,_lp,_lu); flyTo(L); fly.anim.d1=Math.max(earth.disp*0.18,2e-7); fly.anim.dir.copy(_lu).multiplyScalar(0.5).add(_le.copy(_lu).cross(_lv.set(0,1,0)).normalize().multiplyScalar(0.85)).normalize(); }
  selected=L; showTip(L);
  const tok=focusLaunch.tok=(focusLaunch.tok||0)+1; setTimeout(()=>{ if(focusLaunch.tok===tok&&selected===L) clk.play=true; },(fly.anim?fly.anim.dur:0)+300);
}
function tipHTML(o){
  const row=(a,b)=>`<dt>${a}</dt><dd>${b}</dd>`;
  if(TIP2[o.kind]) return TIP2[o.kind](o,row);
  if(o.kind==='gal') return `<div class="shot"><canvas class="shotC"></canvas>${o.img?'':'<span class="slot">Painted preview · picture slot</span>'}</div><h2>${o.title}</h2><div class="sub g">Webb · ${o.cat}</div><dl>${row('Target',o.target)}${row('Released',fmtDay(Date.parse(o.date+'T12:00:00Z')))}${o.inst?row('Instruments',o.inst):''}${o.ly?row('Distance','about '+fmtDist(o.ly)):''}${row('Constellation',o.con)}${row('RA',fmtRA(o.ra))}${row('Dec',fmtDec(o.dec))}</dl><p>${o.desc}</p><div class="credit">Credit: ${o.credit}. Source: ${o.src}.</div>`;
  if(o.kind==='flare') return flareTip(o,row);
  if(o.kind==='launch') return launchTip(o,row);
  if(o.kind==='sat') return satTip(o,row);
  if(o.kind==='scope') return webbTip(o,row);
  if(o.kind==='region') return `<h2>${o.name}</h2><div class="sub ${o.hyp?'r':'h'}">${o.status}${o.aka?' · also called the '+o.aka:''}</div><dl>${row('Where',o.range)}${row('Light from the Sun takes',o.light)}</dl><h3>Observed</h3><p>${o.seen}</p><h3 class="${o.hyp?'hyp':''}">${o.hyp?'Expected, from scientific reasoning':'Inferred'}</h3><p>${o.inferred}</p><div class="credit">Sources: ${o.src}.</div>`;
  if(o.kind==='gxy') return `<div class="shot"><canvas class="shotC"></canvas><span class="slot">Painted impression</span></div><h2>${o.name}</h2><div class="sub x">${o.type} · ${o.grp}</div><dl>${o.aka?row('Also called',o.aka):''}${row(o.lt?'Light-travel distance':'Distance','about '+fmtDist(o.ly))}${o.z?row('Redshift','z = '+o.z):''}${o.when?row('Seen as it was',o.when):''}${o.size?row('Size','about '+o.size.toLocaleString('en-US')+' ly across'):''}${row('Constellation',o.con)}${row('RA',fmtRA(o.ra))}${row('Dec',fmtDec(o.dec))}</dl><p>${o.desc}</p><div class="credit">${gxyCredit(o)}</div>`;
  if(o.kind==='sys') return `<h2>${o.name}</h2><div class="sub s">${o.imaged?'Photographed system':'Planet system'} · ${o.con}</div><canvas class="orb" id="tipOrb" aria-label="Orbit diagram"></canvas>${planetTable(o)}<dl>${row('Distance',fmtDist(o.ly))}${row('Star',o.sp+', '+o.star[0].toLowerCase()+o.star.slice(1))}${row(o.imaged?'Pictured by':'Found by',o.how)}</dl><p>${o.desc}</p><div class="credit">${SYS_CREDIT}</div>`;
  if(o.kind==='star') return `<h2>${o.name}</h2><div class="sub">${o.des} · Star · ${CON_NAMES[o.con]||o.con}</div><dl>${row('Distance',fmtDist(o.dist))}${row('Magnitude',fmtMag(o.mag))}${row('Spectral type',o.sp)}${row('RA',fmtRA(o.ra))}${row('Dec',fmtDec(o.dec))}</dl><p>${starDesc(o)}</p>${o.exo?exoPlanetsHTML(o.exo):''}<div class="credit">Data: standard catalogue values (Hipparcos and the Yale Bright Star Catalogue), entered by hand and rounded. Distances are approximate.</div>`;
  if(o.kind==='dso'){ const sz=o.size>=60?(o.size/60).toFixed(1)+'°':o.size+'′';
    return `<h2>${o.name}</h2><div class="sub">${o.cat} · ${o.type} · ${CON_NAMES[o.con]||o.con}</div><dl>${row('Distance',fmtDist(o.dist))}${row('Magnitude',fmtMag(o.mag))}${row('Apparent size',sz)}${row('RA',fmtRA(o.ra))}${row('Dec',fmtDec(o.dec))}</dl><p>${o.desc}</p><div class="credit">Data: Messier and NGC catalogue values, entered by hand and rounded. Distances are approximate.</div>`; }
  const sky=state.mode==='sky', pos=sky&&o.u?row('RA',fmtRA(raOf(o.u)))+row('Dec',fmtDec(decOf(o.u))):'';
  const scaleNote=!sky&&o.kind==='body'&&S.scale>1?`<p class="note">Shown ${S.scale>25&&o.key==='sun'?25:S.scale} times larger than true size so it can be seen.</p>`:'';
  if(o.kind==='body'){
    const per=ELEMENTS[o.key]?Math.pow(elems(o.key,Tof(clk.ms)).a,1.5):null;
    return `<h2>${o.name}</h2><div class="sub">${o.type}${o.moons!=null?' · '+o.moons+(o.moons===1?' moon':o.moons>1?' known moons':' moons'):''}</div><dl>`+
      (o.key!=='sun'?row('From Sun',fmtAU(o.rS)):'')+row('From Earth',fmtAU(o.rE))+(sky?row('Brightness',fmtMag(o.mag)):'')+row('Radius',Math.round(o.rkm).toLocaleString('en-US')+' km')+
      (per?row('Year length',per<2?Math.round(per*365.25)+' days':per.toFixed(1)+' years'):o.key==='moon'?row('Orbit','27.3 days'):'')+pos+`</dl><p>${o.desc}</p>${scaleNote}${sky&&o.key!=='sun'?'<p class="note">Switch to Solar system to fly there.</p>':''}<div class="credit">${o.key==='moon'?'Position: the main terms of the Moon\'s motion from standard lunar theory, accurate to a fraction of a degree.':o.key==='sun'?'Position: worked out from Earth\'s orbit in NASA JPL “Approximate Positions of the Planets” (E. M. Standish).':'Orbit: NASA JPL “Approximate Positions of the Planets” (E. M. Standish).'} Sizes and facts: standard published values, rounded.${o.credit?' Surface '+o.credit+'.':''}</div>`;
  }
  if(o.kind==='comet'){
    const type=o.type||(o.e>1.05?'Interstellar object':o.e<0.98?'Periodic comet':'Long-period comet');
    const a=o.e<1?o.q/(1-o.e):0, per=a?Math.pow(a,1.5):0, fmtR=r=>r>=100?Math.round(r).toLocaleString('en-US')+' AU':r.toFixed(r<10?3:1)+' AU';
    const ccTxt=o.cc==null?'':o.cc<=1?'very well known':o.cc<=3?'well known':o.cc<=5?'fairly well known':'rough';
    return `<h2>${o.name}</h2><div class="sub${o.cls==='far'?' r':o.cls==='ast'?' a':''}">${o.des} · ${type}</div><dl>${row('From Sun',fmtAU(o.rS))}${row('From Earth',fmtAU(o.rE))}${row('Perihelion',fmtDay(o.T))}${row('Closest to Sun',fmtR(o.q))}${a&&o.cls!=='comet'?row('Farthest from Sun',fmtR(o.q*(1+o.e)/(1-o.e))):''}${per&&o.cls!=='comet'?row('One orbit',per<3?Math.round(per*365.25).toLocaleString('en-US')+' days':Math.round(per).toLocaleString('en-US')+' years'):''}${o.size?row('Size',(typeof o.size==='number'?o.size+' km across':String(o.size).replace(/ x /g,' × ').replace(/^([\d.]+)$/,'$1 km across'))):''}${o.disc?row('Found',o.disc):''}${o.visited&&o.visited.length?row('Visited by',o.visited.join(', ')):''}${row('Eccentricity',o.e.toFixed(4))}${o.cc!=null?row('Orbit',ccTxt+' (JPL code '+o.cc+' of 9, 0 best)'):''}${pos}</dl><p>${o.desc}</p>${o.unc?'<p class="note">'+o.unc+'</p>':''}<div class="credit">Orbit: ${o.src||'published osculating elements for this comet, entered by hand and rounded'}. Positions far from that date are approximate.</div><p class="note">${sky?'Switch to Solar system to see its orbit and dated markers.':'Click a dated marker on its orbit to set the clock to that day.'}</p>`;
  }
  if(o.kind==='craft'){
    return `<h2>${o.name}</h2><div class="sub">Spacecraft · launched ${fmtDay(o.launch)}</div><dl>${o.on?row('From Sun',fmtAU(o.rS))+row('From Earth',fmtAU(o.rE))+row('Light travel time',(o.rE/C_AU_S/3600).toFixed(o.rE<1?2:1)+' h'):row('Status',clk.ms<o.launch?'not launched yet':'past the end of the drawn path')}${o.speed?row('Cruise speed',(o.speed*AU_KM/31557600).toFixed(1)+' km/s'):''}${o.end?row('Path ends',fmtDay(o.end)):''}</dl><p>${o.desc}</p><p class="note">Path simplified: drawn through its real dates at planets and small bodies${o.end?'':' and its published position'}, not the exact curved trajectory.</p><div class="credit">Launch and flyby dates${o.end?'':' and far position'}: published mission records from the space agencies, entered by hand and rounded.</div>`;
  }
  if(o.kind==='event'){
    const rS=fromSceneLen(o.pos);
    return `<h2>${o.parent.name}</h2><div class="sub">${o.label}</div><dl>${row('Date',fmtDay(o.t))}${row('From Sun then',fmtAU(rS))}</dl><p>Click to set the clock to this day and see where everything was.</p><div class="credit">Date and position: from the ${o.parent.name} data. Open ${o.parent.name} for its sources.</div>`;
  }
  const ra=raOf(o.u), dec=decOf(o.u);
  return `<h2>${o.name}</h2><div class="sub">${o.m} · Constellation</div><dl>${row('Brightest star',o.brightest.name)}${row('Magnitude',fmtMag(o.brightest.mag))}${row('Star distances',fmtDist(o.dmin)+' to '+fmtDist(o.dmax))}${row('Figure stars',o.members.length)}${row('Center',fmtRA(ra))}${row('',fmtDec(dec))}</dl><p>${o.d}</p><div class="credit">Names: IAU. Figure: a common stick-figure pattern. Star data: Hipparcos and Yale Bright Star Catalogue values, entered by hand and rounded.</div>`;
}
const fromSceneLen=v=>v.length();
let tipObj=null, tipAt=0;
/* ---------- A planet globe in the info popup that you can drag to turn ---------- */
const globeEl=$('#globe'), globeC=$('#globeC'), globeCap=$('#globeCap');
let globe=null;
function makeGlobe(){
  try{
    const r=new THREE.WebGLRenderer({canvas:globeC,antialias:true,alpha:true});
    r.setPixelRatio(Math.min(window.devicePixelRatio||1,2)); r.setClearColor(0x000000,0);
    const sc=new THREE.Scene(), cam=new THREE.PerspectiveCamera(30,1,0.1,60);
    sc.add(new THREE.AmbientLight(0xffffff,0.4)); const dl=new THREE.DirectionalLight(0xffffff,1.05); dl.position.set(-3,1.2,2.6); sc.add(dl);
    const view=new THREE.Group(), tiltG=new THREE.Group(), spin=new THREE.Group(); view.add(tiltG); tiltG.add(spin); sc.add(view);
    const std=new THREE.MeshStandardMaterial({roughness:1,metalness:0}), basic=new THREE.MeshBasicMaterial();
    nightShader(std,new V3(-3,1.2,2.6).normalize());   // the globe's light comes from the upper left
    const geo=new THREE.SphereGeometry(1,96,48), mesh=new THREE.Mesh(geo,std); spin.add(mesh);
    const clouds=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({transparent:true,depthWrite:false,roughness:1,metalness:0})); clouds.scale.setScalar(1.012); clouds.visible=false; spin.add(clouds);
    const ring=new THREE.Mesh(new THREE.RingGeometry(1.24,2.27,160,1),new THREE.MeshBasicMaterial({transparent:true,side:THREE.DoubleSide,depthWrite:false,color:0xd8ccb0}));
    ring.rotation.x=-Math.PI/2; tiltG.add(ring);
    return {r,sc,cam,view,tiltG,spin,mesh,clouds,std,basic,ring,key:null,rx:0.3,ry:0,vy:0.25,dist:4.6,drag:null,w:0,h:0};
  }catch(err){ return null; }
}
function globeShow(b){
  if(!globe) globe=makeGlobe();
  if(!globe){ globeEl.hidden=true; return; }
  globeEl.hidden=false;
  if(globe.key===b.key) return;
  globe.key=b.key;
  const src=b.mesh.material, mat=b.key==='sun'?globe.basic:globe.std; mat.map=src.map;
  if(mat===globe.std){ mat.normalMap=src.normalMap||null; if(src.normalMap) mat.normalScale.copy(src.normalScale); mat.roughnessMap=src.roughnessMap||null;
    mat.emissiveMap=src.emissiveMap||null; mat.emissive.set(src.emissiveMap?0xffd9a0:0); mat.emissiveIntensity=src.emissiveMap?1.3:1; }
  mat.needsUpdate=true; globe.mesh.material=mat;
  const cl=b.clouds&&b.clouds.visible; globe.clouds.visible=!!cl; if(cl){ globe.clouds.material.map=b.clouds.material.map; globe.clouds.material.opacity=b.clouds.material.opacity; globe.clouds.material.needsUpdate=true; }
  globe.tiltG.rotation.z=-(b.tilt||0)*D2R;
  globe.ring.visible=!!b.ring; if(b.ring){ if(b.ringRadial&&!globe.ringRadial){ globe.ring.geometry=radialRingGeo(); globe.ringRadial=true; } globe.ring.material.map=b.ring.material.map; globe.ring.material.color.copy(b.ring.material.color); globe.ring.material.needsUpdate=true; }
  globe.dist=b.ring?7.2:4.6; globe.rx=b.ring?0.42:0.3; globe.ry=0; globe.vy=0.25;
  globeCap.textContent=b.credit?'Drag to turn it · Real '+b.credit:'Drag to turn it · surface painted for illustration';
}
function globeRender(dt){
  const G=globe; if(!G) return;
  const w=globeC.clientWidth||270, h=globeC.clientHeight||190;
  if(w!==G.w||h!==G.h){ G.w=w; G.h=h; G.r.setSize(w,h,false); G.cam.aspect=w/h; G.cam.updateProjectionMatrix(); }
  if(!G.drag){ G.ry+=G.vy*dt; G.vy+=(0.25-G.vy)*(1-Math.exp(-dt*1.5)); }     // glides after a flick, then settles into a slow turn
  G.view.rotation.x=G.rx; G.spin.rotation.y=G.ry;
  G.cam.position.set(0,0,G.dist); G.cam.lookAt(0,0,0);
  G.r.render(G.sc,G.cam);
}
globeC.addEventListener('pointerenter',()=>{ mouse.in=false; hover=null; });
globeC.addEventListener('pointerdown',e=>{ if(!globe) return; e.stopPropagation(); e.preventDefault(); try{ globeC.setPointerCapture(e.pointerId); }catch(err){}
  globe.drag={id:e.pointerId,x:e.clientX,y:e.clientY,t:performance.now()}; globe.vy=0; mouse.in=false; hover=null; });
globeC.addEventListener('pointermove',e=>{ const G=globe; if(!G||!G.drag||G.drag.id!==e.pointerId) return; e.stopPropagation();
  const now=performance.now(), dx=e.clientX-G.drag.x, dy=e.clientY-G.drag.y, dt=Math.max(1,now-G.drag.t)/1000;
  G.ry+=dx*0.012; G.rx=Math.max(-1.3,Math.min(1.3,G.rx+dy*0.012)); G.vy=G.vy*0.4+(dx*0.012/dt)*0.6;
  G.drag.x=e.clientX; G.drag.y=e.clientY; G.drag.t=now; });
const globeEnd=e=>{ if(globe&&globe.drag&&globe.drag.id===e.pointerId){ if(performance.now()-globe.drag.t>90) globe.vy=0; globe.drag=null; } };
globeC.addEventListener('pointerup',globeEnd); globeC.addEventListener('pointercancel',globeEnd);
globeC.addEventListener('wheel',e=>{ e.preventDefault(); e.stopPropagation(); if(globe) globe.dist=Math.max(2.4,Math.min(12,globe.dist*Math.exp(e.deltaY*0.0012))); },{passive:false});
globeC.addEventListener('click',e=>e.stopPropagation());

function showTip(o){
  if(o.kind==='body') globeShow(o); else globeEl.hidden=true;
  const now=performance.now();
  if(o===tipObj&&o.kind==='launch'&&o.fl&&o.R&&now-tipAt>250){ tipAt=now; flightLive(o); }
  else if(o!==tipObj||((o.kind==='body'||o.kind==='comet'||o.kind==='craft')&&now-tipAt>400)){ tipBody.innerHTML=tipHTML(o)+'<button class="act shr" data-share>Share this view</button>'; tipObj=o; tipAt=now; if(o.kind==='gal'||o.kind==='gxy') paintInto(tipBody.querySelector('.shotC'),o,640,400); }
  tip.classList.add('on'); document.body.classList.add('tipon');
}
function hideTip(){ tip.classList.remove('on'); document.body.classList.remove('tipon'); tipObj=null; }
let tipXY=null; const placeTipLast=()=>{ if(tipXY) placeTip(tipXY[0],tipXY[1]); };
function placeTip(x,y){
  if(coarse||innerWidth<=700) return;
  tipXY=[x,y]; const ts=(layout.tip&&layout.tip.s)||1, w=tip.offsetWidth*ts, h=tip.offsetHeight*ts; let tx=x+18, ty=y+18;
  if(tx+w>W-10) tx=x-w-18; if(ty+h>H-10) ty=y-h-18; tx=Math.max(10,tx); ty=Math.max(10,ty);
  tip.style.transformOrigin='0 0'; tip.style.transform=`translate(${tx}px,${ty}px)`+(ts!==1?` scale(${ts})`:'');
}
$('#tipX').addEventListener('click',e=>{ e.stopPropagation(); selected=null; hideTip(); });

/* ---------- Selecting things ---------- */
const markFlareCard=f=>{ if(galOpen&&gTab==='flare') markCard(f); };
function focusFlare(f){
  setMode('solar'); const sun=bodyByKey.sun;
  setClock(f.s-15*60000,'Clock set to 15 minutes before the '+f.cls+' flare of '+fmtDay(f.p)+'. It plays at 1 hour per second once the view arrives.');
  const hi=RATES.indexOf(3600); if(hi>=0) clk.idx=hi; clk.play=false;
  updateEphemeris(clk.ms); updateFlares();
  const toE=bodyByKey.earth.pos.clone().sub(sun.pos); toE.y=0; toE.normalize();
  const n=toE.clone().applyAxisAngle(_fy,f.lon*D2R).multiplyScalar(Math.cos(f.lat*D2R)).addScaledVector(_fy,Math.sin(f.lat*D2R)).normalize();
  flyTo(sun); fly.anim.d1=sun.disp*4.2; fly.anim.dir.copy(n).multiplyScalar(0.75).addScaledVector(toE,0.45).normalize();
  selected=f; showTip(f); markFlareCard(f);
  const tok=focusFlare.tok=(focusFlare.tok||0)+1; setTimeout(()=>{ if(focusFlare.tok===tok&&selected===f) clk.play=true; },(fly.anim?fly.anim.dur:0)+300);
}
function focusLaunch(L){
  if(L.fl&&flightOf(L)){ watchLaunch(L,false); if(galOpen&&gTab==='launch') markCard(L); return; }
  setMode('solar'); const earth=bodyByKey.earth, sun=bodyByKey.sun;
  const sp=L.craft?YR/12:!L.goes?3600:L.dest==='moon'?43200:GEO_DEST[L.dest]||L.dest==='sun'?604800:{venus:YR/12,mars:YR/12,mercury:YR/12,helio:YR/12,comet:YR/12,ast:YR/2,jupiter:YR/2}[L.dest]||YR;
  const idx=RATES.indexOf(sp); if(idx>=0) clk.idx=idx; clk.play=false;
  setClock(L.t-sp*1000*1.2,'Clock set to just before the launch of '+L.name+' on '+fmtDay(L.t)+'. It plays once the view arrives.');
  updateEphemeris(clk.ms); siteWorld(L.sk,_lp,_lu);
  if(!L.goes||GEO_DEST[L.dest]){ flyTo(earth); const k=S.scale>1?Math.max(1,S.scale/12):1;
    fly.anim.d1=!L.goes?earth.disp*5:L.dest==='moon'?0.0026*k*2.4:0.01*k*2.4; fly.anim.dir.copy(_lu).multiplyScalar(0.8).add(_lv.set(0,0.6,0)).normalize(); }
  else { const E=cruiseEnds(L), r=Math.max(1,Math.hypot(E.b.x,E.b.y)); flyTo(sun); fly.anim.d1=Math.min(90,r*2.4); fly.anim.dir.set(0.25,0.9,0.35).normalize(); }
  selected=L; showTip(L); if(galOpen&&gTab==='launch') markCard(L);
  selected=L; showTip(L);
  const tok=focusLaunch.tok=(focusLaunch.tok||0)+1; setTimeout(()=>{ if(focusLaunch.tok===tok&&selected===L) clk.play=true; },(fly.anim?fly.anim.dur:0)+300);
}
function focusSat(s){
  setMode('solar');
  if(Math.abs(clk.ms-satSet.fetched)>=SAT_WINDOW){ setClock(Date.now(),'Clock set to now, so the orbit data is fresh enough to place '+s.name+'.'); }
  updateEphemeris(clk.ms); bodyByKey.earth.tiltG.updateMatrixWorld(true); bodyByKey.earth.tiltG.getWorldQuaternion(_sq); propSat(s,new Date(clk.ms));
  if(!s.ok){ toast('The position of '+s.name+' could not be worked out for this date.'); return; }
  satScene(s,s.pos); flyTo(s); fly.anim.d1=bodyByKey.earth.disp*0.6; fly.anim.dir.copy(s.pos).sub(bodyByKey.earth.pos).normalize().multiplyScalar(0.7).add(_lv.copy(bodyByKey.sun.pos).sub(s.pos).normalize().multiplyScalar(0.8)).add(_lu.set(0,0.2,0)).normalize();   // from the sunlit side, a little above
  selected=s; showTip(s);
}
function setClock(ms,msg){ clk.ms=Math.max(T_MIN,Math.min(T_MAX,ms)); if(msg) toast(msg); }
function focus(o){
  if(FOCUS2[o.kind]){ FOCUS2[o.kind](o); return; }
  if(o.kind==='gal'||o.kind==='sys'||o.kind==='gxy'){ if(state.mode!=='sky') setMode('sky'); slewTo(o.u,o.kind==='gal'?10:o.kind==='gxy'?(o.fov||6):14); selected=o; showTip(o); markCard(o); return; }
  if(o.kind==='flare'){ focusFlare(o); return; }
  if(o.kind==='launch'){ focusLaunch(o); return; }
  if(o.kind==='sat'){ focusSat(o); return; }
  if(o.kind==='scope'){ setMode('solar'); if(clk.ms<JWST.arrive) setClock(Date.now(),'Clock set to now: Webb reached L2 in January 2022.'); state.sats=true; $('#tSats').checked=true; updateEphemeris(clk.ms); updateModels(); flyTo(JWST); fly.anim.d1=bodyByKey.earth.disp*0.5; fly.anim.dir.copy(JWST.pos).sub(bodyByKey.sun.pos).normalize().multiplyScalar(-0.4).add(_lv.set(0,0.8,0)).normalize(); selected=JWST; showTip(JWST); return; }
  if(o.kind==='event'){ setClock(o.t,'Clock set to '+fmtDay(o.t)+': '+o.name); clk.play=false; selected=o.parent; if(state.mode==='solar') flyTo(o.parent); return; }
  if(o.kind==='craft'||o.kind==='region'||(o.kind==='body'&&o.key==='earth')){ setMode('solar'); flyTo(o); return; }
  if(state.mode==='solar'){
    if(o.kind==='body'||o.kind==='comet'){ flyTo(o); return; }
    setMode('sky');
  }
  let f=null;
  if(o.kind==='con') f=Math.max(25,Math.min(75,o.extent*2.4/Math.min(1,W/H)));   // fit the figure on narrow phone screens too
  else if(o.kind==='dso') f=Math.max(FOV_MIN,Math.min(state.fov,o.dispDeg*5));
  else f=Math.min(state.fov,o.kind==='body'&&o.key==='moon'?12:40);
  slewTo(o.u,f); selected=o; showTip(o);
}

/* ---------- Input: drag look with inertia, pinch zoom, wheel zoom, tap/click select ---------- */
const ptrs=new Map(); let drag=null, pinch=null, locked=false;
const radPerPx = () => (state.mode==='sky'?state.fov:fcam.fov)*D2R/H;   // grab the sky: the point under the cursor stays under it at any zoom
function look(dx,dy,grab){
  if(state.mode==='sky'){ state.yaw+=dx*radPerPx()*grab; state.pitch=Math.max(-PMAX,Math.min(PMAX,state.pitch+dy*radPerPx()*grab)); return; }
  if(fly.anim){ const o=fly.anim.o; fly.anim=null; setFollow(o,fcam.position.distanceTo(o.pos),fcam.position.clone().sub(o.pos).normalize()); }
  if(fly.follow){ fly.az-=dx*0.006*grab; fly.el=Math.max(-1.55,Math.min(1.55,fly.el+dy*0.006*grab)); }
  else { fly.yaw+=dx*radPerPx()*grab; fly.pitch=Math.max(-PMAX,Math.min(PMAX,fly.pitch+dy*radPerPx()*grab)); }
}
function dolly(f){   // f>1 moves away from the target (or backward in free flight)
  if(state.mode!=='solar') return;
  if(fly.anim){ const o=fly.anim.o; fly.anim=null; setFollow(o,fcam.position.distanceTo(o.pos),fcam.position.clone().sub(o.pos).normalize()); }
  if(fly.follow){ fly.dist=Math.max(minDist(fly.follow),Math.min(4e5,fly.dist*f)); }
  else { const sp=nearestSurface(fly.pos)*0.9+1e-5, d=new V3(0,0,-1).applyQuaternion(fcam.quaternion); fly.pos.addScaledVector(d,-Math.log(f)*sp*3); }
}
cv.addEventListener('pointerdown',e=>{
  if(e.ctrlKey&&e.altKey) return;   // Ctrl+Alt drag is for moving windows, never the view
  if(e.pointerType==='mouse'&&e.button!==0){ if(e.button===2){ selected=null; hideTip(); } return; }   // right-click closes the popup, it never selects
  if(locked){ const o=pick(W/2,H/2,false); if(o) focus(o); return; }
  cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});
  slew=null;
  if(ptrs.size===1){ drag={x:e.clientX,y:e.clientY,t:performance.now(),t0:performance.now(),moved:0,touch:e.pointerType!=='mouse'}; state.vy=state.vp=0; cv.classList.add('drag'); }
  else if(ptrs.size===2){ const [a,b]=[...ptrs.values()]; pinch={d:Math.hypot(a.x-b.x,a.y-b.y),f:state.tFov,last:Math.hypot(a.x-b.x,a.y-b.y)}; drag=null; }
});
cv.addEventListener('pointermove',e=>{
  if(e.pointerType==='mouse'){ mouse.x=e.clientX; mouse.y=e.clientY; mouse.in=true; }
  if(!ptrs.has(e.pointerId)) return;
  ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});
  if(pinch&&ptrs.size>=2){ const [a,b]=[...ptrs.values()]; const d=Math.max(1,Math.hypot(a.x-b.x,a.y-b.y));
    if(state.mode==='sky') state.tFov=clampFov(pinch.f*pinch.d/d); else dolly(pinch.last/d); pinch.last=d; return; }
  if(drag){
    const now=performance.now(), dx=e.clientX-drag.x, dy=e.clientY-drag.y, dt=Math.max(1,now-drag.t)/1000;
    look(dx,dy,1);
    if(state.mode==='sky'){ const k=radPerPx(); state.vy=state.vy*0.5+(dx*k/dt)*0.5; state.vp=state.vp*0.5+(dy*k/dt)*0.5; }
    drag.moved+=Math.abs(dx)+Math.abs(dy); drag.x=e.clientX; drag.y=e.clientY; drag.t=now;
  }
});
function endPtr(e){
  if(!ptrs.has(e.pointerId)) return; ptrs.delete(e.pointerId);
  if(ptrs.size<2) pinch=null;
  if(drag&&ptrs.size===0){
    const now=performance.now();
    if(drag.moved<7&&now-drag.t0<450){                 // a click or tap
      const o=pick(e.clientX,e.clientY,drag.touch);
      if(o) focus(o); else if(drag.touch){ selected=null; hideTip(); }
      state.vy=state.vp=0;
    } else if(now-drag.t>90){ state.vy=state.vp=0; }   // released after holding still: no fling
    drag=null; cv.classList.remove('drag');
  }
}
cv.addEventListener('pointerup',endPtr); cv.addEventListener('pointercancel',endPtr);
cv.addEventListener('pointerleave',e=>{ if(e.pointerType==='mouse') mouse.in=false; });
cv.addEventListener('wheel',e=>{ e.preventDefault(); slew=null; const dy=e.deltaY*(e.deltaMode===1?40:1);
  if(state.mode==='sky') state.tFov=clampFov(state.tFov*Math.exp(dy*0.0012)); else dolly(Math.exp(dy*0.0015)); },{passive:false});

// A right-click anywhere outside the popup closes it, and the browser's own menu stays off the scene.
/* A double right-click: over a window it goes back to its usual size in the middle of the screen; over the sky or space it
   centres the view on what was clicked (or on that spot). A single right-click works as before. */
let rc0=null;
function dblRight(x,y){
  const el=winUnder(x,y);
  if(el){ const id=el.id;
    if(id==='tip'){ delete layout.tip; applyDims('tip'); const w=tip.offsetWidth, h=tip.offsetHeight; placeTip(Math.max(10,innerWidth/2-w/2-18),Math.max(10,innerHeight/2-h/2-18)); }
    else if(EXTRA_WIN[id]){ delete layout[id]; applyExtraScales(); }
    else if(!(id==='gallery'&&phoneish())){ layout[id]={x:0.5,y:0.5}; applyPos(id); }
    layDirty=true; saveLayout(); toast('That window is back to its usual size, in the middle of the screen.'); return true; }
  if(x<0||y<0||x>innerWidth||y>innerHeight) return false;
  const o=pick(x,y,false);
  if(o){ focus(o); return true; }
  if(state.mode==='sky'||!fly.follow){ look(W/2-x,H/2-y,1); return true; }
  return false;
}
document.addEventListener('contextmenu',e=>{
  const now=performance.now(), tx=e.target&&e.target.closest&&e.target.closest('input,textarea,select,a,[contenteditable]');
  const dbl=rc0&&now-rc0.t<450&&Math.hypot(e.clientX-rc0.x,e.clientY-rc0.y)<14;
  rc0=dbl?null:{t:now,x:e.clientX,y:e.clientY};
  if(!tx&&(e.target===cv||labelLayer.contains(e.target)||winUnder(e.clientX,e.clientY))) e.preventDefault();
  if(dbl&&!tx){ e.preventDefault(); if(dblRight(e.clientX,e.clientY)) return; }
  if(e.ctrlKey&&e.altKey){ e.preventDefault(); return; }
  if(tip.contains(e.target)) return;
  if(e.target===cv) e.preventDefault();
  selected=null; hideTip();
});

/* Pointer lock "free look": mouse moves the view like a first-person game. */
const flBtn=$('#fl');
flBtn.addEventListener('click',()=>{ try{ const p=cv.requestPointerLock(); if(p&&p.catch) p.catch(()=>toast('Free look is not allowed in this window. Drag to look instead.')); }catch(err){ toast('Free look is not available here. Drag to look instead.'); } });
document.addEventListener('pointerlockchange',()=>{ locked=document.pointerLockElement===cv; flBtn.textContent=locked?'Exit (Esc)':'Free look'; if(locked) toast('Free look on. Click to select under the crosshair, Esc to exit.'); });
document.addEventListener('pointerlockerror',()=>toast('Free look is not allowed in this window. Drag to look instead.'));
document.addEventListener('mousemove',e=>{ if(!locked) return; slew=null; look(e.movementX,e.movementY,-0.7); });

/* Keyboard. Sky: WASD/arrows turn, Q/E zoom. Solar system: WASD fly, Q/E down/up, Shift faster, arrows look.
   Both: R reset, L lines, N names, Space pause, [ and ] change the clock speed. */
const keys=new Set();
addEventListener('keydown',e=>{
  if(e.target.tagName==='SELECT'||e.target.tagName==='INPUT') return;
  const k=e.key.toLowerCase(); keys.add(k);
  if(k==='escape'&&editing){ setEditing(false); return; }
  if(k==='escape'&&galOpen){ setGallery(false); return; }
  if(k==='g'&&!e.ctrlKey&&!e.metaKey&&!e.altKey) setGallery(!galOpen);
  if(k==='r') reset();
  if(k==='l') toggle('tLines'); if(k==='n') toggle('tCon');
  if(k===' '){ clk.play=!clk.play; e.preventDefault(); }
  if(k==='['||k===',') stepRate(-1); if(k===']'||k==='.') stepRate(1);
  if(k==='m') setMode(state.mode==='sky'?'solar':'sky');
  if(['arrowup','arrowdown','arrowleft','arrowright'].includes(k)) e.preventDefault();
});
addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
addEventListener('blur',()=>keys.clear());
function toggle(id){ const el=$('#'+id); el.checked=!el.checked; el.dispatchEvent(new Event('change')); }

/* ---------- Panel controls ---------- */
const bindSw=(id,key)=>$('#'+id).addEventListener('change',e=>{ state[key]=e.target.checked; });
bindSw('tLines','lines'); bindSw('tCon','conNames'); bindSw('tStar','starNames'); bindSw('tDso','dso'); bindSw('tMw','mw');
bindSw('tPlan','planets'); bindSw('tReg','regions'); bindSw('tCom','comets'); bindSw('tCraft','craft'); bindSw('tOrb','orbits'); bindSw('tFlare','flares'); bindSw('tLaunch','launches'); bindSw('tSats','sats');
$('#satCats').innerHTML=ORB_CATS.map(c=>`<label><input type="checkbox" data-cat="${c[0]}" checked><i style="background:${c[2]}"></i>${c[1]}</label>`).join('');
$('#satCats').addEventListener('change',e=>{ const c=e.target.dataset&&e.target.dataset.cat; if(c){ state.satCats[c]=e.target.checked; if(selected&&selected.kind==='sat'&&selected.cat===c&&!e.target.checked){ selected=null; hideTip(); } } });
bindSw('tGal','gal'); bindSw('tSys','sys'); bindSw('tGxy','gxy'); bindSw('tGlow','glow');
/* Orbits: planets and moons only (the default), or every orbit. Saved in this browser. */
const OKEY='ue-orbits-v1'; try{ state.allOrbits=localStorage.getItem(OKEY)==='all'; }catch(err){ state.allOrbits=false; }
$('#orbSel').value=state.allOrbits?'all':'pm';
$('#orbSel').addEventListener('change',e=>{ state.allOrbits=e.target.value==='all'; try{ localStorage.setItem(OKEY,e.target.value); }catch(err){} toast(state.allOrbits?'Showing every orbit and spacecraft path.':'Showing planet and moon orbits. Select an object to see its path.'); });
const pathShown=o=>!!(state.allOrbits||selected===o||(selected&&selected.kind==='event'&&selected.parent===o));
$('#scaleSel').addEventListener('change',e=>{ S.scale=+e.target.value; if(fly.follow&&fly.follow.kind==='body') fly.dist=Math.max(fly.dist,minDist(fly.follow)); });
$('#dateIn').addEventListener('change',e=>{ const v=e.target.value; if(!v) return; const t=Date.parse(v+'T12:00:00'); if(isFinite(t)) setClock(t,'Clock set to '+fmtDay(t)); });
function reset(){ selected=null; hideTip(); if(state.mode==='sky') slewTo(state.hz?homeDir():HOME,70); else overview(); }
$('#reset').addEventListener('click',reset);
let zoomHold=0;
for(const [id,dir] of [['zin',1],['zout',-1]]){
  const b=$('#'+id);
  b.addEventListener('pointerdown',e=>{ e.preventDefault(); slew=null; zoomHold=dir; if(state.mode==='sky') state.tFov=clampFov(state.tFov/Math.pow(1.25,dir)); });
  for(const ev of ['pointerup','pointerleave','pointercancel']) b.addEventListener(ev,()=>{ zoomHold=0; });
}
$('#zfree').addEventListener('click',()=>{ if(fly.follow||fly.anim){ leaveFollow(); toast('Free flight: drag to look, WASD or the + and − buttons to fly.'); } else { const o=selected&&selected.pos?selected:bodyByKey.sun; flyTo(o); updateFreeBtn(); } });
const panel=$('#panel'), menuBtn=$('#menuBtn');
menuBtn.addEventListener('click',()=>{ const o=panel.classList.toggle('open'); menuBtn.setAttribute('aria-expanded',o); });
{
  const sel=$('#jump'), grp=(label,items)=>`<optgroup label="${label}">${items.map(([v,t])=>`<option value="${v}">${t}</option>`).join('')}</optgroup>`;
  sel.insertAdjacentHTML('beforeend',
    grp('Solar system',bodies.map(b=>['body:'+b.key,b.name]))+
    grp('Comets and interstellar objects',comets.filter(c=>c.cls==='comet').map(c=>['comet:'+c.id,c.name+' ('+c.des+')']))+
    grp('Dwarf planets and far objects',comets.filter(c=>c.cls==='far').map(c=>['comet:'+c.id,c.name]))+
    grp('Asteroids',comets.filter(c=>c.cls==='ast').map(c=>['comet:'+c.id,c.name]))+
    grp('Spacecraft',crafts.map(c=>['craft:'+c.id,c.name]))+
    grp('Space stations and telescopes',[['sat:25544','International Space Station'],['sat:48274','Tiangong space station'],['sat:20580','Hubble Space Telescope'],['sat:25867','Chandra X-ray Observatory'],['sat:60133','GOES 19 (geostationary)'],['scope:webb','James Webb Space Telescope (at L2)']])+
    grp('Space launch milestones',launches.filter(L=>L.ms).map(L=>['launch:'+L.id,L.name+' · '+L.date.slice(0,4)]))+
    grp('Solar flares',flares.slice().sort((a,b)=>b.p-a.p).map(f=>['flare:'+f.id,f.cls+' · '+f.date]))+
    grp('Edges of the solar system',regionList.map(o=>['region:'+o.id,o.name+(o.hyp?' (expected)':'')]))+
    grp('Constellations',cons.slice().sort((a,b)=>a.name.localeCompare(b.name)).map(c=>['con:'+c.key,c.name]))+
    grp('Webb pictures',spotsGal.map(o=>['gal:'+o.id,o.lbl+' ('+o.date.slice(0,7)+')']))+
    grp('Imaged star systems',spotsSys.map(o=>['sys:'+o.id,o.name]))+
    grp('Named galaxies',spotsGxy.map(o=>['gxy:'+o.id,o.name]))+
    grp('Deep-sky objects',dsos.slice().sort((a,b)=>a.name.localeCompare(b.name)).map(o=>['dso:'+o.id,o.name+' ('+o.cat+')']))+
    grp('Bright stars',stars.filter(s=>s.mag<2.1).sort((a,b)=>a.name.localeCompare(b.name)).map(s=>['star:'+s.id,s.name])));
  const find={gal:k=>spotBy['gal:'+k],sys:k=>spotBy['sys:'+k],gxy:k=>spotBy['gxy:'+k],con:k=>conByKey[k],dso:k=>dsoById[k],star:k=>starById[k],body:k=>bodyByKey[k],comet:k=>cometById[k],craft:k=>crafts.find(c=>c.id===k),region:k=>regionById[k],flare:k=>flareById[k],launch:k=>launchById[k],sat:k=>satGet(k),scope:k=>JWST};
  sel.addEventListener('change',()=>{
    const [k,id]=sel.value.split(':'); const o=find[k]&&find[k](id);
    if(o){ focus(o); if(innerWidth<=700||coarse){ panel.classList.remove('open'); menuBtn.setAttribute('aria-expanded',false); } }
    sel.value=''; sel.blur();
  });
}
/* ---------- Movable controls: unlock to drag them anywhere, lock to pin them ----------
   Positions are saved as fractions of the free space, so a layout still fits after rotating a phone.
   Saved in this browser, and to your own private storage in Claude when the page has it. */
const MOVABLE=['hud','menuBtn','panel','modes','clock','zoom','gallery'], dock=$('#dock'), LKEY='ue-layout-v1';
let layout={}, editing=false, layDirty=false, layDoc=null, mv=null, noClickUntil=0, noClickEl=null;
try{ layout=JSON.parse(localStorage.getItem(LKEY)||'{}')||{}; }catch(err){ layout={}; }
const clampN=(v,a,b)=>Math.max(a,Math.min(b,v));
const isShown=el=>el.getClientRects().length>0;
const phoneish=()=>innerWidth<=700||coarse;
function saveLayout(){
  try{ localStorage.setItem(LKEY,JSON.stringify(layout)); }catch(err){}
  try{ localStorage.setItem(SKEY,JSON.stringify(osz)); }catch(err){}
  if(layDoc) layDoc.set({layout:JSON.stringify(layout),sizes:JSON.stringify(osz),at:Date.now()}).catch(()=>{});
}
function detach(el){
  if(el.id==='gallery'){   // the drawer keeps its slide animation, so only its box is pinned
    Object.assign(el.style,{left:el.offsetLeft+'px',top:el.offsetTop+'px',right:'auto',bottom:'auto',width:el.offsetWidth+'px',height:Math.min(el.offsetHeight,innerHeight-16)+'px'}); return; }
  const r=el.getBoundingClientRect();
  if(el.parentNode===dock){ el.style.width=Math.min(r.width,innerWidth-16)+'px'; document.body.insertBefore(el,dock); }
  Object.assign(el.style,{position:'fixed',left:r.left+'px',top:r.top+'px',right:'auto',bottom:'auto',transform:'none',margin:'0'});
}
function applyPos(id){
  const el=$('#'+id), p=layout[id];
  if(!p||(id==='gallery'&&phoneish())){
    for(const k of ['position','left','top','right','bottom','transform','margin','width','height','scale','transformOrigin']) el.style[k]='';
    if(id==='modes'||id==='clock'){ if(el.parentNode!==dock){ if(id==='modes') dock.insertBefore(el,dock.firstChild); else dock.appendChild(el); } }
    return;
  }
  if(!isShown(el)) return;                         // the phone menu panel while it is closed
  if(el.parentNode===dock||!el.style.left) detach(el);
  if(el.style.width) el.style.width=Math.min(parseFloat(el.style.width),innerWidth-16)+'px';
  if(id==='gallery'&&el.style.height) el.style.height=Math.min(parseFloat(el.style.height),innerHeight-16)+'px';
  const sc=p.s||1; el.style.scale=sc!==1?String(sc):''; el.style.transformOrigin=sc!==1?'0 0':'';
  const w=el.offsetWidth*sc, h=el.offsetHeight*sc;
  el.style.left=clampN(p.x,0,1)*Math.max(0,innerWidth-w)+'px'; el.style.top=clampN(p.y,0,1)*Math.max(0,innerHeight-h)+'px';
}
const winScale=id=>(layout[id]&&layout[id].s)||1;   // the info window and the fixed windows keep {s} only
const applyLayout=()=>{ MOVABLE.forEach(applyPos); if(tipObj) placeTipLast(); };
function startMove(el,e,capEl){
  e.preventDefault(); e.stopPropagation(); try{ capEl.setPointerCapture(e.pointerId); }catch(err){}
  detach(el); const r=el.getBoundingClientRect();
  mv={id:el.id,el,pid:e.pointerId,ox:e.clientX-r.left,oy:e.clientY-r.top}; el.classList.add('moving');
}
function moveTo(e){
  const sc=winScale(mv.id), el=mv.el, w=el.offsetWidth*sc, h=el.offsetHeight*sc, fw=Math.max(1,innerWidth-w), fh=Math.max(1,innerHeight-h);
  const x=clampN(e.clientX-mv.ox,0,fw), y=clampN(e.clientY-mv.oy,0,fh);
  el.style.left=x+'px'; el.style.top=y+'px'; layout[mv.id]={x:x/fw,y:y/fh}; if(sc!==1) layout[mv.id].s=sc; layDirty=true;
}
function endMove(e){ if(!mv||mv.pid!==e.pointerId) return; mv.el.classList.remove('moving'); noClickEl=mv.el; mv=null; noClickUntil=performance.now()+350; saveLayout(); }
for(const id of MOVABLE){
  const el=$('#'+id), g=document.createElement('div'); g.className='grab'; g.setAttribute('aria-hidden','true'); el.appendChild(g);
  g.addEventListener('pointerdown',e=>startMove(el,e,g));
}
/* On a computer, Ctrl+Alt with a left-button drag moves any window at any time, even while the controls are locked. */
const movSel=MOVABLE.map(i=>'#'+i).join(',');
addEventListener('pointerdown',e=>{
  if(mv||!(e.ctrlKey&&e.altKey)||e.button!==0) return;
  const el=e.target&&e.target.closest&&e.target.closest(movSel); if(!el) return;
  if(el.id==='gallery'&&phoneish()) return;
  startMove(el,e,el);
},true);
addEventListener('pointermove',e=>{ if(mv&&mv.pid===e.pointerId){ e.preventDefault(); e.stopPropagation(); moveTo(e); } },true);
addEventListener('pointerup',e=>{ if(mv&&mv.pid===e.pointerId){ e.stopPropagation(); endMove(e); } },true);
addEventListener('pointercancel',e=>{ if(mv&&mv.pid===e.pointerId) endMove(e); },true);
document.addEventListener('mousedown',e=>{ if(e.ctrlKey&&e.altKey&&e.target.closest&&e.target.closest(movSel)) e.preventDefault(); },true);
// after a move, and while unlocked, a tap on a control never presses its buttons
document.addEventListener('click',e=>{ if((editing&&e.target.closest&&e.target.closest('.grab'))||(noClickEl&&noClickEl.contains(e.target)&&performance.now()<noClickUntil)){ e.preventDefault(); e.stopPropagation(); } },true);
const modKeys=e=>document.body.classList.toggle('ctrlalt',!coarse&&!!(e.ctrlKey&&e.altKey));
addEventListener('keydown',modKeys,true); addEventListener('keyup',modKeys,true); addEventListener('blur',()=>document.body.classList.remove('ctrlalt'));
const tMove=$('#tMove');
function setEditing(on){
  editing=on; document.body.classList.toggle('editing',on); tMove.checked=on;
  if(on){ selected=null; hideTip(); toast('Controls unlocked. Drag them where you like, then tap Lock in place.'); }
  else toast('Controls locked in place.');
}
tMove.addEventListener('change',e=>setEditing(e.target.checked));
$('#layDone').addEventListener('click',()=>setEditing(false));
$('#layReset').addEventListener('click',()=>{ layout={}; layDirty=true; applyLayout(); saveLayout(); toast('Controls are back in their usual places.'); });
addEventListener('resize',()=>requestAnimationFrame(applyLayout));
/* Ctrl+Shift+Alt and the wheel resize whatever the mouse is over: a window, or an object in the scene.
   Wheel up enlarges, wheel down shrinks. Ctrl+Shift+Alt and a middle click puts it back. The view and the page do not zoom. */
const WMIN=0.6, WMAX=2.2, sizeKeys=e=>e.ctrlKey&&e.shiftKey&&e.altKey;
function winUnder(x,y){
  if(tip.classList.contains('on')&&!phoneish()){ const r=tip.getBoundingClientRect(); if(x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom) return tip; }
  for(const id of Object.keys(EXTRA_WIN)){ const el=$('#'+id); if(!el||!isShown(el)) continue; const r=el.getBoundingClientRect(); if(r.width&&x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom) return el; }
  for(const id of MOVABLE){ const el=$('#'+id); if(!isShown(el)||(id==='gallery'&&!el.classList.contains('open'))) continue; const r=el.getBoundingClientRect(); if(r.width&&x>=r.left&&x<=r.right&&y>=r.top&&y<=r.bottom) return el; }
  return null;
}
/* windows that are not dragged around (the place search, the guide bar) keep their place and only change size */
const EXTRA_WIN={locBox:'50% 0',gbar:'50% 100%',help:'50% 0'};
function applyExtraScales(){ for(const [id,o] of Object.entries(EXTRA_WIN)){ const el=$('#'+id); if(!el) continue; const sc=(layout[id]&&layout[id].s)||1; el.style.scale=sc!==1?String(sc):''; el.style.transformOrigin=sc!==1?o:''; } }
function setWinScale(el,s){
  const id=el.id;
  if(id==='tip'||EXTRA_WIN[id]){ const q=layout[id]||{}; if(s===1) delete q.s; else q.s=s; if(Object.keys(q).length) layout[id]=q; else delete layout[id];
    if(id==='tip'){ if(typeof applyDims==='function') applyDims('tip'); placeTipLast(); } else applyExtraScales(); }
  else {
    if(id==='gallery'&&phoneish()) return;
    if(!layout[id]){ detach(el); const s0=1, w=el.offsetWidth*s0, h=el.offsetHeight*s0, r=el.getBoundingClientRect();
      layout[id]={x:clampN(r.left/Math.max(1,innerWidth-w),0,1),y:clampN(r.top/Math.max(1,innerHeight-h),0,1)}; }
    if(s===1) delete layout[id].s; else layout[id].s=s;
    applyPos(id);
  }
  layDirty=true; saveLayout();
}
function scaleObj(o,f,reset){
  if(o.kind==='region'){ toast(o.name+' is drawn at its real size, so it can’t be resized.'); return; }
  if(o.kind==='con') return;
  const k=objKey(o), lim=o.kind==='body'?(o.key==='sun'?[0.25,4]:[0.25,12]):[0.4,8];
  const v=reset?1:clampN((osz[k]||1)*f,lim[0],lim[1]);
  if(Math.abs(v-1)<0.03) delete osz[k]; else osz[k]=+v.toFixed(3);
  applyAllSizes(); saveLayout();
  const nm=o.name||o.lbl||'This object';
  toast(osz[k]?nm+' shown at '+osz[k].toFixed(2)+'× its usual size. Ctrl+Shift+Alt and a middle click puts it back.':nm+' is back to its usual size.');
}
addEventListener('wheel',e=>{
  if(!sizeKeys(e)) return;
  e.preventDefault(); e.stopPropagation();
  const d=(e.deltaY||e.deltaX)*(e.deltaMode===1?40:1); if(!d) return;   // Shift turns the wheel sideways in some browsers
  const f=Math.exp(-Math.sign(d)*Math.min(Math.abs(d),240)*0.0012);
  const el=winUnder(e.clientX,e.clientY);
  if(el){ const s=clampN(winScale(el.id)*f,WMIN,WMAX); setWinScale(el,Math.abs(s-1)<0.03?1:+s.toFixed(3)); return; }
  if(e.target===cv||e.target===labelLayer||(labelLayer.contains(e.target))){ const o=pick(e.clientX,e.clientY,false); if(o) scaleObj(o,f); }
},{passive:false,capture:true});
addEventListener('mousedown',e=>{ if(e.button===1&&sizeKeys(e)) e.preventDefault(); },true);
/* the same with the keyboard: Ctrl+Shift+Alt and + or - over a window or object, 0 puts it back. The browser's own zoom keys are held back while those keys are down. */
let ptrXY=[innerWidth/2,innerHeight/2]; addEventListener('pointermove',e=>{ if(e.pointerType==='mouse') ptrXY=[e.clientX,e.clientY]; },true);
addEventListener('keydown',e=>{
  if(!sizeKeys(e)) return; const k=e.code;
  const up=k==='Equal'||k==='NumpadAdd', dn=k==='Minus'||k==='NumpadSubtract', z=k==='Digit0'||k==='Numpad0'; if(!up&&!dn&&!z) return;
  e.preventDefault(); e.stopPropagation(); const [x,y]=ptrXY, el=winUnder(x,y), f=z?1:up?1.1:1/1.1;
  if(el){ const s=z?1:clampN(winScale(el.id)*f,WMIN,WMAX); setWinScale(el,Math.abs(s-1)<0.03?1:+s.toFixed(3)); return; }
  const o=pick(x,y,false); if(o) scaleObj(o,f,z);
},true);
addEventListener('keyup',e=>{ if(e.key==='Alt'&&e.ctrlKey&&e.shiftKey) e.preventDefault(); },true);
addEventListener('auxclick',e=>{
  if(e.button!==1||!sizeKeys(e)) return; e.preventDefault(); e.stopPropagation();
  const el=winUnder(e.clientX,e.clientY);
  if(el){ if(layout[el.id]){ delete layout[el.id].W; delete layout[el.id].H; } setWinScale(el,1); if(typeof applyDims==='function') applyDims(el.id); toast('That window is back to its usual size.'); return; }
  const o=pick(e.clientX,e.clientY,false); if(o) scaleObj(o,1,true);
},true);
/* Ctrl+Alt and the wheel makes the window under the mouse wider or narrower; Ctrl+Shift and the wheel makes it taller or shorter.
   The size is kept with the layout, stays inside the screen, and the content scrolls when the window is made smaller than it. */
const dimMode=e=>!e.metaKey&&e.ctrlKey&&(e.altKey&&!e.shiftKey?'W':e.shiftKey&&!e.altKey?'H':null);
const DIM_IDS=['tip',...MOVABLE,...Object.keys(EXTRA_WIN)];
function applyDims(id){
  const el=$('#'+id); if(!el) return; const p=layout[id]||{}, sc=p.s||1, ph=phoneish();
  if(p.W&&!ph){ el.style.width=Math.round(Math.max(120,Math.min(p.W,(innerWidth-16)/sc)))+'px'; el.style.maxWidth='none'; el.dataset.dimw='1'; }
  else if(el.dataset.dimw){ el.style.maxWidth=''; if(id!=='gallery') el.style.width=''; delete el.dataset.dimw; }
  if(p.H&&!ph){ el.style.height=Math.round(Math.max(60,Math.min(p.H,(innerHeight-16)/sc)))+'px'; el.style.maxHeight='none';
    if(id!=='gallery'&&getComputedStyle(el).overflowY==='visible') el.style.overflowY='auto'; el.dataset.dimh='1'; }
  else if(el.dataset.dimh){ el.style.maxHeight=''; el.style.overflowY=''; if(id!=='gallery') el.style.height=''; delete el.dataset.dimh; }
}
/* Nothing may run off the screen: a window made bigger with Ctrl+Shift+Alt keeps its whole box on screen and scrolls inside */
function fitWin(id){
  const el=$('#'+id); if(!el||phoneish()||!isShown(el)) return; const p=layout[id]||{}, sc=p.s||1;
  if(p.H) return;
  const r=el.getBoundingClientRect(), o=EXTRA_WIN[id]||'', top=/100%/.test(o)?0:(EXTRA_WIN[id]?r.top:0);
  const room=(/100%/.test(o)?r.bottom-8:innerHeight-16-top)/sc;
  if(id==='gallery'){ if(el.style.height&&parseFloat(el.style.height)>room) el.style.height=Math.floor(room)+'px'; return; }
  if(sc!==1||el.scrollHeight*sc>innerHeight-16){ el.style.maxHeight=Math.floor(room)+'px'; if(getComputedStyle(el).overflowY==='visible') el.style.overflowY='auto'; el.dataset.fit='1'; }
  else if(el.dataset.fit){ el.style.maxHeight=''; if(!el.dataset.dimh) el.style.overflowY=''; delete el.dataset.fit; }
  if(!p.W) el.style.maxWidth=sc!==1?Math.floor((innerWidth-16)/sc)+'px':'';
}
{ const _ap=applyPos; applyPos=function(id){ applyDims(id); fitWin(id); _ap(id); applyDims(id); }; }
{ const _pt=placeTip; placeTip=function(x,y){ applyDims('tip'); if(!(layout.tip&&layout.tip.H)) tip.style.maxHeight=Math.floor((innerHeight-20)/((layout.tip&&layout.tip.s)||1))+'px'; _pt(x,y); }; }
{ const _ae=applyExtraScales; applyExtraScales=function(){ _ae(); for(const id of Object.keys(EXTRA_WIN)){ applyDims(id); fitWin(id); } }; }
addEventListener('resize',()=>requestAnimationFrame(()=>{ for(const id of Object.keys(EXTRA_WIN)) fitWin(id); }));
function setWinDim(el,k,v){
  const id=el.id; if(phoneish()) return;
  if(!layout[id]){ if(MOVABLE.includes(id)){ detach(el); const r=el.getBoundingClientRect(); layout[id]={x:clampN(r.left/Math.max(1,innerWidth-r.width),0,1),y:clampN(r.top/Math.max(1,innerHeight-r.height),0,1)}; } else layout[id]={}; }
  if(v==null) delete layout[id][k]; else layout[id][k]=v;
  if(!Object.keys(layout[id]).length) delete layout[id];
  if(id==='tip'){ applyDims('tip'); placeTipLast(); } else if(EXTRA_WIN[id]) applyExtraScales(); else applyPos(id);
  layDirty=true; saveLayout();
}
addEventListener('wheel',e=>{
  if(sizeKeys(e)) return; const k=dimMode(e); if(!k) return;
  const el=winUnder(e.clientX,e.clientY); if(!el) return;
  e.preventDefault(); e.stopPropagation(); if(phoneish()) return;
  const d=(e.deltaY||e.deltaX)*(e.deltaMode===1?40:1); if(!d) return;
  const f=Math.exp(-Math.sign(d)*Math.min(Math.abs(d),240)*0.0012);
  const cur=k==='W'?el.offsetWidth:el.offsetHeight, sc=winScale(el.id)||1, lim=k==='W'?(innerWidth-16)/sc:(innerHeight-16)/sc;
  setWinDim(el,k,Math.round(clampN(cur*f,k==='W'?120:60,lim)));
},{passive:false,capture:true});
addEventListener('auxclick',e=>{
  if(e.button!==1||sizeKeys(e)) return; const k=dimMode(e); if(!k) return; const el=winUnder(e.clientX,e.clientY); if(!el) return;
  e.preventDefault(); e.stopPropagation(); setWinDim(el,k,null); toast(k==='W'?'That window is back to its usual width.':'That window is back to its usual height.');
},true);
addEventListener('mousedown',e=>{ if(e.button===1&&dimMode(e)) e.preventDefault(); },true);
$('#sizeReset').addEventListener('click',()=>{ osz={}; applyAllSizes(); saveLayout(); toast('Every object is back to its usual size.'); });
applyAllSizes();
menuBtn.addEventListener('click',()=>requestAnimationFrame(()=>applyPos('panel')));
applyLayout(); if(document.fonts&&document.fonts.ready) document.fonts.ready.then(applyLayout);
// your own private copy in Claude, so the layout follows you to other devices
(async()=>{ try{
  if(!window.claude||typeof window.claude.use!=='function') return;
  const [db,user]=await Promise.all([window.claude.use('db'),window.claude.use('user')]); if(!db||!user) return;
  const uid=await user.id(); if(!uid) return;
  layDoc=db.doc('data/users/'+uid+'/layout');
  const snap=await layDoc.get();
  if(layDirty){ saveLayout(); return; }
  if(snap.exists){ const v=JSON.parse(snap.data().layout||'{}'); if(v&&typeof v==='object'){ layout=v; applyLayout(); try{ localStorage.setItem(LKEY,JSON.stringify(layout)); }catch(err){} } }
  if(snap.exists&&snap.data().sizes){ const z=JSON.parse(snap.data().sizes||'{}'); if(z&&typeof z==='object'){ osz=z; applyAllSizes(); try{ localStorage.setItem(SKEY,JSON.stringify(osz)); }catch(err){} } }
}catch(err){ layDoc=null; } })();

/* ---------- Gallery drawer: Webb pictures and imaged star systems ---------- */
const SPCOL={O:'#9bb0ff',B:'#aabfff',A:'#d4e0ff',F:'#f8f7ff',G:'#fff1d8',K:'#ffd2a1',M:'#ffb07a'};
const artCache={};
function galArt(o,w,h){   // a painted stand-in for the Webb picture: the object's art on a field of stars
  const c=document.createElement('canvas'); c.width=w; c.height=h; const g=c.getContext('2d');
  g.fillStyle='#02040b'; g.fillRect(0,0,w,h);
  let seed=0; for(const ch of o.id) seed=(seed*31+ch.charCodeAt(0))|0; const R=rng(seed);
  for(let i=0;i<w*h/500;i++){ const r=R()<0.04?1.3:0.6; g.fillStyle=`rgba(${R()<0.3?'255,220,190':'220,230,255'},${0.3+R()*0.7})`; g.beginPath(); g.arc(R()*w,R()*h,r,0,TAU); g.fill(); }
  const asp={edgeon:0.5,irregular:0.6,galaxy:0.8,ring:0.85}[o.style]||1;
  const art=dsoTexture(o.style,seed&0xffff,asp), img=art.image, S=Math.max(w,h)*1.05;
  g.globalCompositeOperation='lighter'; g.drawImage(img,(w-S)/2,(h-S)/2,S,S); g.drawImage(img,(w-S*0.7)/2,(h-S*0.7)/2,S*0.7,S*0.7); art.dispose();
  return c;
}
function artCanvas(o,w,h){ const k=o.kind+o.id+w; if(artCache[k]) return artCache[k]; let c=null;
  try{ if(o.kind==='gal'||o.kind==='gxy') c=galArt(o,w,h); else { c=document.createElement('canvas'); drawOrbits(c,o,0,w,h); } }catch(err){ c=null; }
  return artCache[k]=c; }
/* Fill a placeholder canvas with the painted art (or show the real picture when o.img is set). */
function paintInto(el,o,w,h){
  if(!el) return;
  if(o.img){ const im=document.createElement('img'); im.alt=''; im.src=o.img; el.replaceWith(im); return; }
  const src=artCanvas(o,w,h); if(!src) return; el.width=src.width; el.height=src.height; const g=el.getContext('2d'); if(g) g.drawImage(src,0,0);
}
function drawOrbits(cvs,o,t,W0,H0){   // a top-down sketch of the system, orbit sizes on a square-root scale, planets moving (sped up)
  const dpr=Math.min(2,window.devicePixelRatio||1), w=W0||cvs.clientWidth||300, h=H0||cvs.clientHeight||206;
  if(cvs.width!==Math.round(w*dpr)||cvs.height!==Math.round(h*dpr)){ cvs.width=Math.round(w*dpr); cvs.height=Math.round(h*dpr); }
  const g=cvs.getContext('2d'); if(!g) return; g.setTransform(dpr,0,0,dpr,0,0); g.clearRect(0,0,w,h);
  const cx=w/2, cy=h/2-6, Rr=Math.min(w/2,h/2/0.62)-16, tilt=o.face?0.9:0.58;
  let maxA=0; for(const p of o.planets) maxA=Math.max(maxA,p.a); for(const d of o.disk) maxA=Math.max(maxA,d[1]); maxA*=1.08;
  const rr=a=>Rr*Math.sqrt(a/maxA);
  g.save(); g.translate(cx,cy); g.scale(1,tilt);
  for(const [a0,a1] of o.disk){ const r0=rr(a0), r1=rr(a1), gr=g.createRadialGradient(0,0,r0,0,0,r1);
    gr.addColorStop(0,'rgba(255,205,160,0)'); gr.addColorStop(0.2,'rgba(255,205,160,0.32)'); gr.addColorStop(0.65,'rgba(255,190,150,0.2)'); gr.addColorStop(1,'rgba(255,190,150,0)');
    g.fillStyle=gr; g.beginPath(); g.arc(0,0,r1,0,TAU); g.fill(); }
  g.lineWidth=1.1;
  for(const p of o.planets){ g.strokeStyle=p.hz?'rgba(125,255,181,.55)':'rgba(159,233,255,.38)'; g.beginPath(); g.arc(0,0,rr(p.a),0,TAU); g.stroke(); }
  g.restore();
  const sc=SPCOL[o.sp[0]]||SPCOL.G, sg=g.createRadialGradient(cx,cy,0,cx,cy,13); sg.addColorStop(0,'#fff'); sg.addColorStop(0.25,sc); sg.addColorStop(1,'rgba(0,0,0,0)');
  g.fillStyle=sg; g.beginPath(); g.arc(cx,cy,13,0,TAU); g.fill();
  const per=p=>p.p||365.25*Math.pow(p.a,1.5); let pmin=1e12; for(const p of o.planets) pmin=Math.min(pmin,per(p));
  g.font='600 11px '+getComputedStyle(document.body).fontFamily; g.textBaseline='middle';
  o.planets.forEach((p,i)=>{ const ang=i*2.39996+TAU*t/(5000*per(p)/pmin), r=rr(p.a), x=cx+Math.cos(ang)*r, y=cy+Math.sin(ang)*r*tilt;
    const star=/star/.test(p.n), col=p.hz?'#7dffb5':star?sc:'#ffd98a';
    g.fillStyle=col; g.shadowColor=col; g.shadowBlur=8; g.beginPath(); g.arc(x,y,star?5:3.4,0,TAU); g.fill(); g.shadowBlur=0;
    g.fillStyle='rgba(235,242,252,.9)'; g.fillText(p.n.replace(' (star)',''),x+7,y-7); });
  g.fillStyle='rgba(185,200,220,.75)'; g.font='10.5px '+getComputedStyle(document.body).fontFamily;
  g.fillText('Outer edge '+(maxA<1?maxA.toFixed(2):Math.round(maxA))+' AU · square-root scale'+(o.planets.length?' · sped up':''),8,h-9);
}
function planetTable(o){
  if(!o.planets.length) return '';
  return '<table class="pl"><tr><th>Planet</th><th>Orbit</th><th>Mass or size</th></tr>'+o.planets.map(p=>`<tr><td class="${p.hz?'hz':''}">${p.n}${p.hz?' · habitable zone':''}</td><td>${p.a<0.1?p.a.toFixed(4):p.a<10?p.a.toFixed(2):Math.round(p.a)} AU</td><td>${p.m}</td></tr>`).join('')+'</table>';
}
const galEl=$('#gallery'), gBtn=$('#gBtn'), gList=$('#gList'), gChips=$('#gChips');
let galOpen=false, gTab='pics', gFilt='All', gSel=null, gOrb=null;
const gxyCredit=o=>GXY_SRC+(o.lt?'. Light-travel distance worked out from the redshift with the Planck 2018 cosmology':'')+'. The picture is a painted impression.';
function gxyCardHTML(o){
  const facts=[[o.lt?'Light-travel distance':'Distance','about '+fmtDist(o.ly)]];
  if(o.z) facts.push(['Redshift','z = '+o.z]); if(o.when) facts.push(['Seen as it was',o.when]);
  facts.push(['Type',o.type]); if(o.size) facts.push(['Size','about '+o.size.toLocaleString('en-US')+' ly across']); if(o.aka) facts.push(['Also called',o.aka]); facts.push(['Constellation',o.con]);
  const dl='<dl class="facts">'+facts.map(([a,b])=>`<dt>${a}</dt><dd>${b}</dd>`).join('')+'</dl>';
  return `<div class="gcard gxy" role="listitem" tabindex="0" data-k="gxy" data-id="${o.id}"><div class="th"><canvas data-th></canvas><span class="badge">Impression</span></div>`+
    `<div class="meta"><span class="d">${o.grp} · ${fmtDist(o.ly)}${o.z?' · z = '+o.z:''}</span><h3>${o.name}</h3><span class="k">${o.type}</span></div>`+
    `<div class="more"><div class="big"><canvas data-big></canvas><span class="slot">Painted impression</span></div><p>${o.desc}</p>${dl}<div class="cr">${gxyCredit(o)}</div></div></div>`;
}
function cardHTML(o){
  if(o.kind==='gxy') return gxyCardHTML(o);
  const gal=o.kind==='gal', facts=[];
  if(gal){ facts.push(['Released',fmtDay(Date.parse(o.date+'T12:00:00Z'))],['Target',o.target]); if(o.inst) facts.push(['Instruments',o.inst]); if(o.ly) facts.push(['Distance','about '+fmtDist(o.ly)]); facts.push(['Constellation',o.con]); }
  else facts.push(['Distance',fmtDist(o.ly)],['Star',o.sp],['Constellation',o.con],[o.imaged?'Pictured by':'Found by',o.how]);
  const dl='<dl class="facts">'+facts.map(([a,b])=>`<dt>${a}</dt><dd>${b}</dd>`).join('')+'</dl>';
  const nPl=o.planets?o.planets.filter(p=>!/star/.test(p.n)).length:0;
  const k=gal?o.target:(nPl?nPl+' known planet'+(nPl>1?'s':''):o.disk.length?'Dust belts':'Double star')+' · '+o.sp;
  const big=gal?`<div class="big"><canvas data-big></canvas>${o.img?'':'<span class="slot">Painted preview</span>'}</div>`:`<canvas class="orb" data-orb="${o.id}" aria-label="Orbit diagram"></canvas>${planetTable(o)}`;
  return `<div class="gcard${gal?'':' sys'}" role="listitem" tabindex="0" data-k="${o.kind}" data-id="${o.id}"><div class="th"><canvas data-th></canvas>${gal&&!o.img?'<span class="badge">Preview</span>':''}</div>`+
    `<div class="meta"><span class="d">${gal?o.date:(o.imaged?'Photographed · ':'Other methods · ')+fmtDist(o.ly)}</span><h3>${gal?o.title:o.name}</h3><span class="k">${k}</span></div>`+
    `<div class="more">${big}<p>${o.desc}</p>${dl}${gal&&!o.img?'<div class="slotnote">Picture slot: the real Webb image goes here once it can be added to the page.</div>':''}<div class="cr">${gal?'Credit: '+o.credit+'. Source: '+o.src+'.':SYS_CREDIT}</div></div></div>`;
}
function flareThumb(cv,f,w,h){
  cv.width=w; cv.height=h; const g=cv.getContext('2d'); g.fillStyle='#03050c'; g.fillRect(0,0,w,h);
  const cx=w/2, cy=h/2, R=Math.min(w,h)*0.38;
  const gr=g.createRadialGradient(cx,cy,R*0.2,cx,cy,R*1.25); gr.addColorStop(0,'#ffcf7a'); gr.addColorStop(0.75,'#f08a2a'); gr.addColorStop(0.8,'rgba(200,80,20,.55)'); gr.addColorStop(1,'rgba(0,0,0,0)');
  g.fillStyle=gr; g.beginPath(); g.arc(cx,cy,R*1.25,0,TAU); g.fill();
  const la=f.lat*D2R, lo=Math.max(-90,Math.min(90,f.lon))*D2R, x=cx+R*Math.cos(la)*Math.sin(lo), y=cy-R*Math.sin(la);
  const rr=R*(0.12+0.09*Math.log10(1+f.n2)), sg=g.createRadialGradient(x,y,0,x,y,rr*2.2); sg.addColorStop(0,'rgba(255,255,255,1)'); sg.addColorStop(0.3,'rgba(255,240,200,.85)'); sg.addColorStop(1,'rgba(255,200,120,0)');
  g.globalCompositeOperation='lighter'; g.fillStyle=sg; g.beginPath(); g.arc(x,y,rr*2.2,0,TAU); g.fill(); g.globalCompositeOperation='source-over';
  g.fillStyle='rgba(220,230,245,.8)'; g.font='10px sans-serif'; g.fillText('N',cx-3,cy-R-6); g.fillText('W',cx+R+5,cy+3);
}
function flareCardHTML(f){
  const facts=[['Peak',utc(f.p)],['Class',f.cls+(f.id!=='carrington'&&f.s<RESCALE_BEFORE?' (X'+(f.n2<10?f.n2.toFixed(1):Math.round(f.n2))+' on today’s scale)':'')],['Where',latlon(f.lat,f.lon)],['Region',f.ar?'NOAA '+f.ar:'n/a']];
  if(f.cme) facts.push(['CME',f.cme[1]?'Yes, speed not in the source':f.cme[0].toLocaleString('en-US')+' km/s']);
  const dl='<dl class="facts">'+facts.map(([a,b])=>`<dt>${a}</dt><dd>${b}</dd>`).join('')+'</dl>';
  return `<div class="gcard flare" role="listitem" tabindex="0" data-k="flare" data-id="${f.id}"><div class="th"><canvas data-fl></canvas></div>`+
    `<div class="meta"><span class="d">${fmtDay(f.p)}</span><h3>${f.cls} flare</h3><span class="k">${f.ar?'Region '+f.ar+' · ':''}${latlon(f.lat,f.lon)}</span></div>`+
    `<div class="more">${f.note?'<p>'+f.note+'</p>':''}${dl}<div class="cr">Times: ${FLARE_SRC[f.ts]}. Position: ${FLARE_SRC[f.ps]}.${f.cme?' CME: '+f.cme[4]+'.':''}</div></div></div>`;
}
const LCATS=['All','Milestones','Moon','Mars','Venus and Mercury','Outer planets','Sun and Lagrange points','Asteroids and comets','Earth orbit','Did not succeed'];
const lInCat=(L,c)=>c==='All'||(c==='Milestones'?L.ms:c==='Moon'?L.dest==='moon':c==='Mars'?L.dest==='mars':c==='Venus and Mercury'?L.dest==='venus'||L.dest==='mercury':
  c==='Outer planets'?['jupiter','saturn','neptune','pluto'].includes(L.dest):c==='Sun and Lagrange points'?['sun','l1','l2','helio'].includes(L.dest):
  c==='Asteroids and comets'?L.dest==='ast'||L.dest==='comet':c==='Earth orbit'?L.dest==='earth':L.o==='f'||L.o==='x');
function launchThumb(cv,L,w,h){
  cv.width=w; cv.height=h; const g=cv.getContext('2d'), col=LCOL[L.dest]||'#fff';
  g.fillStyle='#050a18'; g.fillRect(0,0,w,h);
  for(let i=0;i<40;i++){ const x=(i*97.3+L.t/1e7)%w, y=(i*53.7)%h; g.fillStyle='rgba(255,255,255,'+(0.15+(i%5)*0.08)+')'; g.fillRect(x,y,1,1); }
  const ex=w*0.26, ey=h*0.72, er=h*0.2;
  const gr=g.createRadialGradient(ex-er*0.3,ey-er*0.3,er*0.1,ex,ey,er); gr.addColorStop(0,'#4f8fd8'); gr.addColorStop(1,'#163a72'); g.fillStyle=gr; g.beginPath(); g.arc(ex,ey,er,0,TAU); g.fill();
  const sx=ex+er*0.35, sy=ey-er*0.94;
  if(L.goes){ g.strokeStyle=col; g.globalAlpha=0.85; g.setLineDash([5,4]); g.lineWidth=1.6; g.beginPath(); g.moveTo(sx,sy); g.quadraticCurveTo(w*0.5,h*0.05,w*0.8,h*0.3); g.stroke(); g.setLineDash([]); g.globalAlpha=1;
    g.fillStyle=col; g.beginPath(); g.arc(w*0.8,h*0.3,L.dest==='moon'?9:L.dest==='jupiter'||L.dest==='saturn'?12:7,0,TAU); g.fill(); }
  else { g.strokeStyle='rgba(255,214,140,0.7)'; g.lineWidth=1.4; g.beginPath(); g.ellipse(ex,ey,er*1.7,er*0.6,-0.3,0,TAU); g.stroke(); }
  const fg=g.createRadialGradient(sx,sy,0,sx,sy,22); fg.addColorStop(0,'rgba(255,245,220,1)'); fg.addColorStop(0.3,'rgba(255,190,110,0.7)'); fg.addColorStop(1,'rgba(255,150,60,0)');
  g.fillStyle=fg; g.beginPath(); g.arc(sx,sy,22,0,TAU); g.fill();
  if(L.o==='f'||L.o==='x'){ g.fillStyle='rgba(255,120,120,0.9)'; g.font='600 11px system-ui,sans-serif'; g.fillText(L.o==='x'?'Stayed in Earth orbit':'Failed',8,16); }
}
function launchCardHTML(L){
  const facts=[['Launched',L.timed?utc(L.t):L.date],['Rocket',L.rocket||'Not in the source list'],['Launch site',L.siteTxt||'Not in the source list'],['Agency',L.ag],['Going to',DEST_NAME[L.dest]],['Outcome',OUTCOME[L.o]]];
  const dl='<dl class="facts">'+facts.map(([a,b])=>`<dt>${a}</dt><dd>${b}</dd>`).join('')+'</dl>';
  return `<div class="gcard launch" role="listitem" tabindex="0" data-k="launch" data-id="${L.id}"><div class="th"><canvas data-ln></canvas></div>`+
    `<div class="meta"><span class="d">${fmtDay(L.t)}</span><h3>${L.name}</h3><span class="k">${L.ag} · ${DEST_NAME[L.dest]}${L.fl?' · <b class="f3">3D flight</b>':''}</span></div>`+
    `<div class="more"><p>${L.desc}.</p>${dl}<div class="cr">Date, agency and summary: Wikipedia, “Timeline of Solar System exploration”.${L.page?' Time, rocket and site: '+wikiLink(L.page)+'.':''}</div></div></div>`;
}
/* search the launches: every word typed must match somewhere in the name, rocket, agency, pad, destination or year */
let lQuery='';
function launchHay(L){ return L._hay||(L._hay=[L.name,L.rocket,L.ag,L.siteTxt,(LSITES[L.sk]||[])[2],DEST_NAME[L.dest],L.date,new Date(L.t).getUTCFullYear(),L.fl?'flight path rocket model 3d':'',L.fl&&typeof ROCKETS!=='undefined'&&ROCKETS.LIST[L.fl.rk]?ROCKETS.LIST[L.fl.rk].name:''].filter(Boolean).join(' ').toLowerCase()); }
function renderLaunchList(){
  const words=lQuery.toLowerCase().split(/\s+/).filter(Boolean);
  const q=words.join(' '), nm=L=>L.name.toLowerCase(), score=L=>!q?0:nm(L)===q?4:new RegExp('(^|\\W)'+q.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'($|\\W)').test(nm(L))?3:nm(L).includes(q)?2:words.every(w=>nm(L).includes(w))?1:0;
  const list=launches.slice().reverse().filter(L=>lInCat(L,gFilt)&&words.every(w=>launchHay(L).includes(w)));
  if(q){ const sc=new Map(list.map(L=>[L,score(L)])); list.sort((a,b)=>sc.get(b)-sc.get(a)||(!!b.fl-!!a.fl)||b.t-a.t); }
  const shown=list.slice(0,words.length?400:list.length);
  gList.innerHTML=shown.length?shown.map(launchCardHTML).join(''):'<p class="empty">No launches match. Try a rocket (Falcon 9, Saturn V), an agency (NASA, CNSA), a pad (Baikonur) or a year.</p>';
  const cn=$('#lCount'); if(cn) cn.textContent=words.length?list.length.toLocaleString('en-US')+(list.length===1?' match':' matches'):'';
  for(const c of gList.querySelectorAll('.gcard')){ const L=launchById[c.dataset.id]; if(L) launchThumb(c.querySelector('canvas[data-ln]'),L,200,152); }
  gList.scrollTop=0; markCard(gSel,true);
}
function lSrchRow(){ let row=$('#lsrch'); if(row) return row;
  row=document.createElement('div'); row.id='lsrch'; row.hidden=true;
  row.innerHTML='<input id="lSearch" type="search" placeholder="Search: name, rocket, agency, pad or year" aria-label="Search launches" autocomplete="off"><span id="lCount" aria-live="polite"></span>';
  gChips.before(row); const inp=row.querySelector('input');
  inp.addEventListener('input',()=>{ lQuery=inp.value; renderLaunchList(); });
  inp.addEventListener('keydown',e=>{ e.stopPropagation();
    if(e.key==='Enter'){ const c=gList.querySelector('.gcard'); const L=c&&launchById[c.dataset.id]; if(L){ gSel=L; focusLaunch(L); markCard(L); inp.blur(); } }
    if(e.key==='Escape'){ inp.value=lQuery=''; renderLaunchList(); } });
  const st=document.createElement('style'); st.textContent=`#lsrch{display:flex;align-items:center;gap:8px;padding:8px 12px 0;flex:none}#lsrch[hidden]{display:none}
#lsrch input{flex:1;min-width:0;padding:8px 11px;border-radius:10px;border:1px solid rgba(143,211,255,.3);background:rgba(4,10,20,.7);color:#fff;font:500 13px var(--ui)}
#lsrch span{color:#9fb3cc;font:600 12px var(--ui);white-space:nowrap}.gcard b.f3{color:#ffcf7a;font-weight:700}#gList p.empty{color:#9fb3cc;padding:14px;font:500 13px/1.5 var(--ui)}`; document.head.appendChild(st);
  return row; }
function renderGallery(){
  lSrchRow().hidden=true;
  { const rb=$('#tabRk'); if(rb){ rb.classList.toggle('on',gTab==='rk'); rb.setAttribute('aria-selected',gTab==='rk'); } }
  if(gTab==='rk'){ renderRkTab(); return; }
  for(const b of document.querySelectorAll('#gTabs [data-gt]')){ const on=b.dataset.gt===gTab; b.classList.toggle('on',on); b.setAttribute('aria-selected',on); }
  if(GTAB2[gTab]){ for(const id of ['tabPics','tabSys','tabGxy','tabFlare','tabLaunch','tabRk']){ const b=$('#'+id); if(b){ b.classList.remove('on'); b.setAttribute('aria-selected',false); } } GTAB2[gTab](); return; }
  if(gTab==='launch'){
    $('#gCap').textContent='Leaving Earth'; $('#gTitle').textContent='Space launches'; $('#gSub').textContent='Newest first. Tap one to set the clock and watch it leave the pad.';
    $('#gFoot').textContent='Launches listed in Wikipedia’s Timeline of Solar System exploration, plus Sputnik 1 and Tiangong’s first module. Milestones carry the time, rocket and pad from each mission’s Wikipedia article. The running count of every orbital launch attempt is from Jonathan McDowell’s GCAT (CC BY 4.0).';
    for(const [id,on] of [['tabPics',false],['tabSys',false],['tabGxy',false],['tabFlare',false],['tabLaunch',true]]){ const b=$('#'+id); b.classList.toggle('on',on); b.setAttribute('aria-selected',on); }
    if(!LCATS.includes(gFilt)) gFilt='All';
    gChips.innerHTML=LCATS.map(c=>`<button class="chip${c===gFilt?' on':''}" data-c="${c}" aria-pressed="${c===gFilt}">${c}</button>`).join('');
    lSrchRow().hidden=false; renderLaunchList(); return;
  }
  if(gTab==='flare'){
    $('#gCap').textContent='The Sun'; $('#gTitle').textContent='Biggest solar flares'; $('#gSub').textContent='Newest first. Tap one to set the clock and watch it happen on the Sun.';
    $('#gFoot').textContent='Times, classes and positions from NOAA SWPC and SolarSoft records, read through the Heliophysics Events Knowledgebase (LMSAL). Older classes are shown as reported, with NOAA’s 2020 rescaled value beside them.';
    for(const [id,on] of [['tabPics',false],['tabSys',false],['tabGxy',false],['tabFlare',true],['tabLaunch',false]]){ const b=$('#'+id); b.classList.toggle('on',on); b.setAttribute('aria-selected',on); }
    const cats=['All','Before 2010','2010 to 2019','2020 and later','With a CME']; if(!cats.includes(gFilt)) gFilt='All';
    gChips.innerHTML=cats.map(c=>`<button class="chip${c===gFilt?' on':''}" data-c="${c}" aria-pressed="${c===gFilt}">${c}</button>`).join('');
    const yr=f=>new Date(f.p).getUTCFullYear();
    const list=flares.slice().sort((a,b)=>b.p-a.p).filter(f=>gFilt==='All'||(gFilt==='Before 2010'?yr(f)<2010:gFilt==='2010 to 2019'?yr(f)>=2010&&yr(f)<2020:gFilt==='2020 and later'?yr(f)>=2020:!!f.cme));
    gList.innerHTML=list.map(flareCardHTML).join('');
    for(const c of gList.querySelectorAll('.gcard')){ const f=flareById[c.dataset.id]; if(f) flareThumb(c.querySelector('canvas[data-fl]'),f,200,152); }
    gList.scrollTop=0; markCard(gSel,true); return;
  }
  const pics=gTab==='pics', gx=gTab==='gxy';
  $('#gCap').textContent=pics?'Telescope gallery':gx?'Beyond the Milky Way':'Other suns';
  $('#gTitle').textContent=pics?'Recent Webb pictures':gx?'Named galaxies':'Imaged star systems';
  $('#gSub').textContent=pics?'Newest first. Tap one to fly the sky to it.':gx?'From our nearest neighbours to the most distant galaxy known. Tap one to fly the sky to it.':'Systems photographed directly come first. Tap one to fly there.';
  $('#gFoot').textContent=pics?'Releases from ESA/Webb and NASA/STScI. The previews are painted stand-ins; each card has a slot for the real picture.':gx?GXY_SRC+'. Far distances are light-travel distances from the redshift (Planck 2018 cosmology). Pictures are painted impressions.':SYS_CREDIT;
  for(const [id,on] of [['tabPics',pics],['tabSys',gTab==='sys'],['tabGxy',gx],['tabFlare',false],['tabLaunch',false]]){ const b=$('#'+id); b.classList.toggle('on',on); b.setAttribute('aria-selected',on); }
  const cats=pics?['All','Nebula','Galaxy','Galaxy cluster','Young stars and discs']:gx?['All',...GXY_GROUPS]:['All','Photographed','Other methods'];
  if(!cats.includes(gFilt)) gFilt='All';
  gChips.innerHTML=cats.map(c=>`<button class="chip${c===gFilt?' on':''}" data-c="${c}" aria-pressed="${c===gFilt}">${c}</button>`).join('');
  const list=(pics?spotsGal:gx?spotsGxy:spotsSys).filter(o=>gFilt==='All'||(pics?o.cat===gFilt:gx?o.grp===gFilt:(gFilt==='Photographed')===o.imaged));
  gList.innerHTML=list.map(cardHTML).join('');
  for(const c of gList.querySelectorAll('.gcard')){ const o=spotBy[c.dataset.k+':'+c.dataset.id]; if(o) paintInto(c.querySelector('canvas[data-th]'),o,200,152); }
  gList.scrollTop=0; markCard(gSel,true);
}
function setTab(t){ if(gTab===t) return; gTab=t; gFilt='All'; renderGallery(); }
function setGallery(open){
  galOpen=open; galEl.classList.toggle('open',open); galEl.setAttribute('aria-hidden',!open);
  gBtn.classList.toggle('on',open); gBtn.setAttribute('aria-pressed',open); document.body.classList.toggle('galopen',open);
  if(open){ if(!gList.children.length) renderGallery(); if(phoneish()){ selected=null; hideTip(); panel.classList.remove('open'); menuBtn.setAttribute('aria-expanded',false); } requestAnimationFrame(()=>applyPos('gallery')); }
}
function markCard(o,quiet){
  gSel=o||null; gOrb=null;
  for(const c of gList.querySelectorAll('.gcard')){
    const on=!!o&&c.dataset.k===o.kind&&c.dataset.id===o.id; c.classList.toggle('sel',on);
    if(on){ const bc=c.querySelector('canvas[data-big]'); if(bc&&!bc.dataset.done){ bc.dataset.done='1'; paintInto(bc,o,640,400); }
      gOrb=c.querySelector('canvas.orb'); if(!quiet&&galOpen&&c.scrollIntoView) try{ c.scrollIntoView({block:'nearest',behavior:'smooth'}); }catch(err){} }
  }
}
gBtn.addEventListener('click',()=>setGallery(!galOpen));
$('#gClose').addEventListener('click',()=>setGallery(false));
$('#tabPics').addEventListener('click',()=>setTab('pics'));
$('#tabSys').addEventListener('click',()=>setTab('sys'));
$('#tabGxy').addEventListener('click',()=>setTab('gxy'));
$('#tabFlare').addEventListener('click',()=>setTab('flare'));
$('#tabLaunch').addEventListener('click',()=>setTab('launch'));
gChips.addEventListener('click',e=>{ const b=e.target.closest('.chip'); if(!b) return; gFilt=b.dataset.c; renderGallery(); });
function cardPick(c){
  if(c.dataset.k==='rk'){ rkCardSel(c); return; }
  if(CARD2[c.dataset.k]){ CARD2[c.dataset.k](c); return; }
  const o=c.dataset.k==='flare'?flareById[c.dataset.id]:c.dataset.k==='launch'?launchById[c.dataset.id]:spotBy[c.dataset.k+':'+c.dataset.id]; if(!o) return;
  if(c.classList.contains('sel')){ markCard(null); return; }
  focus(o); if(phoneish()) setGallery(false);
}
gList.addEventListener('click',e=>{ const c=e.target.closest('.gcard'); if(c) cardPick(c); });
gList.addEventListener('keydown',e=>{ if(e.key!=='Enter'&&e.key!==' ') return; const c=e.target.closest('.gcard'); if(c){ e.preventDefault(); cardPick(c); } });

const help=$('#help');
function setHelp(){
  help.innerHTML=state.mode==='sky'
    ?'Drag to look · Scroll to zoom · Click to center · <kbd>G</kbd> gallery · <kbd>M</kbd> solar system · <kbd>Ctrl</kbd>+<kbd>Alt</kbd> drag moves a window'
    :'Click a planet to fly there · Drag to orbit · Scroll to move closer · <kbd>WASD</kbd> fly · <kbd>Shift</kbd> faster · <kbd>M</kbd> sky · <kbd>Ctrl</kbd>+<kbd>Alt</kbd> drag moves a window';
  help.style.opacity='1'; clearTimeout(setHelp.t); setHelp.t=setTimeout(()=>{ help.style.opacity='0'; },14000);
}
setHelp();
let toastT=0; function toast(m){ const t=$('#toast'); t.textContent=m; t.classList.add('on'); clearTimeout(toastT); toastT=setTimeout(()=>t.classList.remove('on'),3400); }
if(coarse) setTimeout(()=>toast('Drag to look around, pinch to zoom, tap anything to center it.'),800);

/* ---------- Clock controls ---------- */
const cPlay=$('#cPlay'), cDate=$('#cDate'), cRate=$('#cRate');
const cSpeed=$('#cSpeed');
cSpeed.innerHTML=`<optgroup label="Forward">${RATES.map((r,i)=>r>0?`<option value="${i}">${RATE_LBL[i]}</option>`:'').join('')}</optgroup>`+
  `<optgroup label="Backward">${RATES.map((r,i)=>r<0?`<option value="${i}">${RATE_LBL[i]}</option>`:'').join('')}</optgroup>`;
cSpeed.addEventListener('change',()=>{ const i=+cSpeed.value; if(i>=0&&i<RATES.length){ clk.idx=i; clk.play=true; } });
function stepRate(d){ clk.idx=Math.max(0,Math.min(RATES.length-1,clk.idx+d)); clk.play=true; }
$('#cBack').addEventListener('click',()=>stepRate(-1));
$('#cFwd').addEventListener('click',()=>stepRate(1));
cPlay.addEventListener('click',()=>{ clk.play=!clk.play; });
$('#cNow').addEventListener('click',()=>{ clk.ms=Date.now(); clk.idx=RT_IDX; clk.play=true; toast('Back to the present moment'); });
function updateClockUI(){
  updateLaunchCount();
  const d=new Date(clk.ms);
  setText(cDate,d.toLocaleString(undefined,{year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'}));
  const r=RATES[clk.idx], y=d.getUTCFullYear();
  let txt=!clk.play?'Paused':RATE_LBL[clk.idx];
  const out=y<1800||y>=2050; if(out) txt+=' · long-term tables, less precise';
  if(cSpeed.value!==String(clk.idx)) cSpeed.value=String(clk.idx);
  setText(cRate,txt); cRate.classList.toggle('warn',out);
  cRate.classList.toggle('live',clk.play&&r===1&&Math.abs(clk.ms-Date.now())<120000);
  const pl=clk.play?'❚❚':'▶'; if(cPlay.textContent!==pl){ cPlay.textContent=pl; cPlay.setAttribute('aria-label',clk.play?'Pause':'Play'); }
}

/* ---------- HUD ---------- */
const hRa=$('#hRa'), hDec=$('#hDec'), hFov=$('#hFov'), hMode=$('#hMode'), scope=$('#scope');
const hL=[1,2,3,4].map(i=>$('#hL'+i));
const setText=(el,t)=>{ if(el.textContent!==t) el.textContent=t; };
function updateHUD(){
  if(state.mode==='sky'){
    const d=getDir();
    if(state.hz){ setText(hL[0],'Facing'); setText(hL[1],'Height'); setText(hRa,bearingTxt()); setText(hDec,(state.pitch/D2R).toFixed(1)+'°'); }
    else { setText(hL[0],'RA'); setText(hL[1],'Dec'); setText(hRa,fmtRA(raOf(d))); setText(hDec,fmtDec(decOf(d))); }
    setText(hL[2],'Field'); setText(hL[3],'View'); setText(hFov,state.fov.toFixed(1)+'°');
    setText(hMode,state.fov>40?'Naked eye':state.fov>15?'Binoculars':'Telescope');
    scope.classList.toggle('on',state.fov<15);
  } else {
    const t=fly.follow||(fly.anim&&fly.anim.o);
    setText(hL[0],'From Sun'); setText(hL[1],t?'Target':'Speed'); setText(hL[2],t?'Distance':'Mode'); setText(hL[3],'View');
    setText(hRa,fmtAU(fcam.position.length()));
    if(t){ setText(hDec,t.name); setText(hFov,fmtAU(Math.max(0,fcam.position.distanceTo(t.pos)-(t.disp||0)))); }
    else { const v=fly.vel.length()/C_AU_S; setText(hDec,v<0.01?(fly.vel.length()*AU_KM).toFixed(0)+' km/s':v.toFixed(2)+'× light'); setText(hFov,'Free flight'); }
    setText(hMode,'Solar system'); scope.classList.remove('on');
  }
}

/* ---------- Labels: project, then place greedily so they never overlap ---------- */
function placeLabels(list,cam,enabled,hl){
  const placed=placeLabels.placed=[];
  for(const L of list){
    const o=L.obj; let on=enabled(o);
    if(on){
      const p=projWith(cam,o.kind==='body'&&state.mode==='solar'||o.kind==='event'||o.kind==='region'||o.kind==='flare'||o.kind==='launch'||(state.mode==='solar'&&(o.kind==='comet'||o.kind==='craft'||o.sp))?o.pos:o.v);
      if(!p) on=false; else {
        const lift=o.kind==='body'&&state.mode==='solar'?Math.min(H,screenRadius(o)):0;
        const x=L.anchor?p.x-10:L.center?p.x-L.w/2:p.x+L.dx*(state.mode==='sky'?zoomScale():1), y=L.anchor?p.y-L.h/2:L.center?p.y-L.h/2+L.dy-lift:p.y+L.dy;
        if(x<-L.w||y<-L.h||x>W||y>H) on=false;
        else { for(const r of placed){ if(x<r[2]&&x+L.w>r[0]&&y<r[3]&&y+L.h>r[1]){ on=false; break; } }
          if(on){ placed.push([x-3,y-2,x+L.w+3,y+L.h+2]); L.x=x; L.y=y; L.el.style.transform=`translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`; } }
      }
    }
    if(on!==L.shown){ L.shown=on; L.el.classList.toggle('off',!on); }
    if(hl) hl(L);
  }
}
function updateLabels(){
  const z=state.fov;
  const hoverCon=hover&&(hover.kind==='con'?hover.key:hover.kind==='star'?hover.con:null);
  if(state.mode==='sky'){
    placeLabels(labels,camera,o=>{
      if(o.kind==='card') return state.hz;
      if(o.v&&belowHz(o.v,1.5)) return false;
      if(state.dayK>0.55&&o.kind!=='body'&&o.kind!=='iss'&&o!==hover&&o!==selected) return false;
      if(LBL2[o.kind]) return LBL2[o.kind](o);
      if(o.kind==='con') return state.conNames;
      if(o.kind==='dso') return state.dso&&(z<60||o.size>=60||o.mag<5);
      if(o.kind==='body') return state.planets;
      if(o.kind==='comet') return state.comets&&o.rS<5;
      if(o.kind==='gal') return state.gal;
      if(o.kind==='sys') return state.sys;
      if(o.kind==='gxy') return gxyOn(o);
      return state.starNames&&(o.mag<1.3||(z<40&&o.mag<2.3)||z<16||o===hover||o===selected);
    },L=>{ if(L.obj.kind==='con') L.el.classList.toggle('hl',hoverCon===L.obj.key); });
  } else {
    const focusP=(hover&&(hover.parent||hover))||selected||fly.follow;
    placeLabels(slabels,fcam,o=>{
      if(LBL2[o.kind]) return LBL2[o.kind](o);
      if(o.kind==='body') return o.key!=='moon'||fcam.position.distanceTo(o.pos)<3;
      if(o.kind==='comet') return state.comets;
      if(o.kind==='craft') return state.craft&&o.on;
      if(o.kind==='region') return regionOn(o);
      if(o.kind==='flare') return flareOn(o)&&(o.I>0.12||o===selected);
      if(o.kind==='launch') return launchOn(o)&&(o.I>0.2||o.cruising||o===selected);
      return eventVisible(o)&&(o.parent===focusP);
    });
  }
  return hoverCon;
}

/* ---------- Main loop ---------- */
let last=performance.now();
const ease=t=>t<0.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;
const _f=new V3(), _r=new V3(), _u=new V3(), _t=new V3();
function updateFlight(dt,now){
  const mv=(keys.has('w')?1:0)-(keys.has('s')?1:0), st=(keys.has('d')?1:0)-(keys.has('a')?1:0), up=(keys.has('e')?1:0)-(keys.has('q')?1:0);
  if((mv||st||up)&&(fly.follow||fly.anim)) leaveFollow();
  const turn=fcam.fov*D2R*0.6*dt;
  if(keys.has('arrowleft')) look(-turn/radPerPx(),0,-1); if(keys.has('arrowright')) look(turn/radPerPx(),0,-1);
  if(keys.has('arrowup')) look(0,-turn/radPerPx(),-1); if(keys.has('arrowdown')) look(0,turn/radPerPx(),-1);
  if(zoomHold) dolly(Math.exp(-zoomHold*1.5*dt));
  if(fly.anim){
    const A=fly.anim, t=Math.min(1,(now-A.t0)/A.dur), e=ease(t), p=objPos(A.o);
    const d=Math.exp(Math.log(A.d0)+(Math.log(A.d1)-Math.log(A.d0))*e);
    fcam.position.copy(p).addScaledVector(A.dir,d);
    lookQ(fcam.position,p,_q); fcam.quaternion.copy(A.q0).slerp(_q,Math.min(1,e*1.7));
    if(t>=1){ fly.anim=null; setFollow(A.o,A.d1,A.dir); updateFreeBtn(); }
  } else if(fly.follow){
    const p=objPos(fly.follow);
    fly.dist=Math.max(fly.dist,minDist(fly.follow));
    if(fly.lock&&lockable(fly.follow)){ localFrame(fly.follow); const ce=Math.cos(fly.el);
      fcam.position.copy(p).addScaledVector(_lkE,fly.dist*ce*Math.sin(fly.az)).addScaledVector(_lkU,fly.dist*Math.sin(fly.el)).addScaledVector(_lkS,fly.dist*ce*Math.cos(fly.az));
      fcam.quaternion.setFromRotationMatrix(_mx.lookAt(fcam.position,p,_lkU)); }
    else { fcam.position.set(fly.dist*Math.cos(fly.el)*Math.sin(fly.az),fly.dist*Math.sin(fly.el),fly.dist*Math.cos(fly.el)*Math.cos(fly.az)).add(p);
      lookQ(fcam.position,p,fcam.quaternion); }
  } else {
    fcam.rotation.set(fly.pitch,fly.yaw,0);
    const sp=(nearestSurface(fly.pos)*1.1+2e-5)*(keys.has('shift')?6:1);
    _f.set(0,0,-1).applyQuaternion(fcam.quaternion); _r.set(1,0,0).applyQuaternion(fcam.quaternion);
    _t.set(0,0,0).addScaledVector(_f,mv).addScaledVector(_r,st).addScaledVector(UP,up);
    if(_t.lengthSq()>0) _t.normalize().multiplyScalar(sp);
    fly.vel.lerp(_t,1-Math.exp(-dt*6)); fly.pos.addScaledVector(fly.vel,dt);
    // never fly inside a body
    for(const b of bodies){ const d=fly.pos.distanceTo(b.pos), m=b.disp*1.05; if(d<m){ _u.copy(fly.pos).sub(b.pos).normalize(); fly.pos.copy(b.pos).addScaledVector(_u,m); } }
    fcam.position.copy(fly.pos);
  }
  fcam.updateMatrixWorld();
  if(!fly.follow&&!fly.anim){ /* keep the free-flight state in step */ }
}
function frame(now){
  const dt=Math.min(0.05,(now-last)/1000); last=now;
  if(!frame.started){ frame.started=true; setTimeout(()=>$('#splash').classList.add('gone'),250); }
  // clock
  if(clk.play){ const want=clk.ms+RATES[clk.idx]*dt*1000; clk.ms=Math.max(T_MIN,Math.min(T_MAX,want));
    if(want!==clk.ms&&Math.abs(RATES[clk.idx])>1){ clk.play=false; toast('The clock reaches its limit here. It runs from the year 1000 to 3000.'); } }
  updateEphemeris(clk.ms);
  renderer.clear();
  if(state.mode==='sky'){
    // keyboard turning, scaled with zoom so it feels the same at every magnification
    const kr=state.fov*D2R*0.9*dt;
    if(keys.has('a')||keys.has('arrowleft')){ state.yaw+=kr; slew=null; }
    if(keys.has('d')||keys.has('arrowright')){ state.yaw-=kr; slew=null; }
    if(keys.has('w')||keys.has('arrowup')){ state.pitch=Math.min(PMAX,state.pitch+kr); slew=null; }
    if(keys.has('s')||keys.has('arrowdown')){ state.pitch=Math.max(-PMAX,state.pitch-kr); slew=null; }
    if(keys.has('q')||keys.has('+')||keys.has('=')) state.tFov=clampFov(state.tFov*Math.exp(-1.4*dt));
    if(keys.has('e')||keys.has('-')||keys.has('_')) state.tFov=clampFov(state.tFov*Math.exp(1.4*dt));
    if(zoomHold) state.tFov=clampFov(state.tFov*Math.exp(-zoomHold*1.4*dt));
    if(slew){
      const t=Math.min(1,(now-slew.t0)/slew.dur), e=ease(t);
      if(slew.ang>1e-4){ const s=Math.sin(slew.ang), a=Math.sin((1-e)*slew.ang)/s, b=Math.sin(e*slew.ang)/s; setDir(slew.from.clone().multiplyScalar(a).addScaledVector(slew.to,b)); }
      state.tFov=state.fov=slew.f0+(slew.f1-slew.f0)*e;
      if(t>=1) slew=null;
    } else if(!drag){
      state.yaw+=state.vy*dt; state.pitch=Math.max(-PMAX,Math.min(PMAX,state.pitch+state.vp*dt));
      const f=Math.exp(-dt*4.5); state.vy*=f; state.vp*=f;
    }
    state.fov+=(state.tFov-state.fov)*(1-Math.exp(-dt*10));
    camera.fov=state.fov; camera.updateProjectionMatrix();
    camera.rotation.set(state.pitch,state.yaw,0); camera.quaternion.premultiply(HQ); camera.updateMatrixWorld();
  } else {
    updateFlight(dt,now);
    // the star backdrop turns with the ship, tilted from the ecliptic to the equator
    camera.quaternion.copy(SKYQ).multiply(fcam.quaternion); camera.fov=fcam.fov; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
    const sun=bodyByKey.sun, dS=fcam.position.length();
    sunGlow.scale.setScalar(Math.max(sun.disp*7,dS*0.05)*(0.8+0.35*state.glowK));
    sunGlow.material.rotation+=dt*0.004; sunGlow.material.opacity=0.7+0.3*state.glowK;
    for(const [b,m] of atmMats){ m.uniforms.uSun.value.copy(b.pos).negate().normalize().transformDirection(fcam.matrixWorldInverse); m.uniforms.uK.value=state.glowK; b.atm.visible=state.glowK>0.01; }
    sunV.copy(bodyByKey.earth.pos).negate().normalize().transformDirection(fcam.matrixWorldInverse);
    if(bodyByKey.earth.clouds) bodyByKey.earth.clouds.rotation.y+=dt*0.004;
    for(const k in orbits) orbits[k].visible=state.orbits;
    moonOrbit.visible=state.orbits&&fcam.position.distanceTo(bodyByKey.earth.pos)<2;
    for(const c of comets){ c.line.visible=state.orbits&&state.comets&&pathShown(c); }
    cometMarks.visible=state.comets; craftMarks.visible=state.craft; evMarks.visible=state.comets||state.craft;
    for(const c of crafts) c.line.visible=state.craft&&pathShown(c);
    belt.p.visible=state.orbits;
    updateRegions(dt);
    updateFlares(); updateLaunches(); updateSats(); updateModels(); updateSatLine();
    fcam.updateMatrixWorld(); updateDashes();
  }
  starMat.uniforms.uScale.value=state.mode==='sky'?zoomScale():1;
  state.mwK+=((state.mw?1:0)-state.mwK)*(1-Math.exp(-dt*6)); skyMat.uniforms.uMW.value=state.mwK;
  state.glowK+=((state.glow?1:0)-state.glowK)*(1-Math.exp(-dt*6)); starMat.uniforms.uGlow.value=state.glowK;

  // hover target: mouse position, or the crosshair in free look
  if(locked) hover=pick(W/2,H/2,false);
  else if(mouse.in&&!drag&&!pinch) hover=pick(mouse.x,mouse.y,false);
  else if(!mouse.in) hover=null;

  const hoverCon=updateLabels();
  // constellation line fades
  for(const c of cons){
    const hl=state.mode==='sky'&&(hoverCon===c.key||(selected&&selected.kind==='con'&&selected===c));
    const target=state.mode!=='sky'?0:state.lines?(hl?0.95:0.42):(hl?0.55:0);
    c.op+=(target-c.op)*(1-Math.exp(-dt*8)); c.mat.opacity=c.op; c.mat.color.lerp(hl?lineHl:lineBase,1-Math.exp(-dt*8));
    c.obj.visible=c.op>0.005;
  }
  // deep-sky objects fade in as you zoom, like a telescope gathering light
  const dTarget=state.dso?(state.mode==='sky'?(0.6+0.4*Math.min(1,Math.max(0,(60-state.fov)/50))):0.45):0;
  for(const o of dsos){ o.mat.opacity+=(dTarget*(o===hover||o===selected?1.15:1)-o.mat.opacity)*(1-Math.exp(-dt*6)); o.mesh.visible=o.mat.opacity>0.005; }

  updateSky2(dt);
  renderer.render(scene,camera);
  if(state.mode==='solar'){ renderer.clearDepth(); renderer.render(solar,fcam); }

  // hover ring and tooltip
  // things on the sky sphere are drawn with the backdrop camera in the Solar System too; things in space carry skyV in the sky view
  const camOf=o=>state.mode==='sky'||(!o.pos&&o.v)?camera:fcam;
  const at=o=>state.mode==='sky'?(o.v||o.skyV):(o.pos||o.v);
  const ringObj=hover&&hover.kind!=='con'?hover:(selected&&selected.kind!=='con'?selected:null);
  const rp=ringObj&&at(ringObj)&&projWith(camOf(ringObj),at(ringObj));
  if(rp){
    let r;
    if(state.mode==='solar') r=Math.max(22,screenRadius(ringObj)*2.3);
    else r=ringObj.kind==='star'||ringObj.px?Math.max(20,(ringObj.px||0)*zoomScale()*1.3):Math.max(26,(ringObj.dispDeg||0)/state.fov*H*0.7);
    ring.style.width=ring.style.height=r+'px'; ring.style.transform=`translate(${rp.x-r/2}px,${rp.y-r/2}px)`; ring.classList.add('on');
  } else ring.classList.remove('on');
  if(hover){ showTip(hover); placeTip(locked?W/2:mouse.x,locked?H/2:mouse.y); }
  else if(selected){ showTip(selected); const p=at(selected)&&projWith(camOf(selected),at(selected)); if(p) placeTip(p.x+20,p.y-10); else if(!coarse&&innerWidth>700) hideTip(); }
  else if(tip.classList.contains('on')) hideTip();

  if(!globeEl.hidden&&tip.classList.contains('on')) globeRender(dt);
  if(tipObj&&tipObj.kind==='sys'&&tip.classList.contains('on')){ const oc=document.getElementById('tipOrb'); if(oc) drawOrbits(oc,tipObj,now); }
  if(galOpen&&gOrb&&gSel) drawOrbits(gOrb,gSel,now);
  updateHUD(); updateClockUI();
  requestAnimationFrame(frame);
}
/*@SKY2@*/
requestAnimationFrame(frame);
window.__explorer={solar,renderer,clk,spots,spotBy,setGallery:o=>setGallery(o),renderGallery:()=>renderGallery(),setTab:t=>setTab(t),state,stars,cons,dsos,bodies,comets,crafts,eventsAll,focus,camera,fcam,fly,clk,setMode,updateEphemeris,planetEcl,Tof,cometEcl,craftEcl,flyTo,regionList,rg,kuiper,oortPts,dolly,launches,launchById,updateLaunches,gcatCount,lFlash,lPath,lHeads,gFlash,satSet,satGet,updateSats,pickSat,satDisp,getSatPts:()=>satPts,satScene,satLine,satActive:()=>satActive,mdl,JWST,updateModels,MODELS,flares,flareById,updateFlares,getSel:()=>selected,getSizes:()=>osz,getLayout:()=>layout,dashLines,pick,bodyMarks,starPts,sky2:()=>SKY2};   // handy for debugging in the console
}

if(typeof THREE==='undefined') showErr('The 3D library could not load. Check your connection and reload the page.');
else { try{ init(); } catch(e){ console.error(e);
  let gl=false; try{ const t=document.createElement('canvas'); gl=!!(t.getContext('webgl2')||t.getContext('webgl')); }catch(err){}
  showErr(gl?'The explorer hit a problem while starting ('+(e&&e.message||e)+'). Reloading the page usually fixes it.':'This browser could not start WebGL, which the explorer needs to draw the sky.'); } }
}
</script>
</body>
</html>
