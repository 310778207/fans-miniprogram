async function callCatalog(action, data = {}) {
  if (!wx.cloud) throw new Error('当前环境无法连接微信云开发')
  const { result } = await wx.cloud.callFunction({ name: 'domesticCatalog', data: { ...data, action } })
  if (!result || result.code !== 0) throw new Error(result?.msg || '商品库操作失败')
  return result
}

module.exports = callCatalog
