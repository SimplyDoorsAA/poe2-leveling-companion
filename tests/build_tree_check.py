"""Small check for tools/build_tree.py, run by tests/run.mjs. Prints "fine" when all is well."""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'tools'))
from build_tree import build_tree, problems

LUA = r'''return {
  classes={[1]={name="Duelist",ascendancies={[1]={name="Knight"}}}},
  constants={orbitRadii={[1]=0,[2]=82},orbitAnglesByOrbit={[1]={[1]=0},[2]={[1]=0,[2]=1.5707963267949}}},
  groups={[1]={x=10,y=20}},
  nodes={
    [5]={classesStart={[1]="Duelist"},connections={[1]={id=6,orbit=0}},group=1,name="DUELIST",orbit=0,orbitIndex=0},
    [6]={connections={},group=1,isNotable=true,name="Edge \"One\"",orbit=1,orbitIndex=1,stats={[1]="-20% increased Mana",[2]="Gain Life, then lose",[3]="that much Life"}},
    [7]={connections={},group=1,isOnlyImage=true,name="Art",orbit=0,orbitIndex=0},
    [8]={connections={},group=1,isNotable=true,name="Anoint only",orbit=0,orbitIndex=0}
  }
}'''
t = build_tree(LUA)
assert t['nodes'][6] == [92, 20, 1, 'Edge "One"', ['20% reduced Mana', 'Gain Life, then lose that much Life']], t['nodes']
assert sorted(t['nodes']) == [5, 6] and t['edges'] == [[5, 6]] and t['starts'] == {'Duelist': 5}, t
assert len(problems(t)) >= 3, problems(t)
print('fine')
