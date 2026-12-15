import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {lessons, chapters} from './lessons.mjs'
import {submit, target, preview, schema, reset, health} from './database.mjs'

const files = new Map([
  ['/', ['text/html', 'web/index.html']],
  ['/main.js', ['text/javascript', 'dist/main.js']],
  ['/main.css', ['text/css', 'dist/main.css']],
  ['/logo.svg', ['image/svg+xml', 'web/logo.svg']]
])
const allowed = new Set(['127.0.0.1:4317','localhost:4317'])
const fail = (message, status=400) => { throw Object.assign(new Error(message), {status}) }

async function action(path, body) {
  const task = lessons.find(t => t.id === body.id)
  switch (path) {
    case '/api/schema': return schema(body.free === true)
    case '/api/preview': return preview(body.free === true, body.table)
    case '/api/target':
      if (!task) fail('题号无效')
      return target(task)
    case '/api/run':
      if (!task && body.id !== 0) fail('题号无效')
      if (typeof body.sql !== 'string' || !body.sql.trim()) fail('请先写一条 SQL。')
      return submit(task, body.sql)
    case '/api/reset':
      if (body.confirm !== 'shop') fail('请确认恢复练习库。')
      await reset()
      return {ok:true}
    default: fail('找不到页面', 404)
  }
}
const errorTips = {
  ER_PARSE_ERROR: '请检查英文逗号、引号、括号和关键字顺序。查询题每次只运行一条语句。',
  ER_NO_SUCH_TABLE: '表名可能拼错了。点「表结构」查看当前库里的表。',
  ER_BAD_FIELD_ERROR: '请核对字段名和表别名，字符串记得用英文单引号包起来。',
  ER_NON_UNIQ_ERROR: '多个表都有这个字段。用表名或别名加点号指明来源，例如 c.id。',
  ER_DUP_ENTRY: '唯一键重复了。查询已有编号，或让自增主键自动生成。',
  ER_ROW_IS_REFERENCED_2: '其他表仍在引用这条记录，请先查看相关明细。',
  ER_NO_REFERENCED_ROW_2: '外键对应的记录不存在，请检查关联表中的编号。',
  ER_TABLEACCESS_DENIED_ERROR: '查询题使用只读库。要修改数据，请切换到自由练习。',
  ER_WRONG_FIELD_WITH_GROUP: '检查分组，非聚合字段通常也要写进 GROUP BY。',
  PROTOCOL_SEQUENCE_TIMEOUT: '运行超时，请缩小查询范围。',
  ER_QUERY_TIMEOUT: '查询超过 5 秒，请检查连接条件或缩小范围。',
  ER_BAD_DB_ERROR: '练习库不存在，请点击「恢复数据」重新建库。'
}
createServer(async (req,res) => {
  function send(status, data, mime='application/json') {
    res.writeHead(status, {'Content-Type':mime+'; charset=utf-8', 'Cache-Control':'no-store',
      'X-Content-Type-Options':'nosniff', 'Content-Security-Policy':
      "default-src 'self'; style-src 'self' 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"})
    res.end(mime === 'application/json' ? JSON.stringify(data) : data)
  }
  try {
    const {method, url, headers} = req
    if (!allowed.has(headers.host) || (headers.origin && headers.origin !== 'http://' + headers.host)) fail('仅限本机访问',403)
    if (method === 'GET') {
      if (files.has(url)) {
        const [mime,path] = files.get(url)
        return send(200, readFileSync(path), mime)
      }
      if (url === '/api/health') return send(200, await health())
      if (url === '/api/lessons') return send(200, {chapters, lessons})
      fail('找不到页面',404)
    }
    if (method !== 'POST' || headers['content-type'] !== 'application/json') fail('请求格式错误',415)
    const chunks = []
    let length = 0
    for await (const chunk of req) {
      length += chunk.length
      if (length > 65536) fail('请把 SQL 缩短到 64 KB 以内。',413)
      chunks.push(chunk)
    }
    send(200, await action(url, JSON.parse(Buffer.concat(chunks).toString())))
  } catch (err) {
    const detail = err.sqlMessage || err.message
    const tip = errorTips[err.code]
    send(err.status || 400, {error: tip || detail, detail: tip ? detail : undefined})
  }
}).listen(4317,'0.0.0.0')
