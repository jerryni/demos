import test from 'node:test'
import assert from 'node:assert/strict'
import {lessons,chapters} from '../lessons.mjs'

const base = 'http://127.0.0.1:4317/api/'
async function api(path, body) {
  const response = await fetch(base + path,body ? {
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
  } : undefined)
  const value = await response.json()
  if (!response.ok) throw new Error(JSON.stringify(value))
  return value
}
const run = (id,sql) => api('run',{id,sql})
test('MySQL and sample data',async () => {
  assert.match((await api('health')).version,/^8\.4\./)
  assert.equal(chapters.length,8)
  assert.equal(lessons.length,40)
  const tables = await api('schema',{free:false})
  assert.deepEqual(tables.map(t=>t.name),['customers','products','orders','order_items'])
  assert.equal(tables[0].columns.at(-1).ref,'customers.id')
  const sizes = await Promise.all(tables.map(async t=>(await api('preview',{table:t.name})).rows.length))
  assert.deepEqual(sizes,[12,14,24,43])
})
for (const task of lessons) {
  test(task.id+' '+task.title,async ()=>{
    const expected = await api('target',{id:task.id})
    assert.ok(expected.rows.length>0)
    assert.equal((await run(task.id,task.answer)).feedback,'')
    if (task.id!==1) {
      try {
        const result = await run(task.id,task.starter)
        assert.notEqual(result.feedback,'','starter already passes')
      } catch(e) {
        if (task.topic!=='CREATE VIEW' || !e.message.includes('paid_orders')) throw e
      }
    }
  })
}
test('Alternate queries, aliases, ordering and feedback',async ()=>{
  assert.equal((await run(2,'select name as n,city from customers order by id desc')).feedback,'')
  assert.ok((await run(3,'select name,price from products')).feedback.includes('列名'))
  assert.ok((await run(11,'select name,price from products where price>=48 order by price')).feedback.includes('排序'))
  assert.deepEqual((await run(20,lessons[19].answer)).results[0].rows,[[11,'李晨'],[12,'罗文']])
  assert.equal((await run(5,'select name,price*0.8 from products')).feedback,'')
  await assert.rejects(run(1,'SELECT missing FROM customers'),/字段名/)
})
test('The query database is read-only, the scratchpad is isolated',async ()=>{
  await assert.rejects(run(1,'update products set stock = stock where id=2'), /只读库/)
  await assert.rejects(run(1,'SELECT * FROM shop.products'),/denied/)
  await assert.rejects(run(32,'select * from shop.products'),/denied/)
  const concurrent = lessons.filter(t=>t.check).map(t=>run(t.id,t.answer))
  for (const result of await Promise.all(concurrent)) assert.equal(result.feedback,'')
})
test('Free mode supports multiple statements and sessions are separate',async ()=>{
  const batch = await run(0,'CREATE TEMPORARY TABLE tmp_demo (id INT); INSERT INTO tmp_demo VALUES (42); SELECT * FROM tmp_demo;')
  assert.equal(batch.results[1].affected,1)
  assert.deepEqual(batch.results[2].rows,[[42]])
  await assert.rejects(run(0,'SELECT * FROM tmp_demo'),/doesn't exist/)
  await assert.rejects(run(0,'SELECT * FROM lesson.customers'),/denied/)
  await assert.rejects(api('reset',{}),/确认/)
})
