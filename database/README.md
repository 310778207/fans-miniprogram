# 云数据库集合设计（开通云开发后创建）

在开发者工具「云开发 → 数据库」里创建以下 5 个集合，字段与 `data/mock.js` 保持一致。
`banners/categories/products` 由控制台维护、**客户端直接查询**，权限必须是
「所有用户可读，仅创建者可读写」——若设成「仅创建者可读写」，控制台导入的数据没有
`_openid`，用户端一条都查不到，首页/列表会空白；
`inquiries` 读写都走云函数（submitInquiry / adminInquiries），设「仅管理端可读写」；
`orders` 由 createOrder 云函数写入并带 `_openid`，用户端只查自己的单，设「仅创建者可读写」。

| 集合 | 用途 | 权限 |
|---|---|---|
| banners | 首页轮播 | 所有用户可读，仅创建者可读写 |
| categories | 产品分类 | 所有用户可读，仅创建者可读写 |
| products | 产品 | 所有用户可读，仅创建者可读写 |
| inquiries | 询盘留言（submitInquiry 写入） | 仅管理端可读写 |
| orders | 零售订单（createOrder 写入含 _openid；adminOrders 供商家管理/发货） | 仅创建者可读写 |

> 购物车和收货地址簿保存在客户端本地存储，不需要建集合；
> 订单创建时会把地址快照写进订单，所以地址簿放本地即可。

## 1. banners — 首页轮播

首页默认加载随小程序打包的六张轮播图。需要在云数据库控制台管理轮播时，在
`config/index.js` 中开启 `useCloudBanners`，首页会按 `sort` 升序读取最多六张图。

```json
{
  "_id": "b1",
  "image": "https://<你的CDN>/banner1.png",
  "link": "",            // 可选，点击跳转的小程序页面路径
  "sort": 1
}
```

## 2. categories — 产品分类

```json
{
  "_id": "c01",
  "id": "c01",
  "name": "木扇",
  "cover": "https://<你的CDN>/c01.png",
  "sort": 1
}
```

## 3. products — 产品

```json
{
  "_id": "doc自动生成",
  "id": "p01",                       // 与 mock.js 中一致，详情页按它查询
  "name": "大红婚礼折扇 10寸绸布扇",
  "categoryId": "c01",
  "priceMin": 3.5,
  "priceMax": 6.8,
  "cover": "https://<你的CDN>/p01_1.png",
  "gallery": ["https://<你的CDN>/p01_1.png", "https://<你的CDN>/p01_2.png"],
  "colors": ["大红", "玫红", "金色", "黑色"],
  "specs": [
    { "label": "尺寸", "value": "10寸（约33cm）" },
    { "label": "材质", "value": "竹骨 + 绸布扇面" },
    { "label": "起订量", "value": "现货 1 件起批" }
  ],
  "sales": 326,
  "isHot": true,
  "isNew": false,
  "desc": "……"
}
```

> 注意：`起订量` 的 spec 里第一个数字会被详情页解析为最小起订数量。

## 4. inquiries — 询盘（由云函数写入，控制台查看/跟进）

```json
{
  "_id": "doc自动生成",
  "name": "张先生",
  "phone": "13800000000",
  "wechat": "",
  "email": "",
  "message": "需要定制木扇 1000 把，印 LOGO",
  "productName": "复古木质香木扇（颜色：原木色，数量：500）",
  "from": "miniprogram",
  "status": "new",                    // new / followed / closed
  "createdAt": "serverDate"
}
```

## 5. orders — 零售订单（createOrder 云函数写入，权限「仅创建者可读写」）

```json
{
  "_id": "doc自动生成",
  "_openid": "买家openid（createOrder 写入）",
  "id": "O1690000000000123",          // 订单号 = 微信支付 outTradeNo
  "status": "pending_payment",        // pending_payment/paid/shipped/completed/cancelled
  "items": [
    { "productId": "p01", "name": "…", "cover": "…", "color": "大红", "price": 3.5, "quantity": 20 }
  ],
  "totalAmount": 70,                  // 服务端按 products.priceMin 重算
  "shippingFee": 0,
  "address": { "name": "…", "phone": "…", "region": "…", "detail": "…" },
  "remark": "",
  "createdAt": "serverDate",
  "paidAt": "payCallback 写入",
  "trackingNo": "adminOrders 发货时写入（快递单号）",
  "shippedAt": "adminOrders 发货时写入",
  "completedAt": "确认收货写入"
}
```

发货操作：商家在小程序「我的 → 商家入口 → 订单」对待发货订单点「发货」并填快递单号，
由 adminOrders 云函数以管理权限写入 `status: shipped` / `trackingNo` / `shippedAt`。
orders 集合保持「仅创建者可读写」即可——买家只看自己的单，商家端读写都走云函数。

## 快速导入

也可以直接在控制台「导入」下面 3 个 JSON 文件快速建好演示数据（每行一个 JSON 对象）：

- `database/banners.json`
- `database/categories.json`
- `database/products.json`

（导入后记得把 `config/index.js` 的 `useCloud` 改为 `true`，并填上 `cloudEnv` 环境 ID）

## 国内商品库

微信云数据库的 `domesticProducts` 保存国内商品标题、描述、分类、图集、人民币价格和上架状态。价格以分为单位，导入的待定价商品填 `null` 并保存为 `draft`。来自阿里国际站的货号和链接放在 `source` 中，商家可在编辑商品时查看来源。

- 集合权限选「无权限 [ADMINONLY]」。通过 `domesticCatalog` 云函数读取在售商品，并受理商家操作。
- 在「商家入口 → 商品管理」点击「复制我的管理编号」。管理员微信编号写入云函数的 `CATALOG_ADMINS` 环境变量，多个编号用英文逗号隔开。商家从小程序里新增商品、改中文描述、改价、上传图片和上下架。
- [首批四款商品草稿](./domestic-products.json) 已在现有环境导入。首次导入到其他环境时选 Insert，商品编号相同的记录只保留一条。
- 准备好首批在售商品后，部署支持国内商品的 `createOrder`，再把买家端的 `useDomesticCatalog` 切到 `true` 并发布小程序。正式切换时将订单云函数的 `DOMESTIC_CATALOG_ONLY` 设为 `true`，这样旧目录购物车里的商品会提示重新选购。
