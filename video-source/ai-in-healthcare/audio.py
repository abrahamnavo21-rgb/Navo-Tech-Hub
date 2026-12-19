import json, numpy as np, soundfile as sf
D="/tmp/claude-0/s/438758095039/scratchpad/build/"
L=json.load(open(D+"lines.json"))
sr=24000; lead=1.0; gap=0.75; tail=3.0
parts=[np.zeros(int(lead*sr))]; t=lead; tl=[]
for i,l in enumerate(L):
    a,_=sf.read(D+f"a_{l['key']}.wav")
    g = 0.35 if l['key']=='hook2' else gap
    if i>0: parts.append(np.zeros(int(g*sr))); t+=g
    tl.append({**l,"start":round(t,3)}); parts.append(a); t+=len(a)/sr
parts.append(np.zeros(int(tail*sr))); t+=tail
voice=np.concatenate(parts); total=len(voice)/sr
# music bed: warm pad, chord progression Am - F - C - G
sr2=sr; n=len(voice); x=np.arange(n)/sr2
def note(m): return 440*2**((m-69)/12)
chords=[[57,60,64,69],[53,57,60,65],[48,55,60,64],[55,59,62,67]]
music=np.zeros(n); cl=4.0
for ci in range(int(total/cl)+2):
    ch=chords[ci%4]; s0=ci*cl
    i0=int(max(0,(s0-0.8))*sr2); i1=min(n,int((s0+cl+1.2)*sr2))
    if i0>=n: break
    tt=x[i0:i1]-(s0-0.8)
    env=np.clip(tt/1.2,0,1)*np.clip((cl+2.0-tt)/1.2,0,1)
    for m in ch:
        f=note(m)
        music[i0:i1]+=env*(np.sin(2*np.pi*f*tt)*0.5+np.sin(2*np.pi*f*1.003*tt)*0.3+np.sin(2*np.pi*f*2*tt)*0.08)
    # soft bass
    f=note(ch[0]-12); music[i0:i1]+=env*0.6*np.sin(2*np.pi*f*tt)
# gentle pulse (plucks every half beat)
bpm=90; step=60/bpm/2
arp=[0,7,12,7]
for k in range(int(total/step)):
    s0=k*step; ch=chords[int(s0/cl)%4]; m=ch[0]+12+arp[k%4]
    i0=int(s0*sr2); L2=int(0.5*sr2); i1=min(n,i0+L2)
    tt=np.arange(i1-i0)/sr2
    music[i0:i1]+=0.25*np.exp(-tt*7)*np.sin(2*np.pi*note(m)*tt)
music/=np.max(np.abs(music))
fade=np.clip(x/2,0,1)*np.clip((total-x)/3,0,1)
music*=fade*0.13
# duck under voice
env=np.convolve(np.abs(voice),np.ones(int(0.3*sr))/int(0.3*sr),mode='same')
duck=1-0.45*np.clip(env*12,0,1)
mix=voice*0.95+music*duck
mix/=max(1,np.max(np.abs(mix))/0.97)
sf.write(D+"mix.wav",mix,sr)
json.dump({"total":round(total,3),"lines":tl},open(D+"timeline.json","w"),indent=1)
print(total); [print(l['key'],l['start'],round(l['dur'],2)) for l in tl]
