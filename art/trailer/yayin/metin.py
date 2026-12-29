# Spiker cümlelerinin videodaki yeri ve kelime zamanlı altyazı grupları → metin.json
import json,re,difflib,sys,os,subprocess,importlib
V=os.environ.get('V',''); Y=json.loads(subprocess.run(['node','-e',f"import('./cekimler{V}.mjs').then(m=>console.log(JSON.stringify(m.YAYIN)))"],capture_output=True,text=True,encoding='utf8').stdout)
sys.path.insert(0,'C:/Users/pc/kule-ses'); S=importlib.import_module(Y['modul']).S; SEC=Y['soz']
D=json.load(open('C:/Users/pc/kule-ses/'+Y['ses']+'/olcum.json')); n=lambda w:re.sub(r'[^a-z]','',w.lower()); out=[]
for k,s,t in SEC:
    d=D[f'{k}__{s}']; me=S[k][0].split(); w=d['kel']; a=[n(x) for x in me]; b=[n(x[0]) or '#' for x in w]; st=[None]*len(me); en=[None]*len(me)
    for i,j,l in difflib.SequenceMatcher(None,a,b,autojunk=False).get_matching_blocks():
        for q in range(l): st[i+q],en[i+q]=w[j+q][1],w[j+q][2]
    for i in range(len(me)):
        if st[i] is None:
            p=en[i-1] if i else 0.; nx=next((j for j in range(i,len(me)) if st[j] is not None),None); q=st[nx] if nx is not None else d['son']; c=(nx if nx is not None else len(me))-i; st[i],en[i]=p,p+(q-p)/c
    g=[];cur=[]
    for i,x in enumerate(me):
        cur.append(i)
        if re.search(r'[.!?,]$',x) or len(cur)>=4: g.append(cur);cur=[]
    if cur:g.append(cur)
    # tek kelimelik artıkları öncekine kat (cümle sonu değilse)
    G=[]
    for c in g:
        if G and len(c)==1 and not re.search(r'[.!?,]$',me[G[-1][-1]]): G[-1]+=c
        else: G.append(c)
    alt=[[round(t+st[c[0]],3),round(t+en[c[-1]],3),' '.join(me[i] for i in c)] for c in G]
    for i in range(len(alt)-1): alt[i][1]=alt[i+1][0] if alt[i+1][0]-alt[i][1]<.6 else alt[i][1]+.25
    alt[-1][1]+=.3; out.append(dict(ses=f"C:/Users/pc/kule-ses/{Y['ses']}/{k}__{s}.wav",t=t,son=t+d['son'],alt=alt))
for a,b in zip(out,out[1:]):
    if a['alt'][-1][1]>b['alt'][0][0]: a['alt'][-1][1]=b['alt'][0][0]
    print(f"{a['t']:.2f}-{a['son']:.2f} boşluk {b['t']-a['son']:+.2f}",[x[2] for x in a['alt']])
print(out[-1]['son'],out[-1]['alt']); json.dump(out,open(f'C:/Users/pc/kule-yayin/metin{V}.json','w'))
