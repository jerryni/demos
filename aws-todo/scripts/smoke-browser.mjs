import fs from 'node:fs';
import assert from 'node:assert/strict';
import { chromium, expect as baseExpect } from '@playwright/test';
import { AwsClient } from 'aws4fetch';

const { deployment: d, users } = JSON.parse(fs.readFileSync('.local/smoke-users.json', 'utf8'));
const expect = baseExpect.configure({ timeout: 20000 });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
const errors = [];
page.on('pageerror', e => errors.push(e.message));
const key = 'little-things-session-v1';
async function signer(page) {
  const session = await page.evaluate(key => JSON.parse(sessionStorage.getItem(key)), key);
  const logins = { [`cognito-idp.${d.Region}.amazonaws.com/${d.UserPoolId}`]: session.IdToken };
  async function identity(op, body) {
    const r = await fetch(`https://cognito-identity.${d.Region}.amazonaws.com/`, { method: 'POST', headers: { 'Content-Type': 'application/x-amz-json-1.1', 'X-Amz-Target': 'AWSCognitoIdentityService.' + op }, body: JSON.stringify(body) });
    assert.equal(r.status, 200, 'Cognito identity request failed');
    return r.json();
  }
  const id = await identity('GetId', { IdentityPoolId: d.IdentityPoolId, Logins: logins });
  const { Credentials: c } = await identity('GetCredentialsForIdentity', { IdentityId: id.IdentityId, Logins: logins });
  const client = new AwsClient({ accessKeyId: c.AccessKeyId, secretAccessKey: c.SecretKey, sessionToken: c.SessionToken, region: d.Region, service: 'lambda', retries: 0 });
  return (path, method = 'GET', body, token = session.AccessToken) => client.fetch(d.ApiUrl.replace(/\/$/, '') + path, { method, headers: { 'content-type': 'application/json', 'x-app-access-token': token }, ...(body ? { body: JSON.stringify(body) } : {}) });
}

try {
  assert.equal((await fetch(d.ApiUrl + 'api/tasks')).status, 403, 'Unsigned API access must be denied');
  const response = await page.goto(d.WebsiteUrl);
  assert.equal(response.status(), 200);
  assert.match(response.headers()['content-security-policy'], /default-src 'self'/);
  await expect(page.getByRole('button', { name: '登录', exact: true })).toBeVisible();
  await page.screenshot({ path: '.local/live-login.png', fullPage: true });
  await page.getByLabel('用户名', { exact: true }).fill(users[0].username);
  await page.getByLabel('密码', { exact: true }).fill(users[0].temporaryPassword);
  await page.getByRole('button', { name: '登录', exact: true }).click();
  await expect(page.getByRole('heading', { name: '设置你的密码。' })).toBeVisible();
  await page.getByLabel('新密码', { exact: true }).fill(users[0].password);
  await page.getByLabel('确认新密码', { exact: true }).fill(users[0].password);
  await page.getByRole('button', { name: '保存并登录' }).click();
  await expect(page.getByRole('heading', { name: '我的待办.' })).toBeVisible();
  await expect(page.locator('#list-loading')).toBeHidden();
  await expect(page.locator('#list-error')).toBeHidden();
  const title = '云端验证：记录一件小事';
  await page.getByRole('textbox', { name: '新增待办' }).fill(title);
  await page.getByRole('button', { name: '添加' }).click();
  await expect(page.locator('.task-title', { hasText: title })).toBeVisible();
  await page.reload();
  await expect(page.locator('.task-title', { hasText: title })).toBeVisible();
  const a = await signer(page);
  let task = (await (await a('/api/tasks')).json()).tasks[0];
  assert.ok(task.id);
  assert.equal((await a('/api/tasks', 'GET', undefined, 'invalid-token')).status, 401);

  const second = await browser.newPage();
  await second.goto(d.WebsiteUrl);
  await second.getByLabel('用户名', { exact: true }).fill(users[1].username);
  await second.getByLabel('密码', { exact: true }).fill(users[1].password);
  await second.getByRole('button', { name: '登录', exact: true }).click();
  await expect(second.getByRole('heading', { name: '我的待办.' })).toBeVisible();
  await expect(second.locator('#list-loading')).toBeHidden();
  const b = await signer(second);
  assert.deepEqual((await (await b('/api/tasks')).json()).tasks, []);
  assert.equal((await b('/api/tasks/' + task.id, 'PATCH', { version: task.version, title: 'forbidden' })).status, 409);
  assert.equal((await b('/api/tasks/' + task.id, 'DELETE', { version: task.version })).status, 409);
  await second.close();

  await page.getByRole('button', { name: '编辑：' + title, exact: true }).click();
  await page.getByRole('textbox', { name: '编辑待办内容' }).fill(title + ' 已修改');
  await page.getByRole('button', { name: '保存', exact: true }).click();
  await expect(page.locator('.task-title', { hasText: title + ' 已修改' })).toBeVisible();
  const completedRequest = page.waitForResponse(response => response.url().includes('/api/tasks/') && response.request().method() === 'PATCH' && response.request().postDataJSON()?.done === true);
  await page.getByRole('checkbox', { name: '完成：' + title + ' 已修改' }).check();
  const completedResponse = await completedRequest;
  assert.equal(completedResponse.status(), 200);
  const requestId = await completedResponse.headerValue('x-request-id');
  assert.match(requestId || '', /^[a-f0-9-]{36}$/);
  fs.writeFileSync('.local/smoke-request.json', JSON.stringify({ requestId, method: 'PATCH', path: '/api/tasks/{id}', statusCode: 200 }), { mode: 0o600 });
  await page.getByRole('button', { name: '已完成', exact: true }).click();
  await expect(page.locator('.task-row.completed')).toHaveCount(1);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: '导出', exact: true }).click();
  const downloaded = await download;
  const exported = JSON.parse(fs.readFileSync(await downloaded.path(), 'utf8'));
  assert.equal(exported.tasks[0].title, title + ' 已修改');
  await downloaded.delete();
  await page.screenshot({ path: '.local/live-tasks.png', fullPage: true });

  // Force only the local expiry timestamp to exercise the real Lite refresh flow.
  await page.evaluate(key => { const s = JSON.parse(sessionStorage.getItem(key)); s.expiresAt = 0; sessionStorage.setItem(key, JSON.stringify(s)); }, key);
  await page.reload();
  await expect(page.getByRole('heading', { name: '我的待办.' })).toBeVisible();
  await expect(page.locator('#list-loading')).toBeHidden();
  await expect(page.locator('#list-error')).toBeHidden();
  await page.getByRole('button', { name: '已完成', exact: true }).click();
  await expect(page.locator('.task-row.completed')).toHaveCount(1);
  const refreshedSigner = await signer(page);
  assert.equal((await refreshedSigner('/api/tasks')).status, 200);
  await page.getByRole('button', { name: '删除：' + title + ' 已修改', exact: true }).click();
  await page.getByRole('button', { name: '删除', exact: true }).click();
  await expect(page.locator('.task-title')).toHaveCount(0);
  await page.getByRole('button', { name: '退出', exact: true }).click();
  await expect(page.getByRole('button', { name: '登录', exact: true })).toBeVisible();
  assert.equal((await refreshedSigner('/api/tasks')).status, 401, 'Logged-out tokens must be rejected');
  assert.deepEqual(errors, []);
  console.log('Cloud smoke passed: HTTPS, IAM denial, first login, CRUD, persistence, export, cross-user isolation, Lite refresh, token revocation.');
} finally {
  await browser.close();
}
