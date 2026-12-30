import * as THREE from 'https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.js';

const viewport=document.querySelector('#viewport'),loading=document.querySelector('#loading'),fatal=document.querySelector('#fatal');
const minimap=document.querySelector('#minimap'),mapCtx=minimap.getContext('2d');
const isMobile=matchMedia('(pointer: coarse)').matches||innerWidth<700;
let renderer,scene,camera,player,playerRing,destinationMarker,quality='medium',moveTarget=null,isFollowing=true;
let enemies=[],minions=[],towers=[],structures=[],selectedEnemy=null,selectedTarget=null,projectiles=[],attackHeld=false,attackTimer=0,skillCooldowns={q:0,e:0,r:0};
let waveTimer=0,waveNumber=1,matchObjective='Destruye el núcleo rojo',matchEnded=false,matchStarted=false;
const champions=[
 {id:'lyra',name:'Lyra',title:'Vigía del alba',role:'Tiradora',icon:'🏹',a:'#c6aa67',b:'#334b49',hp:1000,mana:500,damage:1,range:1,speed:1,skill:'Flecha astral'},
 {id:'brakk',name:'Brakk',title:'Baluarte de piedra',role:'Tanque',icon:'🛡️',a:'#89928b',b:'#35403d',hp:1450,mana:390,damage:.82,range:.82,speed:.88,skill:'Impacto sísmico'},
 {id:'nyx',name:'Nyx',title:'Tejedora del vacío',role:'Maga',icon:'🔮',a:'#9b80c3',b:'#47375e',hp:850,mana:720,damage:1.28,range:1.16,speed:.98,skill:'Orbe astral'},
 {id:'kael',name:'Kael',title:'Espada errante',role:'Luchador',icon:'⚔️',a:'#cb765e',b:'#623b39',hp:1150,mana:460,damage:1.12,range:.9,speed:1.08,skill:'Corte creciente'},
 {id:'sylvi',name:'Sylvi',title:'Guardiana del brote',role:'Apoyo',icon:'🌿',a:'#83b77e',b:'#385847',hp:1050,mana:650,damage:.9,range:1.02,speed:1.04,skill:'Raíces vivas'}
];
let selectedChampion=champions[0],allyBots=[];
const playerState={hp:1000,maxHp:1000,mana:500,maxMana:500,gold:0,xp:0,level:1,respawn:0,damage:1,range:1,speed:1};
let cameraOffset=new THREE.Vector3(39,57,39),lastFrame=performance.now(),fpsTime=0,fpsFrames=0,lastMapDraw=0,lastHudUpdate=0,currentFps=0;
const keys=new Set(),raycaster=new THREE.Raycaster(),pointer=new THREE.Vector2();
const groundPlane=new THREE.Plane(new THREE.Vector3(0,1,0),0),mapBounds={minX:-54,maxX:54,minZ:-43,maxZ:43};
const world={trees:[],lanes:[]},tmp=new THREE.Object3D();
const mat=(color,roughness=.92,extra={})=>new THREE.MeshStandardMaterial({color,roughness,...extra});
const materials={
 ground:mat('#688566'),grass1:mat('#78936b'),grass2:mat('#5e7b5f'),path:mat('#9a927b'),pathEdge:mat('#6f7467'),
 stone:mat('#989a86'),stoneLight:mat('#b6b39b'),river:mat('#438c8a',.36,{metalness:.08}),riverDeep:mat('#326f75',.32),
 trunk:mat('#514c39'),leaf1:mat('#476b4b'),leaf2:mat('#5e8050'),leaf3:mat('#718656'),rock:mat('#777e6d'),
 gold:mat('#d4bd79',.55,{metalness:.18}),blue:mat('#67bed0',.38,{emissive:'#164856',emissiveIntensity:.5}),red:mat('#cf7764',.42,{emissive:'#4b1914',emissiveIntensity:.4})
};
try{
 init();buildWorld();player=buildHero(selectedChampion);scene.add(player);player.position.set(-37,0,29);
 playerRing=makeRing(1.18,.055,0xead493,.78);playerRing.position.y=.07;player.add(playerRing);
 destinationMarker=makeDestination();scene.add(destinationMarker);buildEnemies();buildStructures();setupChampionSelect();bindControls();resize();
 window.addEventListener('resize',resize,{passive:true});requestAnimationFrame(animate);
 camera.position.set(player.position.x+cameraOffset.x,cameraOffset.y,player.position.z+cameraOffset.z);camera.lookAt(player.position.x,.4,player.position.z);
 setTimeout(()=>loading.classList.add('hidden'),450);setTimeout(()=>loading.remove(),1100);
}catch(error){console.error(error);loading.remove();fatal.hidden=false;fatal.textContent=`No se pudo iniciar el campo 3D. Recarga la página. (${error.message})`;}
function init(){
 scene=new THREE.Scene();scene.background=new THREE.Color('#91a89b');scene.fog=new THREE.FogExp2('#8da298',.0048);
 camera=new THREE.OrthographicCamera(-32,32,32,-32,.1,260);
 renderer=new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'});
 renderer.domElement.id='world';renderer.domElement.setAttribute('aria-label','Mapa 3D de Astral Arena');
 renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));renderer.setSize(viewport.clientWidth,viewport.clientHeight);
 renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.12;renderer.shadowMap.enabled=false;
 viewport.prepend(renderer.domElement);
 scene.add(new THREE.HemisphereLight(0xe3f0df,0x546547,2.15));
 const sun=new THREE.DirectionalLight(0xffe4b5,2.35);sun.position.set(-42,75,32);scene.add(sun);
 const fill=new THREE.DirectionalLight(0xa4d3da,.72);fill.position.set(44,35,-36);scene.add(fill);
}
function resize(){if(!renderer)return;const w=viewport.clientWidth,h=viewport.clientHeight,aspect=w/h,viewHeight=isMobile?48:42;renderer.setSize(w,h);camera.top=viewHeight/2;camera.bottom=-viewHeight/2;camera.left=-viewHeight*aspect/2;camera.right=viewHeight*aspect/2;camera.updateProjectionMatrix();}
function setQuality(next){quality=next;const ratios={low:1,medium:1.35,high:1.7};renderer.setPixelRatio(Math.min(devicePixelRatio,ratios[quality]));renderer.setSize(viewport.clientWidth,viewport.clientHeight);scene.fog.density=quality==='low'?.004:.0048;viewport.classList.toggle('quality-low',quality==='low');showToast(`CALIDAD: ${{low:'FLUIDO',medium:'EQUILIBRADO',high:'DETALLE'}[quality]}`);}
function buildWorld(){
 const floor=new THREE.Mesh(new THREE.PlaneGeometry(130,110),materials.ground);floor.rotation.x=-Math.PI/2;floor.position.y=-.38;scene.add(floor);
 const ground=new THREE.Mesh(new THREE.PlaneGeometry(128,108),new THREE.MeshBasicMaterial({visible:false}));ground.rotation.x=-Math.PI/2;ground.position.y=-.05;ground.name='walkable-ground';scene.add(ground);
 // Terrain patches are flat low-poly meshes; no realtime terrain shader or shadow cost.
 for(let i=0;i<105;i++){const x=rand(-53,53),z=rand(-42,42);if(nearLane(x,z,4.5)||Math.hypot(x+37,z-29)<10||Math.hypot(x-37,z+29)<10)continue;const patch=new THREE.Mesh(new THREE.CircleGeometry(rand(1.1,4.8),7),Math.random()>.5?materials.grass1:materials.grass2);patch.rotation.x=-Math.PI/2;patch.position.set(x,-.34,z);patch.scale.set(rand(.7,1.6),1,rand(.55,1.4));scene.add(patch);}
 const river=curvePoints([[-58,5],[-37,1],[-17,4],[2,-1],[21,3],[40,-2],[58,-5]]);addRibbon(river,4.3,-.15,materials.riverDeep);addRibbon(river,3.25,-.11,materials.river);
 const paths=[
  [[-48,34],[-34,25],[-17,15],[0,5],[18,-8],[34,-23],[48,-34]],
  [[-49,8],[-30,8],[-15,6],[0,2],[18,-4],[34,-11],[49,-15]],
  [[-49,40],[-32,39],[-17,34],[0,24],[19,11],[35,-4],[48,-29]]
 ];
 paths.forEach((path,index)=>{const points=curvePoints(path);addRibbon(points,index===0?5.8:4.4,-.07,materials.pathEdge);addRibbon(points,index===0?4.8:3.55,-.02,materials.path);world.lanes.push(points);for(let p=5;p<points.length-5;p+=13)addLaneMarker(points[p],index);});
 [[-19,3],[1,1],[21,1]].forEach(([x,z],i)=>makeBridge(x,z,i===1?8.2:7));
 createBase(-37,29,true);createBase(37,-29,false);createTreeInstances();createRocks();addShrine(0,-25);addShrine(0,27);drawMinimap();
}
function curvePoints(values,resolution=8){const curve=new THREE.CatmullRomCurve3(values.map(([x,z])=>new THREE.Vector3(x,0,z)),false,'centripetal');return curve.getPoints(Math.max(20,values.length*resolution));}
function addRibbon(points,width,y,material){
 const positions=[],indices=[];
 for(let i=0;i<points.length;i++){const prev=points[Math.max(0,i-1)],next=points[Math.min(points.length-1,i+1)],dx=next.x-prev.x,dz=next.z-prev.z,len=Math.hypot(dx,dz)||1,nx=-dz/len*width/2,nz=dx/len*width/2;positions.push(points[i].x+nx,y,points[i].z+nz,points[i].x-nx,y,points[i].z-nz);if(i<points.length-1){const a=i*2;indices.push(a,a+1,a+2,a+1,a+3,a+2);}}
 const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geo.setIndex(indices);geo.computeVertexNormals();scene.add(new THREE.Mesh(geo,material));
}
function makeBridge(x,z,length){
 const group=new THREE.Group();group.position.set(x,0,z);group.rotation.y=-.31;
 const deck=new THREE.Mesh(new THREE.BoxGeometry(length,.48,5.3),materials.stoneLight);deck.position.y=.05;group.add(deck);
 const top=new THREE.Mesh(new THREE.BoxGeometry(length-.2,.1,4.7),materials.stone);top.position.y=.32;group.add(top);
 for(let t=-length/2+.9;t<length/2;t+=1.4){const seam=new THREE.Mesh(new THREE.BoxGeometry(.08,.035,4.65),materials.pathEdge);seam.position.set(t,.38,0);group.add(seam);}
 [-2.75,2.75].forEach(side=>{const rail=new THREE.Mesh(new THREE.BoxGeometry(length,.34,.23),materials.stoneLight);rail.position.set(0,.47,side);group.add(rail);for(let t=-length/2+.5;t<length/2;t+=2.3){const post=new THREE.Mesh(new THREE.BoxGeometry(.3,.65,.34),materials.stoneLight);post.position.set(t,.55,side);group.add(post);}});scene.add(group);
}
function addLaneMarker(p,lane){const g=new THREE.Group();g.position.set(p.x,0,p.z);const foot=new THREE.Mesh(new THREE.CylinderGeometry(.34,.43,.35,6),materials.stone);foot.position.y=.18;g.add(foot);const crystal=new THREE.Mesh(new THREE.OctahedronGeometry(.28),lane===1?materials.blue:materials.gold);crystal.position.y=.67;crystal.scale.y=1.45;g.add(crystal);scene.add(g);}
function createBase(x,z,friendly){
 const group=new THREE.Group();group.position.set(x,0,z);const teamMat=friendly?materials.blue:materials.red;
 const platform=new THREE.Mesh(new THREE.CylinderGeometry(6.8,7.6,.8,8),materials.stone);platform.position.y=.08;group.add(platform);
 const inset=new THREE.Mesh(new THREE.CylinderGeometry(5.7,6,.15,8),materials.pathEdge);inset.position.y=.55;group.add(inset);
 const crystal=new THREE.Mesh(new THREE.OctahedronGeometry(2,1),teamMat);crystal.scale.set(.7,1.9,.7);crystal.position.y=3.2;group.add(crystal);
 const halo=new THREE.Mesh(new THREE.TorusGeometry(2.7,.09,5,24),materials.gold);halo.rotation.x=Math.PI/2;halo.position.y=2.7;group.add(halo);
 for(let i=0;i<4;i++){const a=i*Math.PI/2+Math.PI/4,obelisk=new THREE.Mesh(new THREE.ConeGeometry(.7,2.3,5),materials.stoneLight);obelisk.position.set(Math.cos(a)*5.2,1.4,Math.sin(a)*5.2);group.add(obelisk);const glow=new THREE.Mesh(new THREE.OctahedronGeometry(.3),teamMat);glow.position.set(Math.cos(a)*5.2,2.8,Math.sin(a)*5.2);group.add(glow);}scene.add(group);
 const barBack=new THREE.Mesh(new THREE.BoxGeometry(5,.16,.08),new THREE.MeshBasicMaterial({color:0x1d2928}));barBack.position.set(0,6.1,0);group.add(barBack);
 const barFill=new THREE.Mesh(new THREE.BoxGeometry(4.82,.09,.09),new THREE.MeshBasicMaterial({color:friendly?0x63c7d5:0xdf745f}));barFill.position.set(0,6.1,.04);group.add(barFill);
 const base={name:friendly?'NÚCLEO DEL ALBA':'NÚCLEO ROJO',team:friendly,position:new THREE.Vector3(x,0,z),mesh:group,hp:friendly?2200:1800,maxHp:friendly?2200:1800,alive:true,kind:'base',fill:barFill};
 group.userData.structure=base;group.traverse(o=>{o.userData.structure=base});structures.push(base);scene.add(group);
}
function makeTower(x,z,teamMat){const g=new THREE.Group();g.position.set(x,0,z);const pedestal=new THREE.Mesh(new THREE.CylinderGeometry(1.55,1.8,.65,7),materials.stone);pedestal.position.y=.33;g.add(pedestal);const shaft=new THREE.Mesh(new THREE.CylinderGeometry(.9,1.28,2.35,7),materials.stoneLight);shaft.position.y=1.75;g.add(shaft);const crown=new THREE.Mesh(new THREE.ConeGeometry(1.1,1.4,7),teamMat);crown.position.y=3.55;g.add(crown);const gem=new THREE.Mesh(new THREE.OctahedronGeometry(.38),materials.gold);gem.position.y=3.7;g.add(gem);scene.add(g);}
function createTreeInstances(){
 const positions=[];for(let i=0;i<235;i++){const x=rand(-55,55),z=rand(-43,43);if(nearLane(x,z,5.6)||Math.hypot(x+37,z-29)<10||Math.hypot(x-37,z+29)<10||Math.abs(z)<3.3)continue;positions.push([x,z,rand(.72,1.48)]);}
 world.trees=positions.map(([x,z,s])=>({x,z,r:.78*s}));
 addInstances(new THREE.CylinderGeometry(.17,.35,2.1,5),materials.trunk,positions.map(([x,z,s])=>[x,.98*s,z,s]));
 [materials.leaf1,materials.leaf2,materials.leaf3].forEach((material,v)=>{const chosen=positions.filter((_,i)=>i%3===v),mesh=new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1.22,0),material,chosen.length);chosen.forEach(([x,z,s],i)=>{tmp.position.set(x,2.55*s,z);tmp.scale.set(s*rand(.84,1.13),s*rand(.8,1.12),s*rand(.84,1.14));tmp.rotation.set(rand(-.1,.1),rand(0,6),rand(-.1,.1));tmp.updateMatrix();mesh.setMatrixAt(i,tmp.matrix);});mesh.instanceMatrix.needsUpdate=true;scene.add(mesh);});
}
function addInstances(geometry,material,transforms){const mesh=new THREE.InstancedMesh(geometry,material,transforms.length);transforms.forEach(([x,y,z,s],i)=>{tmp.position.set(x,y,z);tmp.scale.set(s,s,s);tmp.rotation.y=rand(0,Math.PI*2);tmp.updateMatrix();mesh.setMatrixAt(i,tmp.matrix);});mesh.instanceMatrix.needsUpdate=true;scene.add(mesh);}
function createRocks(){const items=[];for(let i=0;i<90;i++){const x=rand(-53,53),z=rand(-42,42);if(nearLane(x,z,3.5)||Math.abs(z)<4||Math.hypot(x+37,z-29)<8||Math.hypot(x-37,z+29)<8)continue;items.push([x,z,rand(.25,.82)]);}const mesh=new THREE.InstancedMesh(new THREE.DodecahedronGeometry(1,0),materials.rock,items.length);items.forEach(([x,z,s],i)=>{tmp.position.set(x,s*.48,z);tmp.scale.set(s*1.3,s*.75,s);tmp.rotation.set(rand(0,1),rand(0,6),rand(0,1));tmp.updateMatrix();mesh.setMatrixAt(i,tmp.matrix);});mesh.instanceMatrix.needsUpdate=true;scene.add(mesh);}
function addShrine(x,z){const g=new THREE.Group();g.position.set(x,0,z);const base=new THREE.Mesh(new THREE.CylinderGeometry(2.7,3.1,.55,7),materials.stone);base.position.y=.18;g.add(base);const ring=new THREE.Mesh(new THREE.TorusGeometry(1.6,.1,5,20),materials.gold);ring.rotation.x=Math.PI/2;ring.position.y=1.8;g.add(ring);const gem=new THREE.Mesh(new THREE.OctahedronGeometry(.75),materials.blue);gem.position.y=1.8;gem.scale.y=1.4;g.add(gem);scene.add(g);}
function nearLane(x,z,margin){return world.lanes.some(points=>{for(let i=1;i<points.length;i++){const a=points[i-1],b=points[i],dx=b.x-a.x,dz=b.z-a.z,t=THREE.MathUtils.clamp(((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz||1),0,1);if(Math.hypot(x-a.x-t*dx,z-a.z-t*dz)<margin)return true;}return false;});}

function buildHero(champion=selectedChampion) {
  const hero = new THREE.Group();
  const body = new THREE.Group(); hero.add(body); hero.userData.body = body;
  const cloth = mat(champion?.a||'#d8c17e'), darkCloth = mat(champion?.b||'#314e4d'), skin = mat('#dfbd98'), leather = mat(champion?.b||'#805c44'), hair = mat('#293b3b');
  const torso = new THREE.Mesh(new THREE.CapsuleGeometry(.55,.88,3,7), cloth); torso.position.y=1.52; body.add(torso);
  const chest = new THREE.Mesh(new THREE.BoxGeometry(.82,.48,.63), darkCloth); chest.position.set(0,1.65,.04); chest.rotation.x=-.1; body.add(chest);
  const head = new THREE.Mesh(new THREE.SphereGeometry(.39,9,7), skin); head.position.y=2.48; body.add(head);
  const hood = new THREE.Mesh(new THREE.ConeGeometry(.51,.8,7), hair); hood.position.set(0,2.77,-.05); hood.rotation.x=-.1; body.add(hood);
  const mantle = new THREE.Mesh(new THREE.ConeGeometry(.67,1.55,6), darkCloth); mantle.position.set(0,1.02,-.47); mantle.rotation.x=-.08; body.add(mantle);
  // Gold shoulder guards and a stylized longbow make the avatar readable at MOBA camera scale.
  for(const side of [-1,1]) { const shoulder=new THREE.Mesh(new THREE.SphereGeometry(.34,7,5),materials.gold); shoulder.position.set(side*.58,1.87,0); shoulder.scale.set(1,.72,1); body.add(shoulder); }
  const bow = new THREE.Group(); bow.position.set(.73,1.45,.05); bow.rotation.z=-.12;
  const arc = new THREE.Mesh(new THREE.TorusGeometry(.73,.075,5,12,Math.PI), leather); arc.rotation.z=Math.PI/2; bow.add(arc);
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(.08,.08,.38,5),materials.gold); grip.position.y=.02; bow.add(grip); body.add(bow);
  const string = new THREE.Mesh(new THREE.CylinderGeometry(.013,.013,1.43,4),mat('#e8ddba')); string.position.set(1.05,1.45,.06); string.rotation.z=-.17; body.add(string);
  const legs=[];
  for(const side of [-1,1]) { const leg=new THREE.Mesh(new THREE.CapsuleGeometry(.19,.65,2,5),leather); leg.position.set(side*.23,.52,0); body.add(leg); const boot=new THREE.Mesh(new THREE.BoxGeometry(.36,.22,.56),darkCloth); boot.position.set(side*.23,.16,.13); body.add(boot); legs.push(leg); }
  const aura = new THREE.Mesh(new THREE.CircleGeometry(.95,24),new THREE.MeshBasicMaterial({color:0xc5d787,transparent:true,opacity:.14,depthWrite:false})); aura.rotation.x=-Math.PI/2; aura.position.y=.025; hero.add(aura);
  hero.userData.legs=legs; hero.userData.bow=bow;
  return hero;
}

function makeRing(radius, thickness, color, opacity=1) {
  const ring = new THREE.Mesh(new THREE.TorusGeometry(radius,thickness,5,32),new THREE.MeshBasicMaterial({color,transparent:opacity<1,opacity,depthWrite:false}));
  ring.rotation.x=Math.PI/2; return ring;
}

function makeDestination() {
  const marker = new THREE.Group();
  const ring = makeRing(.72,.07,0xf4dda0,.9); ring.position.y=.1; marker.add(ring);
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(.28),new THREE.MeshBasicMaterial({color:0xffe7a6})); crystal.position.y=.62; marker.add(crystal);
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(.015,.25,1.1,8,1,true),new THREE.MeshBasicMaterial({color:0xf7db96,transparent:true,opacity:.19,depthWrite:false})); beam.position.y=.72; marker.add(beam);
  marker.visible=false; marker.userData.ring=ring; marker.userData.crystal=crystal; return marker;
}

function makeHealthBar(team){
  const back=new THREE.Mesh(new THREE.BoxGeometry(1.12,.13,.06),new THREE.MeshBasicMaterial({color:0x1d2928}));back.position.set(0,2.15,0);
  const fill=new THREE.Mesh(new THREE.BoxGeometry(1.04,.075,.07),new THREE.MeshBasicMaterial({color:team?'#63c7d5':'#df745f'}));fill.position.set(0,2.15,.045);
  return {back,fill};
}
function setupChampionSelect(){
  const grid=document.querySelector('#championGrid');
  grid.innerHTML=champions.map(c=>`<button class="champion-card${c.id===selectedChampion.id?' selected':''}" data-champion="${c.id}" aria-pressed="${c.id===selectedChampion.id}"><span class="champion-icon" style="--champion-a:${c.a};--champion-b:${c.b}">${c.icon}</span><b>${c.name}</b><small>${c.title}</small><small>${c.role} · ${c.skill}</small></button>`).join('');
  grid.addEventListener('click',e=>{const card=e.target.closest('[data-champion]');if(!card)return;selectedChampion=champions.find(c=>c.id===card.dataset.champion)||champions[0];grid.querySelectorAll('.champion-card').forEach(el=>{const active=el===card;el.classList.toggle('selected',active);el.setAttribute('aria-pressed',String(active));});});
  document.querySelector('#lockChampion').addEventListener('click',startMatch);
  document.querySelector('#restartMatch').addEventListener('click',resetToLobby);
  document.querySelector('#championSelect').classList.remove('hidden');
  updateCombatHud();
}
function applyChampion(champion){
  selectedChampion=champion;playerState.maxHp=champion.hp;playerState.hp=champion.hp;playerState.maxMana=champion.mana;playerState.mana=champion.mana;playerState.damage=champion.damage;playerState.range=champion.range;playerState.speed=champion.speed;playerState.respawn=0;
  const position=player.position.clone();scene.remove(player);player=buildHero(champion);player.position.copy(position);scene.add(player);playerRing=makeRing(1.18,.055,0xead493,.78);playerRing.position.y=.07;player.add(playerRing);
  const card=document.querySelector('.hero-card');card.setAttribute('aria-label',`Estado de ${champion.name}`);card.querySelector('.hero-avatar span').textContent=champion.icon;card.querySelector('.hero-info b').textContent=champion.name.toUpperCase();card.querySelector('.hero-info small').innerHTML=`${champion.title.toUpperCase()} <i>·</i> ${champion.role.toUpperCase()}`;
  document.querySelector('#skillQ').setAttribute('aria-label',`${champion.skill} (Q)`);document.querySelector('#skillE').setAttribute('aria-label',`${champion.name}: habilidad E`);document.querySelector('#skillR').setAttribute('aria-label',`${champion.name}: definitiva R`);
}
function startMatch(){
  resetMatchWorld();applyChampion(selectedChampion);matchStarted=true;matchEnded=false;waveNumber=1;waveTimer=0;matchObjective='Destruye el núcleo rojo';
  document.querySelector('#championSelect').classList.add('hidden');document.querySelector('#matchRestart').classList.remove('show');
  createAllyBots();spawnWave();showToast(`PARTIDA LOCAL 5v5 · ${selectedChampion.name.toUpperCase()}`);updateCombatHud();
}
function resetMatchWorld(){
  for(const unit of minions){scene.remove(unit.mesh);}minions=[];
  for(const bot of allyBots){scene.remove(bot.mesh);}allyBots=[];
  projectiles.forEach(p=>scene.remove(p.mesh));projectiles=[];
  for(const enemy of enemies){enemy.alive=true;enemy.hp=enemy.maxHp;enemy.respawn=0;enemy.aggro=false;enemy.mesh.visible=true;enemy.mesh.position.set(enemy.homeX,0,enemy.homeZ);enemy.fill.scale.x=1;enemy.fill.position.x=0;}
  for(const structure of structures){structure.alive=true;structure.hp=structure.maxHp;structure.mesh.visible=true;if(structure.fill){structure.fill.scale.x=1;structure.fill.position.x=0;}}
  player.position.set(-37,0,29);moveTarget=null;selectedEnemy=null;selectedTarget=null;attackHeld=false;attackTimer=0;skillCooldowns={q:0,e:0,r:0};Object.keys(skillCooldowns).forEach(k=>{const b=document.querySelector(`#skill${k.toUpperCase()}`);b.classList.remove('cooldown','cast');b.querySelector('i').textContent='';});
  playerState.gold=0;playerState.xp=0;playerState.level=1;playerState.respawn=0;playerState.damage=selectedChampion.damage;playerState.range=selectedChampion.range;playerState.speed=selectedChampion.speed;playerState.maxHp=selectedChampion.hp;playerState.hp=selectedChampion.hp;playerState.maxMana=selectedChampion.mana;playerState.mana=selectedChampion.mana;
  document.querySelector('#heroLevel').textContent='01';
}
function resetToLobby(){
  document.querySelector('#matchRestart').classList.remove('show');document.querySelector('#championSelect').classList.remove('hidden');matchEnded=false;matchStarted=false;waveNumber=1;waveTimer=0;resetMatchWorld();matchObjective='Destruye el núcleo rojo';updateCombatHud();
}
function createAllyBots(){
  allyBots.forEach(bot=>scene.remove(bot.mesh));allyBots=[];
  const roster=champions.filter(c=>c.id!==selectedChampion.id),positions=[[-41,26],[-43,31],[-39,34],[-34,31]];
  roster.slice(0,4).forEach((champion,i)=>{const mesh=buildHero(champion);mesh.position.set(positions[i][0],0,positions[i][1]);scene.add(mesh);const bot={kind:'hero',team:true,name:champion.name,champion,mesh,hp:champion.hp,maxHp:champion.hp,alive:true,respawn:0,attack:rand(.1,.8),homeX:positions[i][0],homeZ:positions[i][1],fill:null};allyBots.push(bot);});
}
function buildMinion(team,lane,offset){
  const root=new THREE.Group();const teamMat=team?materials.blue:materials.red;
  const body=new THREE.Mesh(new THREE.CapsuleGeometry(.28,.48,2,6),teamMat);body.position.y=.78;root.add(body);
  const head=new THREE.Mesh(new THREE.SphereGeometry(.22,6,5),team===true?mat('#a9cbbb'):mat('#d2a091'));head.position.y=1.36;root.add(head);
  const ring=makeRing(.42,.035,team?0x77ceda:0xe27b69,.9);ring.position.y=.04;root.add(ring);
  const bar=makeHealthBar(team);root.add(bar.back,bar.fill);
  const points=world.lanes[lane],start=team?points[0]:points[points.length-1],end=team?points[points.length-1]:points[0];
  root.position.set(start.x+(offset%3-1)*.8,0,start.z+Math.floor(offset/3)*.35);
  const unit={team,lane,mesh:root,hp:180,maxHp:180,alive:true,respawn:0,attack:0,fill:bar.fill,progress:team?0:1};
  root.userData.unit=unit;root.traverse(o=>{o.userData.unit=unit});minions.push(unit);scene.add(root);
}
function spawnWave(){
  if(!matchStarted||matchEnded)return;
  for(let lane=0;lane<3;lane++)for(let i=0;i<3;i++){buildMinion(true,lane,i);buildMinion(false,lane,i);}
  waveTimer=28;waveNumber++;
  document.querySelector('#matchStatus').textContent=`Oleada ${waveNumber-1} · 3 unidades por equipo y carril`;
}
function buildStructures(){
  const towerPositions=[[-29,19,true],[29,-19,false]];
  for(const [x,z,team] of towerPositions){
    const g=new THREE.Group();g.position.set(x,0,z);
    const pedestal=new THREE.Mesh(new THREE.CylinderGeometry(1.35,1.65,.7,7),materials.stone);pedestal.position.y=.35;g.add(pedestal);
    const shaft=new THREE.Mesh(new THREE.CylinderGeometry(.7,1.1,2.2,7),materials.stoneLight);shaft.position.y=1.75;g.add(shaft);
    const crown=new THREE.Mesh(new THREE.ConeGeometry(.95,1.25,7),team?materials.blue:materials.red);crown.position.y=3.45;g.add(crown);
    const barBack=new THREE.Mesh(new THREE.BoxGeometry(1.8,.12,.06),new THREE.MeshBasicMaterial({color:0x1d2928}));barBack.position.set(0,4.35,0);g.add(barBack);
    const barFill=new THREE.Mesh(new THREE.BoxGeometry(1.72,.075,.07),new THREE.MeshBasicMaterial({color:team?0x63c7d5:0xdf745f}));barFill.position.set(0,4.35,.045);g.add(barFill);
    scene.add(g);
    const tower={name:team?'TORRE ALIADA':'TORRE ENEMIGA',team,mesh:g,hp:700,maxHp:700,alive:true,kind:'tower',fill:barFill};
    g.userData.structure=tower;g.traverse(o=>{o.userData.structure=tower});structures.push(tower);towers.push(tower);
  }
}
function updateMinions(dt){
  waveTimer-=dt;if(waveTimer<=0)spawnWave();
  for(const unit of minions){
    if(!unit.alive)continue;
    const points=world.lanes[unit.lane];unit.progress=THREE.MathUtils.clamp(unit.progress+(unit.team?1:-1)*.022*dt,0,1);
    const nearest=nearestOpponent(unit.mesh.position,unit.team,6.5);
    if(nearest){
      const distance=unit.mesh.position.distanceTo(nearest.mesh.position);unit.attack-=dt;
      if(distance>1.8)moveUnitToward(unit,nearest.mesh.position,1.55,dt);
      else if(unit.attack<=0){damageHeroOrUnit(nearest,22);unit.attack=1.05;}
    }else moveUnitToward(unit,points[Math.round(unit.progress*(points.length-1))],1.45,dt);
  }
}
function moveUnitToward(unit,target,speed,dt){const dx=target.x-unit.mesh.position.x,dz=target.z-unit.mesh.position.z,d=Math.hypot(dx,dz);if(d>.18){unit.mesh.position.x+=dx/(d||1)*speed*dt;unit.mesh.position.z+=dz/(d||1)*speed*dt;unit.mesh.rotation.y=Math.atan2(dx,dz);}}
function damageHeroOrUnit(target,amount){
  if(!target?.alive)return;
  if(target.kind==='tower'||target.kind==='base'){damageCombatTarget(target,amount);return;}
  if(target.kind==='player'){damagePlayer(amount);return;}
  if(target.kind==='hero'){
    target.hp=Math.max(0,target.hp-amount);
    if(target.fill){target.fill.scale.x=Math.max(.001,target.hp/target.maxHp);target.fill.position.x=-(1-target.hp/target.maxHp)*.52;}
    if(target.hp===0){target.alive=false;target.respawn=12;target.mesh.visible=false;}
  }else if(target.team===true||target.team===false)damageMinion(target,amount);
}
function damagePlayer(amount){
  if(!matchStarted||matchEnded||playerState.respawn>0)return;
  playerState.hp=Math.max(0,playerState.hp-amount);
  if(playerState.hp===0){playerState.respawn=5;moveTarget=null;player.position.set(-37,0,29);playerState.hp=playerState.maxHp;playerState.mana=playerState.maxMana;showToast('HAS CAÍDO · REAPARECES EN LA BASE');}
}
function updateHeroBots(dt){
  for(const bot of allyBots){
    if(!bot.alive){bot.respawn-=dt;if(bot.respawn<=0){bot.hp=bot.maxHp;bot.alive=true;bot.mesh.visible=true;bot.mesh.position.set(bot.homeX,0,bot.homeZ);}continue;}
    const target=nearestOpponent(bot.mesh.position,true,16);
    if(!target){const path=new THREE.Vector3(30+(bot.homeX+37)*.12,0,-20+(bot.homeZ-29)*.12);moveUnitToward({mesh:bot.mesh},path,2.15*bot.champion.speed,dt);continue;}
    bot.attack-=dt;const d=bot.mesh.position.distanceTo(target.mesh.position);
    if(d>4.5*bot.champion.range){moveUnitToward({mesh:bot.mesh},target.mesh.position,2.25*bot.champion.speed,dt);}
    else if(bot.attack<=0){damageHeroOrUnit(target,34*bot.champion.damage);bot.attack=1.18;}
  }
}
function damageMinion(unit,amount){if(!unit?.alive)return;unit.hp=Math.max(0,unit.hp-amount);unit.fill.scale.x=Math.max(.001,unit.hp/unit.maxHp);unit.fill.position.x=-(1-unit.hp/unit.maxHp)*.52;if(unit.hp===0){unit.alive=false;unit.respawn=18;unit.mesh.visible=false;if(unit.team===false){playerState.gold+=18;playerState.xp+=28;checkLevel();}}}
function buildEnemies(){
  const camps=[[-28,22],[-18,10],[-8,1],[7,-5],[22,-16]];
  camps.forEach(([x,z],i)=>{
    const root=new THREE.Group();root.position.set(x,0,z);root.userData.enemyIndex=i;
    const bodyMat=mat(i%2?'#9c5b50':'#925e48'),armor=mat('#55464a'),skin=mat('#c58f70');
    const torso=new THREE.Mesh(new THREE.CapsuleGeometry(.55,.72,2,6),bodyMat);torso.position.y=1.12;root.add(torso);
    const head=new THREE.Mesh(new THREE.SphereGeometry(.38,7,6),skin);head.position.y=2;root.add(head);
    const helm=new THREE.Mesh(new THREE.ConeGeometry(.48,.65,5),armor);helm.position.y=2.35;root.add(helm);
    const weapon=new THREE.Mesh(new THREE.BoxGeometry(.16,1.55,.18),materials.stoneLight);weapon.position.set(.73,1.13,.05);weapon.rotation.z=-.22;root.add(weapon);
    const ring=makeRing(.92,.055,0xd3695c,.85);ring.position.y=.05;root.add(ring);
    const back=new THREE.Mesh(new THREE.BoxGeometry(1.25,.13,.06),new THREE.MeshBasicMaterial({color:0x291c1c}));back.position.set(0,2.95,0);root.add(back);
    const fill=new THREE.Mesh(new THREE.BoxGeometry(1.17,.075,.07),new THREE.MeshBasicMaterial({color:0xe86d5a}));fill.position.set(0,2.95,.045);root.add(fill);
    const enemy={kind:'hero',team:false,name:['Caminante umbrío','Guardia carmesí','Acechador astral','Vigía del eclipse','Coloso errante'][i],mesh:root,hp:620,maxHp:620,alive:true,respawn:0,attack:0,fill,x,z,homeX:x,homeZ:z,aggro:false};
    root.userData.enemy=enemy;root.traverse(o=>{o.userData.enemy=enemy;});enemies.push(enemy);scene.add(root);
  });
}
function canAttackStructure(structure,attackingTeam){
  if(!structure?.alive||structure.team===attackingTeam)return false;
  if(structure.kind==='base'&&towers.some(tower=>tower.team===structure.team&&tower.alive))return false;
  return true;
}
function nearestCombatTarget(maxDistance=Infinity){
  let result=null,best=maxDistance;
  for(const enemy of enemies){if(!enemy.alive)continue;const d=player.position.distanceTo(enemy.mesh.position);if(d<best){best=d;result=enemy;}}
  for(const unit of minions){if(!unit.alive||unit.team!==false)continue;const d=player.position.distanceTo(unit.mesh.position);if(d<best){best=d;result=unit;}}
  for(const structure of structures){if(!canAttackStructure(structure,true))continue;const d=player.position.distanceTo(structure.mesh.position);if(d<best){best=d;result=structure;}}
  return result;
}
function nearestOpponent(position,team,maxDistance=Infinity){
  let target=null,best=maxDistance;
  const candidates=team?enemies.concat(minions.filter(u=>!u.team)):allyBots.concat(minions.filter(u=>u.team));
  for(const unit of candidates){if(!unit.alive)continue;const d=position.distanceTo(unit.mesh.position);if(d<best){best=d;target=unit;}}
  for(const structure of structures){if(!canAttackStructure(structure,team))continue;const d=position.distanceTo(structure.mesh.position);if(d<best){best=d;target=structure;}}
  if(!team&&matchStarted&&playerState.respawn<=0){const d=position.distanceTo(player.position);if(d<best){best=d;target={kind:'player',team:true,mesh:player,hp:playerState.hp,maxHp:playerState.maxHp,alive:true};}}
  return target;
}
function nearestEnemy(maxDistance=Infinity){
  let result=null,best=maxDistance;
  for(const enemy of enemies){if(!enemy.alive)continue;const d=player.position.distanceTo(enemy.mesh.position);if(d<best){best=d;result=enemy;}}
  return result;
}
function damageEnemy(enemy,amount){
  if(!enemy?.alive)return;
  enemy.hp=Math.max(0,enemy.hp-amount);enemy.fill.scale.x=Math.max(.001,enemy.hp/enemy.maxHp);enemy.fill.position.x=-(1-enemy.hp/enemy.maxHp)*(.585*(enemy.fill.geometry?.parameters?.width||1.17)/1.17);
  selectedEnemy=enemy;
  if(enemy.hp===0){enemy.alive=false;enemy.respawn=12;enemy.mesh.visible=false;playerState.gold+=55;playerState.xp+=90;showToast(`ELIMINACIÓN · +55 ORO · +90 XP`);checkLevel();if(selectedEnemy===enemy)selectedEnemy=null;}
}
function damageCombatTarget(target,amount){
  if(!target?.alive)return;
  if(target.kind==='tower'||target.kind==='base'){
    if(target.kind==='base'&&towers.some(tower=>tower.team===target.team&&tower.alive)){
      showToast(`NÚCLEO BLOQUEADO · DERRIBA LA TORRE ${target.team?'ALIADA':'ENEMIGA'}`);
      return;
    }
    target.hp=Math.max(0,target.hp-amount);
    if(target.fill){target.fill.scale.x=Math.max(.001,target.hp/target.maxHp);target.fill.position.x=-(1-target.hp/target.maxHp)*(target.kind==='base'?2.41:.86);}
    if(target.hp===0){
      target.alive=false;target.mesh.visible=false;selectedTarget=null;playerState.gold+=target.kind==='base'?500:180;
      showToast(target.kind==='base'?(target.team?'¡DERROTA! NÚCLEO DEL ALBA DESTRUIDO':'¡VICTORIA! NÚCLEO ROJO DESTRUIDO'):`${target.name} DESTRUIDA · +180 ORO`);
      if(target.kind==='base')endMatch(!target.team);
    }
    return;
  }
  if(target.kind==='player'){damagePlayer(amount);return;}
  if(target.kind==='hero'){
    if(enemies.includes(target))damageEnemy(target,amount);
    else damageHeroOrUnit(target,amount);
    return;
  }
  if(target.team===false)damageMinion(target,amount);
}
function endMatch(victory){
  if(matchEnded)return;matchEnded=true;matchStarted=false;attackHeld=false;moveTarget=null;
  matchObjective=victory?'Victoria: núcleo rojo destruido':'Derrota: núcleo del alba destruido';
  showToast(matchObjective);document.querySelector('#matchStatus').textContent=matchObjective;
  const modal=document.querySelector('#matchRestart');modal.querySelector('#resultTitle').textContent=victory?'¡VICTORIA!':'DERROTA';modal.querySelector('#resultText').textContent=matchObjective;modal.classList.add('show');
}
function checkLevel(){const threshold=playerState.level*180;if(playerState.xp>=threshold&&playerState.level<18){playerState.xp-=threshold;playerState.level++;playerState.maxHp+=75;playerState.maxMana+=30;playerState.hp=Math.min(playerState.maxHp,playerState.hp+150);playerState.mana=Math.min(playerState.maxMana,playerState.mana+80);document.querySelector('#heroLevel').textContent=String(playerState.level).padStart(2,'0');showToast(`¡NIVEL ${playerState.level}! +75 VIDA MÁXIMA`);}}
function fireProjectile(target,damage,color,speed=24){
  const mesh=new THREE.Mesh(new THREE.SphereGeometry(.22,7,6),new THREE.MeshBasicMaterial({color}));mesh.position.set(player.position.x,.95,player.position.z);scene.add(mesh);
  projectiles.push({mesh,target,damage,speed,life:2.5});
}
function getSelectedCombatTarget(){
  if(selectedTarget?.alive)return selectedTarget;
  if(selectedEnemy?.alive)return selectedEnemy;
  return nearestCombatTarget(13);
}
function attack(){
  if(!matchStarted||matchEnded||playerState.respawn>0)return;
  const target=getSelectedCombatTarget();if(!target){showToast('ACÉRCATE A UN OBJETIVO');return;}
  selectedEnemy=target;const distance=player.position.distanceTo(target.mesh.position);
  if(distance>10){moveTarget=target.mesh.position.clone();isFollowing=true;showToast('AVANZANDO AL OBJETIVO');return;}
  fireProjectile(target,72,0xffdf9b,31);player.rotation.y=Math.atan2(target.mesh.position.x-player.position.x,target.mesh.position.z-player.position.z);
}
function castSkill(which){
  if(!matchStarted||matchEnded){if(matchEnded)showToast(matchObjective);return;}if(playerState.respawn>0)return;
  const baseDamage={q:190,e:150,r:360}[which],championNames={lyra:'FLECHA ASTRAL',brakk:'IMPACTO SÍSMICO',nyx:'ORBE ASTRAL',kael:'CORTE CRECIENTE',sylvi:'RAÍCES VIVAS'};
  const cfg={q:{cost:55,cd:4,damage:baseDamage*playerState.damage,name:championNames[selectedChampion.id]},e:{cost:85,cd:8,damage:(baseDamage*.79)*playerState.damage,name:which==='e'?selectedChampion.skill:'HABILIDAD'},r:{cost:180,cd:28,damage:baseDamage*1.0*playerState.damage,name:selectedChampion.id==='lyra'?'NOVA DEL ALBA':selectedChampion.skill}}[which];
  if(skillCooldowns[which]>0){showToast(`RECARGANDO ${Math.ceil(skillCooldowns[which])} S`);return;}
  if(playerState.mana<cfg.cost){showToast('MANÁ INSUFICIENTE');return;}
  if(matchEnded){showToast(matchObjective);return;}
  const target=getSelectedCombatTarget();
  if(which==='q'){
    if(!target){showToast('SELECCIONA UN OBJETIVO');return;}
    if(player.position.distanceTo(target.mesh.position)>24){showToast('OBJETIVO FUERA DE ALCANCE');return;}
    playerState.mana-=cfg.cost;skillCooldowns.q=cfg.cd;fireProjectile(target,cfg.damage,0x8deaff,36);
  }else{
    if(!target){showToast('NO HAY ENEMIGOS CERCA');return;}
    const radius=which==='r'?10:6.5;
    if(player.position.distanceTo(target.mesh.position)>25){showToast('OBJETIVO FUERA DE ALCANCE');return;}
    playerState.mana-=cfg.cost;skillCooldowns[which]=cfg.cd;showBurst(target.mesh.position,which==='r'?0xffd77f:0x83e5ff,radius);
    for(const enemy of enemies){if(enemy.alive&&enemy.mesh.position.distanceTo(target.mesh.position)<=radius)damageCombatTarget(enemy,cfg.damage);}
    for(const unit of minions){if(unit.alive&&unit.team===false&&unit.mesh.position.distanceTo(target.mesh.position)<=radius)damageCombatTarget(unit,cfg.damage);}
    for(const structure of structures){if(structure.alive&&structure.team===false&&structure.mesh.position.distanceTo(target.mesh.position)<=radius)damageCombatTarget(structure,cfg.damage);}
  }
  document.querySelector(`#skill${which.toUpperCase()}`).classList.add('cast');setTimeout(()=>document.querySelector(`#skill${which.toUpperCase()}`).classList.remove('cast'),180);
}
function showBurst(position,color,radius){
  const mesh=new THREE.Mesh(new THREE.TorusGeometry(1,.14,5,24),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.9,depthWrite:false}));mesh.rotation.x=Math.PI/2;mesh.position.set(position.x,.22,position.z);scene.add(mesh);projectiles.push({mesh,life:.5,burst:true,radius});
}
function updateCombat(dt){
  Object.keys(skillCooldowns).forEach(k=>{skillCooldowns[k]=Math.max(0,skillCooldowns[k]-dt);const button=document.querySelector(`#skill${k.toUpperCase()}`);button.classList.toggle('cooldown',skillCooldowns[k]>0);button.querySelector('i').textContent=skillCooldowns[k]>0?Math.ceil(skillCooldowns[k]):'';});
  playerState.mana=Math.min(playerState.maxMana,playerState.mana+8*dt);
  updateMinions(dt);
  if(attackHeld){attackTimer-=dt;if(attackTimer<=0){attack();attackTimer=.72;}}
  updateHeroBots(dt);
  for(const enemy of enemies){
    if(!enemy.alive){enemy.respawn-=dt;if(enemy.respawn<=0){enemy.hp=enemy.maxHp;enemy.alive=true;enemy.mesh.visible=true;enemy.mesh.position.set(enemy.homeX,0,enemy.homeZ);enemy.aggro=false;}continue;}
    const target=nearestOpponent(enemy.mesh.position,false,18);
    if(!target){enemy.aggro=false;continue;}
    const tx=target.mesh.position.x,tz=target.mesh.position.z;
    const dx=tx-enemy.mesh.position.x,dz=tz-enemy.mesh.position.z,d=Math.hypot(dx,dz);
    if(d<15)enemy.aggro=true;else if(d>23)enemy.aggro=false;
    if(enemy.aggro||d<12){
      enemy.attack-=dt;
      if(d>4.2){const step=Math.min(2.7*dt,d-4.2);enemy.mesh.position.x+=dx/(d||1)*step;enemy.mesh.position.z+=dz/(d||1)*step;enemy.mesh.rotation.y=Math.atan2(dx,dz);}
      else if(enemy.attack<=0){damageHeroOrUnit(target,38);enemy.attack=1.25;}
    }
  }
  for(let i=projectiles.length-1;i>=0;i--){const p=projectiles[i];p.life-=dt;
    if(p.burst){const progress=1-Math.max(0,p.life)/.5;p.mesh.scale.setScalar(.4+progress*p.radius);p.mesh.material.opacity=Math.max(0,p.life*1.8);}
    else if(p.target?.alive){const destination=(p.target.mesh?.position||p.target.position).clone().add(new THREE.Vector3(0,1,0)),delta=destination.sub(p.mesh.position),dist=delta.length();if(dist<.65){damageCombatTarget(p.target,p.damage);p.life=0;}else p.mesh.position.addScaledVector(delta.normalize(),p.speed*dt);}
    else p.life=0;
    if(p.life<=0){scene.remove(p.mesh);p.mesh.geometry.dispose();p.mesh.material.dispose();projectiles.splice(i,1);}
  }
  for(const base of structures.filter(s=>s.kind==='base'&&!s.team&&!s.alive)){}
  const alliedCore=structures.find(s=>s.kind==='base'&&s.team);
  if(alliedCore&&!alliedCore.alive&&!matchEnded)endMatch(false);
  if(matchEnded){attackHeld=false;}
  if(performance.now()-lastHudUpdate>100){updateCombatHud();lastHudUpdate=performance.now();}
}
function updateCombatHud(){
  document.querySelector('#playerHpBar').style.width=`${playerState.hp/playerState.maxHp*100}%`;
  document.querySelector('#playerManaBar').style.width=`${playerState.mana/playerState.maxMana*100}%`;
  document.querySelector('#playerHpText').textContent=`${Math.ceil(playerState.hp)} / ${playerState.maxHp}`;
  document.querySelector('#playerManaText').textContent=`${Math.floor(playerState.mana)} / ${playerState.maxMana}`;
  const target=selectedTarget?.alive?selectedTarget:(selectedEnemy?.alive?selectedEnemy:null);
  document.querySelector('#targetName').textContent=target?(target.name+' · '+Math.ceil(target.hp)+'/'+target.maxHp).toUpperCase():'SIN OBJETIVO';
  document.querySelector('#targetHpBar').style.width=target?`${target.hp/target.maxHp*100}%`:'0%';
  document.querySelector('#playerStats').textContent=`${Math.ceil(playerState.hp)} HP · ${Math.floor(playerState.mana)} MANÁ · ${playerState.gold} ORO`;
  document.querySelector('#matchStatus').textContent=`Oleada ${waveNumber-1} · ${minions.filter(m=>m.alive).length} unidades activas · Bases ${structures.filter(s=>s.kind==='base').map(s=>s.alive?'OK':'CAÍDA').join(' / ')}`;
  document.querySelector('#matchObjective').textContent=matchObjective;
  const status=document.querySelector('#combatStatus');status.classList.toggle('has-target',!!target);
}

function bindControls() {
  const canvas=renderer.domElement;
  let down=null;
  canvas.addEventListener('pointerdown',e=>{ if(e.button!==0)return; down={x:e.clientX,y:e.clientY,time:performance.now()}; });
  canvas.addEventListener('pointerup',e=>{
    if(!down)return;
    const start=down; down=null;
    if(Math.hypot(e.clientX-start.x,e.clientY-start.y)>12 || performance.now()-start.time>650)return;
    pointer.x=(e.clientX/innerWidth)*2-1; pointer.y=-(e.clientY/innerHeight)*2+1;
    raycaster.setFromCamera(pointer,camera);
    const hitEnemies=raycaster.intersectObjects(enemies.filter(enemy=>enemy.alive).map(enemy=>enemy.mesh),true);
    if(hitEnemies.length){selectedEnemy=hitEnemies[0].object.userData.enemy||hitEnemies[0].object.parent?.userData.enemy;selectedTarget=selectedEnemy;showToast(selectedEnemy?.name||'OBJETIVO SELECCIONADO');return;}
    const hitMinions=raycaster.intersectObjects(minions.filter(unit=>unit.alive).map(unit=>unit.mesh),true);
    if(hitMinions.length){const unit=hitMinions[0].object.userData.unit||hitMinions[0].object.parent?.userData.unit;if(unit){selectedTarget=unit.team?null:unit;selectedEnemy=null;showToast(unit.team?'MINIÓN ALIADO':'MINIÓN ENEMIGO');return;}}
    const hitStructures=raycaster.intersectObjects(structures.filter(s=>s.alive&&s.mesh).map(s=>s.mesh),true);
    if(hitStructures.length){const found=hitStructures[0].object.userData.structure||hitStructures[0].object.parent?.userData.structure;if(found){selectedTarget=found.team?null:found;selectedEnemy=null;showToast(found.name);return;}}
    const point=new THREE.Vector3();
    if(raycaster.ray.intersectPlane(groundPlane,point)) setDestination(point.x,point.z);
  });
  window.addEventListener('keydown',e=>{
    if(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowLeft','ArrowDown','ArrowRight'].includes(e.code)){keys.add(e.code);moveTarget=null;e.preventDefault();}
  });
  window.addEventListener('keyup',e=>keys.delete(e.code));
  window.addEventListener('blur',()=>keys.clear());
  document.querySelector('#recenter').addEventListener('click',()=>{isFollowing=true;showToast('CÁMARA CENTRADA');});
  document.querySelector('#brandButton').addEventListener('click',()=>{isFollowing=true;showToast('ASTRAL ARENA · CAMPO DE ENTRENAMIENTO');});
  const qualityBtn=document.querySelector('#qualityBtn');
  qualityBtn.addEventListener('click',()=>setQuality(quality==='medium'?'high':quality==='high'?'low':'medium'));
  const attackButton=document.querySelector('#attackBtn');
  attackButton.addEventListener('pointerdown',e=>{attackHeld=true;attackTimer=0;attackButton.setPointerCapture(e.pointerId);e.preventDefault();});
  const stopAttack=()=>{attackHeld=false;};
  attackButton.addEventListener('pointerup',stopAttack);attackButton.addEventListener('pointercancel',stopAttack);attackButton.addEventListener('pointerleave',e=>{if(e.buttons===0)stopAttack();});
  attackButton.addEventListener('click',()=>{if(!attackHeld)attack();});
  document.querySelector('#skillQ').addEventListener('click',()=>castSkill('q'));
  document.querySelector('#skillE').addEventListener('click',()=>castSkill('e'));
  document.querySelector('#skillR').addEventListener('click',()=>castSkill('r'));
  window.addEventListener('keydown',e=>{if(e.repeat)return;if(e.code==='KeyQ')castSkill('q');if(e.code==='KeyE')castSkill('e');if(e.code==='KeyR')castSkill('r');if(e.code==='Space'){e.preventDefault();attack();}});
  bindJoystick();
}

const joystickVector = new THREE.Vector2();
function bindJoystick() {
  const joystick=document.querySelector('#joystick'), knob=joystick.querySelector('.joy-knob');
  let activeId=null, rect;
  const update=e=>{
    if(activeId!==e.pointerId)return;
    const dx=e.clientX-(rect.left+rect.width/2),dy=e.clientY-(rect.top+rect.height/2),max=rect.width*.31;
    const distance=Math.hypot(dx,dy),scale=distance>max?max/distance:1;
    const x=dx*scale,y=dy*scale;
    knob.style.transform=`translate(calc(-50% + ${x}px),calc(-50% + ${y}px))`;
    joystickVector.set(x/max,-y/max); if(joystickVector.length()>1)joystickVector.normalize();
  };
  joystick.addEventListener('pointerdown',e=>{activeId=e.pointerId;rect=joystick.getBoundingClientRect();joystick.classList.add('active');joystick.setPointerCapture(e.pointerId);moveTarget=null;update(e);e.preventDefault();});
  joystick.addEventListener('pointermove',update);
  const end=e=>{if(activeId!==e.pointerId)return;activeId=null;joystickVector.set(0,0);joystick.classList.remove('active');knob.style.transform='translate(-50%,-50%)';};
  joystick.addEventListener('pointerup',end);joystick.addEventListener('pointercancel',end);
}

function setDestination(x,z) {
  x=THREE.MathUtils.clamp(x,mapBounds.minX,mapBounds.maxX);z=THREE.MathUtils.clamp(z,mapBounds.minZ,mapBounds.maxZ);
  moveTarget=new THREE.Vector3(x,0,z); destinationMarker.position.set(x,0,z);destinationMarker.visible=true;
  isFollowing=true;document.querySelector('#centerHint').classList.add('hide');
}

function movePlayer(dt,time) {
  const input=new THREE.Vector3();
  const cameraForward=new THREE.Vector3(-cameraOffset.x,0,-cameraOffset.z).normalize();
  const cameraRight=new THREE.Vector3(cameraForward.z,0,-cameraForward.x);
  let ix=0,iy=0;
  if(keys.has('KeyA')||keys.has('ArrowLeft'))ix-=1;
  if(keys.has('KeyD')||keys.has('ArrowRight'))ix+=1;
  if(keys.has('KeyW')||keys.has('ArrowUp'))iy+=1;
  if(keys.has('KeyS')||keys.has('ArrowDown'))iy-=1;
  if(joystickVector.lengthSq()>.01){ix=joystickVector.x;iy=joystickVector.y;}
  if(ix||iy){input.addScaledVector(cameraRight,ix).addScaledVector(cameraForward,iy).normalize();moveTarget=null;}
  else if(moveTarget){
    const dx=moveTarget.x-player.position.x,dz=moveTarget.z-player.position.z,distance=Math.hypot(dx,dz);
    if(distance<.45){moveTarget=null;destinationMarker.visible=false;}else input.set(dx/distance,0,dz/distance);
  }
  let moving=input.lengthSq()>.001;
  if(moving){
    const speed=9.1*dt;
    const nx=THREE.MathUtils.clamp(player.position.x+input.x*speed,mapBounds.minX,mapBounds.maxX);
    const nz=THREE.MathUtils.clamp(player.position.z+input.z*speed,mapBounds.minZ,mapBounds.maxZ);
    const nextX=canStand(nx,player.position.z)?nx:player.position.x;
    const nextZ=canStand(nextX,nz)?nz:player.position.z;
    player.position.x=nextX;player.position.z=nextZ;
    player.rotation.y=Math.atan2(input.x,input.z);
  }
  const body=player.userData.body;
  body.position.y=moving?Math.abs(Math.sin(time*.012))*.075:Math.sin(time*.0018)*.025;
  player.userData.legs.forEach((leg,i)=>{leg.rotation.x=moving?Math.sin(time*.012+i*Math.PI)*.34:0;});
  player.userData.bow.rotation.z=Math.sin(time*.003)*.025;
  playerRing.material.opacity=.67+Math.sin(time*.003)*.12;
  if(destinationMarker.visible){destinationMarker.userData.ring.rotation.z=time*.0015;destinationMarker.userData.crystal.rotation.y=time*.0018;}
  if(moving)document.querySelector('#centerHint').classList.add('hide');
}

function canStand(x,z) {
  if(x<mapBounds.minX||x>mapBounds.maxX||z<mapBounds.minZ||z>mapBounds.maxZ)return false;
  for(const tree of world.trees){if(Math.hypot(x-tree.x,z-tree.z)<tree.r)return false;}
  return true;
}

function animate(now) {
  requestAnimationFrame(animate);
  const dt=Math.min((now-lastFrame)/1000,.04);lastFrame=now;
  movePlayer(dt,now);
  updateCombat(dt);
  const desired=new THREE.Vector3(player.position.x+cameraOffset.x,player.position.y+cameraOffset.y,player.position.z+cameraOffset.z);
  camera.position.lerp(desired,1-Math.exp(-dt*4.4));
  camera.lookAt(player.position.x,player.position.y+.4,player.position.z);
  renderer.render(scene,camera);
  fpsFrames++;fpsTime+=dt;
  if(fpsTime>=.5){currentFps=Math.round(fpsFrames/fpsTime);document.querySelector('#fps').textContent=currentFps;fpsFrames=0;fpsTime=0;}
  if(now-lastMapDraw>120){drawMinimap();lastMapDraw=now;}
}

function drawMinimap() {
  if(!mapCtx)return;
  const w=minimap.width,h=minimap.height;
  mapCtx.clearRect(0,0,w,h);mapCtx.fillStyle='#49644b';mapCtx.fillRect(0,0,w,h);
  // Soft forest patches.
  for(let i=0;i<35;i++){const x=(i*73+19)%w,y=(i*47+11)%h;mapCtx.fillStyle=i%2?'#5b7551':'#425f49';mapCtx.beginPath();mapCtx.arc(x,y,3+(i%5),0,Math.PI*2);mapCtx.fill();}
  const px=x=>(x+60)/120*w,py=z=>(z+48)/96*h;
  mapCtx.lineCap='round';mapCtx.lineJoin='round';
  mapCtx.strokeStyle='#347e83';mapCtx.lineWidth=7;mapCtx.beginPath();mapCtx.moveTo(px(-58),py(5));mapCtx.bezierCurveTo(px(-22),py(-2),px(22),py(4),px(58),py(-5));mapCtx.stroke();
  const paths=[[[-48,34],[-17,15],[0,5],[18,-8],[48,-34]],[[-49,8],[-15,6],[18,-4],[49,-15]],[[-49,40],[-17,34],[0,24],[19,11],[48,-29]]];
  paths.forEach(path=>{mapCtx.beginPath();path.forEach(([x,z],i)=>i?mapCtx.lineTo(px(x),py(z)):mapCtx.moveTo(px(x),py(z)));mapCtx.strokeStyle='#d0c4a0';mapCtx.lineWidth=3;mapCtx.stroke();mapCtx.strokeStyle='#827e6c';mapCtx.lineWidth=1;mapCtx.stroke();});
  structures.filter(s=>s.alive).forEach(s=>{const pos=s.position||s.mesh?.position;if(pos){mapCtx.fillStyle=s.team?'#67c2cf':'#df745f';mapCtx.beginPath();mapCtx.arc(px(pos.x),py(pos.z),s.kind==='base'?6:4,0,Math.PI*2);mapCtx.fill();}});
  minions.filter(m=>m.alive).forEach(m=>{mapCtx.fillStyle=m.team?'#86d0d7':'#d87567';mapCtx.beginPath();mapCtx.arc(px(m.mesh.position.x),py(m.mesh.position.z),2,0,Math.PI*2);mapCtx.fill();});
  [[-37,29,'#8bd0dd'],[37,-29,'#df8a77']].forEach(([x,z,c])=>{mapCtx.fillStyle=c;mapCtx.beginPath();mapCtx.arc(px(x),py(z),5,0,Math.PI*2);mapCtx.fill();});
  if(player){mapCtx.fillStyle='#fff0ac';mapCtx.strokeStyle='#fff';mapCtx.lineWidth=1;mapCtx.beginPath();mapCtx.arc(px(player.position.x),py(player.position.z),4,0,Math.PI*2);mapCtx.fill();mapCtx.stroke();}
}

function showToast(text) {
  const toast=document.querySelector('#toast');toast.textContent=text;toast.classList.add('show');
  clearTimeout(showToast.timer);showToast.timer=setTimeout(()=>toast.classList.remove('show'),1500);
}

function rand(min,max){return min+Math.random()*(max-min)}
