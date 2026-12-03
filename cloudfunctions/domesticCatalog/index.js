const { randomBytes } = require('crypto')
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const db = cloud.database()
const products = db.collection('domesticProducts')
const PAGE_SIZE = 20
const CATEGORIES = [
  { id: 'large', name: '大折扇' },
  { id: 'wooden', name: '木扇' },
  { id: 'bamboo', name: '竹扇' },
  { id: 'plastic', name: '塑料折扇' },
  { id: 'lace', name: '蕾丝扇' },
  { id: 'paddle', name: '团扇与板扇' },
  { id: 'other-fans', name: '其他手扇' }
]
const STATUSES = ['draft', 'published', 'archived']
const UNITS = ['把', '件', '套', '个', '袋']
const ID_PATTERN = /^cn-[a-z0-9-]{4,48}$/

function canManage(openid) {
  const admins = (process.env.CATALOG_ADMINS || '').split(',').map((value) => value.trim())
  return !!openid && admins.includes(openid)
}

function publicProduct(product) {
  const { _id, name, desc, categoryId, cover, gallery, priceFen, unit, isHot, isNew, specs } = product
  return {
    id: _id, name, desc, categoryId, cover, gallery, unit, isHot, isNew,
    priceMin: priceFen / 100,
    colors: [],
    specs: Array.isArray(specs) ? specs : []
  }
}

function cleanString(value, maxLength) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : ''
}

function validImage(value) {
  return typeof value === 'string' && value.length <= 1024 &&
    (/^https:\/\/[^\s]+$/i.test(value) || /^cloud:\/\/[^\s]+$/.test(value))
}

function cleanProduct(input) {
  const gallery = Array.isArray(input.gallery) ? [...new Set(input.gallery)] : []
  if (gallery.length > 12 || gallery.some((image) => !validImage(image))) {
    throw new Error('图片最多 12 张，请使用 HTTPS 图片或云存储图片')
  }
  if (!CATEGORIES.some((item) => item.id === input.categoryId) || !UNITS.includes(input.unit)) {
    throw new Error('请选择商品分类和单位')
  }
  const priceFen = input.priceFen === null ? null : input.priceFen
  if (priceFen !== null && (!Number.isSafeInteger(priceFen) || priceFen < 1 || priceFen > 100000000)) {
    throw new Error('人民币价格须在 0.01 至 1,000,000 元之间')
  }
  const name = cleanString(input.name, 80)
  if (!name) throw new Error('请填写中文商品名称')
  const specs = Array.isArray(input.specs) ? input.specs.slice(0, 20)
    .map((item) => ({ label: cleanString(item?.label, 30), value: cleanString(item?.value, 120) }))
    .filter((item) => item.label && item.value) : []
  return {
    name,
    desc: cleanString(input.desc, 3000),
    categoryId: input.categoryId,
    unit: input.unit,
    gallery,
    cover: gallery[0] || '',
    priceFen,
    specs,
    isHot: input.isHot === true,
    isNew: input.isNew === true
  }
}

function readyToPublish(product) {
  return product.name && product.desc && product.cover && product.priceFen > 0
}

async function listProducts(event, manage) {
  const where = {}
  if (!manage) where.status = 'published'
  if (manage && STATUSES.includes(event.status)) where.status = event.status
  if (CATEGORIES.some(({ id }) => id === event.categoryId)) where.categoryId = event.categoryId
  else if (!manage) where.categoryId = db.command.in(CATEGORIES.map(({ id }) => id))
  if (event.hot === true) where.isHot = true
  if (event.isNew === true) where.isNew = true
  const keyword = cleanString(event.keyword, 80)
  if (keyword) where.name = db.RegExp({ regexp: keyword.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), options: 'i' })
  const offset = Number.isSafeInteger(event.offset) && event.offset > 0 ? event.offset : 0
  const query = products.where(where)
  const [page, count] = await Promise.all([
    query.orderBy('_id', 'asc').skip(offset).limit(PAGE_SIZE).get(),
    query.count()
  ])
  return {
    code: 0,
    products: manage ? page.data : page.data.map(publicProduct),
    hasMore: offset + page.data.length < count.total,
    total: count.total
  }
}

async function saveProduct(event) {
  const { id, revision, product } = event
  if (!product || typeof product !== 'object') return { code: 1, msg: '缺少商品内容' }
  let data
  try {
    data = cleanProduct(product)
  } catch (error) {
    return { code: 1, msg: error.message }
  }
  data.updatedAt = db.serverDate()
  if (!id) {
    const newId = 'cn-' + randomBytes(8).toString('hex')
    await products.add({ data: { ...data, _id: newId, status: 'draft', revision: 0, createdAt: db.serverDate() } })
    return { code: 0, id: newId }
  }
  if (!ID_PATTERN.test(id) || !Number.isSafeInteger(revision)) return { code: 1, msg: '商品参数不正确' }
  const where = { _id: id, revision }
  if (!readyToPublish(data)) where.status = db.command.neq('published')
  const result = await products.where(where).update({ data: { ...data, revision: revision + 1 } })
  return result.stats.updated ? { code: 0, id } :
    { code: 1, msg: '商品有更新，或该在售商品缺少描述、主图或人民币价格。请刷新后重试' }
}

async function changeStatus(event) {
  const { id, revision, status } = event
  if (!ID_PATTERN.test(id) || !Number.isSafeInteger(revision) || !['published', 'archived'].includes(status)) {
    return { code: 1, msg: '商品状态参数不正确' }
  }
  const found = await products.where({ _id: id, revision }).limit(1).get()
  const product = found.data[0]
  if (!product) return { code: 1, msg: '商品已有更新，请刷新后重试' }
  if (status === 'published' && !readyToPublish(product)) {
    return { code: 1, msg: '请先补齐中文名称、描述、主图和人民币价格' }
  }
  const result = await products.where({ _id: id, revision }).update({
    data: { status, revision: revision + 1, updatedAt: db.serverDate() }
  })
  return result.stats.updated ? { code: 0 } : { code: 1, msg: '商品已有更新，请刷新后重试' }
}

exports.main = async (event = {}) => {
  const { action } = event
  if (action === 'categories') return { code: 0, categories: CATEGORIES, units: UNITS }
  if (action === 'list') return listProducts(event, false)
  if (action === 'detail') {
    if (!ID_PATTERN.test(event.id)) return { code: 0, product: null }
    const found = await products.where({
      _id: event.id, status: 'published', categoryId: db.command.in(CATEGORIES.map(({ id }) => id))
    }).limit(1).get()
    return { code: 0, product: found.data.length ? publicProduct(found.data[0]) : null }
  }
  const { OPENID: openid } = cloud.getWXContext()
  const authorized = canManage(openid)
  if (action === 'access') return { code: 0, authorized, openid: openid || '' }
  if (!authorized) return { code: 1, msg: '当前微信账号没有商品管理权限' }
  if (action === 'manageList') return listProducts(event, true)
  if (action === 'save') return saveProduct(event)
  if (action === 'status') return changeStatus(event)
  return { code: 1, msg: '未知商品操作' }
}
