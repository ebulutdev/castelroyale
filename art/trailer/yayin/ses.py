# Oyun sesleri (kayıttaki olaylardan), müzik ve spiker → ses.wav
import os,json,subprocess,numpy as np,soundfile as sf,random
SR=48000; IS='C:/Users/pc/kule-yayin'; A='C:/Users/pc/OneDrive/Desktop/firstgame/client/assets/audio'; V=os.environ.get('V',''); random.seed(4); rng=np.random.default_rng(4)
def al(f,ss=0,af=None):
    r=subprocess.run(['ffmpeg','-v','error','-ss',str(ss),'-i',f,*(['-af',af] if af else []),'-ac','2','-ar',str(SR),'-f','f32le','-'],capture_output=True).stdout; return np.frombuffer(r,np.float32).reshape(-1,2).copy()
G=json.loads(subprocess.run(['node','-e',f"import('./cekimler{V}.mjs').then(m=>console.log(JSON.stringify({{S:m.SURE,Y:m.YAYIN,K:m.KAYIT,C:m.CEKIM.map(c=>({{ad:c.ad,bas:c.bas,sure:c.sure,bolum:c.bolum,tur:c.tur}}))}})))"],capture_output=True,text=True,encoding='utf8',cwd='C:/Users/pc/OneDrive/Desktop/firstgame/art/trailer/yayin').stdout); C,Y,T=G['C'],G['Y'],G['S']; N=int(T*SR)
K=json.load(open(G['K'],encoding='utf8')); fx=np.zeros((N,2),np.float32); muz=np.zeros((N,2),np.float32); ses=np.zeros((N,2),np.float32); on={}
def db(x): return 10**(x/20)
def koy(h,x,t,g,pan=0):
    i=int(t*SR); 
    if i<0 or i>=N: return
    x=x[:N-i]*db(g)*np.array([1-max(0,pan)*.6,1+min(0,pan)*.6],np.float32); h[i:i+len(x)]+=x
def sfx(ad,hiz=1.):
    k=(ad,round(hiz,1))
    if k not in on:
        y=al(f'{A}/sfx/{ad}.mp3')
        if hiz<.95: p=np.arange(0,len(y)-1,max(.55,hiz**.5)); y=np.stack([np.interp(p,np.arange(len(y)),y[:,c]) for c in (0,1)],1).astype(np.float32)
        on[k]=y/max(1e-4,np.abs(y).max())
    return on[k]
def gum(sure=2.2,f0=75,f1=28,gur=.35):
    t=np.arange(int(sure*SR))/SR; f=f1+(f0-f1)*np.exp(-t*5); s=np.sin(2*np.pi*np.cumsum(f)/SR)*np.exp(-t*2.1); w=rng.standard_normal(len(t)); k=np.exp(-np.arange(400)/60.); w=np.convolve(w,k/k.sum(),'same')*np.exp(-t*4)*3
    x=np.tanh(1.6*(s+gur*w)); return np.stack([x,x],1).astype(np.float32)
def yuksel(sure):
    t=np.linspace(0,1,int(sure*SR)); w=np.stack([rng.standard_normal(len(t)) for _ in (0,1)],1); y=np.zeros_like(w); 
    W=np.fft.rfft(w,axis=0); fr=np.fft.rfftfreq(len(t),1/SR)[:,None]; y=np.fft.irfft(W*((fr>300)&(fr<5000))/np.maximum(1,(fr/900)),len(t),axis=0); return (y/np.abs(y).max()*(t**2.6)[:,None]).astype(np.float32)
R=lambda *a:random.choice(a)
for c in C:
    J=json.load(open(f"{IS}/klip{V}/{c['ad']}.json")); s=J['saat']; od=J.get('odak'); B=K['bolum'][c['bolum']]; son=-9; say=0; ust=-6 if c['tur']=='kus' else 0
    for p,mt in zip(B['paket'],B['zaman']):
        if mt<s[0] or mt>s[-1]: continue
        i=next(i for i,x in enumerate(s) if x>=mt); v=c['bas']+i/60; hz=(s[min(i+6,len(s)-1)]-s[max(0,i-6)])/(min(i+6,len(s)-1)-max(0,i-6))*60
        nm=0;nd=0
        for e in json.loads(p).get('events') or []:
            if od and od[i] and 'x' in e and np.hypot((e['x']-od[i][0])/13.6,(e['y']-od[i][1])/9.6)>(30 if c['tur']=='kus' else 22): continue
            t=e['type'];j=v+random.random()*.07/max(.3,hz);pan=random.uniform(-.7,.7)
            if t=='melee' and nm<2: nm+=1; koy(fx,sfx(R('clash_0','clash_1','clash_2','clash_3','sword_0','sword_1','sword_2','sword_3','shield_0','shield_1'),hz),j,-15+ust,pan)
            elif t=='death' and nd<2: nd+=1; koy(fx,sfx(R('death_0','death_1','grunt_0','grunt_1','grunt_2','grunt_3'),hz),j,-15+ust,pan)
            elif t=='volley': koy(fx,sfx(R('volley_0','volley_1'),hz),j,-14+ust,pan)
            elif t in('quake','spear'): koy(fx,sfx('crumble_0',hz),v,-6); koy(fx,gum(1.4,90,35),v,-9)
            elif t in('warcry','shieldwall'): koy(fx,sfx('warcry_0',hz),v,-9)
            elif t=='structDestroyed': koy(fx,sfx('crumble_1',hz),v,-6)
            elif t=='heroDown': koy(fx,sfx('death_0',hz),v,-7); koy(fx,gum(1.8,60,30),v,-8)
# Büyük anlar elle: Kıyamet, tekrarı ve kalenin düşüşü
for v,g in Y['gum']:
    koy(fx,gum(2.8),v,g); koy(fx,sfx('denCollapse_0',.4),v,g-5); koy(fx,sfx('crumble_0',.4),v+.12,g-6)
for v,d in Y['yuksel']: koy(fx,yuksel(d),v-d,-13)
for v,g in Y['korna']: koy(fx,sfx('horn_0'),v,g)
koy(fx,sfx('victory_0'),Y['zafer'],-10)
def zarf(x,a,b,gir=.3,cik=.5):
    t=np.arange(len(x))/SR; return x*(np.clip((t-a)/gir,0,1)*np.clip((b-t)/cik,0,1))[:,None]
if Y.get('sinema'):
    def uzat(f):
        q=al(f); q=np.concatenate([q]*(int(N/len(q))+2))[:N]; return q/np.abs(q).max()
    sav,ruz=uzat(f'{A}/amb_battle.ogg'),uzat(f'{A}/amb_wind_cold.ogg')
    for a,b,g in Y['savas']: fx+=zarf(sav,a,b,.5,.8)*db(g)
    for a,b,g in Y['ruzgar']: fx+=zarf(ruz,a,b,.8,1.)*db(g)
    # Ayak ve nal sesleri: çok sayıda kısa, boğuk vuruş
    def vurus(f0,uz,sert):
        t=np.arange(int(uz*SR))/SR; w=np.convolve(rng.standard_normal(len(t)),np.ones(sert)/sert,'same')*np.sqrt(sert); x=(np.sin(2*np.pi*f0*t)*np.exp(-t*38)+.5*w*np.exp(-t*60)); return np.stack([x,x],1).astype(np.float32)
    for a,b,tur in Y['adim']:
        kisi,per0=(26,.52) if tur=='yuru' else (26,.33) if tur=='kos' else (22,.44)
        for i in range(kisi):
            p=per0*random.uniform(.94,1.06); t0=a+random.random()*p*(.35 if tur=='yuru' else 1); pan=random.uniform(-.8,.8); gu=random.uniform(-33,-26)
            while t0<b:
                g=gu-10*max(0,1-(t0-a)/1.2)-10*max(0,1-(b-t0)/.8)
                for d in ((0,.09,.2) if tur=='at' else (0,)): koy(fx,vurus(random.uniform(62,95),.11,random.choice((9,14,20))),t0+d,g,pan)
                t0+=p*random.uniform(.97,1.03)
else:
    sav=al(f'{A}/amb_battle.ogg'); sav=np.concatenate([sav,sav,sav])[:N]; sav/=np.abs(sav).max(); fx+=zarf(sav,-1,T-3.4,.1,1.5)*db(-15); 
if Y.get('yagmur'): yag=al(f'{A}/amb_rain.ogg')[:N]; yag=yag/np.abs(yag).max(); fx[:len(yag)]+=zarf(yag,-1,Y['yagmur'],.1,.3)*db(-17)
# Müzik: ana temanın vuruşu büyük patlamaya oturur, patlamadan önce kısa sessizlik
Q=Y['muzik']; g0=Q.get('gerilim',0); per=1.4335
if g0: g=al(f'{A}/music_tension.ogg',0.7)[:N]; muz[:len(g)]+=zarf(g,-1,g0+.3,.1,.5)
a=al(f'{A}/music_main.ogg',2.9+per*Q['k']-(Q['vurus']-g0)); i=int(g0*SR); a=a[:N-i]; h=np.zeros_like(muz); h[i:i+len(a)]=a; muz+=zarf(h,g0-.05,T+.2,.25 if g0 else .04,1.2)*1.15
t=np.arange(N)/SR; kes=np.ones(N)
for x,y,*g in Q['kes']: kes[(t>x)&(t<y)]=g[0] if g else .15
kes=np.convolve(kes,np.ones(2400)/2400,'same'); muz*=kes[:,None]
# Savaş davulu: müziğin ızgarasında, yoğun yerde iki kat sık
dav=np.zeros_like(muz)
for x,y,kat in Y['davul']:
    ad=per/2/kat; n=int(np.ceil((x-Q['vurus'])/ad)); 
    while Q['vurus']+n*ad<y:
        v=Q['vurus']+n*ad; guc=0 if n%(2*kat)==0 else -5 if n%kat==0 else -9; koy(dav,gum(.55,120,52,.5),v,guc); n+=1
M=json.load(open(IS+f'/metin{V}.json')); kis=np.ones(N)
for m in M:
    y=al(m['ses'],0,'highpass=f=80,acompressor=threshold=-20dB:ratio=3:attack=5:release=90,loudnorm=I=-15:TP=-2:LRA=7'); koy(ses,y,m['t'],0); kis[(t>m['t']-.06)&(t<m['son']+.05)]=0
k=int(.18*SR); kis=np.convolve(kis,np.hanning(k)/np.hanning(k).sum(),'same')[:,None]
rms=lambda x:20*np.log10(np.sqrt(np.mean(x**2))+1e-9)
muz*=db(-21-rms(muz)); fx=np.tanh(fx*db(-19-rms(fx))); dav*=db(-23-rms(dav)) if Y['davul'] else 0; muz=muz+dav
mix=ses+muz*(db(-8)+(1-db(-8))*kis)+fx*(db(-7)+(1-db(-7))*kis)
print('ses',rms(ses),'müzik',rms(muz),'efekt',rms(fx),'tepe',np.abs(mix).max()); sf.write(IS+f'/ham{V}.wav',mix.astype(np.float32),SR,subtype='FLOAT'); sf.write(IS+f'/spiker{V}.wav',ses,SR)
subprocess.run(['ffmpeg','-v','error','-y','-i',IS+f'/ham{V}.wav','-af','loudnorm=I=-14:TP=-1.5:LRA=9,alimiter=limit=0.84:level=0,aresample=48000','-t',str(T),IS+f'/ses{V}.wav'],check=True)
