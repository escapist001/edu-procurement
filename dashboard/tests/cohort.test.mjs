import assert from 'node:assert/strict'
import { test } from 'node:test'
import { describeCohort, compareCohorts, quantile } from '../src/lib/cohort.ts'
const row=(p,dp,cid='A',n='1')=>({p,dp,cid,n})
test('empty coverage and quartiles stay unknown',()=>{const r=describeCohort([]);assert.equal(r.outcomeCoverage,null);assert.equal(r.dropMedian,null);assert.equal(r.topCustomerShare,null)})
test('zero reduction is a real outcome, missing is not zero',()=>{const r=describeCohort([row(100,0),row(200,null,'B','2')]);assert.equal(r.outcomeCoverage,50);assert.equal(r.dropMedian,0)})
test('invalid outcomes and prices excluded with visible counts',()=>{const r=describeCohort([row(-1,-5),row(Infinity,101),row(null,NaN)]);assert.equal(r.invalidOutcomeCount,3);assert.equal(r.pricedCount,0);assert.equal(r.volume,0)})
test('quartiles use linear interpolation without mutating values',()=>{const values=[30,0,20,10];assert.equal(quantile(values,.25),7.5);assert.equal(quantile(values,.5),15);assert.equal(quantile(values,.75),22.5);assert.deepEqual(values,[30,0,20,10])})
test('single outcome has equal quartiles',()=>assert.equal(quantile([9],.75),9))
test('concentration groups by key, not display name',()=>{const r=describeCohort([row(100,0,'A','1'),row(200,20,'A','2'),row(700,30,'B','3')]);assert.equal(r.customerCount,2);assert.equal(r.topCustomerShare,70)})
test('unknown customer remains in price denominator',()=>{const r=describeCohort([row(100,10,'A'),row(100,20,'','2')]);assert.equal(r.customerVolumeCoverage,50);assert.equal(r.topCustomerShare,50)})
test('duplicate identifiers are reported, not silently deleted',()=>{const r=describeCohort([row(100,5),row(100,5)]);assert.equal(r.duplicateNumbers,1);assert.equal(r.count,2);assert.equal(r.volume,200)})
test('differences are percentage points and null-safe',()=>{const a=describeCohort([row(100,20)]),b=describeCohort([row(100,10),row(100,null,'B','2')]);const r=compareCohorts(a,b);assert.equal(r.coveragePoints,50);assert.equal(r.medianPoints,10);assert.equal(compareCohorts(a,describeCohort([])).medianPoints,null)})
test('baseline is stable after source array changes',()=>{const rows=[row(100,10)];const b=describeCohort(rows);rows.push(row(200,30,'B','2'));assert.equal(b.count,1);assert.equal(b.dropMedian,10)})
