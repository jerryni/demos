import mysql from 'mysql2/promise'
import {readFileSync} from 'node:fs'

const seed = readFileSync(new URL('./db/seed.sql', import.meta.url), 'utf8')
const profiles = {
  lesson: {user: 'reader', password: process.env.LAB_READER},
  workbook: {user: 'writer', password: process.env.LAB_WRITER},
  shop: {user: 'student', password: process.env.LAB_STUDENT}
}
const limit = 500
// One session per submission. Leaving a transaction open cannot affect the next run.
async function session(db, fn, create = false) {
  const conn = await mysql.createConnection({
    ...profiles[db], socketPath: '/var/run/mysqld/mysqld.sock', database: create ? undefined : db,
    charset: 'UTF8MB4_0900_AI_CI', dateStrings: true, supportBigNumbers: true,
    flags: '-LOCAL_FILES', multipleStatements: db !== 'lesson', connectTimeout: 4000
  })
  try {
    return await fn(conn)
  } finally {
    conn.destroy()
  }
}

async function rebuild(db) {
  if (!['workbook', 'shop'].includes(db)) throw Error('Invalid database')
  await session(db, c => c.query('DROP DATABASE IF EXISTS ' + db + '; CREATE DATABASE ' + db +
    '; USE ' + db + ';\n' + seed), true)
}

// Consume results incrementally and limit the amount of data sent to the browser.
async function execute(db, sql) {
  return session(db, async c => {
    await c.query('SET SESSION sql_select_limit = 501, SESSION innodb_lock_wait_timeout = 4')
    return new Promise((resolve, reject) => {
      const results = []
      const query = c.connection.query({sql, rowsAsArray: true, timeout: 7000})
      let size = 0
      function abort(message) {
        c.destroy()
        reject(new Error(message))
      }
      query.on('fields', fields => {
        if (fields) results.push({columns: fields.map(f => f.name), rows: []})
      })
      query.on('result', row => {
        if (!Array.isArray(row)) results.push({affected: row.affectedRows})
        else {
          const current = results.at(-1)
          if (current.rows.length >= limit) current.truncated = true
          else {
            const data = row.map(x => Buffer.isBuffer(x) ? x.toString('hex') : x)
            size += JSON.stringify(data).length
            current.rows.push(data)
          }
        }
        if (size > 2000000 || results.length > 30) abort('结果太大，请减少列数、行数或语句数量。')
      })
      query.on('error', reject)
      query.on('end', () => resolve(results))
    })
  })
}

// The writable lesson scratchpad is shared. Queue a whole reset / run / verify cycle.
let pending = Promise.resolve()
function writeExercise(task, sql) {
  const job = pending.then(async () => {
    await rebuild('workbook')
    await execute('workbook', sql)
    return (await execute('workbook', task.check))[0]
  })
  pending = job.catch(() => {})
  return job
}

const targets = new Map()
async function runTask(task, sql) {
  return task.check ? writeExercise(task, sql) : (await execute('lesson', sql))[0]
}
export async function target(task) {
  if (!targets.has(task.id)) targets.set(task.id, await runTask(task, task.answer))
  return targets.get(task.id)
}

function compare(task, actual, goal) {
  if (!actual?.columns) return '这道题需要返回查询结果，请用 SELECT 取出题目要求的列。'
  if (actual.columns.length !== goal.columns.length) {
    return '需要 ' + goal.columns.length + ' 列，实际得到 ' + actual.columns.length + ' 列。检查字段数量和顺序。'
  }
  if (task.aliases && JSON.stringify(actual.columns) !== JSON.stringify(goal.columns)) {
    return '检查列名，依次应为「' + goal.columns.join('」「') + '」。'
  }
  if (actual.truncated || actual.rows.length !== goal.rows.length) {
    return '目标有 ' + goal.rows.length + ' 行，你的结果有 ' + (actual.truncated ? '超过 ' : '') +
      actual.rows.length + ' 行。' + (task.check ? '检查修改的范围。' : '看看是否多选、漏选或产生了重复行。')
  }
  // Preserve NULL and duplicates. Ignore numeric scale, e.g. 20.0 versus 20.00.
  const key = row => JSON.stringify(row.map(v => v === null ? null :
    String(v).replace(/^(-?\d+)(?:\.(\d*?))?0+$/, (all, n, decimals) =>
      decimals === undefined ? all : decimals ? n + '.' + decimals : n)))
  const got = actual.rows.map(key), want = goal.rows.map(key)
  if (got.every((r, i) => r === want[i])) return ''
  want.sort()
  if (got.sort().every((r, i) => r === want[i])) return task.ordered ? '数据对了，再检查行的排序和同值时的次序。' : ''
  return '行列数量对了，内容还有差别。对照目标结果，检查列的顺序和每列的值。'
}

export async function submit(task, sql) {
  if (!task) return {results: await execute('shop', sql)}
  const goal = await target(task)
  const result = await runTask(task, sql)
  return {results: [result], feedback: compare(task, result, goal)}
}

export async function schema(free) {
  const db = free ? 'shop' : 'lesson'
  return session(db, async c => {
    const [tables] = await c.query(`
      SELECT table_name AS name, table_comment AS label FROM information_schema.tables
      WHERE table_schema = DATABASE()
      ORDER BY FIELD(table_name,'customers','products','orders','order_items') = 0,
               FIELD(table_name,'customers','products','orders','order_items'), table_name`)
    const [columns] = await c.query(`
      SELECT c.table_name AS tbl, c.column_name AS name,
        IF(c.data_type='enum','enum',c.column_type) AS type,
        c.column_key AS keyType, c.column_comment AS label,
        CONCAT(k.referenced_table_name, '.', k.referenced_column_name) AS ref
      FROM information_schema.columns c
      LEFT JOIN information_schema.key_column_usage k ON c.table_schema=k.table_schema
        AND c.table_name=k.table_name AND c.column_name=k.column_name
        AND k.referenced_table_name IS NOT NULL
      WHERE c.table_schema=DATABASE() ORDER BY c.ordinal_position`)
    return tables.map(t => ({...t, columns:columns.filter(col => col.tbl === t.name)}))
  })
}

export async function preview(free, table) {
  const db = free ? 'shop' : 'lesson'
  const available = await schema(free)
  if (!available.some(t => t.name === table)) throw Error('找不到这张表，请刷新后重试。')
  return (await execute(db, 'SELECT * FROM ' + mysql.escapeId(table, true) + ' LIMIT 50'))[0]
}
export const reset = () => rebuild('shop')
export const health = () => session('lesson', async c => {
  const [[row]] = await c.query('SELECT VERSION() AS version')
  return row
})
