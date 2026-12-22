import os, json, collections, io, random, time, subprocess, shutil
import numpy as np
from PIL import Image
P="public"
tot=collections.Counter(); n=collections.Counter(); reg=collections.Counter(); ch=collections.Counter(); chn=collections.Counter(); files=[]
for d,_,fs in os.walk(P):
    for f in fs:
        p=os.path.join(d,f); s=os.path.getsize(p); r=os.path.relpath(p,P).split(os.sep)
        k="/".join(r[:2]) if len(r)>2 else (r[0] if len(r)>1 else "radice")
        tot[k]+=s; n[k]+=1
        if r[0]=="maps": reg[r[1]+"/"+r[2]]+=s; ch[r[3]]+=s; chn[r[3]]+=1; files.append(p)
print("TOTALE %.1f MB, %d file"%(sum(tot.values())/1e6,sum(n.values())))
for k,v in tot.most_common(30): print("  %-28s %7.1f MB %6d"%(k,v/1e6,n[k]))
print("per area:"); [print("  %-24s %6.1f"%(k,v/1e6)) for k,v in reg.most_common(40)]
print("per carta:"); [print("  %-16s %6.1f MB  %5.1f KB/carta"%(k,v/1e6,v/1e3/chn[k])) for k,v in ch.most_common(60)]
m=json.load(open(P+"/data/manifest.json"))
for g in("models","ensembles"):
    for k,e in m[g].items(): print(g,k,e["run"],len(e["steps"]),"scadenze",[s["h"] for s in e["steps"]][-1], e.get("ext"))
random.seed(5)
import glob
by=collections.defaultdict(list)
for p in files:
    r=p.split(os.sep); by[(r[2],r[4])].append(p)
sample=[random.choice(v) for v in by.values()]
random.shuffle(sample); sample=sample[:70]
base=sum(os.path.getsize(p) for p in sample)
print("campione",len(sample),"carte %.1f MB, dimensione"%(base/1e6),Image.open(sample[0]).size)
def err(a,b):
    d=np.abs(np.asarray(a,dtype=np.int16)-np.asarray(b,dtype=np.int16)); return d.mean(),np.percentile(d.max(2),99.5)
def run(name,fn):
    t=time.time(); s=0; E=[]
    for p in sample:
        im=Image.open(p).convert("RGB"); b=fn(im); s+=len(b); E.append(err(im,Image.open(io.BytesIO(b)).convert("RGB")))
    e=np.mean(E,0); print("  %-26s %5.1f%%  %.2f s/carta  err medio %.2f  p99.5 %.0f"%(name,100*s/base,(time.time()-t)/len(sample),e[0],e[1]),flush=True)
def sv(im,**k):
    b=io.BytesIO(); im.save(b,**k); return b.getvalue()
ncol=[len(Image.open(p).convert("RGB").getcolors(1<<24)) for p in sample]
print("colori per carta: mediana",int(np.median(ncol)),"max",max(ncol))
def cweb(im,*a):
    im.save("/tmp/a.png",compress_level=1); subprocess.run(["cwebp","-quiet",*a,"/tmp/a.png","-o","/tmp/a.webp"],check=True); return open("/tmp/a.webp","rb").read()
run("webp lossless m6 q100",lambda i:sv(i,format="WEBP",lossless=True,method=6,quality=100))
for c in(256,128): run("tavolozza %d webp"%c,lambda i:sv(i.quantize(c,method=Image.Quantize.MEDIANCUT,dither=0).convert("RGB"),format="WEBP",lossless=True,method=4,quality=80))
run("octree 256 webp",lambda i:sv(i.quantize(256,method=Image.Quantize.FASTOCTREE,dither=0).convert("RGB"),format="WEBP",lossless=True,method=4,quality=80))
def pq(im):
    im.save("/tmp/a.png",compress_level=1); o=subprocess.run(["pngquant","--nofs","--speed","4","256","-"],stdin=open("/tmp/a.png","rb"),capture_output=True).stdout
    return sv(Image.open(io.BytesIO(o)).convert("RGB"),format="WEBP",lossless=True,method=4,quality=80)
run("pngquant 256 webp",pq)
for nl in(60,40,20): run("near_lossless %d"%nl,lambda i:cweb(i,"-near_lossless",str(nl),"-m","4","-q","80"))
for q in(90,80,70): run("webp lossy q%d sharp"%q,lambda i:cweb(i,"-q",str(q),"-m","4","-sharp_yuv","-sns","0"))
try:
    for q in(80,65,50): run("avif 444 q%d s6"%q,lambda i:sv(i,format="AVIF",quality=q,speed=6,subsampling="4:4:4"))
except Exception as e: print("avif",e)
os.makedirs("campioni",exist_ok=True)
for p in sample[:24]: shutil.copy(p,"campioni/"+"_".join(p.split(os.sep)[2:]))
