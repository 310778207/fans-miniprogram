const api = require('../../utils/api')

const TYPE_TITLES = { hot: '热销推荐', new: '新品上架' }

Page({
  data: {
    keyword: '',
    products: [],
    tip: '',
    loading: false,
    loadError: false,
    autoFocus: false
  },

  options: null,

  onLoad(options) {
    this.options = options || {}
    const type = this.options.type
    if (type) {
      wx.setNavigationBarTitle({ title: TYPE_TITLES[type] || '产品列表' })
      this.search({ hot: type === 'hot', isNew: type === 'new' })
    } else if (this.options.categoryId) {
      this.search({ categoryId: this.options.categoryId })
    } else {
      this.setData({ autoFocus: true })
    }
  },

  onInput(e) {
    this.setData({ keyword: e.detail.value })
  },

  onClear() {
    this.setData({ keyword: '' })
    this.search()
  },

  onSearch() {
    this.search({ keyword: this.data.keyword.trim() })
  },

  search(opt = {}) {
    this.query = { ...opt, hasMore: true }
    this.setData({ products: [], tip: '', loading: false, loadError: false })
    return this.onReachBottom()
  },

  async onReachBottom() {
    const query = this.query
    if (!query || !query.hasMore || this.data.loading) return
    const offset = this.data.products.length
    this.setData({ loading: true, loadError: false })
    try {
      const { products, hasMore, total } = await api.getProducts(query, offset)
      if (query !== this.query) return
      query.hasMore = hasMore
      const tip = query.keyword && offset === 0
        ? '关键词「' + query.keyword + '」共 ' + total + ' 个结果'
        : this.data.tip
      this.setData({ products: this.data.products.concat(products), tip, loading: false })
    } catch (error) {
      if (query === this.query) this.setData({ loading: false, loadError: true })
    }
  }
})
