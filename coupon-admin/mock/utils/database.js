const fs = require("node:fs");
const path = require("node:path");
const { seedCampaigns } = require("./campaign");
const { seedCenter } = require("./center");
const { seedLedger } = require("./ledger");
const { seedCoupons } = require("../seed");

/**
 * 这个本地练习只运行一个 Node 进程，数据量也很小，故使用同步文件读写。
 * 每次修改都在一个同步调用里完成「读 → 校验 → 写」，中间不等待网络或定时器，
 * 避免两次同时到达的保存请求读取同一份旧数据，最后一次写入覆盖另一次修改。
 * 这里的目录可以被测试替换成临时目录，测试时不会碰到开发用的优惠券。
 */
function createDatabase(directory) {
  fs.mkdirSync(directory, { recursive: true });

  // 文件名只来自固定的表名，绝不把用户提交的 id 或关键字拼进文件路径。
  function table(name, initialRows) {
    const file = path.join(directory, name + ".json");

    function read() {
      const rows = JSON.parse(fs.readFileSync(file, "utf8"));
      // 格式损坏时把错误交给 Express，不能用初始数据悄悄覆盖原文件。
      if (!Array.isArray(rows))
        throw new Error(name + ".json の内容は配列で指定してください");
      return rows;
    }

    function write(rows) {
      // 先完整写入同目录下的临时文件，再原子替换。写入失败时旧数据仍然可读。
      const temp = file + ".tmp";
      fs.writeFileSync(temp, JSON.stringify(rows, null, 2) + "\n", {
        mode: 0o600,
      });
      fs.renameSync(temp, file);
    }

    // 仅文件不存在时初始化。即使删除了最后一张券，重启后也应保留空数组。
    if (!fs.existsSync(file)) write(initialRows());
    return { read, write };
  }

  const coupons = table("coupons", seedCoupons);
  const campaigns = table("campaign-config", () =>
    seedCampaigns(coupons.read()),
  );
  return {
    coupons,
    campaigns,
    // 活动表不再存一份 couponIds。唯一的关联字段是模板上的 campaignId。
    // 本地单进程内同步保存两张表，第二次写入失败时把活动恢复到之前的内容。
    saveCampaigns(next, templates) {
      if (!templates) {
        campaigns.write(next);
        return;
      }
      const before = campaigns.read();
      campaigns.write(next);
      try {
        coupons.write(templates);
      } catch (error) {
        campaigns.write(before);
        throw error;
      }
    },
    // 把每次领取及关联订单存入一条记录，发券、作废与核销各自只需一次原子写入。
    ledger: table("user-coupons", () => seedLedger(coupons.read())),
    center: table("coupon-center", () => seedCenter(coupons.read())),
    sessions: table("sessions", () => []),
  };
}

module.exports = { createDatabase };
