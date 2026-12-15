import './main.css'
import { $, esc, pad, icon, inline, draw, api, errorBox, tableHTML, guide, showDialog } from './ui.js'
import {makeEditor} from './editor.js'
import {curriculum, structure, drawer} from './sidebar.js'

const key = 'mysql-lab.v1.'
const storage = {
  get: (name,fallback) => JSON.parse(localStorage.getItem(key+name) ?? 'null') ?? fallback,
  set: (name,value) => localStorage.setItem(key+name,JSON.stringify(value))
}
const done = new Set(storage.get('done',[]))
const freeStart = 'SELECT *\nFROM products\nORDER BY price DESC;'
let id, task, lessons, chapters, last, goal, resultTab, response, busy = false
let generation = 0
const editor = makeEditor($('editor'), sql => {
  storage.set('draft'+id, sql)
  if (response && !$('feedback').hidden) $('feedback').hidden = true
}, run)

function renderNav() {
  curriculum({chapters, lessons, done, id, navigate})
}

function showQuestion() {
  const container = $('question')
  if (!task) {
    container.innerHTML = `
      <div class="task-title"><h1>自由练习</h1><span class="spacer"></span>
        <button id="reset-db" class="outline">${icon('RotateCcw')}恢复数据</button></div>
      <p>在独立的 <code>shop</code> 库里试写 SQL。支持建表、增删改和多条语句，修改会保留。</p>
      <div class="note">每次运行使用新连接，事务请整段运行。点「恢复数据」可重新生成四张示例表。</div>`
    $('reset-db').onclick = confirmReset
    return
  }
  container.innerHTML = `
    <div class="task-title">
      <span class="index">${pad(id)}</span><h1>${task.title}</h1>
      <span class="spacer"></span>
      <button id="prev" class="outline" aria-label="上一题" title="上一题" ${id===1?'disabled':''}>${icon('ChevronLeft')}</button>
      <button id="next" class="outline" ${id===lessons.length?'disabled':''}>下一题${icon('ChevronRight')}</button>
    </div>
    <p>${inline(task.prompt)}</p>
    <div class="note">${esc(task.note)}</div>
    <div class="tools"><code>${esc(task.topic)}</code><span class="spacer"></span>
      <button id="hint" class="quiet" aria-expanded="false">${icon('Lightbulb')}提示</button>
      <button id="answer" class="quiet" aria-expanded="false">${icon('Code2')}参考答案</button></div>
    <div id="help" hidden></div>`
  $('prev').onclick = () => navigate(id-1)
  $('next').onclick = () => navigate(id+1)
  for (const name of ['answer','hint']) {
    $(name).onclick = () => {
      const help = $('help')
      help.hidden = $(name).getAttribute('aria-expanded') === 'true'
      for (const n of ['answer','hint']) $(n).setAttribute('aria-expanded', String(n===name&&!help.hidden))
      if (help.hidden) return
      help.innerHTML = name==='hint'?esc(task.hint):
        '<pre>'+esc(task.answer)+'</pre><button id="fill" class="outline">填入编辑器</button>'
      if (name==='answer') $('fill').onclick = () => {editor.replace(task.answer);$('answer').click()}
    }
  }
}

function renderResults() {
  const target = resultTab==='expected'
  const data = target ? goal : response
  for (const name of ['actual','expected']) $(name).setAttribute('aria-pressed',String(resultTab===name))
  $('expected').hidden = !task
  $('stats').textContent = ''
  const feedback = $('feedback')
  feedback.hidden = true
  const out = $('result')
  out.replaceChildren()
  if (!data) {
    out.innerHTML = (target || busy) ? '<div class="loading"></div>' :
      '<div class="empty">运行 SQL 后，查询结果会显示在这里。</div>'
  } else if (data.error) {
    out.innerHTML = errorBox(data.error)
  } else {
    const {results,ms} = data
    const count = results.length === 1 && results[0].rows ? results[0].rows.length + ' 行' : ''
    $('stats').textContent = [count,ms!=null?ms+' ms':''].filter(Boolean).join('  ·  ')
    if (!target && task) {
      const pass = !data.feedback
      feedback.className = pass ? 'pass':'retry'
      feedback.hidden = false
      feedback.innerHTML = pass ? icon('CircleCheck')+'<strong>结果正确</strong>'+
        (id<lessons.length?'<button id="continue">下一题 '+icon('ArrowRight')+'</button>':
        (done.size===lessons.length?'全部课程已完成！':'已完成最后一题')) :
        icon('TriangleAlert') + '<span>'+esc(data.feedback)+'</span>'
      if ($('continue')) $('continue').onclick = () => navigate(id+1)
    }
    if (task?.check) out.innerHTML = '<p class="affected">核对执行后的状态 · 每次运行都会重建本题数据</p>'
    out.insertAdjacentHTML('beforeend', results.map(tableHTML).join(''))
  }
  draw()
}
function tab(name) {
  resultTab = name
  renderResults()
}

async function navigate(next) {
  $('drawer').close()
  const token = ++generation
  const changeDb = id === undefined || (id===0) !== (next===0)
  id = next
  task = lessons[id-1]
  if (task) storage.set('last', last=id)
  goal = response = null
  $('course').setAttribute('aria-pressed',String(!!task))
  $('free').setAttribute('aria-pressed',String(!task))
  $('restore').title = task?'还原本题的起始 SQL':'还原示例 SQL'
  renderNav()
  showQuestion()
  editor.load(storage.get('draft'+id, task?.starter ?? freeStart))
  if (changeDb) structure(!task,editor)
  tab(task?'expected':'actual')
  document.querySelector('main').scrollTop = 0
  if (task) {
    try {
      const result = await api('target',{id})
      if (token === generation) goal = {results:[result]}
    } catch (error) {
      if (token === generation) goal = {error}
    }
    if (token === generation && resultTab === 'expected') renderResults()
  }
}

async function run() {
  if (busy || id===undefined) return
  const token = generation, current = id, sql = editor.sql()
  const start = performance.now()
  response = null
  busy = true
  $('run').disabled = true
  $('run-label').textContent = '运行中'
  tab('actual')
  try {
    const result = await api('run',{id,sql})
    if (current && result.feedback==='') {
      done.add(current)
      storage.set('done',[...done])
      renderNav()
    }
    if (token === generation) response = {...result,ms:Math.round(performance.now()-start)}
  } catch (error) {
    if (token === generation) response = {error}
  } finally {
    busy = false
    $('run').disabled = false
    $('run-label').textContent = '运行 SQL'
    if (id===0) structure(true,editor)
    renderResults()
    if (token===generation && window.innerWidth<=720) document.querySelector('.output').scrollIntoView({block:'nearest'})
  }
}

function confirmReset() {
  showDialog('恢复自由练习数据？', `<article><p>将删除本机练习库 shop 中的所有表和修改，重新导入示例数据。此操作无法撤销。课程进度和 SQL 草稿会保留。</p>
    <div class="confirm"><button class="outline" id="cancel">取消</button><button id="reset-confirm" class="primary">确认恢复</button></div></article>`)
  $('cancel').onclick = () => $('modal').close()
  $('reset-confirm').onclick = async () => {
    $('reset-confirm').disabled = true
    try {
      await api('reset',{confirm:'shop'})
      $('modal').close()
      await structure(true, editor)
      response = null
      tab('actual')
      $('result').innerHTML = '<p class="affected">已恢复四张示例表。可以重新运行 SQL。</p>'
    } catch (e) {
      showDialog('恢复失败',errorBox(e))
    }
  }
}

async function init() {
  drawer()
  $('guide').onclick = guide
  $('close').onclick = () => $('modal').close()
  draw()
  const [course,db] = await Promise.all([api('lessons'),api('health')])
  lessons = course.lessons
  chapters = course.chapters
  last = storage.get('last',1)
  $('version').innerHTML = '<span></span>MySQL ' + esc(db.version)
  $('version').classList.add('online')
  $('course').onclick = () => {if (!task) navigate(last)}
  $('free').onclick = () => {if (task) navigate(0)}
  $('run').onclick = run
  $('restore').onclick = () => editor.replace(task?.starter ?? freeStart)
  $('actual').onclick = () => tab('actual')
  $('expected').onclick = () => tab('expected')
  if (!navigator.platform.includes('Mac')) document.querySelector('kbd').textContent='Ctrl ↵'
  await navigate(last)
}
init().catch(e => {
  $('version').textContent = '连接失败'
  $('question').innerHTML = errorBox(e)+'<p>请确认 Docker 正在运行，重新打开练习室后刷新。</p>'
  draw()
})
