const api = require('../../utils/api')

Page({
  data: {
    categories: [],
    activeId: 'all',
    products: [],
    loading: false,
    loadError: false
  },

  async onLoad() {
    const { globalData } = getApp()
    this.loadProducts(globalData.pendingCategoryId || 'all')
    globalData.pendingCategoryId = ''
    try {
      const categories = await api.getCategories()
      this.setData({ categories: [{ id: 'all', name: '全部' }].concat(categories) })
    } catch (error) {
      wx.showToast({ title: '分类加载失败', icon: 'none' })
    }
  },

  onShow() {
    // 从首页「分类宫格」切过来时，选中指定分类
    const pending = getApp().globalData.pendingCategoryId
    getApp().globalData.pendingCategoryId = ''
    if ((pending && pending !== this.data.activeId) ||
        (this.catalogShown && getApp().globalData.config.useDomesticCatalog)) {
      this.loadProducts(pending || this.data.activeId)
    }
    this.catalogShown = true
  },

  loadProducts(categoryId) {
    this.query = { categoryId, hasMore: true }
    this.setData({ activeId: categoryId, products: [], loading: false, loadError: false })
    return this.onLoadMore()
  },

  async onLoadMore() {
    const query = this.query
    if (!query || !query.hasMore || this.data.loading) return
    this.setData({ loading: true, loadError: false })
    try {
      const { products, hasMore } = await api.getProducts(query, this.data.products.length)
      if (query !== this.query) return
      query.hasMore = hasMore
      this.setData({ products: this.data.products.concat(products), loading: false })
    } catch (error) {
      if (query === this.query) this.setData({ loading: false, loadError: true })
    }
  },

  onSideTap(e) {
    const id = e.currentTarget.dataset.id
    if (id === this.data.activeId) return
    this.loadProducts(id)
  },

  goSearch() {
    wx.navigateTo({ url: '/pages/list/list' })
  }
})
