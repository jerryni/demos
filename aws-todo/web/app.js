import * as auth from './auth.js';

const $ = id => document.getElementById(id);
let tasks = [], cursor = null, filter = 'active', busy = false, toastTimer;
const icons = { edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 5 4 4M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15z"/></svg>', delete: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14M10 11v6M14 11v6"/></svg>' };

function toast(text) { clearTimeout(toastTimer); $('toast').textContent = text; $('toast').hidden = false; toastTimer = setTimeout(() => { $('toast').hidden = true; }, 3500); }
function errorMessage(error) { return error.name === 'TimeoutError' ? '连接超时，请稍后重试。' : error.name === 'TypeError' ? '网络连接异常，请检查网络后重试。' : error.message; }
function showError(error) { $('list-error').textContent = errorMessage(error); $('list-error').hidden = false; if (!auth.isSignedIn()) showLogin(); }
function showLogin() {
  $('todo-view').hidden = true; $('top-actions').hidden = true; $('login-view').hidden = false; $('boot-view').hidden = true; $('password').value = '';
  $('login-heading').textContent = '把小事，放在这里。'; $('login-intro').textContent = '登录你的私人清单，慢慢完成每一件小事。'; $('username-field').hidden = false; $('password-label').textContent = '密码'; $('password').autocomplete = 'current-password'; $('password').minLength = 1;
  $('confirm-field').hidden = true; $('confirm-password').required = false; $('confirm-password').value = ''; $('password-hint').hidden = true; $('login-button').textContent = '登录';
}
function showApp() { $('login-view').hidden = true; $('todo-view').hidden = false; $('top-actions').hidden = false; $('boot-view').hidden = true; }

function render() {
  $('task-list').replaceChildren();
  $('active-count').textContent = tasks.filter(task => !task.done).length;
  const visible = tasks.filter(task => filter === 'all' || (filter === 'done' ? task.done : !task.done)).sort((a, b) => Number(a.done) - Number(b.done) || b.createdAt.localeCompare(a.createdAt));
  for (const task of visible) $('task-list').append(taskRow(task));
  $('empty-state').hidden = visible.length > 0 || busy;
  const empty = filter === 'done' ? ['慢慢来，每一步都算数。', '完成的待办会收纳在这里。'] : tasks.length ? ['都处理好了。', '给自己一点休息的时间吧。'] : ['给今天留一点轻松。', '写下第一件想做的事，从小事开始。'];
  $('empty-heading').textContent = empty[0]; $('empty-description').textContent = empty[1];
  $('load-more').hidden = !cursor;
  $('summary').textContent = tasks.length ? `${tasks.filter(t => t.done).length} 件已完成 · ${tasks.filter(t => !t.done).length} 件待处理${cursor ? '（已加载）' : ''}` : '所有修改都会自动保存';
}

function taskRow(task) {
  const row = document.createElement('li'); row.className = `task-row${task.done ? ' completed' : ''}`; row.dataset.id = task.id;
  const check = document.createElement('input'); check.type = 'checkbox'; check.className = 'task-check'; check.checked = task.done; check.setAttribute('aria-label', `${task.done ? '恢复' : '完成'}：${task.title}`);
  check.addEventListener('change', async () => { check.disabled = true; try { const result = await mutate(task, { done: check.checked }); tasks = tasks.map(t => t.id === task.id ? result.task : t); render(); toast(check.checked ? '又完成了一件小事。' : '已恢复为待处理'); } catch (error) { check.checked = task.done; showError(error); } finally { check.disabled = false; } });
  const content = document.createElement('div'); content.className = 'task-content';
  const text = document.createElement('span'); text.className = 'task-title'; text.textContent = task.title;
  const date = document.createElement('span'); date.className = 'task-date'; date.textContent = new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric' }).format(new Date(task.createdAt)) + ' 添加';
  content.append(text, date);
  const actions = document.createElement('div'); actions.className = 'task-actions';
  for (const [action, label] of [['edit', '编辑'], ['delete', '删除']]) {
    const button = document.createElement('button'); button.type = 'button'; button.className = `icon-button ${action}`; button.setAttribute('aria-label', `${label}：${task.title}`); button.title = label; button.innerHTML = icons[action];
    button.addEventListener('click', () => action === 'edit' ? editTask(task, row, content, actions) : deleteTask(task, button)); actions.append(button);
  }
  row.append(check, content, actions); return row;
}

async function mutate(task, changes) { $('list-error').hidden = true; $('sync-text').textContent = '保存中'; try { const result = await auth.request(`/api/tasks/${task.id}`, { method: 'PATCH', body: { ...changes, version: task.version } }); $('sync-text').textContent = '已同步'; return result; } catch (error) { $('sync-text').textContent = '尚未保存'; throw error; } }

function editTask(task, row, content, actions) {
  if (row.querySelector('.edit-input')) return;
  actions.hidden = true;
  const form = document.createElement('form'), input = document.createElement('input'); input.className = 'edit-input'; input.value = task.title; input.maxLength = 160; input.required = true; input.setAttribute('aria-label', '编辑待办内容');
  const controls = document.createElement('div'); controls.className = 'edit-actions';
  const save = document.createElement('button'); save.type = 'submit'; save.className = 'text-button'; save.textContent = '保存';
  const cancel = document.createElement('button'); cancel.type = 'button'; cancel.className = 'text-button'; cancel.textContent = '取消'; cancel.addEventListener('click', render);
  controls.append(save, cancel); form.append(input, controls); content.replaceChildren(form); input.focus(); input.select();
  input.addEventListener('keydown', event => { if (event.key === 'Escape') render(); });
  form.addEventListener('submit', async event => { event.preventDefault(); save.disabled = true; try { const result = await mutate(task, { title: input.value.trim() }); tasks = tasks.map(t => t.id === task.id ? result.task : t); render(); toast('修改已保存'); } catch (error) { showError(error); save.disabled = false; } });
}

async function deleteTask(task, trigger) {
  $('delete-description').textContent = task.title;
  const dialog = $('delete-dialog'); dialog.returnValue = ''; dialog.showModal();
  dialog.addEventListener('close', async () => {
    if (dialog.returnValue !== 'delete') return;
    trigger.disabled = true;
    try { await auth.request(`/api/tasks/${task.id}`, { method: 'DELETE', body: { version: task.version } }); tasks = tasks.filter(t => t.id !== task.id); render(); toast('已删除待办'); $('new-task').focus(); }
    catch (error) { trigger.disabled = false; showError(error); }
  }, { once: true });
}

async function load(more = false) {
  if (busy) return;
  busy = true; $('list-loading').hidden = more || tasks.length > 0; $('empty-state').hidden = true; $('list-error').hidden = true; $('refresh-button').disabled = true; $('load-more').disabled = true;
  try {
    const result = await auth.request('/api/tasks' + (more && cursor ? '?cursor=' + encodeURIComponent(cursor) : ''));
    tasks = more ? [...tasks, ...result.tasks.filter(task => !tasks.some(existing => existing.id === task.id))] : result.tasks;
    cursor = result.cursor;
  } catch (error) { showError(error); }
  finally { busy = false; $('list-loading').hidden = true; $('refresh-button').disabled = false; $('load-more').disabled = false; render(); }
}

$('login-form').addEventListener('submit', async event => {
  event.preventDefault(); $('login-error').hidden = true; $('login-button').disabled = true;
  try {
    if (auth.needsPassword()) {
      if ($('password').value !== $('confirm-password').value) throw new Error('两次输入的新密码不一致。');
      await auth.setPassword($('password').value);
    } else if (!await auth.signIn($('username').value.trim(), $('password').value)) {
      $('login-heading').textContent = '设置你的密码。'; $('login-intro').textContent = '第一次登录，请换成只有你知道的密码。'; $('username-field').hidden = true; $('password-label').textContent = '新密码'; $('password').autocomplete = 'new-password'; $('password').minLength = 12; $('password').value = ''; $('confirm-field').hidden = false; $('confirm-password').required = true; $('password-hint').hidden = false; $('login-button').textContent = '保存并登录'; $('password').focus(); return;
    }
    $('password').value = ''; $('confirm-password').value = ''; showApp(); await load();
  } catch (error) { $('login-error').textContent = errorMessage(error); $('login-error').hidden = false; }
  finally { $('login-button').disabled = false; }
});

$('add-form').addEventListener('submit', async event => {
  event.preventDefault(); const input = $('new-task'), value = input.value.trim(); if (!value) return;
  $('add-button').disabled = true; $('list-error').hidden = true;
  try { const result = await auth.request('/api/tasks', { method: 'POST', body: { id: crypto.randomUUID(), title: value } }); tasks.unshift(result.task); input.value = ''; selectFilter('active'); toast('小事已记下'); input.focus(); }
  catch (error) { showError(error); }
  finally { $('add-button').disabled = false; }
});

function selectFilter(value) { filter = value; document.querySelectorAll('[data-filter]').forEach(button => { const selected = button.dataset.filter === value; button.classList.toggle('selected', selected); button.setAttribute('aria-pressed', String(selected)); }); render(); }
document.querySelectorAll('[data-filter]').forEach(button => button.addEventListener('click', () => selectFilter(button.dataset.filter)));
$('refresh-button').addEventListener('click', () => load()); $('load-more').addEventListener('click', () => load(true));
$('logout-button').addEventListener('click', async () => { try { await auth.signOut(); } catch { /* Local session is still cleared if the network is unavailable. */ } location.reload(); });
$('export-button').addEventListener('click', async () => {
  $('export-button').disabled = true;
  try {
    const exported = []; let next;
    do { const page = await auth.request('/api/export' + (next ? '?cursor=' + encodeURIComponent(next) : '')); exported.push(...page.tasks); next = page.cursor; } while (next);
    const blob = new Blob([JSON.stringify({ format: 'little-things-v1', exportedAt: new Date().toISOString(), tasks: exported }, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob), link = document.createElement('a'); link.href = url; link.download = `小事-${new Date().toISOString().slice(0, 10)}.json`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000); toast('清单已导出');
  } catch (error) { showError(error); }
  finally { $('export-button').disabled = false; }
});

$('today-label').textContent = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric', weekday: 'long' }).format(new Date());
try { const config = await auth.configure(); $('local-label').hidden = !config.local; if (auth.isSignedIn()) { showApp(); await load(); } else showLogin(); }
catch (error) { showLogin(); $('login-error').textContent = errorMessage(error); $('login-error').hidden = false; $('login-button').disabled = true; }
