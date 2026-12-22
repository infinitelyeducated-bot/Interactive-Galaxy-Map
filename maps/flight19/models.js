window.models19={
 async get(T,k,h,diam){
 const {scene:g}=await new T.GLTFLoader().loadAsync('./maps/flight19/'+k+'.glb');
 const box=new T.Box3().setFromObject(g),size=box.getSize(new T.Vector3()),center=box.getCenter(new T.Vector3());
 let widths=[];
 g.traverse(o=>{if(!o.isMesh)return;
 const v=o.geometry.attributes.position;
 for(let i=0;i<v.count;i+=2){const y=(v.getY(i)-box.min.y)/size.y;
 if(y>.37&&y<.67)widths.push(Math.hypot(v.getX(i)-center.x,v.getZ(i)-center.z)*2)}
 o.material.metalness=.36;o.material.roughness=.95;o.frustumCulled=false;
 });
 widths.sort((a,b)=>a-b);
 const w=widths[Math.floor(widths.length*.48)]||size.z;
 let s=diam/(k==='tower'||k==='dragon'||k==='csm'?Math.max(size.x,size.z):w);
 g.scale.set(s,h/size.y,s);g.position.set(-center.x*s,-box.min.y*h/size.y,-center.z*s);
 const mount=new T.Group();mount.add(g);return mount
 },
 flag(T,obj,r,y){
 const canvas=document.createElement('canvas');canvas.width=190;canvas.height=100;
 const c=canvas.getContext('2d');for(let i=0;i<13;i++){c.fillStyle=i%2?'white':'#b31942';c.fillRect(0,i*100/13,190,8)}
 c.fillStyle='#0a3161';c.fillRect(0,0,76,54);c.fillStyle='white';
 for(let j=0;j<9;j++)for(let i=0;i<6-(j%2);i++)c.fillRect(5+12.8*i+j%2*6.4,4+j*5.7,2,2);
 const mat=new T.MeshBasicMaterial({map:new T.CanvasTexture(canvas),side:T.DoubleSide});
 for(const angle of [.4,Math.PI+.4]){const m=new T.Mesh(new T.CylinderGeometry(r,r,r*.46,20,1,true,angle-.44,.88),mat);m.position.y=y;obj.add(m)}
 }
}
