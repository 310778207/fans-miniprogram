const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

/**
 * 创建订单云函数。
 * 订单价格由服务端从商品库重新读取。国内商品仅允许购买已上架商品。
 * 订单写入 _openid，配合「仅创建者可读写」权限，用户只能看到自己的订单。
 *
 * 入参：{ items: [{ productId, color, quantity }], address: {name,phone,region,detail}, remark }
 * 返回：{ code: 0, order: { id, totalAmount } } 或 { code: 1, msg }
 */
function genOrderId() {
  return 'O' + Date.now() + Math.floor(Math.random() * 900 + 100)
}

exports.main = async (event) => {
  const { items = [], address, remark } = event
  const wxContext = cloud.getWXContext()
  const openid = wxContext.OPENID
  if (!openid) return { code: 1, msg: '用户身份获取失败' }
  if (!address || !address.name || !address.phone || !address.region || !address.detail) {
    return { code: 1, msg: '缺少收货地址' }
  }
  if (!items.length) return { code: 1, msg: '订单不能为空' }
  if (!/^1[3-9]\d{9}$/.test(String(address.phone))) {
    return { code: 1, msg: '收货人手机号不正确' }
  }

  const db = cloud.database()
  const _ = db.command

  // 服务端重算价格：按 id 批量取商品
  const ids = [...new Set(items.map((i) => i.productId))]
  const domesticIds = ids.filter((id) => /^cn-/.test(id))
  const legacyIds = ids.filter((id) => !/^cn-/.test(id))
  if (legacyIds.length && process.env.DOMESTIC_CATALOG_ONLY === 'true') {
    return { code: 1, msg: '购物车有旧目录商品，请移除后重新选购' }
  }
  if (ids.length > 100) return { code: 1, msg: '一次最多结算 100 款商品' }
  const [legacy, domestic] = await Promise.all([
    legacyIds.length ? db.collection('products').where({ id: _.in(legacyIds) }).limit(100).get() : { data: [] },
    domesticIds.length ? db.collection('domesticProducts')
      .where({ _id: _.in(domesticIds), status: 'published' }).limit(100).get() : { data: [] }
  ])
  const byId = new Map(legacy.data.map((product) => [product.id, product]))
  for (const product of domestic.data) {
    if (Number.isSafeInteger(product.priceFen) && product.priceFen > 0) {
      byId.set(product._id, { ...product, id: product._id, priceMin: product.priceFen / 100 })
    }
  }

  const detailed = []
  for (const it of items) {
    const p = byId.get(it.productId)
    if (!p) return { code: 1, msg: '商品不存在或已下架：' + it.productId }
    const qty = parseInt(it.quantity, 10)
    if (!qty || qty < 1 || qty > 10000) return { code: 1, msg: '购买数量不合法' }
    if (p.priceFen && it.expectedPriceFen !== p.priceFen) {
      return {
        code: 1,
        msg: '商品价格已更新，请核对后重新提交',
        priceChange: { id: p.id, priceFen: p.priceFen }
      }
    }
    // 零售价 = 价格区间下限（与前端购物车快照口径一致）
    detailed.push({
      productId: p.id,
      name: p.name,
      cover: p.cover,
      color: String(it.color || '').slice(0, 50),
      price: p.priceMin,
      quantity: qty
    })
  }

  const totalCents = detailed.reduce((s, i) => s + Math.round(i.price * 100) * i.quantity, 0)
  const id = genOrderId()

  await db.collection('orders').add({
    data: {
      _openid: openid,
      id,
      status: 'pending_payment',
      items: detailed,
      totalAmount: totalCents / 100,
      shippingFee: 0,
      address: {
        name: String(address.name).slice(0, 50),
        phone: String(address.phone),
        region: String(address.region).slice(0, 100),
        detail: String(address.detail).slice(0, 200)
      },
      remark: String(remark || '').slice(0, 200),
      createdAt: db.serverDate()
    }
  })

  return { code: 0, order: { id, totalAmount: totalCents / 100 } }
}
