import { test, expect } from '@playwright/test';

for (const width of [320, 768, 1024, 1440]) {
  test(`待办完整流程与响应式布局 ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const errors = []; page.on('pageerror', error => errors.push(error.message));
    await page.goto('/');
    await expect(page.getByRole('heading', { name: '我的待办.' })).toBeVisible();
    const title = `测试小事 ${width}`;
    await page.getByRole('textbox', { name: '新增待办' }).fill(title);
    await page.getByRole('button', { name: '添加' }).click();
    await expect(page.locator('.task-title', { hasText: title })).toBeVisible();
    await page.getByRole('button', { name: `编辑：${title}`, exact: true }).click();
    await page.getByRole('textbox', { name: '编辑待办内容' }).fill(title + ' 已修改');
    await page.getByRole('button', { name: '保存', exact: true }).click();
    await expect(page.locator('.task-title', { hasText: title + ' 已修改' })).toBeVisible();
    await page.reload();
    await expect(page.locator('.task-title', { hasText: title + ' 已修改' })).toBeVisible();
    await page.getByRole('checkbox', { name: `完成：${title} 已修改` }).check();
    await page.getByRole('button', { name: '已完成', exact: true }).click();
    await expect(page.locator('.task-row.completed', { hasText: title })).toBeVisible();
    const download = page.waitForEvent('download');
    await page.getByRole('button', { name: '导出', exact: true }).click();
    expect((await download).suggestedFilename()).toMatch(/小事-.*\.json/);
    await page.getByRole('button', { name: `删除：${title} 已修改` }).click();
    await page.getByRole('button', { name: '删除', exact: true }).click();
    await expect(page.locator('.task-title', { hasText: title })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });
}

test('用户文本按文本渲染，网络失败保留输入', async ({ page }) => {
  await page.goto('/');
  const payload = '<img src=x onerror="alert(1)">';
  await page.getByRole('textbox', { name: '新增待办' }).fill(payload);
  await page.getByRole('button', { name: '添加' }).click();
  await expect(page.locator('.task-title', { hasText: payload })).toBeVisible();
  await expect(page.locator('.task-title img')).toHaveCount(0);
  await page.route('**/api/tasks', route => route.request().method() === 'POST' ? route.abort() : route.continue());
  await page.getByRole('textbox', { name: '新增待办' }).fill('不能丢失的输入');
  await page.getByRole('button', { name: '添加' }).click();
  await expect(page.getByRole('textbox', { name: '新增待办' })).toHaveValue('不能丢失的输入');
  await expect(page.getByRole('alert')).toContainText('网络连接异常');
});
