-- 在空的练习库执行。订单金额用下单时的 unit_price 计算。
SET NAMES utf8mb4;

CREATE TABLE customers (
  id INT PRIMARY KEY AUTO_INCREMENT COMMENT '顾客编号',
  name VARCHAR(30) NOT NULL COMMENT '姓名',
  city VARCHAR(20) NOT NULL COMMENT '所在城市',
  tier VARCHAR(10) NOT NULL DEFAULT '普通' COMMENT '会员等级',
  joined_at DATE NOT NULL COMMENT '注册日期',
  referrer_id INT COMMENT '推荐人编号',
  FOREIGN KEY (referrer_id) REFERENCES customers(id)
) COMMENT='顾客';

CREATE TABLE products (
  id INT PRIMARY KEY AUTO_INCREMENT COMMENT '商品编号',
  name VARCHAR(40) NOT NULL COMMENT '商品名称',
  category VARCHAR(20) NOT NULL COMMENT '商品分类',
  price DECIMAL(8,2) NOT NULL COMMENT '当前单价（元）',
  stock INT NOT NULL DEFAULT 0 COMMENT '库存数量',
  CHECK (price >= 0),
  CHECK (stock >= 0)
) COMMENT='商品';

CREATE TABLE orders (
  id INT PRIMARY KEY AUTO_INCREMENT COMMENT '订单编号',
  customer_id INT NOT NULL COMMENT '顾客编号',
  status ENUM('待付款','已付款','已取消') NOT NULL COMMENT '订单状态',
  ordered_at DATETIME NOT NULL COMMENT '下单时间',
  FOREIGN KEY (customer_id) REFERENCES customers(id)
) COMMENT='订单';

CREATE TABLE order_items (
  order_id INT NOT NULL COMMENT '订单编号',
  product_id INT NOT NULL COMMENT '商品编号',
  quantity INT NOT NULL COMMENT '购买数量',
  unit_price DECIMAL(8,2) NOT NULL COMMENT '下单时单价（元）',
  PRIMARY KEY (order_id, product_id),
  FOREIGN KEY (order_id) REFERENCES orders(id),
  FOREIGN KEY (product_id) REFERENCES products(id),
  CHECK (quantity > 0),
  CHECK (unit_price >= 0)
) COMMENT='订单明细';

INSERT INTO customers (id, name, city, tier, joined_at, referrer_id) VALUES
(1,'林晓雨','上海','金卡','2024-08-16',NULL),
(2,'周明','杭州','银卡','2024-09-03',NULL),
(3,'陈小满','上海','普通','2024-11-21',1),
(4,'许星河','成都','金卡','2024-12-06',NULL),
(5,'吴桐','北京','普通','2025-01-05',2),
(6,'孙悦','杭州','银卡','2025-01-18',2),
(7,'周小禾','深圳','普通','2025-02-01',NULL),
(8,'张宇','成都','银卡','2025-02-14',4),
(9,'林远','上海','金卡','2025-02-22',3),
(10,'唐可','北京','普通','2025-03-06',5),
(11,'李晨','深圳','普通','2025-03-18',NULL),
(12,'罗文','苏州','普通','2025-04-01',1);

INSERT INTO products (id, name, category, price, stock) VALUES
(1,'海盐拿铁','咖啡',28,34),
(2,'冰美式','咖啡',20,56),
(3,'燕麦拿铁','咖啡',30,16),
(4,'手冲咖啡','咖啡',36,8),
(5,'抹茶生乳卷','甜点',26,9),
(6,'巴斯克蛋糕','甜点',32,0),
(7,'柠檬挞','甜点',22,12),
(8,'桂花乌龙','茶饮',22,24),
(9,'蜜桃红茶','茶饮',24,0),
(10,'冷萃茶','茶饮',18,32),
(11,'帆布袋','周边',48,10),
(12,'陶瓷杯','周边',68,5),
(13,'挂耳咖啡礼盒','周边',88,6),
(14,'巧克力曲奇','甜点',18,11);

INSERT INTO orders (id, customer_id, status, ordered_at) VALUES
(1001,1,'已付款','2025-01-02 08:20:00'),
(1002,2,'已付款','2025-01-04 13:36:00'),
(1003,1,'已取消','2025-01-07 10:08:00'),
(1004,4,'已付款','2025-01-12 16:42:00'),
(1005,3,'已付款','2025-01-21 09:01:00'),
(1006,5,'已付款','2025-01-31 23:59:59'),
(1007,6,'已付款','2025-02-01 00:00:00'),
(1008,1,'已付款','2025-02-06 10:30:00'),
(1009,4,'已付款','2025-02-09 12:45:00'),
(1010,7,'已取消','2025-02-14 18:00:00'),
(1011,8,'已付款','2025-02-16 08:55:00'),
(1012,2,'已付款','2025-02-25 15:08:00'),
(1013,9,'已付款','2025-03-01 09:12:00'),
(1014,1,'已付款','2025-03-05 14:32:00'),
(1015,3,'已付款','2025-03-06 11:21:00'),
(1016,10,'待付款','2025-03-11 20:17:00'),
(1017,5,'已取消','2025-03-16 10:55:00'),
(1018,4,'已付款','2025-03-19 08:26:00'),
(1019,6,'已付款','2025-03-21 16:05:00'),
(1020,9,'已付款','2025-03-28 17:50:00'),
(1021,8,'待付款','2025-04-01 09:01:00'),
(1022,1,'已付款','2025-04-02 12:12:00'),
(1023,2,'已付款','2025-04-04 17:43:00'),
(1024,7,'待付款','2025-04-05 13:50:00');

INSERT INTO order_items (order_id, product_id, quantity, unit_price) VALUES
(1001,1,2,26),(1001,5,1,26),
(1002,2,1,18),(1002,6,1,32),
(1003,12,1,68),
(1004,3,2,30),(1004,11,1,48),
(1005,8,1,22),(1005,7,2,22),
(1006,2,3,18),
(1007,1,1,28),(1007,3,1,30),
(1008,4,1,36),(1008,12,2,68),
(1009,6,2,32),(1009,9,1,24),
(1010,5,2,26),(1010,3,2,30),
(1011,10,2,18),
(1012,2,2,20),(1012,7,1,22),
(1013,11,1,48),(1013,1,1,28),(1013,6,1,32),
(1014,3,1,30),(1014,5,1,26),
(1015,8,2,22),
(1016,9,1,24),(1016,12,1,68),
(1017,4,1,36),
(1018,4,2,36),(1018,7,3,22),
(1019,8,1,22),(1019,10,2,18),
(1020,1,2,28),(1020,2,1,20),
(1021,11,1,48),
(1022,5,1,26),(1022,6,1,32),(1022,2,2,20),
(1023,4,1,36),(1023,10,1,18),
(1024,8,1,22);
