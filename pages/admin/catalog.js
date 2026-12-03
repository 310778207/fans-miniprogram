const callCatalog = require('../../utils/domesticCatalog')

const FILTERS = [
  { id: 'all', name: '全部' },
  { id: 'draft', name: '草稿' },
  { id: 'published', name: '在售' },
  { id: 'archived', name: '已下架' }
]
const STATUS_LABELS = { draft: '草稿', published: '在售', archived: '已下架' }

function showError(error) {
  wx.showToast({ title: error.message || error.errMsg || '操作失败，请重试', icon: 'none' })
}

Page({
  data: {
    checked: false, authorized: false, openid: '', filters: FILTERS, filter: 'all',
    items: [], keyword: '', loading: false, error: '', hasMore: false,
    categories: [], units: [], editing: null, saving: false, uploading: false
  },

  onLoad() {
    this.checkAccess()
  },

  onPullDownRefresh() {
    const load = this.data.authorized ? this.loadList() : this.checkAccess()
    load.finally(() => wx.stopPullDownRefresh())
  },

  async checkAccess() {
    this.setData({ error: '' })
    try {
      const access = await callCatalog('access')
      this.setData({ checked: true, authorized: access.authorized, openid: access.openid })
      if (access.authorized) {
        const { categories, units } = await callCatalog('categories')
        this.setData({ categories, units })
        await this.loadList()
      }
    } catch (error) {
      this.setData({ error: error.message || '商品管理暂时无法连接' })
    }
  },

  copyOpenid() {
    wx.setClipboardData({ data: this.data.openid })
  },

  onKeyword(e) {
    this.setData({ keyword: e.detail.value })
  },

  onFilter(e) {
    this.setData({ filter: e.currentTarget.dataset.id })
    this.loadList()
  },

  async loadList(append = false) {
    if (append && (this.data.loading || !this.data.hasMore)) return
    const queryId = (this.queryId || 0) + 1
    this.queryId = queryId
    this.setData({ loading: true, error: '' })
    try {
      const { products, hasMore } = await callCatalog('manageList', {
        status: this.data.filter,
        keyword: this.data.keyword.trim(),
        offset: append ? this.data.items.length : 0
      })
      if (queryId !== this.queryId) return
      const items = products.map((product) => ({
        ...product,
        statusLabel: STATUS_LABELS[product.status],
        priceLabel: product.priceFen === null ? '待定价' : '¥' + (product.priceFen / 100).toFixed(2)
      }))
      this.setData({ items: append ? this.data.items.concat(items) : items, hasMore })
    } catch (error) {
      if (queryId === this.queryId) this.setData({ error: error.message || '商品加载失败' })
    } finally {
      if (queryId === this.queryId) this.setData({ loading: false })
    }
  },

  search() {
    this.loadList()
  },

  loadMore() {
    this.loadList(true)
  },

  openEditor(e) {
    const { categories, units, items } = this.data
    if (!categories.length || this.data.saving) return
    const item = items.find((product) => product._id === e.currentTarget.dataset.id)
    this.setData({
      editing: item || { name: '', desc: '', gallery: [], isHot: false, isNew: false, statusLabel: '新商品' },
      categoryIndex: item ? Math.max(0, categories.findIndex((category) => category.id === item.categoryId)) : 0,
      unitIndex: item ? Math.max(0, units.indexOf(item.unit)) : 0,
      priceText: item && item.priceFen !== null ? (item.priceFen / 100).toFixed(2) : '',
      imagesText: item ? item.gallery.join('\n') : '',
      specsText: (item?.specs || []).map(({ label, value }) => label + '：' + value).join('\n')
    })
  },

  closeEditor() {
    if (!this.data.saving && !this.data.uploading) this.setData({ editing: null })
  },

  onProductField(e) {
    this.setData({ ['editing.' + e.currentTarget.dataset.key]: e.detail.value })
  },

  onFormField(e) {
    this.setData({ [e.currentTarget.dataset.key]: e.detail.value })
  },

  async chooseImage() {
    if (this.data.uploading || this.data.saving) return
    try {
      const files = await wx.chooseMedia({ count: 1, mediaType: ['image'] })
      const file = files.tempFiles[0]
      if (!file) return
      const suffix = file.tempFilePath.match(/\.(jpg|jpeg|png|webp|heic)$/i)?.[0] || '.jpg'
      this.setData({ uploading: true })
      const result = await wx.cloud.uploadFile({
        cloudPath: 'domestic-products/' + Date.now() + '-' + Math.random().toString(36).slice(2) + suffix,
        filePath: file.tempFilePath
      })
      this.setData({ imagesText: [this.data.imagesText.trim(), result.fileID].filter(Boolean).join('\n') })
    } catch (error) {
      if (!(error.errMsg || '').includes('cancel')) showError(error)
    } finally {
      this.setData({ uploading: false })
    }
  },

  async save() {
    if (this.data.saving || this.data.uploading) return
    const { editing, priceText, imagesText, specsText, categories, categoryIndex, units, unitIndex } = this.data
    const price = priceText.trim()
    if (price && !/^\d+(\.\d{1,2})?$/.test(price)) {
      showError(new Error('请输入最多两位小数的人民币价格'))
      return
    }
    const specs = []
    for (const line of specsText.split('\n').map((value) => value.trim()).filter(Boolean)) {
      const match = line.match(/^([^:：]+)[:：](.+)$/)
      if (!match) {
        showError(new Error('规格请按「名称：内容」填写，每行一项'))
        return
      }
      specs.push({ label: match[1].trim(), value: match[2].trim() })
    }
    this.setData({ saving: true })
    try {
      await callCatalog('save', {
        id: editing._id,
        revision: editing.revision,
        product: {
          name: editing.name, desc: editing.desc, isHot: editing.isHot, isNew: editing.isNew,
          categoryId: categories[categoryIndex].id, unit: units[unitIndex],
          priceFen: price ? Math.round(Number(price) * 100) : null,
          specs,
          gallery: imagesText.split('\n').map((value) => value.trim()).filter(Boolean)
        }
      })
      this.setData({ editing: null })
      wx.showToast({ title: '已保存' })
      await this.loadList()
    } catch (error) {
      showError(error)
    } finally {
      this.setData({ saving: false })
    }
  },

  async changeStatus(e) {
    if (this.data.saving) return
    const item = this.data.items.find((product) => product._id === e.currentTarget.dataset.id)
    if (!item) return
    const status = item.status === 'published' ? 'archived' : 'published'
    this.setData({ saving: true })
    try {
      await callCatalog('status', { id: item._id, revision: item.revision, status })
      wx.showToast({ title: status === 'published' ? '已上架' : '已下架' })
      await this.loadList()
    } catch (error) {
      showError(error)
    } finally {
      this.setData({ saving: false })
    }
  }
})
