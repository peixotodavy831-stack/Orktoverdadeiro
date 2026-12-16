import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {arCondicionadoKit,missingKitItems,shouldOfferKit} from '../src/product/kits/ar-condicionado.js';

test('kit has unique names and positive starting prices',()=>{
  const names=arCondicionadoKit.map(item=>item.name);
  assert.equal(new Set(names).size,names.length);
  assert.ok(arCondicionadoKit.every(item=>item.unitPrice>0&&item.category==='Ar-condicionado'));
});
test('kit skips items already in the catalog, ignoring accents and case',()=>{
  const missing=missingKitItems(['LIMPEZA DE SPLIT ATE 12.000 BTU','Visita técnica e diagnóstico']);
  assert.equal(missing.length,arCondicionadoKit.length-2);
  assert.ok(!missing.some(item=>item.name==='Visita técnica e diagnóstico'));
});
test('kit is offered to air-conditioning technicians and to empty catalogs only',()=>{
  assert.equal(shouldOfferKit('Oficina',[]),true);
  assert.equal(shouldOfferKit('Oficina',['Troca de óleo']),false);
  assert.equal(shouldOfferKit('Ar-condicionado',['Troca de óleo']),true);
  assert.equal(shouldOfferKit('Técnico em refrigeração',['Troca de óleo']),true);
  assert.equal(shouldOfferKit('Ar-condicionado',arCondicionadoKit.map(item=>item.name)),false);
});
test('profession list offers air conditioning first',()=>{
  const source=readFileSync('src/components/ProfessionField.tsx','utf8');
  assert.ok(source.indexOf("'Ar-condicionado'")<source.indexOf("'Oficina'"));
});
