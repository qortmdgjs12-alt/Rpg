/* HD-2D v4.4.4 navigation and collision helpers.
   findRoute / segmentFree / travelAllowed / RouteController: v444 navigation kit (implementation/navigation.mjs, route-controller.mjs).
   safePoint / sweptMove / trackStuck / canAttack: v444 world kit (implementation/collision-recovery.mjs).
   Coordinates are logical map pixels. Nothing here writes game state. */
class Heap {
  a=[];
  push(v){let i=this.a.push(v)-1;while(i){const p=(i-1)>>1;if(this.a[p].f<=v.f)break;this.a[i]=this.a[p];i=p;}this.a[i]=v;}
  pop(){const root=this.a[0],v=this.a.pop();if(this.a.length){let i=0;while(i*2+1<this.a.length){let c=i*2+1;if(c+1<this.a.length&&this.a[c+1].f<this.a[c].f)c++;if(this.a[c].f>=v.f)break;this.a[i]=this.a[c];i=c;}this.a[i]=v;}return root;}
  get length(){return this.a.length;}
}
const distance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
export function segmentFree(a,b,isFree,stride=3){if(!Number.isFinite(stride)||stride<=0||!a||!b||![a.x,a.y,b.x,b.y].every(Number.isFinite)||typeof isFree!=='function')return false;const n=Math.max(1,Math.ceil(distance(a,b)/stride));for(let i=0;i<=n;i++){const t=i/n;if(!isFree(a.x+(b.x-a.x)*t,a.y+(b.y-a.y)*t))return false;}return true;}
export function findRoute({bounds,isFree,start,goal,step=10,goalRadius=0,maxNodes=20000,maxGrid=50000,acceptGoal=()=>true}){
  const fail=(reason,visited=0)=>({ok:false,reason,points:[],visited});
  if(!Array.isArray(bounds)||bounds.length!==4||!bounds.every(Number.isFinite)||!start||!goal||![start.x,start.y,goal.x,goal.y,step,goalRadius,maxNodes,maxGrid].every(Number.isFinite)||step<4||goalRadius<0||maxNodes<1||maxGrid<1||typeof isFree!=='function')return fail('invalid');
  const [x0,y0,x1,y1]=bounds;if(x1<x0||y1<y0)return fail('invalid');
  const inside=(x,y)=>x>=x0&&x<=x1&&y>=y0&&y<=y1;
  const free=(x,y)=>inside(x,y)&&isFree(x,y);
  if(!free(start.x,start.y))return fail('start-blocked');
  if(!goalRadius&&!free(goal.x,goal.y))return fail('goal-blocked');
  const canLine=(a,b)=>segmentFree(a,b,free,Math.min(3,step/3));
  if(distance(start,goal)<=goalRadius&&acceptGoal(start))return {ok:true,points:[start],visited:0};
  if(free(goal.x,goal.y)&&canLine(start,goal)&&acceptGoal(goal))return {ok:true,points:[start,goal],visited:0};
  const nx=Math.floor((x1-x0)/step)+1,ny=Math.floor((y1-y0)/step)+1,N=nx*ny;
  if(N>maxGrid)return fail('grid-budget');
  const point=i=>({x:x0+(i%nx)*step,y:y0+Math.floor(i/nx)*step});
  const g=new Float64Array(N).fill(Infinity),prev=new Int32Array(N).fill(-1),seen=new Uint8Array(N),valid=new Int8Array(N);const heap=new Heap();
  const walk=i=>{if(!valid[i]){const p=point(i);valid[i]=free(p.x,p.y)?1:-1;}return valid[i]===1;};
  const h=p=>Math.max(0,distance(p,goal)-goalRadius);
  const sx=Math.round((start.x-x0)/step),sy=Math.round((start.y-y0)/step);
  for(let y=Math.max(0,sy-2);y<=Math.min(ny-1,sy+2);y++)for(let x=Math.max(0,sx-2);x<=Math.min(nx-1,sx+2);x++){const i=y*nx+x,p=point(i);if(walk(i)&&canLine(start,p)){g[i]=distance(start,p);heap.push({i,f:g[i]+h(p)});}}
  let visited=0,found=-1,exact=false;
  while(heap.length&&visited<maxNodes){const {i}=heap.pop();if(seen[i])continue;seen[i]=1;visited++;const p=point(i),d=distance(p,goal);
    if(goalRadius>0&&d<=goalRadius&&acceptGoal(p)){found=i;break;}
    if(d<=step*1.5&&free(goal.x,goal.y)&&canLine(p,goal)&&acceptGoal(goal)){found=i;exact=true;break;}
    const ix=i%nx,iy=Math.floor(i/nx);
    for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){const x=ix+dx,y=iy+dy;if(x<0||y<0||x>=nx||y>=ny)continue;const j=y*nx+x;if(seen[j]||!walk(j))continue;if(dx&&dy&&(!walk(iy*nx+x)||!walk(y*nx+ix)))continue;const q=point(j);if(!canLine(p,q))continue;const cost=g[i]+distance(p,q);if(cost<g[j]){g[j]=cost;prev[j]=i;heap.push({i:j,f:cost+h(q)});}}
  }
  if(found<0)return fail(visited>=maxNodes?'search-budget':'unreachable',visited);
  const raw=[];for(let i=found;i>=0;i=prev[i])raw.push(point(i));raw.reverse();raw.unshift(start);if(exact)raw.push(goal);
  const points=[raw[0]];let i=0;while(i<raw.length-1){let j=raw.length-1;while(j>i+1&&!canLine(raw[i],raw[j]))j--;points.push(raw[j]);i=j;}
  return {ok:true,points,visited};
}
/* Advisory travel gate: caller must also use authoritative live game state,
 * recheck at completion, and call existing App.go, never modify hero position. */
export function travelAllowed(state){
  if(!state||state.busy||state.dead||state.overlay||state.action||state.gateClosed||state.bossAlive||state.hostileNearby||state.inCombat||state.damagedRecently||state.attackedRecently)return false;
  return state.safe===true||state.discovered===true;
}
export class RouteController {
  constructor({arrival=4,stuckSeconds=1.1}={}){this.arrival=arrival;this.stuckSeconds=stuckSeconds;this.cancel('idle');}
  set(points,mapId){if(!Array.isArray(points)||!points.length||!points.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.y)))throw Error('Invalid route');this.points=points.map(p=>({...p}));this.mapId=mapId;this.index=0;this.last=null;this.still=0;this.reason='walking';this.active=true;}
  cancel(reason='cancelled'){this.active=false;this.points=[];this.index=0;this.last=null;this.still=0;this.reason=reason;return {jx:0,jy:0,active:false,reason};}
  tick({x,y,mapId,dt=0,manual=false,blocked=false,dead=false,paused=false,action=false,hidden=false,combat=false}={}){
    if(!this.active)return {jx:0,jy:0,active:false,reason:this.reason};
    if(mapId!==this.mapId||manual||blocked||dead||paused||action||hidden||combat||!Number.isFinite(x)||!Number.isFinite(y))return this.cancel('interrupted');
    if(this.last){this.still=Math.hypot(x-this.last.x,y-this.last.y)<.25?this.still+Math.max(0,Math.min(.1,dt)):0;if(this.still>=this.stuckSeconds)return this.cancel('stuck');}
    this.last={x,y};
    while(this.index<this.points.length&&Math.hypot(x-this.points[this.index].x,y-this.points[this.index].y)<=this.arrival)this.index++;
    if(this.index>=this.points.length)return this.cancel('arrived');
    const p=this.points[this.index],dx=p.x-x,dy=p.y-y,d=Math.hypot(dx,dy);const speed=Math.min(1,d/12);return {jx:dx/d*speed,jy:dy/d*speed,active:true,reason:'walking'};
  }
}
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
export function safePoint({point,isFree,bounds,step=4,maxRadius=80,accept=()=>true}) {
  if(!point||![point.x,point.y,step,maxRadius].every(Number.isFinite)||step<=0||maxRadius<0||!Array.isArray(bounds)||bounds.length!==4)return null;
  const good=p=>p.x>=bounds[0]&&p.x<=bounds[2]&&p.y>=bounds[1]&&p.y<=bounds[3]&&isFree(p.x,p.y)&&accept(p);
  if(good(point))return {...point};
  // Bounded search for spawn validation; never use to teleport an active enemy through a wall.
  for(let r=step;r<=maxRadius;r+=step){const n=Math.max(8,Math.ceil(2*Math.PI*r/step));for(let j=0;j<n;j++){const a=j/n*Math.PI*2;const p={x:point.x+r*Math.cos(a),y:point.y+r*Math.sin(a)};if(good(p))return p;}}
  return null;
}
export function sweptMove({start,dx,dy,isFree,stride=2,maxSteps=512}) {
  if(!start||![start.x,start.y,dx,dy,stride,maxSteps].every(Number.isFinite)||stride<=0||maxSteps<1||!isFree(start.x,start.y))return {point:start,blocked:true,invalid:true};
  const n=Math.max(1,Math.ceil(Math.hypot(dx,dy)/stride));if(n>maxSteps)return {point:start,blocked:true,invalid:true};
  let x=start.x,y=start.y,blocked=false,hitX=false,hitY=false;
  for(let i=0;i<n;i++){
    const tx=x+dx/n,ty=y+dy/n;
    if(isFree(tx,y))x=tx;else if(dx){blocked=true;hitX=true;}
    if(isFree(x,ty))y=ty;else if(dy){blocked=true;hitY=true;}
  }
  return {point:{x,y},blocked,hitX,hitY,invalid:false};
}
// Use at bounded intervals, not every frame or during knockback/stun/telegraph.
export function enemyRoute({start,goal,bounds,isFree,attackRadius=16,maxNodes=1200}){
  const r=findRoute({start,goal,bounds,isFree,goalRadius:attackRadius,step:10,maxNodes,maxGrid:50000});
  if(!r.ok)return r;
  // If the endpoint is within range but behind a wall, don't authorize a melee hit.
  return {...r,attackLineRequired:true};
}
export function canAttack({from,to,isLineFree,reach}){return dist(from,to)<=reach&&segmentFree(from,to,isLineFree,2);}
export function trackStuck(previous,{position,dt,intended,disabled=false}){
  if(disabled||!intended||!previous)return {position:{...position},seconds:0,stuck:false};
  const seconds=dist(previous.position,position)<Math.max(.15,dt*2)?previous.seconds+Math.max(0,Math.min(dt,.25)):0;
  return {position:{...position},seconds,stuck:seconds>=.8};
}

/* Shared static walkability cache for one map and footprint. Each cell is tested once with the
   caller's exact static check (map colliders and bounds, no gate, NPCs or monsters). Route search and
   line-of-sight use it; actual movement still goes through sim.moveBody. */
export function walkCache(bounds, test, cell = 4) {
  const [x0, y0, x1, y1] = bounds, nx = Math.ceil((x1 - x0) / cell) + 1, ny = Math.ceil((y1 - y0) / cell) + 1;
  const grid = new Int8Array(nx * ny);
  return (x, y) => {
    const ix = Math.round((x - x0) / cell), iy = Math.round((y - y0) / cell);
    if (ix < 0 || iy < 0 || ix >= nx || iy >= ny) return false;
    const i = iy * nx + ix;
    if (!grid[i]) grid[i] = test(x0 + ix * cell, y0 + iy * cell) ? 1 : -1;
    return grid[i] === 1;
  };
}
