// 除注明排序、别名的题目外，按列顺序和完整的行集合（含重复行）核对。
export const chapters = []
export const lessons = []
function chapter(title) {
  chapters.push(title)
}
function task(topic, title, prompt, note, hint, starter, answer, options = {}) {
  lessons.push({ id: lessons.length + 1, chapter: chapters.length - 1,
    topic, title, prompt, note, hint, starter, answer, ...options })
}
const ordered = { ordered: true }
const customers = 'SELECT *\nFROM customers;'
const products = 'SELECT *\nFROM products;'
const orders = 'SELECT *\nFROM orders;'

chapter('认识查询')
task('SELECT · FROM', '查看所有顾客',
  '小店刚开通会员系统。查询 customers 表里的所有顾客，保留全部字段。',
  'SELECT 决定看哪些列，FROM 指定从哪张表读取。星号 * 代表所有列。',
  '第一条 SQL 已经写好，直接点「运行 SQL」。看到 12 行后，把 * 换成 name 再运行，看看有什么变化。',
  customers, customers)
task('SELECT', '只看姓名和城市',
  '从 customers 取出顾客姓名 name 和所在城市 city，按这个顺序显示两列。',
  '一行代表一位顾客。只想看其中几个字段，就在 SELECT 后用英文逗号隔开列名。',
  '把星号换成 name, city。最后一个字段后面不用加逗号。',
  customers, 'SELECT name, city\nFROM customers;')
task('AS', '给列起中文名',
  '从 products 取出 name 和 price，依次把列名显示为「商品」和「单价」。',
  'AS 给查询结果中的列起别名，原表的字段名会保留。',
  '在 name 后加 AS 商品。用相同的写法给 price 起别名。',
  'SELECT name, price\nFROM products;', 'SELECT name AS 商品, price AS 单价\nFROM products;', { aliases: true })
task('DISTINCT', '顾客来自哪些城市',
  '列出 customers 中的 city，每座城市只出现一次。',
  'DISTINCT 按选中的全部字段去重。只选 city 时，住在同一城市的顾客会合并成一行。',
  '在 SELECT 和 city 之间加 DISTINCT，暂时别选 name。',
  'SELECT city\nFROM customers;', 'SELECT DISTINCT city\nFROM customers;')
task('表达式 · ROUND', '计算八折价',
  '查询 products 的商品名和打八折后的价格，保留两位小数。',
  '可以在 SELECT 里直接做计算。ROUND(数值, 2) 会把结果四舍五入到两位小数。',
  '八折是原价乘 0.8。把 price * 0.8 放进 ROUND 的第一个参数。',
  'SELECT name, price\nFROM products;', 'SELECT name, ROUND(price * 0.8, 2) AS 折后价\nFROM products;')

chapter('筛选与排序')
task('WHERE', '找出上海顾客',
  '从 customers 查询住在上海的顾客，只返回 name 和 city。',
  'WHERE 按条件保留行。SQL 中判断相等用一个等号，字符串用英文单引号包起来。',
  "在 FROM customers 后加一行 WHERE city = '上海'，分号移到末尾。",
  'SELECT name, city\nFROM customers;', "SELECT name, city\nFROM customers\nWHERE city = '上海';")
task('AND · BETWEEN', '筛选有货的商品',
  '查询所有单价在 20 到 30 元之间（含两端）且库存大于 0 的商品。返回 name、price、stock。',
  'BETWEEN a AND b 包含两端。多个条件要同时成立时，用 AND 连接。',
  '用 price BETWEEN 20 AND 30 筛选价格，再用 AND stock > 0 排除缺货商品。',
  products, 'SELECT name, price, stock\nFROM products\nWHERE price BETWEEN 20 AND 30 AND stock > 0;')
task('IN · OR', '筛选两个城市的会员',
  '找出杭州或上海的非普通会员。依次返回 name、city 和 tier。',
  'IN 可以一次匹配多个值。用 OR 代替 IN 时，先用括号把两个城市的条件括起来，再加 AND。',
  "试试 city IN ('杭州', '上海')，再用 tier <> '普通' 排除普通会员。",
  customers, "SELECT name, city, tier\nFROM customers\nWHERE city IN ('杭州', '上海') AND tier <> '普通';")
task('LIKE', '搜索含有拿铁的商品',
  '从 products 查出名字里含有「拿铁」的商品，只返回 name。',
  'LIKE 做模式匹配。百分号 % 匹配任意长度的字符，下划线 _ 只匹配一个字符。',
  "把 % 放在「拿铁」两边，就允许前后还有别的字。写成 LIKE '%拿铁%'。",
  products, "SELECT name\nFROM products\nWHERE name LIKE '%拿铁%';")
task('IS NULL', '找出没有推荐人的顾客',
  '查询 customers 中没有推荐人的顾客，返回 id 和 name。',
  'NULL 表示缺少值。用 IS NULL 判断空值，用 IS NOT NULL 判断有值。',
  '对 referrer_id 使用 IS NULL。写成 = NULL 无法筛出这些行。',
  customers, 'SELECT id, name\nFROM customers\nWHERE referrer_id IS NULL;')
task('ORDER BY · LIMIT', '最贵的三件商品',
  '从 products 取价格最高的 3 件商品，按价格从高到低显示 name 和 price。同价时按 id 升序。',
  'ORDER BY 后用 DESC 降序、ASC 升序。排好序后，LIMIT 3 只取最前面三行。',
  '按 price DESC, id ASC 排序。把 LIMIT 写在 ORDER BY 后面。',
  'SELECT name, price\nFROM products;', 'SELECT name, price\nFROM products\nORDER BY price DESC, id ASC\nLIMIT 3;', ordered)

chapter('函数与分组')
task('CONCAT · CHAR_LENGTH', '制作顾客标签',
  '返回两列。第一列把姓名和城市拼成「林晓雨（上海）」这样的标签，第二列统计姓名字数。使用中文全角括号。',
  'CONCAT 按顺序拼接字符串。CHAR_LENGTH 统计字符数，LENGTH 统计字节数。试试对中文姓名分别使用两者。',
  "写成 CONCAT(name, '（', city, '）')，第二列用 CHAR_LENGTH(name)。",
  'SELECT name, city FROM customers;', "SELECT CONCAT(name, '（', city, '）') AS 标签, CHAR_LENGTH(name) AS 字数\nFROM customers;")
task('COUNT', '数一数推荐注册人数',
  '对 customers 返回一行，第一列为顾客总数，第二列为有推荐人的顾客数。',
  'COUNT(*) 统计所有行，COUNT(列名) 只数这列有值的行。',
  '把 COUNT(*) 和 COUNT(referrer_id) 放在同一个 SELECT 中。',
  customers, 'SELECT COUNT(*) AS 总人数, COUNT(referrer_id) AS 有推荐人\nFROM customers;')
task('GROUP BY · AVG', '每类商品的平均价',
  '按 category 分组，依次返回分类、商品数量和平均价（四舍五入到两位小数）。',
  'GROUP BY 会把分类相同的商品放进一组。COUNT 和 AVG 分别在每个组内计算。',
  '在 FROM 后加 GROUP BY category，在 SELECT 里使用 COUNT(*) 和 ROUND(AVG(price), 2)。',
  products, 'SELECT category, COUNT(*) AS 数量, ROUND(AVG(price), 2) AS 均价\nFROM products\nGROUP BY category;')
task('WHERE · HAVING', '找出复购顾客',
  '找出至少有两笔已付款订单的顾客。返回 customer_id 和已付款订单数。',
  'WHERE 在分组前过滤订单，HAVING 在分组后过滤统计结果。',
  "先 WHERE status = '已付款'，按 customer_id 分组，再 HAVING COUNT(*) >= 2。",
  orders, "SELECT customer_id, COUNT(*) AS 订单数\nFROM orders\nWHERE status = '已付款'\nGROUP BY customer_id\nHAVING COUNT(*) >= 2;")
task('SUM', '计算每笔订单的金额',
  '使用 order_items 计算每笔订单的总价。返回 order_id 和总价，包含所有订单状态。',
  '每条明细的金额是数量乘以成交单价。先逐行相乘，再用 SUM 汇总到订单。',
  '在 SELECT 中写 SUM(quantity * unit_price)，按 order_id 分组。商品的现价可能已经变了。',
  'SELECT * FROM order_items;', 'SELECT order_id, SUM(quantity * unit_price) AS 总价\nFROM order_items\nGROUP BY order_id;')
task('日期范围 · DATE_FORMAT', '按月看订单量',
  '统计 2025 年第一季度各月的已付款订单数，按月份升序返回月份（如 2025-01）和笔数。',
  '筛选带时间的日期时，用「大于等于开始日、小于下一期首日」能保留最后一天的所有时刻。',
  "用 DATE_FORMAT(ordered_at, '%Y-%m') AS 月份，再按月份分组、排序。时间范围从 1 月 1 日到 4 月 1 日之前。",
  orders, "SELECT DATE_FORMAT(ordered_at, '%Y-%m') AS 月份, COUNT(*) AS 笔数\nFROM orders\nWHERE status = '已付款'\n  AND ordered_at >= '2025-01-01' AND ordered_at < '2025-04-01'\nGROUP BY 月份\nORDER BY 月份;", ordered)
task('CASE WHEN', '标记库存状态',
  '返回商品名和库存状态。0 件为「售罄」，1 到 9 件为「紧张」，其余为「充足」。',
  'CASE 从上往下判断，遇到第一个成立的 WHEN 就返回对应的 THEN 值，最后用 ELSE 兜底。',
  '先判断 stock = 0，再判断 stock < 10，用 END 结束 CASE。',
  'SELECT name, stock FROM products;', "SELECT name,\n  CASE WHEN stock = 0 THEN '售罄'\n       WHEN stock < 10 THEN '紧张'\n       ELSE '充足' END AS 库存状态\nFROM products;")

chapter('多表关联')
task('INNER JOIN', '谁下了这笔订单',
  '列出每笔订单的订单编号、顾客姓名和订单状态。使用 orders 和 customers。',
  'JOIN 用 ON 指定两张表如何匹配。两边都有 id 时，用表别名加点号说明取哪一边。',
  '给 orders 起别名 o，给 customers 起别名 c。连接条件是 o.customer_id = c.id。',
  'SELECT o.id, o.customer_id, o.status\nFROM orders AS o;', 'SELECT o.id, c.name, o.status\nFROM orders AS o\nJOIN customers AS c ON o.customer_id = c.id;')
task('LEFT JOIN', '谁还没下过单',
  '列出从未下过单的顾客编号和姓名。待付款和已取消的订单也算下过单。',
  'LEFT JOIN 保留左表所有行。找不到匹配的订单时，订单那边的各列都显示 NULL。',
  '从 customers 出发，左连接 orders。用 WHERE o.id IS NULL 保留没有匹配的顾客。',
  'SELECT c.id, c.name\nFROM customers c;', 'SELECT c.id, c.name\nFROM customers c\nLEFT JOIN orders o ON o.customer_id = c.id\nWHERE o.id IS NULL;')
task('自连接 · COALESCE', '查看推荐关系',
  '列出所有顾客的姓名和推荐人姓名。没有推荐人时，第二列显示「自主注册」。',
  '同一张表可以用两个别名分别表示顾客和推荐人。COALESCE 从左到右返回第一个非空值。',
  '用 c.referrer_id = r.id 做左连接，再写 COALESCE(r.name, \'自主注册\')。',
  'SELECT c.name, c.referrer_id\nFROM customers c;', "SELECT c.name, COALESCE(r.name, '自主注册') AS 推荐人\nFROM customers c\nLEFT JOIN customers r ON c.referrer_id = r.id;")
task('LEFT JOIN · COUNT', '每人的付款笔数',
  '保留全部顾客，依次返回顾客编号、姓名、已付款订单数。没付过款的显示 0。',
  '把右表的付款条件放在 ON 里，没匹配到付款订单的顾客也会留下来。COUNT(o.id) 会跳过空值。',
  '试着先用 WHERE 筛付款订单，再把条件移到 ON 后用 AND 连接。对比两次结果的行数。',
  'SELECT c.id, c.name, o.status\nFROM customers c\nLEFT JOIN orders o ON o.customer_id = c.id;', "SELECT c.id, c.name, COUNT(o.id) AS 付款笔数\nFROM customers c\nLEFT JOIN orders o ON o.customer_id = c.id AND o.status = '已付款'\nGROUP BY c.id, c.name;")
task('三表关联', '顾客消费榜',
  '按消费额降序列出付过款的顾客编号、姓名和累计消费额。同额按顾客编号升序。',
  '从顾客找到订单，再从订单找到明细。每一行明细按当时的成交单价计算。',
  '按 c.id, c.name 分组，累计 i.quantity * i.unit_price。只统计「已付款」。',
  'SELECT c.name, o.id\nFROM customers c\nJOIN orders o ON c.id = o.customer_id;', "SELECT c.id, c.name, SUM(i.quantity * i.unit_price) AS 消费额\nFROM customers c\nJOIN orders o ON c.id = o.customer_id\nJOIN order_items i ON i.order_id = o.id\nWHERE o.status = '已付款'\nGROUP BY c.id, c.name\nORDER BY 消费额 DESC, c.id;", ordered)

chapter('子查询与集合')
task('标量子查询', '找出高于均价的商品',
  '返回价格严格高于全店商品平均价的商品名和价格。',
  '子查询可以先算出一个值，外层 WHERE 再用它做比较，这样价格变化时不用手算均价。',
  '先单独运行 SELECT AVG(price) FROM products，再把它放进 price > (...)。',
  'SELECT AVG(price) FROM products;', 'SELECT name, price\nFROM products\nWHERE price > (SELECT AVG(price) FROM products);')
task('IN 子查询', '给买过拿铁的顾客发券',
  '查出买过海盐拿铁（商品编号 1）且已付款的顾客姓名，每位顾客只出现一次。',
  '子查询可以返回一列编号，外层用 IN 判断顾客编号是否在其中。重复的编号不会重复匹配外层顾客。',
  '在子查询中把订单和明细连接起来，取出符合条件的 customer_id。',
  'SELECT name FROM customers;', "SELECT name\nFROM customers\nWHERE id IN (\n  SELECT o.customer_id FROM orders o\n  JOIN order_items i ON i.order_id = o.id\n  WHERE o.status = '已付款' AND i.product_id = 1\n);")
task('NOT EXISTS', '找出从未被订购的商品',
  '返回没有出现在任何订单明细里的商品编号和商品名，不考虑订单状态。',
  '相关子查询可以引用外层当前行。只要内层没有找到任何一行，NOT EXISTS 就成立。',
  '对每个商品 p 检查明细中是否存在 i.product_id = p.id。内层用 SELECT 1 就足够。',
  'SELECT p.id, p.name FROM products p;', 'SELECT p.id, p.name\nFROM products p\nWHERE NOT EXISTS (\n  SELECT 1 FROM order_items i WHERE i.product_id = p.id\n);')
task('UNION · UNION ALL', '整理服务城市名单',
  '把现有顾客城市和两座计划开店的城市「南京」「上海」合并成一列，每座城市只保留一行。',
  'UNION 纵向合并列数相同的结果，默认去重。换成 UNION ALL 会保留重复行。',
  "SELECT '南京' 可以直接产生一行。用两个 UNION 把三份结果连在一起。",
  'SELECT city FROM customers;', "SELECT city FROM customers\nUNION SELECT '南京'\nUNION SELECT '上海';")

chapter('进阶数据分析')
task('WITH · CTE', '平均每单花多少钱',
  '先计算每笔已付款订单的金额，再返回一行一列的平均订单金额，保留两位小数。',
  'WITH 给中间查询结果命名。先把一行一件商品的明细汇总成一行一笔订单，再对订单求平均。',
  'WITH totals AS (...) 后面接 SELECT ROUND(AVG(amount), 2) FROM totals。先确认 totals 每个订单只有一行。',
  "SELECT o.id, i.quantity, i.unit_price\nFROM orders o JOIN order_items i ON o.id = i.order_id\nWHERE o.status = '已付款';", "WITH totals AS (\n  SELECT o.id, SUM(i.quantity * i.unit_price) AS amount\n  FROM orders o JOIN order_items i ON o.id = i.order_id\n  WHERE o.status = '已付款'\n  GROUP BY o.id\n)\nSELECT ROUND(AVG(amount), 2) AS 平均客单价 FROM totals;")
task('ROW_NUMBER', '每类最贵的两件商品',
  '每个分类取价格最高的两件商品，同价优先编号小的。返回 category、name、price 和组内序号（从 1 开始）。',
  '窗口函数保留原有行。PARTITION BY 划分窗口，窗口内的 ORDER BY 决定编号的顺序。',
  '先在 WITH 中用 ROW_NUMBER() OVER (PARTITION BY category ORDER BY price DESC, id) AS rn，再在外层筛选 rn <= 2。',
  'SELECT category, name, price FROM products;', 'WITH ranked AS (\n  SELECT category, name, price,\n    ROW_NUMBER() OVER (PARTITION BY category ORDER BY price DESC, id) AS rn\n  FROM products\n)\nSELECT category, name, price, rn FROM ranked WHERE rn <= 2;')
task('DENSE_RANK', '同价并列排名',
  '对全部商品按价格从高到低排名。同价同名次，下一个名次连续。返回 name、price 和排名。',
  'DENSE_RANK 让同价商品并列，名次连续。对比 RANK 和 ROW_NUMBER，观察同为 22 元的两件商品。',
  '窗口里只按 price DESC 排序。加 id 会破坏并列条件。',
  'SELECT name, price FROM products;', 'SELECT name, price, DENSE_RANK() OVER (ORDER BY price DESC) AS 名次\nFROM products;')
task('SUM OVER', '按时间累计销售额',
  '按下单时间升序，依次返回已付款订单编号、本单金额和截至该单的累计销售额。同一时间按订单编号升序。',
  'SUM 搭配 OVER 可以边走边加。窗口内的顺序决定累加过程，外层 ORDER BY 决定最终显示顺序。',
  '先按订单求 amount，再用 SUM(amount) OVER (ORDER BY ordered_at, id ROWS UNBOUNDED PRECEDING)。',
  "SELECT id, ordered_at FROM orders WHERE status = '已付款';", "WITH totals AS (\n  SELECT o.id, o.ordered_at, SUM(i.quantity * i.unit_price) AS amount\n  FROM orders o JOIN order_items i ON i.order_id = o.id\n  WHERE o.status = '已付款' GROUP BY o.id, o.ordered_at\n)\nSELECT id, amount,\n  SUM(amount) OVER (ORDER BY ordered_at, id ROWS UNBOUNDED PRECEDING) AS 累计\nFROM totals ORDER BY ordered_at, id;", ordered)

chapter('增删改与事务')
// 写入题执行完毕后，从新连接检查已提交的库状态。参考 SQL 也走同一流程。
function writeTask(topic, title, prompt, note, hint, starter, answer, check) {
  task(topic, title, prompt, note, hint, starter, answer, { check, ordered: true })
}
const catalog = 'SELECT id, name, category, price, stock FROM products ORDER BY id'
writeTask('INSERT', '上架一件新品',
  '往 products 新增「青柠苏打」，分类为「茶饮」，单价 16 元，库存 25 件。让数据库自动分配编号。',
  'INSERT INTO 指定表和列，VALUES 按列的顺序给值。自增主键 id 可以省略。运行后核对完整商品表。',
  '列名按 name, category, price, stock 排列。文字加单引号，数字可以直接写。',
  'INSERT INTO products (name, category, price, stock)\nVALUES (\'\', \'\', 0, 0);', "INSERT INTO products (name, category, price, stock)\nVALUES ('青柠苏打', '茶饮', 16, 25);", catalog)
writeTask('UPDATE', '给冰美式补货',
  '只给编号为 2 的商品增加 10 件库存。保留其他商品和字段的原值。',
  'UPDATE 用 SET 赋值，WHERE 限定修改范围。先运行 SELECT 确认命中了正确的商品，再改写成 UPDATE。',
  '把查询改成 UPDATE products SET stock = stock + 10，保留原来的 WHERE 条件。',
  'SELECT * FROM products WHERE id = 2;', 'UPDATE products\nSET stock = stock + 10\nWHERE id = 2;', catalog)
writeTask('DELETE', '撤下未售出的礼盒',
  '删除 products 中编号为 13 的挂耳咖啡礼盒，保留其他商品。',
  'DELETE 删除整行。删除前先用相同条件查询。被订单明细引用的商品受到外键保护。',
  '确认查询只返回一件商品，再把 SELECT * 换成 DELETE。不要漏掉 WHERE。',
  'SELECT * FROM products WHERE id = 13;', 'DELETE FROM products WHERE id = 13;', catalog)
writeTask('START TRANSACTION · ROLLBACK', '撤销一次错误补货',
  '先给 2 号商品增加 100 件，撤销这次操作，再正确增加 3 件。运行整段，最终只多 3 件。',
  '事务把多条操作放在一起。ROLLBACK 撤销未提交的修改，COMMIT 确认提交。题目按最终保存的数据核对。',
  '在前两行后写 ROLLBACK，再开一个事务，增加 3 件并 COMMIT。所有语句一次运行。',
  'START TRANSACTION;\nUPDATE products SET stock = stock + 100 WHERE id = 2;\n', 'START TRANSACTION;\nUPDATE products SET stock = stock + 100 WHERE id = 2;\nROLLBACK;\n\nSTART TRANSACTION;\nUPDATE products SET stock = stock + 3 WHERE id = 2;\nCOMMIT;', catalog)
writeTask('COMMIT', '确认付款并扣库存',
  '用一个事务把 1021 号订单改为「已付款」，并把该订单中唯一的商品（11 号）库存减 1。提交后核对订单状态和库存。',
  '相关的两次修改放进同一事务，完成后统一提交。本练习用固定订单演示，请把完整事务一起运行。',
  'START TRANSACTION 之后写两条带 WHERE 的 UPDATE，最后写 COMMIT。',
  'START TRANSACTION;\n\nCOMMIT;', "START TRANSACTION;\nUPDATE orders SET status = '已付款' WHERE id = 1021;\nUPDATE products SET stock = stock - 1 WHERE id = 11;\nCOMMIT;", 'SELECT o.id AS 订单号, o.status AS 状态, p.id AS 商品号, p.stock AS 库存 FROM orders o JOIN order_items i ON o.id=i.order_id JOIN products p ON i.product_id=p.id ORDER BY o.id, p.id')

chapter('表结构与索引')
function columns(table) {
  return "SELECT column_name AS 字段, column_type AS 类型, is_nullable AS 可为空, column_key AS 键, extra AS 其他 FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = '" + table + "' ORDER BY ordinal_position"
}
writeTask('CREATE TABLE', '新建收藏夹表',
  '创建 favorites 表，依次包含自增主键 id、必填的 customer_id 和 product_id。三列都用 INT。',
  '建表时声明每一列的名字和类型。PRIMARY KEY 标识唯一行，AUTO_INCREMENT 自动编号，NOT NULL 表示必填。',
  '第一列写 id INT PRIMARY KEY AUTO_INCREMENT，后两列都写成 列名 INT NOT NULL。',
  'CREATE TABLE favorites (\n  id INT\n);', 'CREATE TABLE favorites (\n  id INT PRIMARY KEY AUTO_INCREMENT,\n  customer_id INT NOT NULL,\n  product_id INT NOT NULL\n);', columns('favorites'))
writeTask('ALTER TABLE', '增加顾客备注',
  '在 customers 表末尾新增一个可为空的备注字段 remark，类型是 VARCHAR(100)。',
  'ALTER TABLE 改变已有表的结构。ADD COLUMN 添加一列，已有顾客的备注默认留空。',
  '在 ALTER TABLE customers 后接 ADD COLUMN、列名、类型。可以显式写 NULL。',
  'DESCRIBE customers;', 'ALTER TABLE customers\nADD COLUMN remark VARCHAR(100) NULL;', columns('customers'))
writeTask('CREATE INDEX', '为订单查询建联合索引',
  '在 orders 表创建普通联合索引 idx_status_time，先放 status，再放 ordered_at，核对索引的两列顺序。',
  '索引可以加快部分查询，也会带来写入和存储开销。这里模拟按状态筛选再按时间查找订单。',
  '语法为 CREATE INDEX 索引名 ON 表名 (列1, 列2)。可以到自由练习区用 EXPLAIN 观察查询计划。',
  'SHOW INDEX FROM orders;', 'CREATE INDEX idx_status_time ON orders (status, ordered_at);', "SELECT index_name AS 索引名, seq_in_index AS 顺序, column_name AS 字段, non_unique AS 允许重复 FROM information_schema.statistics WHERE table_schema = DATABASE() AND table_name = 'orders' AND index_name = 'idx_status_time' ORDER BY seq_in_index")
writeTask('CREATE VIEW', '保存常用的付款查询',
  '创建视图 paid_orders，依次包含已付款订单的 id、customer_id、ordered_at 三列。',
  '视图保存一个查询定义。下次可以直接从 paid_orders 里查数据。运行后会读取视图中的内容。',
  '在 SELECT 前加 CREATE VIEW paid_orders AS，再用 WHERE 保留已付款订单。',
  'SELECT id, customer_id, ordered_at FROM orders;', "CREATE VIEW paid_orders AS\nSELECT id, customer_id, ordered_at\nFROM orders\nWHERE status = '已付款';", 'SELECT * FROM paid_orders ORDER BY id')
