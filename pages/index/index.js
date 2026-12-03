const api = require('../../utils/api')
const { banners } = require('../../data/mock')

const defaultCategoryCover = 'https://sc02.alicdn.com/kf/Hcfcd3f6a3931423d8bae45283157659by.jpg'
const categoryCovers = {
  large: 'https://sc04.alicdn.com/kf/Hdf9df61424ab45af861e583bc0ed6ef3p/FAREA-Rave-Bamboo-Large-Folding-Hand-Fan.jpg_220x220.jpg',
  wooden: 'https://sc04.alicdn.com/kf/Hf5bb4309ddb041d6b769d22dd6766982o/FAREA-Cherry-Wood-23cm-Eco-Friendly-Folding.jpg_220x220.jpg',
  bamboo: 'https://sc04.alicdn.com/kf/Hdb1f1da023f74364aa9443ca3093682fi/FAREA-Custom-Silk-Paper-Bamboo-Portable-Folding.jpg_220x220.jpg',
  plastic: 'https://sc04.alicdn.com/kf/H29fab20f753249078f1ad3842de865c87/FAREA-23cm-Plastic-Hand-Fan-Chinese-Style.png_220x220.png',
  lace: 'https://sc04.alicdn.com/kf/H7d69088254c54c2eb0145e2db1cc6a9de/Handmade-27cm-Lace-Hand-Fan-White-Lace.jpg_220x220.jpg',
  paddle: 'https://sc04.alicdn.com/kf/Hd150126093cc46c1b56c86d5800965c1R/FAREA-White-Round-Bamboo-Frame-Hand-Fans.jpg_220x220.jpg',
  'other-fans': 'https://sc04.alicdn.com/kf/H5d2eb9b19ef04410a7b3c59b4e2727d8h/Foldable-Professional-Folding-Pocket-Twist-Fan-Retro.jpg_220x220.jpg'
}

const factoryExterior = 'https://sc02.alicdn.com/kf/Hf5338bac05674209b8675024e3472f65u.jpg'
const companyPhotos = [
  {
    title: '办公环境与团队',
    images: [
      { caption: '公司前台', src: 'https://sc02.alicdn.com/kf/H9a7de06875344dfc9cc7db491ee76f61l.jpg' },
      { caption: '办公环境', src: 'https://sc02.alicdn.com/kf/H40d5329b43674c1ba16837967c1cc43eZ.jpg' },
      { caption: '团队荣誉', src: 'https://sc02.alicdn.com/kf/Hef67696f10ad4fd486e30d484f4bd9d4J.jpg' },
      { caption: '团队活动', src: 'https://sc02.alicdn.com/kf/H4b2279dd880047a3867dc795481f29b0l.jpg' }
    ]
  },
  {
    title: '生产、设计与品质',
    images: [
      { caption: '生产现场', src: 'https://sc02.alicdn.com/kf/H275d75bbd90843bfbe44aeb0acf8824aw.jpg' },
      { caption: '质量检验', src: 'https://sc02.alicdn.com/kf/H330b37c7f605434d9af28e9f5fe2224by.jpg' },
      { caption: '产品设计', src: 'https://sc02.alicdn.com/kf/Hb71ed05d9ed742839de279a95b4d7a19z.jpg' },
      { caption: '公司资质', src: 'https://sc02.alicdn.com/kf/H034c01b35b134ed18120d3cecbb9c505s.jpg' }
    ]
  }
]
const companyImageUrls = [factoryExterior].concat(
  ...companyPhotos.map((group) => group.images.map((image) => image.src))
)

Page({
  data: {
    config: getApp().globalData.config,
    banners,
    categories: [],
    factoryExterior,
    factoryVideo: 'https://cloud.video.alibaba.com/play/u/2153292369/p/1/e/6/t/1/d/hd/6000350720431.mp4',
    companyPhotos,
    companyImageUrls,
    companyPhotoIndex: -1,
    hot: [],
    fresh: []
  },

  onLoad() {
    if (this.data.config.useDomesticCatalog) {
      this.setData({ banners: banners.slice(0, 3) })
    } else if (this.data.config.useCloudBanners) {
      this.loadBanners()
    }
  },

  onShow() {
    this.loadData()
    if (!this.data.categories.length) this.loadCategories()
  },

  async loadCategories() {
    try {
      const categories = await api.getCategories()
      this.setData({
        categories: categories
          .filter((category) => category.id !== 'all')
          .map((category) => ({
            ...category,
            cover: category.cover || categoryCovers[category.id] || defaultCategoryCover
          }))
      })
    } catch (error) {
      console.warn('首页分类加载失败', error)
    }
  },

  async loadBanners() {
    try {
      const banners = await api.getHomeBanners()
      this.setData({ banners })
    } catch (error) {
      console.warn('云端轮播加载失败，继续显示内置轮播图', error)
    }
  },

  async loadData() {
    try {
      const data = await api.getHomeData()
      this.setData(data)
    } catch (e) {
      console.error('首页数据加载失败', e)
      wx.showToast({ title: '数据加载失败', icon: 'none' })
    }
  },

  onBannerTap(e) {
    const link = e.currentTarget.dataset.link
    if (link) wx.navigateTo({ url: link })
  },

  previewCompanyPhoto(e) {
    const companyPhotoIndex = companyImageUrls.indexOf(e.currentTarget.dataset.src)
    this.setData({ companyPhotoIndex })
  },

  changeCompanyPhoto(e) {
    this.setData({ companyPhotoIndex: e.detail.current })
  },

  closeCompanyPhoto() {
    this.setData({ companyPhotoIndex: -1 })
  },

  goCategory(e) {
    getApp().globalData.pendingCategoryId = e.currentTarget.dataset.id
    wx.switchTab({ url: '/pages/category/category' })
  },

  goMore(e) {
    const type = e.currentTarget.dataset.type
    wx.navigateTo({ url: '/pages/list/list?type=' + type })
  },

  goDetail(e) {
    wx.navigateTo({ url: '/pages/detail/detail?id=' + e.currentTarget.dataset.id })
  },

  goAbout() {
    // 关于页已不是 tab 页（tabBar 改为五栏：首页/产品/询盘/购物车/我的）
    wx.navigateTo({ url: '/pages/about/about' })
  },

  onShareAppMessage() {
    return {
      title: this.data.config.brand + ' - ' + this.data.config.slogan,
      path: '/pages/index/index'
    }
  }
})
