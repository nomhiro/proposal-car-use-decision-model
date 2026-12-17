import json,sys
sys.path.insert(0,'label')
from b1 import B1
from b2 import B2
from b3 import B3
from b4 import B4
cars={c['id'] for c in json.load(open('cars-y.json',encoding='utf-8'))}|{'nodraft'}
people=[p['id'] for p in json.load(open('people1.json',encoding='utf-8'))]
out=[]
for i,r,w in B1+B2+B3+B4:
    assert all(x in cars for x in r),(i,r)
    assert len(set(r))==len(r)
    if not 40<=len(w)<=80: print('LEN',i,len(w))
    out.append({"id":i,"ranked":r,"why":w})
ids=[o['id'] for o in out]
assert sorted(ids)==sorted(people),(set(people)^set(ids))
json.dump(out,open('label/y1.json','w',encoding='utf-8'),ensure_ascii=False,indent=1)
print(len(out))
