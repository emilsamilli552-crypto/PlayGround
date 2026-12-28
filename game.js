(() => {
'use strict';
const canvas=document.getElementById('game'),ctx=canvas.getContext('2d',{alpha:false}),mini=document.getElementById('minimap'),mctx=mini.getContext('2d');
const $=id=>document.getElementById(id); const TAU=Math.PI*2;
const ui={overlay:$('start-overlay'),pause:$('pause-overlay'),start:$('start-button'),missionButton:$('mission-button'),missionTitle:$('mission-title'),missionCopy:$('mission-copy'),missionProgress:$('mission-progress'),heat:$('heat-stars'),heatLabel:$('heat-label'),cash:$('cash'),health:$('health-fill'),toast:$('toast'),interaction:$('interaction'),driveLabel:$('drive-label'),sound:$('sound-button'),mobile:$('mobile-controls'),hint:$('controls-hint')};
let W=innerWidth,H=innerHeight,DPR=1,now=0,last=0,playing=false,paused=false,soundOn=false,audio=null,toastTimer=0,mission=false,missionDone=false,missionKills=0,cash=250,heat=0;
const world={size:3300,step:550,road:104,buildings:[],trees:[],cars:[],people:[],bullets:[],effects:[],pickups:[]};
const player={x:0,y:0,a:0,vx:0,vy:0,health:100,maxHealth:100,inCar:null,fire:0,invuln:0,stamina:100,crime:0};
const camera={x:0,y:0,zoom:1}; const keys=new Set(); const pointer={x:0,y:0,down:false,seen:false}; const input={x:0,y:0,fire:false,sprint:false};
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),rand=(a,b)=>a+Math.random()*(b-a),dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
function resize(){W=innerWidth;H=innerHeight;DPR=Math.min(devicePixelRatio||1,innerWidth<700?1.2:1.55);canvas.width=Math.round(W*DPR);canvas.height=Math.round(H*DPR);ctx.setTransform(DPR,0,0,DPR,0,0);camera.zoom=innerWidth<700?.78:Math.min(1.05,Math.max(.78,Math.min(W/1000,H/720)));}
addEventListener('resize',resize,{passive:true});resize();
function makeCity(){
 const half=world.size/2,step=world.step,r=world.road;
 // A compact, walkable grid of streets, blocks, pocket parks and rooftop silhouettes.
 for(let gy=-3;gy<3;gy++)for(let gx=-3;gx<3;gx++){
  const left=gx*step+r/2+17,top=gy*step+r/2+17,span=step-r-34;
  if(Math.random()<.19){
   world.trees.push({x:left+span*.52,y:top+span*.49,park:{x:left,y:top,w:span,h:span}});
   for(let i=0;i<11;i++)world.trees.push({x:rand(left+24,left+span-24),y:rand(top+24,top+span-24),scale:rand(.8,1.15),park:1});
   continue;
  }
  const cols=Math.random()<.5?2:3,rows=Math.random()<.62?2:3,gap=20,bw=(span-gap*(cols+1))/cols,bh=(span-gap*(rows+1))/rows;
  for(let cy=0;cy<rows;cy++)for(let cx=0;cx<cols;cx++){
   const w=bw*rand(.75,1),h=bh*rand(.74,1),x=left+gap+cx*(bw+gap)+(bw-w)*.5,y=top+gap+cy*(bh+gap)+(bh-h)*.5;
   const pal=[['#c98e68','#e2b38a'],['#9b9d76','#c8c69a'],['#b5745f','#dba282'],['#797f71','#aab09a'],['#c1aa7a','#e5d09c'],['#8f7972','#baa39a']][Math.floor(rand(0,6))];
   world.buildings.push({x,y,w,h,depth:rand(8,15),base:pal[0],roof:pal[1],accent:['#71847c','#8d665a','#d7c27f','#668080'][Math.floor(rand(0,4))],seed:rand(0,100),kind:Math.random()<.3?'shop':'block'});
  }
 }
 // Cars share streets with the player and give the world a little motion.
 const colors=['#d7aa69','#8ba69a','#bd6e5d','#d5d3c4','#798ca0','#e0ce92','#515d5b'];
 for(let i=0;i<29;i++){
  const horizontal=Math.random()<.5,roadIndex=Math.floor(rand(-3,4)),lane=rand(-23,23),along=rand(-1600,1600);
  const car={x:horizontal?along:roadIndex*world.step+lane,y:horizontal?roadIndex*world.step+lane:along,a:horizontal?(Math.random()<.5?0:Math.PI):(Math.random()<.5?Math.PI/2:-Math.PI/2),color:colors[i%colors.length],speed:rand(0,32),parked:Math.random()<.7,player:false,hp:100};
  world.cars.push(car);
 }
 for(let i=0;i<37;i++)spawnPerson(i<12?'rival':'ped');
 for(let i=0;i<22;i++)world.pickups.push({x:rand(-1450,1450),y:rand(-1450,1450),r:8,spin:rand(0,TAU),alive:true});
}
function onRoad(x,y){const s=world.step,r=world.road;return Math.abs(x-Math.round(x/s)*s)<r/2||Math.abs(y-Math.round(y/s)*s)<r/2;}
function spawnPerson(type){
 let x,y,tries=0;do{x=rand(-1520,1520);y=rand(-1520,1520);tries++;}while(!onRoad(x,y)&&tries<40);
 const hues=type==='rival'?['#ff866e','#cb7183','#e3c36f']:['#81b5a2','#dfa970','#9b9ed0','#d3c1a8','#a2bd72'];
 world.people.push({x,y,a:rand(0,TAU),speed:rand(16,35),type,color:hues[Math.floor(Math.random()*hues.length)],hp:type==='rival'?2:1,stun:0,think:rand(0,3),alive:true,walk:rand(0,TAU),respawn:0});
}
function collides(x,y,rad){for(const b of world.buildings){if(x>b.x-rad&&x<b.x+b.w+rad&&y>b.y-rad&&y<b.y+b.h+rad)return b;}return null;}
function toast(msg){ui.toast.textContent=msg;ui.toast.classList.add('visible');toastTimer=2.2;}
function beep(freq=450,duration=.06,type='sine',volume=.03){if(!soundOn)return;try{audio=audio||new(window.AudioContext||window.webkitAudioContext)();if(audio.state==='suspended')audio.resume();const o=audio.createOscillator(),g=audio.createGain();o.type=type;o.frequency.value=freq;g.gain.setValueAtTime(volume,audio.currentTime);g.gain.exponentialRampToValueAtTime(.001,audio.currentTime+duration);o.connect(g);g.connect(audio.destination);o.start();o.stop(audio.currentTime+duration);}catch(_){}}
makeCity();
function startGame(){playing=true;paused=false;ui.overlay.classList.add('hidden');ui.pause.classList.add('hidden');toast('WELCOME TO THE BOROUGH — TAKE THE LONG WAY');beep(540,.11,'triangle');last=performance.now();}
ui.start.addEventListener('click',startGame);
function togglePause(){if(!playing)return;paused=!paused;ui.pause.classList.toggle('hidden',!paused);if(!paused)last=performance.now();}
addEventListener('keydown',e=>{const k=e.key.toLowerCase();keys.add(k);if([' ','arrowup','arrowdown','arrowleft','arrowright'].includes(k))e.preventDefault();if(k==='escape')togglePause();if(k==='e'&&!e.repeat)interact();if(k===' '&&!e.repeat)shoot();if(k==='m'&&!e.repeat)ui.sound.click();});
addEventListener('keyup',e=>keys.delete(e.key.toLowerCase()));
canvas.addEventListener('pointermove',e=>{pointer.x=e.clientX;pointer.y=e.clientY;pointer.seen=true;});
canvas.addEventListener('pointerdown',e=>{if(e.button!==0)return;pointer.down=true;pointer.x=e.clientX;pointer.y=e.clientY;pointer.seen=true;shoot();});
addEventListener('pointerup',()=>pointer.down=false);canvas.addEventListener('contextmenu',e=>e.preventDefault());
ui.missionButton.addEventListener('click',()=>{
 if(missionDone){toast('CONTRACT COMPLETE — MORE WORK WILL COME');return;}
 if(mission){toast('TAG THE RIVAL CREW: '+missionKills+' / 3');return;}
 mission=true;ui.missionTitle.textContent='Thin the rival crew.';ui.missionCopy.textContent='Find the red-bandana crew around the district. Tag three to collect your bonus.';ui.missionProgress.textContent='0 / 3 RIVALS TAGGED';ui.missionButton.innerHTML='TRACKING <span>↗</span>';toast('CONTRACT ACCEPTED — THREE RIVALS, ONE NEIGHBORHOOD');beep(760,.1,'triangle');
});
ui.sound.addEventListener('click',()=>{soundOn=!soundOn;ui.sound.textContent=soundOn?'♫':'♪';ui.sound.style.color=soundOn?'#d7ff70':'';if(soundOn)beep(620,.08,'sine');});
// Mobile joystick: normalized input follows the thumb, not the device orientation.
const pad=$('move-pad'),stick=$('stick');let stickPointer=null;
function moveStick(e){const r=pad.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2,lim=r.width*.34,dx=e.clientX-cx,dy=e.clientY-cy,len=Math.hypot(dx,dy),scale=len>lim?lim/len:1;input.x=dx*scale/lim;input.y=dy*scale/lim;stick.style.transform=`translate(${dx*scale}px,${dy*scale}px)`;}
pad.addEventListener('pointerdown',e=>{stickPointer=e.pointerId;pad.setPointerCapture(e.pointerId);moveStick(e);});pad.addEventListener('pointermove',e=>{if(e.pointerId===stickPointer)moveStick(e);});function releaseStick(e){if(e.pointerId!==stickPointer)return;stickPointer=null;input.x=input.y=0;stick.style.transform='';}pad.addEventListener('pointerup',releaseStick);pad.addEventListener('pointercancel',releaseStick);
const hold=(el,key)=>{el.addEventListener('pointerdown',e=>{e.preventDefault();input[key]=true;el.setPointerCapture(e.pointerId);});const up=()=>{input[key]=false;};el.addEventListener('pointerup',up);el.addEventListener('pointercancel',up);el.addEventListener('lostpointercapture',up);};hold($('fire-button'),'fire');hold($('sprint-button'),'sprint');$('drive-button').addEventListener('pointerdown',e=>{e.preventDefault();interact();});
function moveAxes(){let x=(keys.has('d')||keys.has('arrowright')?1:0)-(keys.has('a')||keys.has('arrowleft')?1:0),y=(keys.has('s')||keys.has('arrowdown')?1:0)-(keys.has('w')||keys.has('arrowup')?1:0);if(input.x||input.y){x=input.x;y=input.y;}const l=Math.hypot(x,y);if(l>1){x/=l;y/=l;}return{x,y};}
function nearestCar(max=75){let best=null,bd=max;for(const c of world.cars){if(c.player)continue;const d=dist(player,c);if(d<bd){bd=d;best=c;}}return best;}
function interact(){if(player.inCar){const c=player.inCar;c.player=false;c.speed=0;c.x=player.x+Math.cos(player.a+Math.PI/2)*35;c.y=player.y+Math.sin(player.a+Math.PI/2)*35;player.inCar=null;player.vx=player.vy=0;ui.driveLabel.textContent='DRIVE';toast('BACK ON FOOT');beep(360,.07);return;}
 const car=nearestCar(80);if(car){player.inCar=car;car.player=true;car.speed=0;player.x=car.x;player.y=car.y;player.a=car.a;ui.driveLabel.textContent='EXIT';toast('RIDE ACQUIRED — E TO STEP OUT');beep(500,.08,'triangle');return;}
 const pickup=world.pickups.find(p=>p.alive&&dist(player,p)<40);if(pickup){pickup.alive=false;cash+=25;toast('POCKET CHANGE +$25');beep(820,.08,'sine');}
}
function aimAngle(){if(pointer.seen&&innerWidth>700){const wx=(pointer.x-W/2)/camera.zoom+camera.x,wy=(pointer.y-H/2)/camera.zoom+camera.y;return Math.atan2(wy-player.y,wx-player.x);}let target=null,bd=430;for(const n of world.people){if(!n.alive)continue;const d=dist(player,n);if(d<bd&&(n.type==='rival'||!pointer.seen)){target=n;bd=d;}}return target?Math.atan2(target.y-player.y,target.x-player.x):player.a;}
function shoot(){if(!playing||paused||player.fire>0)return;if(player.inCar){toast('STEP OUT TO USE STREET PULSE');return;}const a=aimAngle();player.a=a;player.fire=.22;const sx=player.x+Math.cos(a)*20,sy=player.y+Math.sin(a)*20;world.bullets.push({x:sx,y:sy,vx:Math.cos(a)*570,vy:Math.sin(a)*570,life:.62,owner:'player'});world.effects.push({x:sx,y:sy,t:.1,kind:'muzzle',a});beep(140,.055,'sawtooth',.018);}
function damagePlayer(amount){if(player.invuln>0)return;player.health=Math.max(0,player.health-amount);player.invuln=.45;if(player.health<=0){player.health=100;player.x=rand(-140,140);player.y=rand(-140,140);player.vx=player.vy=0;player.inCar=null;heat=Math.max(0,heat-1);toast('YOU CAUGHT YOUR BREATH — BACK IN THE BOROUGH');}else toast('WATCH YOUR STEP');}
function update(dt){now+=dt;player.fire=Math.max(0,player.fire-dt);player.invuln=Math.max(0,player.invuln-dt);if(toastTimer>0&&(toastTimer-=dt)<=0)ui.toast.classList.remove('visible');
 const ax=moveAxes(),sprint=(keys.has('shift')||input.sprint)&&player.stamina>0&&!player.inCar;player.stamina=clamp(player.stamina+(sprint?-28:18)*dt,0,100);
 if(player.inCar){const c=player.inCar;const steer=ax.x,throttle=-ax.y;const max=sprint?320:244;c.speed+=throttle*310*dt;c.speed*=Math.pow(.972,dt*60);c.speed=clamp(c.speed,-max*.48,max);if(Math.abs(c.speed)>3)c.a+=steer*2.15*dt*Math.sign(c.speed);const nx=c.x+Math.cos(c.a)*c.speed*dt,ny=c.y+Math.sin(c.a)*c.speed*dt;
  if(collides(nx,ny,20)){c.speed*=-.22;damagePlayer(Math.abs(c.speed)*.015);}else{c.x=nx;c.y=ny;}player.x=c.x;player.y=c.y;player.a=c.a;
  for(const p of world.people){if(!p.alive||p.stun>0)continue;if(Math.hypot(p.x-c.x,p.y-c.y)<25&&Math.abs(c.speed)>35){p.stun=5;p.alive=false;world.effects.push({x:p.x,y:p.y,t:.48,kind:'bonk'});heat=Math.min(5,heat+.15);}}
 }else{
  const speed=sprint?205:140,tx=ax.x*speed,ty=ax.y*speed,blend=1-Math.exp(-11*dt);player.vx+=(tx-player.vx)*blend;player.vy+=(ty-player.vy)*blend;
  if(ax.x||ax.y){if(!pointer.down&&!input.fire)player.a=Math.atan2(ty,tx);else if(!pointer.seen)player.a=aimAngle();}
  const nx=player.x+player.vx*dt,ny=player.y+player.vy*dt;if(!collides(nx,player.y,11))player.x=nx;else player.vx=0;if(!collides(player.x,ny,11))player.y=ny;else player.vy=0;
  if(pointer.down||input.fire||keys.has(' ')){if(player.fire<=0)shoot();}
 }
 for(const n of world.people){if(!n.alive){n.respawn-=dt;if(n.respawn<=0){n.alive=true;n.respawn=0;n.stun=0;n.hp=n.type==='rival'?2:1;let tries=0;do{n.x=rand(-1500,1500);n.y=rand(-1500,1500);tries++;}while(!onRoad(n.x,n.y)&&tries<40);}continue;}n.walk+=dt*7;n.think-=dt;
  if(n.type==='rival'&&dist(n,player)<430){n.a=Math.atan2(player.y-n.y,player.x-n.x);if(!player.inCar&&dist(n,player)<280&&Math.random()<dt*.8){world.bullets.push({x:n.x,y:n.y,vx:Math.cos(n.a)*260,vy:Math.sin(n.a)*260,life:1,owner:'rival'});}n.x+=Math.cos(n.a)*n.speed*.45*dt;n.y+=Math.sin(n.a)*n.speed*.45*dt;}
  else{if(n.think<=0){n.think=rand(1,4);n.a=rand(0,TAU);}const nx=n.x+Math.cos(n.a)*n.speed*dt,ny=n.y+Math.sin(n.a)*n.speed*dt;if(onRoad(nx,ny)){n.x=nx;n.y=ny;}else n.a+=Math.PI*rand(.55,1.35);}
 }
 for(const c of world.cars){if(c===player.inCar||c.parked)continue;c.x+=Math.cos(c.a)*c.speed*dt;c.y+=Math.sin(c.a)*c.speed*dt;if(Math.abs(c.x)>1580||Math.abs(c.y)>1580){c.x=clamp(c.x,-1580,1580);c.y=clamp(c.y,-1580,1580);c.a+=Math.PI;}}
 for(let i=world.bullets.length-1;i>=0;i--){const b=world.bullets[i];b.x+=b.vx*dt;b.y+=b.vy*dt;b.life-=dt;let remove=b.life<=0||collides(b.x,b.y,2);
  if(!remove&&b.owner==='player'){for(const n of world.people){if(!n.alive||Math.hypot(n.x-b.x,n.y-b.y)>14)continue;n.hp--;n.stun=n.hp<=0?6:0;world.effects.push({x:n.x,y:n.y,t:.38,kind:'hit'});remove=true;if(n.hp<=0){n.alive=false;n.respawn=n.type==='rival'?12:18;n.stun=6;heat=Math.min(5,heat+(n.type==='rival'?.8:1));if(n.type==='rival'){cash+=35;if(mission&&!missionDone){missionKills++;ui.missionProgress.textContent=missionKills+' / 3 RIVALS TAGGED';if(missionKills>=3){missionDone=true;mission=false;cash+=300;ui.missionTitle.textContent='The block is yours.';ui.missionCopy.textContent='Contract cleared. Keep roaming for loose change and the next story.';ui.missionProgress.textContent='COMPLETE · +$300';ui.missionButton.innerHTML='CLEARED <span>✓</span>';toast('CONTRACT COMPLETE — BONUS +$300');beep(920,.18,'triangle',.04);}else toast('RIVAL TAGGED +$35');}else toast('RIVAL TAGGED +$35');}else toast('CIVILIAN DOWN — CITY HEAT UP');}break;}}
  else if(!remove&&b.owner==='rival'&&!player.inCar&&Math.hypot(player.x-b.x,player.y-b.y)<13){damagePlayer(8);remove=true;}
  if(remove)world.bullets.splice(i,1);
 }
 for(let i=world.effects.length-1;i>=0;i--){world.effects[i].t-=dt;if(world.effects[i].t<=0)world.effects.splice(i,1);}
 for(const p of world.pickups){p.spin+=dt*2;if(p.alive&&dist(player,p)<20){p.alive=false;cash+=25;toast('POCKET CHANGE +$25');beep(760,.08);}}
 heat=Math.max(0,heat-dt*.017);camera.x+=(player.x-camera.x)*Math.min(1,dt*5);camera.y+=(player.y-camera.y)*Math.min(1,dt*5);
 if(player.inCar){ui.interaction.innerHTML='<span>E</span> STEP OUT';}else{const car=nearestCar(76),pickup=world.pickups.find(p=>p.alive&&dist(player,p)<38);ui.interaction.innerHTML=car?'<span>E</span> BORROW RIDE':pickup?'<span>E</span> PICK UP $25':'';}
 if(heat>0&&Math.random()<dt*.04&&heat>1.5)damagePlayer(2);
}
function visible(x,y,pad=180){return Math.abs(x-camera.x)<W/(2*camera.zoom)+pad&&Math.abs(y-camera.y)<H/(2*camera.zoom)+pad;}
function rounded(x,y,w,h,r){ctx.beginPath();ctx.roundRect(x,y,w,h,r);}
function renderGround(){
 ctx.fillStyle='#748b6e';ctx.fillRect(-world.size/2,-world.size/2,world.size,world.size);
 // Soft neighborhood texture — deterministic-looking small garden flecks without textures.
 for(let gy=-world.size/2;gy<world.size/2;gy+=45)for(let gx=-world.size/2;gx<world.size/2;gx+=45){const q=Math.sin(gx*12.23+gy*7.19)*43758.5;const t=q-Math.floor(q);ctx.fillStyle=t>.78?'rgba(207,201,146,.10)':t<.12?'rgba(40,81,62,.09)':'rgba(226,219,168,.035)';ctx.fillRect(gx+(t*22),gy+((t*13)%31),2+t*3,2+t*3);}
 const half=world.size/2,step=world.step,r=world.road;
 // Sidewalk bands, asphalt, painted curb stripes and quiet lane dashes.
 for(let p=-half;p<=half;p+=step){ctx.fillStyle='#b8ad8e';ctx.fillRect(p-r/2-9,-half,r+18,world.size);ctx.fillRect(-half,p-r/2-9,world.size,r+18);ctx.fillStyle='#626967';ctx.fillRect(p-r/2,-half,r,world.size);ctx.fillRect(-half,p-r/2,world.size,r);ctx.fillStyle='#d3c599';ctx.fillRect(p-r/2,-half,3,world.size);ctx.fillRect(p+r/2-3,-half,3,world.size);ctx.fillRect(-half,p-r/2,world.size,3);ctx.fillRect(-half,p+r/2-3,world.size,3);ctx.fillStyle='#b9b29a';ctx.fillRect(p-r/2-9,-half,3,world.size);ctx.fillRect(p+r/2+6,-half,3,world.size);ctx.fillRect(-half,p-r/2-9,world.size,3);ctx.fillRect(-half,p+r/2+6,world.size,3);
  ctx.setLineDash([15,17]);ctx.strokeStyle='#c9b77d';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(p,-half);ctx.lineTo(p,half);ctx.moveTo(-half,p);ctx.lineTo(half,p);ctx.stroke();ctx.setLineDash([]);
 }
 for(const t of world.trees){if(t.park){ctx.fillStyle='#628261';ctx.fillRect(t.park.x,t.park.y,t.park.w,t.park.h);ctx.fillStyle='#91a27a';ctx.fillRect(t.park.x+12,t.park.y+12,t.park.w-24,t.park.h-24);ctx.strokeStyle='#d7ca9d';ctx.lineWidth=7;ctx.beginPath();ctx.moveTo(t.park.x+15,t.park.y+t.park.h*.48);ctx.lineTo(t.park.x+t.park.w-15,t.park.y+t.park.h*.48);ctx.stroke();ctx.beginPath();ctx.moveTo(t.park.x+t.park.w*.52,t.park.y+15);ctx.lineTo(t.park.x+t.park.w*.52,t.park.y+t.park.h-15);ctx.stroke();}else if(visible(t.x,t.y,40)){const s=t.scale||1;ctx.fillStyle='#314f3b';ctx.beginPath();ctx.ellipse(t.x+4*s,t.y+6*s,13*s,10*s,0,0,TAU);ctx.fill();ctx.fillStyle='#456b49';ctx.beginPath();ctx.arc(t.x,t.y,11*s,0,TAU);ctx.fill();ctx.fillStyle='#6b8956';ctx.beginPath();ctx.arc(t.x-3*s,t.y-3*s,7*s,0,TAU);ctx.fill();ctx.fillStyle='#bd9a67';ctx.fillRect(t.x-1,t.y+5*s,3,7*s);}}
 for(const b of world.buildings){if(!visible(b.x+b.w/2,b.y+b.h/2,200))continue;
  // Long low-poly shadow and warm walls, then a flat rooftop with edge lines.
  ctx.fillStyle='rgba(37,47,38,.22)';ctx.beginPath();ctx.moveTo(b.x+7,b.y+8);ctx.lineTo(b.x+b.w+13,b.y+9);ctx.lineTo(b.x+b.w+25,b.y+b.h+19);ctx.lineTo(b.x+17,b.y+b.h+17);ctx.closePath();ctx.fill();
  ctx.fillStyle='#8c765f';ctx.beginPath();ctx.moveTo(b.x+b.w,b.y);ctx.lineTo(b.x+b.w+8,b.y+7);ctx.lineTo(b.x+b.w+8,b.y+b.h+8);ctx.lineTo(b.x+b.w,b.y+b.h);ctx.closePath();ctx.fill();ctx.fillStyle='#a9886c';ctx.fillRect(b.x,b.y+b.h-7,b.w,b.h?7:0);
  ctx.fillStyle=b.roof;rounded(b.x,b.y,b.w,b.h,4);ctx.fill();ctx.strokeStyle='rgba(72,73,55,.24)';ctx.lineWidth=2;ctx.stroke();
  ctx.fillStyle=b.base;ctx.globalAlpha=.5;ctx.fillRect(b.x+3,b.y+b.h-10,b.w-6,7);ctx.globalAlpha=1;
  // Small rooftop machinery/accent and sunlit windows.
  ctx.fillStyle=b.accent;rounded(b.x+b.w*.12,b.y+b.h*.12,b.w*.22,7,2);ctx.fill();ctx.fillStyle='rgba(245,231,184,.48)';
  const cols=Math.max(2,Math.floor(b.w/27)),rows=Math.max(2,Math.floor(b.h/27));for(let ix=0;ix<cols;ix++)for(let iy=0;iy<rows;iy++){if((ix+iy)%2===0)ctx.fillRect(b.x+10+ix*(b.w-20)/cols,b.y+12+iy*(b.h-22)/rows,5,4);}
  if(b.kind==='shop'){ctx.fillStyle='#50665b';ctx.fillRect(b.x+b.w*.58,b.y+b.h*.7,b.w*.3,5);}
 }
}
function drawCar(c){ctx.save();ctx.translate(c.x,c.y);ctx.rotate(c.a);const s=c===player.inCar?1.12:1;ctx.scale(s,s);ctx.fillStyle='rgba(30,34,32,.28)';rounded(-16,-9,37,22,6);ctx.fill();ctx.fillStyle=c.color;rounded(-19,-11,38,22,6);ctx.fill();ctx.fillStyle='#34494a';rounded(-9,-8,15,16,4);ctx.fill();ctx.fillStyle='#a8bbb0';ctx.fillRect(-7,-7,11,3);ctx.fillStyle='#e2d4ae';ctx.fillRect(15,-7,3,4);ctx.fillRect(15,4,3,4);ctx.fillStyle='#ff826b';ctx.fillRect(-19,-7,2,4);ctx.fillRect(-19,3,2,4);ctx.fillStyle='#272e2e';ctx.fillRect(-12,-13,8,2);ctx.fillRect(7,-13,8,2);ctx.fillRect(-12,11,8,2);ctx.fillRect(7,11,8,2);ctx.restore();}
function drawPerson(n){if(!n.alive)return;ctx.save();ctx.translate(n.x,n.y);ctx.rotate(n.a);const bob=Math.sin(n.walk)*1.3;ctx.fillStyle='rgba(24,34,30,.28)';ctx.beginPath();ctx.ellipse(1,5,8,5,0,0,TAU);ctx.fill();ctx.fillStyle='#3b3e37';rounded(-5,-1+bob,4,9,2);ctx.fill();rounded(1,-1-bob,4,9,2);ctx.fill();ctx.fillStyle=n.color;rounded(-6,-8,12,10,4);ctx.fill();ctx.fillStyle='#e1b992';ctx.beginPath();ctx.arc(0,-10,4.2,0,TAU);ctx.fill();if(n.type==='rival'){ctx.fillStyle='#e5554c';ctx.fillRect(-4,-14,8,2);}ctx.restore();}
function drawPlayer(){ctx.save();ctx.translate(player.x,player.y);ctx.rotate(player.a);if(player.invuln>0&&Math.floor(now*15)%2)ctx.globalAlpha=.45;ctx.fillStyle='rgba(17,26,25,.35)';ctx.beginPath();ctx.ellipse(1,6,9,6,0,0,TAU);ctx.fill();ctx.fillStyle='#24342f';rounded(-5,-1,4,9,2);ctx.fill();rounded(1,-1,4,9,2);ctx.fill();ctx.fillStyle='#d7ff70';rounded(-7,-9,14,12,5);ctx.fill();ctx.fillStyle='#d6ac88';ctx.beginPath();ctx.arc(0,-11,4.5,0,TAU);ctx.fill();ctx.fillStyle='#1f302b';ctx.fillRect(-4,-14,8,3);ctx.fillStyle='#ddd0ac';ctx.fillRect(5,-7,11,3);ctx.restore();}
function drawBullet(b){ctx.fillStyle=b.owner==='player'?'#f4e3a8':'#ff7168';ctx.shadowColor=ctx.fillStyle;ctx.shadowBlur=6;ctx.beginPath();ctx.arc(b.x,b.y,2.4,0,TAU);ctx.fill();ctx.shadowBlur=0;}
function render(){ctx.setTransform(DPR,0,0,DPR,0,0);ctx.fillStyle='#728b6e';ctx.fillRect(0,0,W,H);ctx.save();ctx.translate(W/2-camera.x*camera.zoom,H/2-camera.y*camera.zoom);ctx.scale(camera.zoom,camera.zoom);renderGround();
 const near=(obj)=>visible(obj.x,obj.y,150);const drawables=[];for(const c of world.cars)if(near(c))drawables.push({y:c.y,fn:()=>drawCar(c)});for(const n of world.people)if(n.alive&&near(n))drawables.push({y:n.y,fn:()=>drawPerson(n)});for(const p of world.pickups)if(p.alive&&near(p)){drawables.push({y:p.y,fn:()=>{ctx.save();ctx.translate(p.x,p.y);ctx.rotate(p.spin);ctx.fillStyle='#d7ff70';ctx.shadowColor='#d7ff70';ctx.shadowBlur=13;ctx.beginPath();ctx.moveTo(0,-8);ctx.lineTo(7,0);ctx.lineTo(0,8);ctx.lineTo(-7,0);ctx.closePath();ctx.fill();ctx.shadowBlur=0;ctx.restore();}});}if(!player.inCar)drawables.push({y:player.y,fn:drawPlayer});drawables.sort((a,b)=>a.y-b.y);for(const d of drawables)d.fn();for(const b of world.bullets)if(near(b))drawBullet(b);
 for(const e of world.effects){if(!near(e))continue;ctx.globalAlpha=clamp(e.t/.4,0,1);ctx.fillStyle=e.kind==='muzzle'?'#ffe4a0':e.kind==='hit'?'#fa8b75':'#e5e0c3';ctx.beginPath();ctx.arc(e.x,e.y,e.kind==='muzzle'?5:e.kind==='hit'?8:10,0,TAU);ctx.fill();ctx.globalAlpha=1;}
 if(heat>.3&&!player.inCar){const ring=20+Math.sin(now*6)*3;ctx.strokeStyle='rgba(255,132,108,.38)';ctx.lineWidth=2;ctx.beginPath();ctx.arc(player.x,player.y,ring,0,TAU);ctx.stroke();}
 ctx.restore();drawMini();
 const stars=Math.ceil(heat);ui.heat.innerHTML=Array.from({length:5},(_,i)=>`<span class="${i<stars?'lit':''}">${i<stars?'★':'☆'}</span>`).join('');ui.heatLabel.textContent=stars===0?'ALL QUIET':stars<3?'NEIGHBORS TALKING':'HOT BLOCK';ui.cash.textContent='$ '+cash.toLocaleString();ui.health.style.width=player.health+'%';
}
function drawMini(){const w=mini.width,h=mini.height,s=world.step,scale=w/720; mctx.fillStyle='#6d8569';mctx.fillRect(0,0,w,h);mctx.save();mctx.translate(w/2-player.x*scale,h/2-player.y*scale);mctx.scale(scale,scale);mctx.fillStyle='#565e59';for(let p=-1800;p<=1800;p+=s){mctx.fillRect(p-52,-1800,104,3600);mctx.fillRect(-1800,p-52,3600,104);}for(const b of world.buildings){mctx.fillStyle=b.roof;mctx.fillRect(b.x,b.y,b.w,b.h);}for(const c of world.cars){mctx.fillStyle=c.color;mctx.fillRect(c.x-10,c.y-5,20,10);}for(const n of world.people){if(n.alive&&n.type==='rival'){mctx.fillStyle='#ff7868';mctx.fillRect(n.x-5,n.y-5,10,10);}}mctx.fillStyle='#e3ff7e';mctx.beginPath();mctx.arc(player.x,player.y,9,0,TAU);mctx.fill();mctx.strokeStyle='#24372e';mctx.lineWidth=4;mctx.beginPath();mctx.moveTo(player.x,player.y);mctx.lineTo(player.x+Math.cos(player.a)*22,player.y+Math.sin(player.a)*22);mctx.stroke();mctx.restore();mctx.strokeStyle='#e8f0d656';mctx.lineWidth=1;mctx.strokeRect(.5,.5,w-1,h-1);}
function frame(t){requestAnimationFrame(frame);const dt=Math.min(.04,(t-last)/1000||0);last=t;if(playing&&!paused)update(dt);render();}
requestAnimationFrame(frame);
})();
