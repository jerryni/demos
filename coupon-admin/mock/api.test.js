const test = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createApp } = require("./server");

// 用真正的 HTTP 请求测试接口，每个用例都有自己的临时目录和随机端口。
// 只关闭模拟延迟，认证、参数校验和 JSON 读写与 npm start 保持一致。
async function setup(t) {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), "coupon-mock-"));
  let server;
  async function start() {
    server = createApp({ dataDir, simulateDelay: false }).listen(
      0,
      "127.0.0.1",
    );
    await once(server, "listening");
  }
  async function stop() {
    server.closeIdleConnections();
    await new Promise((resolve) => server.close(resolve));
  }
  await start();
  t.after(async () => {
    await stop();
    fs.rmSync(dataDir, { recursive: true, force: true });
  });

  async function request(method, route, { token, body, status = 200 } = {}) {
    const url = "http://127.0.0.1:" + server.address().port + "/api" + route;
    const headers = { "Content-Type": "application/json" };
    if (token) headers.Authorization = "Bearer " + token;
    const res = await fetch(url, {
      method,
      headers,
      body: JSON.stringify(body),
    });
    const json = await res.json();
    assert.equal(res.status, status, method + " " + route);
    assert.equal(json.code, status);
    if (status >= 400) {
      assert.equal(json.data, null);
      assert.ok(json.message);
    }
    return json.data;
  }
  const login = () =>
    request("POST", "/auth/login", {
      body: { username: "admin", password: "admin123", remember: true },
    });
  return {
    request,
    login,
    dataDir,
    restart: async () => {
      await stop();
      await start();
    },
  };
}

test("認証とセッションの独立性", async (t) => {
  const { request, login, dataDir } = await setup(t);
  await request("GET", "/coupons", { status: 401 });
  await request("POST", "/auth/login", {
    body: { username: "admin", password: "wrong" },
    status: 401,
  });
  const { token } = await login();
  const other = await login();
  const user = await request("GET", "/auth/profile", { token });
  assert.equal(user.username, "admin");
  assert.equal(user.password, undefined);
  await request("POST", "/auth/logout", { token });
  await request("GET", "/coupons", { token, status: 401 });
  await request("GET", "/coupons", { token: other.token });

  // 人为把另一条测试会话的到期时间设到过去，不必等七天。
  const file = path.join(dataDir, "sessions.json");
  const sessions = JSON.parse(fs.readFileSync(file, "utf8"));
  sessions[0].expiresAt = 0;
  fs.writeFileSync(file, JSON.stringify(sessions));
  await request("GET", "/auth/profile", { token: other.token, status: 401 });
});

test("ページングと絞り込み、全件出力、集計", async (t) => {
  const { request, login } = await setup(t);
  const { token } = await login();
  const get = (path) => request("GET", path, { token });
  const page = await get("/coupons?page=2&pageSize=6");
  assert.equal(page.total, 12);
  assert.equal(page.list.length, 6);
  assert.equal(page.page, 2);
  const result = await get("/coupons?keyword=welcome&type=cash&status=active");
  assert.deepEqual(
    result.list.map((coupon) => coupon.code),
    ["WELCOME20"],
  );
  const empty = await get("/coupons?keyword=該当なし");
  assert.equal(empty.total, 0);
  const stats = await get("/coupons/statistics");
  const all = await get("/coupons/export");
  assert.equal(stats.total, all.length);
  assert.equal(
    stats.claimed,
    all.reduce((sum, row) => sum + row.claimed, 0),
  );
  const cash = await get("/coupons/export?type=cash");
  assert.ok(cash.length > 6);
  assert.ok(cash.every((row) => row.type === "cash"));
  assert.equal(cash.length, stats.byType.cash);
  await request("GET", "/coupons?page=0", { token, status: 400 });
});

test("保存と削除、重複コードと一括処理の検証", async (t) => {
  const { request, login, restart } = await setup(t);
  const { token } = await login();
  const route = (method, url, body, status) =>
    request(method, url, { token, body, status });
  const original = await route("GET", "/coupons/CP1001");
  const input = { ...original, code: "test_one", name: "新規クーポン" };
  const created = await route("POST", "/coupons", input);
  assert.notEqual(created.id, original.id);
  assert.equal(created.claimed, 0);
  assert.equal(created.code, "TEST_ONE");
  await route("POST", "/coupons", { ...input, code: "TEST_ONE" }, 409);
  await route(
    "POST",
    "/coupons",
    { ...input, code: "DATE", endDate: "2026-02-30" },
    400,
  );
  await route(
    "PUT",
    "/coupons/CP1001",
    { ...original, claimed: 0, total: 1 },
    400,
  );

  const url = "/coupons/" + created.id;
  await route("PUT", url, { ...input, name: "変更後" });
  await route("PATCH", url + "/status", { enabled: false });
  await restart();
  const saved = await route("GET", url);
  assert.equal(saved.name, "変更後");
  assert.equal(saved.status, "paused");
  await route("DELETE", url);
  await route("GET", url, undefined, 404);
  const last = await route("GET", "/coupons?page=3&pageSize=6");
  assert.equal(last.page, 2);
  await route(
    "POST",
    "/coupons/batch-delete",
    { ids: ["CP1001", "missing"] },
    404,
  );
  await route("GET", "/coupons/CP1001");
  await route("POST", "/coupons/batch-delete", { ids: ["CP1001", "CP1002"] });
  assert.equal((await route("GET", "/coupons/statistics")).total, 10);
});

test("手動発行から決済までの集計と二重決済の防止", async (t) => {
  const { login, request, restart } = await setup(t);
  const { token } = await login();
  const call = (method, path, body, status = 200) =>
    request(method, path, { token, body, status });
  const post = (path, body, status) => call("POST", path, body, status);
  const get = (path) => call("GET", path);
  const { localDate } = require("./utils/date");
  const today = localDate();
  const url =
    "/analytics?start=" + today + "&end=" + today + "&campaignId=winter";
  const before = await get(url);
  const report = "/reports/coupons/CP1001?days=30";
  const initial = await get(report);
  assert.equal(initial.days.length, 30);
  assert.equal(initial.coupon.claimed, 1286);
  assert.equal(initial.coupon.used, 864);
  const body = {
    couponId: "CP1001",
    userId: "U10001",
    reason: "お問い合わせ対応",
  };
  await post("/user-coupons", { ...body, reason: " " }, 400);
  await post("/user-coupons", { ...body, couponId: "CP1006" }, 409);
  const issued = await post("/user-coupons", body);
  assert.equal(issued.phone, "090-****-0001");
  assert.equal(issued.status, "unused");
  const path = "/user-coupons/" + issued.id + "/";
  await post(path + "pay", body, 409);
  await post(path + "lock", body);
  await post(path + "void", body, 409);
  assert.equal((await post(path + "cancel", body)).status, "unused");
  await post(path + "lock", body);
  const paid = await post(path + "pay", body);
  await restart();
  await post(path + "pay", body, 409);
  assert.equal(paid.status, "used");
  const after = await get(url);
  assert.equal(after.summary.used, before.summary.used + 1);
  assert.equal(after.summary.claimed, before.summary.claimed + 1);
  assert.equal(after.summary.gmv, before.summary.gmv + paid.order.paid);
  const updated = await get(report);
  assert.equal(updated.summary.used, initial.summary.used + 1);
  assert.equal(updated.summary.claimed, initial.summary.claimed + 1);
  assert.ok(updated.logs.some((l) => l.action === "決済・利用確定"));
  const list = await get(
    "/user-coupons?couponId=CP1001&user=090-0000-0001&status=used",
  );
  assert.equal(list.list[0].id, issued.id);
  const second = await post("/user-coupons", body);
  const action = "/user-coupons/" + second.id + "/";
  await post(action + "void", body);
  const replacement = await post(action + "reissue", body);
  assert.equal(replacement.userId, second.userId);
  await post(action + "reissue", body, 409);
  const records = await get("/user-coupons?export=true&couponId=CP1001");
  assert.equal(records.length, 1289);
  assert.equal((await get("/coupons/CP1001")).claimed, records.length);
  await call(
    "GET",
    "/analytics?start=2025-12-01&end=2024-12-01",
    undefined,
    400,
  );
});

test("下書きと公開設定、対象者と取得上限", async (t) => {
  const { login, request, restart } = await setup(t);
  const { token } = await login();
  const read = () => request("GET", "/coupon-center", { token });
  const save = (action, config, version, status = 200) =>
    request("PUT", "/coupon-center/" + action, {
      token,
      body: { config, version },
      status,
    });
  const claim = (userId, status = 200) =>
    request("POST", "/coupon-center/claim", {
      token,
      body: { couponId: "CP1001", userId },
      status,
    });
  const { draft, version } = await read();
  const entry = draft.items[0];
  entry.scope = "member";
  entry.daily = 0;
  await save("draft", draft, version, 400);
  entry.daily = 1;
  const saved = await save("draft", draft, version);
  assert.equal(saved.published.items[0].scope, "all");
  assert.equal(saved.draft.items[0].scope, "member");
  await save("publish", draft, version, 409);
  const published = await save("publish", draft, saved.version);
  await restart();
  assert.equal((await read()).published.items[0].scope, "member");
  await claim("U10001", 409);
  const result = await claim("U10002");
  assert.equal(result.counts.total, 1);
  assert.equal((await read()).counts["U10002-CP1001"].daily, 1);
  await claim("U10002", 409);
  entry.online = false;
  await save("publish", draft, published.version);
  await claim("U10005", 409);
  assert.equal(
    (await request("GET", "/coupons/CP1001", { token })).enabled,
    true,
  );
});

function campaignInput() {
  const { localDate } = require("./utils/date");
  const end = new Date();
  end.setDate(end.getDate() + 7);
  return {
    name: "新春コスメフェア",
    description: "ローカルテスト",
    state: "draft",
    scope: "member",
    budget: 500,
    startDate: localDate(),
    endDate: localDate(end),
    channels: ["クーポンセンター"],
    couponIds: ["CP1001"],
  };
}

test("配布条件と予算、発行済みクーポンの利用履歴", async (t) => {
  const { login, request, restart } = await setup(t);
  const { token } = await login();
  const get = (path) => request("GET", path, { token });
  const post = (path, body, status = 200) =>
    request("POST", path, { token, body, status });
  const body = campaignInput();
  const old = await get("/campaigns/winter");
  const created = await post("/campaigns", body);
  const url = "/campaigns/" + created.id;
  assert.equal(created.status, "draft");
  assert.deepEqual(created.couponIds, body.couponIds);
  assert.equal((await get("/coupons/CP1001")).campaignId, created.id);
  assert.equal((await get("/campaigns/winter")).spent, old.spent);
  assert.equal((await get("/campaigns/winter")).claimed, old.claimed);
  assert.equal(created.claimed, 0);
  const claim = (userId, status = 200) =>
    post("/coupon-center/claim", { userId, couponId: "CP1001" }, status);
  await claim("U10002", 409);
  const change = (version, state, status = 200) =>
    request("PATCH", url + "/status", {
      token,
      body: { version, state },
      status,
    });
  const live = await change(1, "online");
  assert.equal(live.status, "active");
  await claim("U10001", 409);
  await post(
    "/user-coupons",
    { userId: "U10002", couponId: "CP1001", reason: "配布経路テスト" },
    409,
  );
  const first = await claim("U10002");
  const second = await claim("U10005");
  const pay = async (id) => {
    const path = "/user-coupons/" + id + "/";
    await post(path + "lock", { reason: "注文テスト" });
    return post(path + "pay", { reason: "決済テスト" });
  };
  await pay(first.id);
  await claim("U10008", 409);
  const item = await get(url);
  assert.equal(item.spent, 500);
  assert.equal(item.used, 1);
  assert.equal(item.claimed, 2);
  const paused = await change(live.version, "offline");
  assert.equal(paused.status, "offline");
  await pay(second.id);
  await change(live.version, "online", 409);
  await restart();
  const after = await get(url);
  assert.equal(after.spent, 1000);
  assert.equal(after.used, 2);
  const analytics = await get(
    "/analytics?start=" +
      body.startDate +
      "&end=" +
      body.endDate +
      "&campaignId=" +
      created.id,
  );
  assert.equal(analytics.summary.saving, after.spent);
  assert.equal(analytics.summary.gmv, after.gmv);
  const detached = await request("PUT", url, {
    token,
    body: { ...body, state: "offline", couponIds: [], version: paused.version },
  });
  assert.deepEqual(detached.couponIds, []);
  assert.equal((await get("/coupons/CP1001")).campaignId, "");
  await request("DELETE", url + "?version=" + detached.version, {
    token,
    status: 409,
  });
  assert.equal((await get(url)).claimed, 2);
  assert.equal(after.firstClaimDate, body.startDate);
  // 模板调走甚至被删除后，支付过的优惠仍计入当时的活动。
  await request("DELETE", "/coupons/CP1001", { token });
  assert.equal((await get(url)).spent, after.spent);
  const report = await get(
    "/analytics?start=" +
      body.startDate +
      "&end=" +
      body.endDate +
      "&campaignId=" +
      created.id,
  );
  assert.equal(report.summary.saving, after.spent);
  assert.equal(report.items.find((i) => i.id === "CP1001").deleted, true);
});

test("予約公開、設定の競合、削除条件", async (t) => {
  const { request, login } = await setup(t);
  const { token } = await login();
  const form = campaignInput();
  const create = (body, status) =>
    request("POST", "/campaigns", { token, body, status });
  await request("GET", "/campaigns", { status: 401 });
  for (const patch of [
    { name: " " },
    { name: "冬のセール" },
    { channels: [] },
    { budget: -1 },
    { budget: 1.5 },
    { endDate: "2025-00-15" },
    { scope: "bad" },
    { couponIds: ["bad"] },
  ]) {
    await create(
      { ...form, ...patch },
      patch.name === "冬のセール" ? 409 : 400,
    );
  }
  await create({ ...form, owners: { CP1001: "member" } }, 409);
  const future = await create({
    ...form,
    couponIds: [],
    startDate: form.endDate,
    state: "online",
  });
  assert.equal(future.status, "scheduled");
  const url = "/campaigns/" + future.id;
  await request("DELETE", url + "?version=1", { token, status: 409 });
  const offline = await request("PATCH", url + "/status", {
    token,
    body: { version: 1, state: "offline" },
  });
  const edited = await request("PUT", url, {
    token,
    body: {
      ...form,
      name: "変更後",
      couponIds: [],
      state: "offline",
      version: offline.version,
    },
  });
  assert.equal(edited.name, "変更後");
  const original = await request("GET", "/coupons/CP1001", { token });
  assert.equal(original.campaignId, "winter");
  const coupon = await request("POST", "/coupons", {
    token,
    body: { ...original, code: "NEW25", campaignId: future.id },
  });
  const detail = await request("GET", url, { token });
  assert.deepEqual(detail.couponIds, [coupon.id]);
  await request("DELETE", url + "?version=" + detail.version, {
    token,
    status: 409,
  });
  await request("DELETE", "/coupons/" + coupon.id, { token });
  await request("DELETE", url + "?version=" + detail.version, { token });
  await request("GET", url, { token, status: 404 });
  await request("POST", "/coupons", {
    token,
    body: { ...original, code: "REMOVED", campaignId: future.id },
    status: 400,
  });
});

test("日本時間の切り替え、全角検索、円単位の割引額と入力チェック", async (t) => {
  const { request, login } = await setup(t);
  const { token } = await login();
  const { localDate } = require("./utils/date");
  const { order } = require("./utils/ledger");
  // 日本时间零点前后一秒，前后两天应采用不同的有效期和报表日期。
  assert.equal(localDate(new Date("2026-12-31T14:59:59Z")), "2026-12-31");
  assert.equal(localDate(new Date("2026-12-31T15:00:00Z")), "2027-01-01");
  const byCode = await request("GET", "/coupons?keyword=ＷＥＥＫＥＮＤ８５", {
    token,
  });
  assert.equal(byCode.total, 1);
  const coupon = byCode.list[0];
  assert.equal(coupon.name, "週末限定セール");
  assert.equal(coupon.value, 15);
  const byName = await request("GET", "/coupons?keyword=ｾｰﾙ", { token });
  assert.ok(byName.list.some((c) => c.id === coupon.id));
  const example = order(coupon, 1, new Date().toISOString());
  assert.equal(example.saving, Math.floor((example.gross * 15) / 100));
  assert.equal(example.paid + example.saving, example.gross);
  for (const patch of [
    { type: "cash", value: 10.5 },
    { minimum: 0.3 },
    { value: 0 },
    { value: 100 },
    { value: 8.5 },
  ]) {
    await request("PUT", "/coupons/" + coupon.id, {
      token,
      body: { ...coupon, ...patch },
      status: 400,
    });
  }
  // 检查服务器生成并持久化的订单，避免只改展示格式、底层仍然存有小数。
  const used = await request("GET", "/user-coupons?status=used&export=true", {
    token,
  });
  assert.ok(used.length > 0);
  for (const { order: o } of used) {
    assert.ok([o.gross, o.paid, o.saving].every(Number.isInteger));
    assert.equal(o.paid + o.saving, o.gross);
    assert.ok(o.paid >= 0);
  }
});
