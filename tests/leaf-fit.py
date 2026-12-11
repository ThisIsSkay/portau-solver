# Fit the learned leaf: logistic per empty-slot count. More lead never hurts (lead >= 0.15), being able to trade never hurts.
import json,numpy as np,sys
files=sys.argv[1:]
rows=[]
for f in files:rows+=json.load(open(f))
E=np.array([r[0] for r in rows]);X=np.array([r[1] for r in rows],float);Yd=np.array([r[2] for r in rows],float)
Y=np.where(Yd>0,1.0,np.where(Yd<0,0.0,0.5))
n=len(Y);rng=np.random.default_rng(0);te=rng.random(n)<0.2
sig=lambda z:1/(1+np.exp(-z))
xe=lambda p,y:-np.mean(y*np.log(np.clip(p,1e-9,1))+(1-y)*np.log(np.clip(1-p,1e-9,1)))
def logit(A,y,lam=1.0,it=60):
  w=np.zeros(A.shape[1])
  for _ in range(it):
    p=sig(A@w);g=A.T@(p-y)+lam*w;H=(A*(p*(1-p))[:,None]).T@A+lam*np.eye(A.shape[1]);w-=np.linalg.solve(H,g)
    w[0]=max(w[0],0.15);w[8]=max(w[8],0.0);w[16]=min(w[16],0.0)
  return w
W={};T=0;N=0
for e in range(1,14):
  m=E==e;tr=m&~te;ts=m&te
  w=logit(X[tr],Y[tr]);W[e]=[round(float(v),4) for v in w];l=xe(sig(X[ts]@w),Y[ts]);T+=l*ts.sum();N+=ts.sum()
print('rows',n,'test logloss',round(T/N,4))
json.dump(W,open('leafw4.json','w'))
