import {createIcons, BookOpen, SquareTerminal, Lightbulb, RotateCcw, CircleCheck, Table2, KeyRound,
  Eye, ChevronLeft, ChevronRight, ChevronDown, Play, Database, Link2, CircleHelp, X, Code2,
  ArrowRight, List, Check, TriangleAlert, MousePointer2, FileCode2, ListTree} from 'lucide'

const icons = {BookOpen, SquareTerminal, Lightbulb, RotateCcw, CircleCheck, Table2, KeyRound,
  Eye, ChevronLeft, ChevronRight, ChevronDown, Play, Database, Link2, CircleHelp, X, Code2,
  ArrowRight, List, Check, TriangleAlert, MousePointer2, FileCode2, ListTree}
export const draw = () => createIcons({icons, nameAttr:'data-icon',attrs:{'aria-hidden':'true'}})
export const icon = name => '<i data-icon="' + name + '"></i>'
export const $ = id => document.getElementById(id)
export const pad = n => String(n).padStart(2,'0')
export const esc = text => String(text).replace(/[&<>"']/g, c => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
}[c]))
export const inline = text => esc(text).replace(/\b[a-z_][a-z_0-9.]*\b/g, s => '<code>'+s+'</code>')
export async function api(route, body) {
  const res = await fetch('/api/' + route, body === undefined ? {} :
    {method:'POST',body:JSON.stringify(body),headers:{'Content-Type':'application/json'}})
  const data = await res.json()
  if (!res.ok) throw Object.assign(Error(data.error), {detail:data.detail})
  return data
}
export function errorBox(e) {
  return '<div class="error">'+icon('TriangleAlert')+'<div>'+esc(e.message)+
    (e.detail ? '<pre>'+esc(e.detail)+'</pre>' : '')+'</div></div>'
}
export function tableHTML(result) {
  if (!result.columns) return '<p class="affected">执行成功，影响 '+result.affected+' 行</p>'
  return '<div class="grid" tabindex="0"><table><thead><tr>'+
    result.columns.map(name => '<th>'+esc(name)+'</th>').join('')+'</tr></thead><tbody>'+
    result.rows.map(row => '<tr>'+row.map(v => '<td>'+
      (v===null?'<em>NULL</em>':esc(v))+'</td>').join('')+'</tr>').join('')+
    '</tbody></table>'+(!result.rows.length?'<div class="empty">查询成功，结果为 0 行</div>':'')+'</div>'+
    (result.truncated?'<p class="affected">仅显示前 500 行，请用 LIMIT 缩小结果。</p>':'')
}
export function showDialog(title, content) {
  $('modal-title').textContent = title
  $('modal-content').innerHTML = content
  if (!$('modal').open) $('modal').showModal()
  draw()
}
export function guide() {
  showDialog('使用指南', `<article>
    <h3>第一次练习</h3>
    <p>先读题，猜一猜会返回几行、几列。第 1 题直接运行，再试着把 <code>*</code> 改成 <code>name</code>。运行快捷键是 ⌘ + Enter，Windows 和 Linux 用 Ctrl + Enter。选中代码时只运行选中部分。</p>
    <h3>怎样核对</h3>
    <p>对照「目标结果」改写 SQL。列的顺序和重复行都会核对，只有指定排序或别名的题才核对对应要求。系统按样例数据和最终结果判断，不验证你用了哪种语法。卡住时可以点提示或展开参考答案。</p>
    <h3>小店的四张表</h3>
    <p>一个顾客可以下多笔订单，一笔订单可以有多件商品。关联时从上到下看这三组字段。</p>
    <pre>customers.id  → orders.customer_id
orders.id     → order_items.order_id
products.id   → order_items.product_id</pre>
    <p>点表名旁的眼睛预览数据，点字段名插入代码。主键用钥匙表示，链接表示外键，鼠标悬停可以查看说明。编辑器内按 Esc 再按 Tab 可以移出焦点。</p>
    <h3>数据和进度保存在哪里</h3>
    <p>查询题使用只读库。写入题每次从初始数据开始，自动查看改动后的结果。自由练习使用本机 shop 库，支持多条 SQL，修改会保留。每次运行都会新建连接，事务、临时表和会话变量请一次运行完整代码。</p>
    <p>草稿和通过记录存在当前浏览器。重置代码可用撤销快捷键恢复。自由练习的「恢复数据」会删除并重建 shop 库，保留课程进度。</p>
  </article>`)
}
