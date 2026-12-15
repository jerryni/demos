import { $, esc, icon, pad, draw, api, showDialog, errorBox, tableHTML } from './ui.js'

export function curriculum({chapters, lessons, done, id, navigate}) {
  const size = lessons.length
  $('progress').innerHTML = `
    <div><h2>课程目录</h2><span><b>${done.size}</b> / ${size} 已完成</span></div>
    <progress aria-label="学习进度" max="${size}" value="${done.size}"></progress>`
  const active = lessons[id - 1]?.chapter
  const nav = $('chapters')
  nav.innerHTML = chapters.map((title,i) => {
    const section = lessons.filter(l => l.chapter === i)
    const count = section.filter(l => done.has(l.id)).length
    return `<details ${i===active?'open':''}>
      <summary><span class="number">${pad(i+1)}</span>${title}<span class="spacer"></span>
        <small>${count}/${section.length}</small>${icon('ChevronDown')}</summary>
      ${section.map(l => `
        <button data-id="${l.id}" aria-current="${l.id===id?'step':'false'}">
          ${done.has(l.id)?icon('CircleCheck'):'<span class="dot"></span>'}
          <span>${l.title}</span>
        </button>`).join('')}
    </details>`
  }).join('')
  nav.querySelectorAll('[data-id]').forEach(btn => btn.onclick = () => navigate(+btn.dataset.id))
  draw()
  const current = nav.querySelector('[aria-current=step]')
  if (current && current.offsetParent) current.scrollIntoView({block:'nearest'})
}

let loadId = 0
export async function structure(free, editor) {
  const currentLoad = ++loadId
  $('db-name').textContent = free?'shop':'lesson'
  const holder = $('tables')
  try {
    const tables = await api('schema', {free})
    if (currentLoad !== loadId) return
    editor.setTables(tables)
    const expanded = [...holder.querySelectorAll('details[open] summary')].map(s => s.dataset.name)
    holder.innerHTML = tables.map((t,i) => `
      <div class="entity">
        <details ${(expanded.length?expanded.includes(t.name):i===0)?'open':''}>
          <summary data-name="${esc(t.name)}">${icon('ChevronDown')}${icon('Table2')}<b>${esc(t.name)}</b>
            <small>${esc(t.label)}</small></summary>
          ${t.columns.map(c => `<button class="field" data-field="${esc(c.name)}"
              title="${esc([c.label,c.keyType==='PRI'?'主键':'',c.ref?'关联 '+c.ref:'','点击插入'].filter(Boolean).join(' · '))}">
              <span class="key">${c.keyType==='PRI'?icon('KeyRound'):c.ref?icon('Link2'):''}</span>
              <span>${esc(c.name)}</span><small>${esc(c.type)}</small></button>`).join('')}
        </details>
        <button class="preview" data-preview="${i}" aria-label="预览 ${esc(t.name)}" title="预览前 50 行">${icon('Eye')}</button>
      </div>`).join('') || '<p class="empty">这个库里还没有表</p>'
    holder.querySelectorAll('.field').forEach(b => b.onclick = () => {
      $('drawer').close()
      editor.insert(b.dataset.field)
    })
    holder.querySelectorAll('.preview').forEach(b => b.onclick = async () => {
      const {name} = tables[+b.dataset.preview]
      showDialog(name + ' · 数据预览', '<div class="loading"></div>')
      try {
        const data = await api('preview', {free,table:name})
        $('modal-content').innerHTML = tableHTML(data) + '<p class="foot">预览最多显示 50 行</p>'
      } catch (e) {
        $('modal-content').innerHTML = errorBox(e)
        draw()
      }
    })
  } catch (e) {
    holder.innerHTML = errorBox(e)
  }
  draw()
}

export function drawer() {
  const box = $('drawer')
  $('close-drawer').onclick = () => box.close()
  for (const id of ['catalog','structure']) {
    const trigger = $(id==='catalog'?'show-catalog':'show-schema')
    trigger.onclick = () => {
      const element = $(id), mark = document.createComment('aside')
      element.replaceWith(mark)
      box.append(element)
      box.onclose = () => mark.replaceWith(element)
      box.showModal()
    }
  }
  for (const dialog of [box,$('modal')]) {
    dialog.onclick = e => {
      const rect = dialog.getBoundingClientRect()
      if (e.target===dialog && (e.clientX<rect.left || e.clientX>rect.right || e.clientY<rect.top || e.clientY>rect.bottom)) dialog.close()
    }
  }
}
