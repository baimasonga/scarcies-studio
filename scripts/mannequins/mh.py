"""Reads MakeHuman's CC0 base mesh and morph targets, as shipped in the MPFB 2
add-on for Blender (src/mpfb/data), and applies MakeHuman's macro sliders
(gender, age, weight, muscle, proportions, cup size) the way MPFB does.
Set MPFB_DATA to the add-on's data folder."""
import numpy as np, gzip, json, os
D=os.environ.get('MPFB_DATA','/tmp/ext/mpfb2/src/mpfb/data')
def load_obj():
    V=[];F=[];VT=[];FT=[];groups=[];g=None
    for line in open(D+'/3dobjs/base.obj'):
        if line.startswith('v '): V.append([float(x) for x in line.split()[1:4]])
        elif line.startswith('vt '): VT.append([float(x) for x in line.split()[1:3]])
        elif line.startswith('g '): g=line.split()[1]
        elif line.startswith('f '):
            idx=[p.split('/') for p in line.split()[1:]]
            F.append([int(p[0])-1 for p in idx]); FT.append([int(p[1])-1 if len(p)>1 and p[1] else -1 for p in idx]); groups.append(g)
    return np.array(V),F,np.array(VT),FT,groups

MACRO=json.load(open(D+'/targets/macrodetails/macro.json'))
_tcache={}
def target(name):
    if name in _tcache: return _tcache[name]
    p=D+'/targets/'+name+'.target.gz'
    idx=[];d=[]
    with gzip.open(p,'rt') as fh:
        for line in fh:
            if not line.strip() or line.startswith('#'): continue
            s=line.split(); idx.append(int(s[0])); d.append([float(x) for x in s[1:4]])
    r=(np.array(idx,dtype=int),np.array(d).reshape(-1,3)); _tcache[name]=r; return r
def interp(name,value):
    out=[]
    for p in MACRO['macrotargets'][name]['parts']:
        if p['lowest']<value<p['highest']:
            pos=(value-p['lowest'])/(p['highest']-p['lowest'])
            if p['low']: out.append((p['low'],1-pos))
            if p['high']: out.append((p['high'],pos))
    return out
def macro_stack(m,cut=0.001):
    c={k:interp(k,m[k]) for k in ['gender','age','muscle','weight','proportions','height','cupsize','firmness']}
    T=[]
    for race,rw in m['race'].items():
        if rw<1e-4: continue
        for a in c['age']:
            for g in c['gender']:
                T.append((f'macrodetails/{race}-{g[0]}-{a[0]}',rw*g[1]*a[1]))
    for g in c['gender']:
        for a in c['age']:
            for mu in c['muscle']:
                for w in c['weight']:
                    base=g[1]*a[1]*mu[1]*w[1]
                    T.append((f'macrodetails/universal-{g[0]}-{a[0]}-{mu[0]}-{w[0]}',base))
                    for h in c['height']: T.append((f'macrodetails/height/{g[0]}-{a[0]}-{mu[0]}-{w[0]}-{h[0]}',base*h[1]))
                    for pr in c['proportions']:
                        if a[0]!='baby': T.append((f'macrodetails/proportions/{g[0]}-{a[0]}-{mu[0]}-{w[0]}-{pr[0]}',base*pr[1]))
                    if g[0]=='female':
                        for cu in c['cupsize']:
                            for fi in c['firmness']:
                                n=f'breast/female-{a[0]}-{mu[0]}-{w[0]}-{cu[0]}-{fi[0]}'
                                ww=a[1]*mu[1]*w[1]*cu[1]*fi[1]
                                if 'averagecup-averagefirmness' in n or '-baby-' in n: continue
                                T.append((n,ww))
    return [(n,w) for n,w in T if w>cut]
def build(V0,m,extra={}):
    V=V0.copy()
    for n,w in macro_stack(m)+list(extra.items()):
        if w==0: continue
        if '|' in n:  # bipolar: 'name|decr|incr'
            base,lo,hi=n.split('|'); n=base.replace('X',hi if w>0 else lo); w=abs(w)
        if not os.path.exists(D+'/targets/'+n+'.target.gz'): print('missing',n); continue
        i,d=target(n); V[i]+=w*d
    return V
def M(**kw):
    m={"gender":0.5,"age":0.5,"muscle":0.5,"weight":0.5,"proportions":0.5,"height":0.5,"cupsize":0.5,"firmness":0.5,"race":{"african":1.0,"asian":0,"caucasian":0}}
    m.update(kw); return m

GROUPS=json.load(open(D+'/mesh_metadata/basemesh_vertex_groups.json'))
def grp(name):
    out=[]
    for a,b in GROUPS[name]: out.extend(range(a,b+1))
    return np.array(out)
def joint(W,name): return W[grp('joint-'+name)].mean(0)
