import test from 'node:test';
import assert from 'node:assert/strict';
import { planThreeDeviceMesh, findMeshRoute } from './meshTopology';

const devices = ['c', 'a', 'b'].map(id => ({ id, workspaceId: 'w' }));

test('three-device mesh has three deterministic bidirectional links', () => {
  assert.deepEqual(planThreeDeviceMesh(devices), [['a','b'], ['a','c'], ['b','c']]);
});
test('rejects duplicate devices and mixed workspaces', () => {
  assert.throws(() => planThreeDeviceMesh([devices[0], devices[0], devices[1]]));
  assert.throws(() => planThreeDeviceMesh([devices[0], devices[1], {id:'d', workspaceId:'other'}]));
  assert.throws(() => planThreeDeviceMesh(devices.slice(0, 2)));
});
test('route uses an available intermediate peer when direct link is down', () => {
  assert.deepEqual(findMeshRoute('a','c',[['a','b'],['b','c']]), ['a','b','c']);
  assert.deepEqual(findMeshRoute('c','a',[['a','b'],['b','c']]), ['c','b','a']);
  assert.equal(findMeshRoute('a','c',[['a','b']]), null);
});
