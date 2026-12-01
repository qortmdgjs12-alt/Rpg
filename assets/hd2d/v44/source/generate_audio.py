"""Original procedural score and sound effects. No samples or external music."""
import numpy as np, subprocess, pathlib, wave
from scipy import signal
ROOT=pathlib.Path(__file__).resolve().parent.parent
SR=32000; RNG=np.random.default_rng(4430)
def hz(m):return 440*2**((m-69)/12)
def time(d):return np.arange(round(d*SR))/SR
def env(t,d,a=.02,r=.15):return np.minimum(1,t/max(a,.001))*np.minimum(1,np.maximum(0,(d-t)/max(r,.001)))
def note(m,d,kind):
 t=time(d); f=hz(m); phase=2*np.pi*f*t
 if kind=='piano':
  y=sum(a*np.sin(phase*h+0.07*h)*np.exp(-t*(1.0+.7*h)) for h,a in [(1,1),(2,.31),(3,.15),(4,.07),(5,.035)])*env(t,d,.006,.09)
 elif kind=='harp':
  y=(np.sin(phase)+.25*np.sin(2*phase)+.13*np.sin(3*phase))*np.exp(-t*3.3)*env(t,d,.004,.1)
 elif kind=='bell':
  y=(np.sin(phase)+.31*np.sin(phase*2.01)*np.exp(-t*2)+.16*np.sin(phase*3.74)*np.exp(-t*4))*np.exp(-t*2.4)*env(t,d,.008,.1)
 elif kind=='strings':
  p=phase+.32*np.sin(2*np.pi*5.1*t); y=sum(np.sin(p*h)*(.55**(h-1)) for h in range(1,7))*.65+.28*np.sin(phase*1.003); y*=env(t,d,.23,.36)
 elif kind=='choir':
  y=(np.sin(phase)+.26*np.sin(2*phase)+.18*np.sin(3*phase)+.08*np.sin(5*phase))*env(t,d,.35,.5)*(1+.035*np.sin(2*np.pi*4.7*t))
 elif kind=='horn':
  p=phase+.17*np.sin(2*np.pi*4.4*t);y=(np.sin(p)+.45*np.sin(2*p)+.23*np.sin(3*p)+.12*np.sin(4*p))*env(t,d,.075,.2)
 elif kind=='flute':
  y=(np.sin(phase+.4*np.sin(2*np.pi*4.3*t))+.14*np.sin(2*phase))*env(t,d,.075,.18)
 elif kind=='bass':y=(np.sin(phase)+.25*np.sin(2*phase))*env(t,d,.025,.15)
 return y.astype(np.float32)
def noise(t,lo,hi):
 return signal.sosfilt(signal.butter(2,[lo,hi],btype='bandpass',fs=SR,output='sos'),RNG.standard_normal(len(t)))
def drum(d=.65,metal=False):
 t=time(d)
 if metal:return noise(t,2500,11000)*np.exp(-t*8)*env(t,d,.003,.07)*.6
 return (np.sin(2*np.pi*(48*t+28*(1-np.exp(-t*16))/16))*np.exp(-t*8)+noise(t,90,2100)*np.exp(-t*19)*.65)*env(t,d,.004,.1)
def add(b,y,sec,vol,pan=0,loop=True):
 i=round(sec*SR); y=y*vol; n=len(b); l=np.cos((pan+1)*np.pi/4);r=np.sin((pan+1)*np.pi/4)
 if not loop:
  if i>=n:return
  y=y[:n-i];b[i:i+len(y),0]+=y*l;b[i:i+len(y),1]+=y*r
 else:
  i%=n; k=min(len(y),n-i); b[i:i+k,0]+=y[:k]*l;b[i:i+k,1]+=y[:k]*r
  if k<len(y):b[:len(y)-k,0]+=y[k:]*l;b[:len(y)-k,1]+=y[k:]*r
def encode(b,path,peak=.76):
 b=np.nan_to_num(b);b*=peak/max(.001,np.max(abs(b)));pcm=(b*32767).astype('<i2');path.parent.mkdir(exist_ok=True,parents=True)
 if path.suffix=='.wav':
  with wave.open(str(path),'wb') as w:w.setnchannels(1 if b.ndim==1 else b.shape[1]);w.setsampwidth(2);w.setframerate(SR);w.writeframes(pcm.tobytes())
 else:subprocess.run(['ffmpeg','-hide_banner','-loglevel','error','-y','-f','s16le','-ar',str(SR),'-ac',str(b.shape[1]),'-i','pipe:0','-c:a','libmp3lame','-b:a','112k',str(path)],input=pcm.tobytes(),check=True)
# Each track has a distinct arrangement of the original rising motif D F A G E D.
tracks={
 'title':(76,[(50,53,57),(46,50,53),(48,52,55),(45,49,52),(50,53,57),(46,50,53),(43,46,50),(45,49,52)],'title'),
 'village':(84,[(53,57,60),(48,52,55),(50,53,57),(46,50,53),(53,57,60),(43,46,50),(48,52,55),(48,52,55)],'village'),
 'ruins':(112,[(50,53,57),(50,53,57),(46,50,53),(45,49,52),(50,53,57),(43,46,50),(46,50,53),(45,49,52)],'ruins'),
 'boss':(132,[(50,53,57),(49,53,56),(46,50,53),(45,49,52),(50,53,57),(48,51,55),(46,50,53),(45,49,52)],'boss'),
 'interior':(72,[(50,53,57),(48,52,55),(46,50,53),(45,49,52),(50,53,57),(43,46,50),(48,52,55),(45,49,52)],'interior'),
 'intro':(64,[(50,53,57),(46,50,53),(48,52,55),(45,49,52),(50,53,57),(46,50,53),(45,49,52),(50,53,57)],'intro')}
mel=[[(0,0,1),(1,1,1),(2,2,1.5),(3.5,1,.5)],[(0,2,1.5),(1.5,1,.5),(2,0,2)],[(0,1,1),(1,2,1),(2,0,2)],[(0,2,1),(1,1,1),(2,0,2)]]
for name,(bpm,chs,style) in tracks.items():
 beat=60/bpm; n=round(len(chs)*4*beat*SR);b=np.zeros((n,2),np.float32);loop=name!='intro'
 for j,ch in enumerate(chs):
  start=j*4*beat;root=ch[0]-12
  for k,p in enumerate(ch):add(b,note(p,4*beat+.12,'strings' if style not in ['village','interior'] else 'choir'),start,.047,(-.55,0,.55)[k],loop)
  if style in ['title','intro','boss']:
   for k,p in enumerate(ch):add(b,note(p+12,3.9*beat,'choir'),start,.025,(-.65,0,.65)[k],loop)
  if style in ['boss','ruins']:
   for k in range(8):
    add(b,note(root+12*(k%4==3),.43*beat,'bass'),start+k*.5*beat,.16 if k%2==0 else .08,-.18,loop)
    add(b,note(ch[k%3]+12,.4*beat,'strings'),start+k*.5*beat,.085,.3,loop)
   for k in ([0,1,2,2.75,3.5] if style=='boss' else [0,2,3.5]):add(b,drum(.5),start+k*beat,.22 if k==0 else .105,0,loop)
   if style=='boss':add(b,drum(.75,True),start+2*beat,.055,.6,loop)
  else:
   add(b,note(root,3.8*beat,'bass'),start,.07,-.15,loop)
   for k in range(8):add(b,note(ch[[0,2,1,2,0,1,2,1][k]]+12*(k%4==3),.95*beat,'piano' if style=='village' else 'harp'),start+k*.5*beat,.105 if style=='village' else .075,(-.35 if k%2 else .35),loop)
  lead='horn' if style=='boss' or(style=='intro' and j>=3) else 'flute' if style in ['village','interior'] else 'strings'
  if style=='ruins':lead='bell'
  for off,degree,dur in mel[j%4]:
   pitch=ch[degree]+12+(12 if style=='village' and degree==2 else 0)
   add(b,note(pitch,dur*beat+.045,lead),start+off*beat,.11 if style!='interior' else .065,.08,loop)
  if style=='intro' and j in [3,4,6,7]:add(b,drum(.9),start,.24,0,False)
 # diffuse stereo echo, wrap loops, no external impulse response
 dry=b.copy()
 for sec,g in [(.083,.12),(.137,.09),(.23,.07),(.37,.045),(.57,.025)]:
  d=round(sec*SR);e=np.roll(dry[:,::-1],d,axis=0)
  if not loop:e[:d]=0
  b+=e*g
 if not loop:b*=env(time(n/SR),n/SR,.45,1.4)[:,None]
 encode(b,ROOT/'music'/f'{name}.mp3',.68);print(name,round(n/SR,2),flush=True)
# Action sounds, independent synthesis; no stock recordings.
def sweep(d,f0,f1):
 t=time(d);return np.sin(2*np.pi*(f0*t+(f1-f0)*t*t/(2*d)))
def impact(d=.24,low=75,bright=2700):
 t=time(d);return (.95*sweep(d,low*1.5,low*.55)*np.exp(-t*15)+.55*noise(t,160,bright)*np.exp(-t*22))*env(t,d,.003,.04)
def swish(d=.24,lo=500,hi=4200):
 t=time(d);return noise(t,lo,hi)*np.sin(np.pi*t/d)**1.5*env(t,d,.01,.04)
def metallic(d=.55):
 t=time(d);return (sum(np.sin(2*np.pi*f*t)*a*np.exp(-t*r) for f,a,r in [(690,1,8),(1113,.6,12),(1927,.5,16),(3330,.19,25)])+.45*noise(t,1600,9000)*np.exp(-t*35))*env(t,d,.002,.09)
def magic(d=.7,f=320):
 t=time(d);return (.75*sweep(d,f,f*2.3)+.28*sweep(d,f*1.5,f*4)+.24*noise(t,500,6500))*env(t,d,.045,.24)*np.exp(-t*1.4)
def combine(d,*parts):
 b=np.zeros(round(d*SR));
 for off,y,g in parts:
  i=round(off*SR);k=min(len(y),len(b)-i);b[i:i+k]+=y[:k]*g
 return b
sfx={
 'punch_left':impact(.14,98,3300),'punch_right':impact(.17,84,4200),'clap':combine(.55,(0,impact(.3,62,6000),1),(.035,swish(.42,300,7400),.65)),
 'collapse':combine(.85,(0,impact(.5,49,4500),1),(.04,drum(.78),.8)), 'charge':swish(.28,170,4000),'charge_impact':impact(.34,63,3800), 'barrage':swish(.19,900,7300),
 'heartbeat':combine(.78,(0,impact(.17,43,240),1),(.22,impact(.17,37,180),.7)),
 'awakening_blast':combine(1.5,(0,impact(.64,44,6500),1),(.03,drum(1.15),.9),(.12,swish(1.3,100,2400),.6)),
 'sword_swing':swish(.25,800,9000),'sword_hit':combine(.5,(0,metallic(.5),.85),(0,impact(.2,90,3400),.7)), 'parry':metallic(.72), 'iron_awake':magic(1.1,260),
 'mana_bolt':magic(.36,450),'gravity':magic(.85,105)[::-1].copy()*env(time(.85),.85,.04,.1),'blink':swish(.25,1600,9900),'time_warp':magic(1.1,210),'arca_awake':magic(1.5,180),
 'dagger':combine(.25,(0,swish(.2,1400,9500),1),(.08,metallic(.16),.3)),'shadow_step':swish(.28,260,5300),'shadow_awake':magic(.85,95),
 'dodge':swish(.23,500,3800),'wolf_roar':combine(1.2,(0,swish(1.2,90,520),1),(0,sweep(1.2,67,44)*env(time(1.2),1.2,.09,.4),.6)),
 'ui_click':note(76,.09,'bell'),'ui_open':note(65,.24,'harp'),'loot':combine(.5,(0,note(72,.35,'bell'),1),(.11,note(79,.36,'bell'),.8)),
 'legendary':combine(1.65,*[(i*.13,note(p,1.05,'bell'),.8) for i,p in enumerate([62,65,69,74,81])]),
 'levelup':combine(1.2,*[(i*.12,note(p,.7,'horn'),.65) for i,p in enumerate([65,69,72,77])]),'heal':magic(.5,390),'forge':metallic(.5),'quest_complete':combine(.9,(0,note(65,.6,'harp'),1),(.15,note(69,.6,'harp'),1),(.32,note(72,.55,'bell'),.7)), 'death':combine(1.1,(0,note(43,1.1,'strings'),.8),(.15,note(38,.9,'bass'),.7))}
for name,y in sfx.items():encode(y.astype(np.float32),ROOT/'sfx'/f'{name}.wav',.67)
print('sfx',len(sfx))
