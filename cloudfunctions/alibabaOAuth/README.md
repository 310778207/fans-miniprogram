# 阿里巴巴国际站店铺授权

1. 部署 `alibabaOAuth` 云函数。在 CloudBase 的 HTTP 网关建立独立 HTTPS 路由 `/integrations/alibaba/oauth`，关联此云函数。将该路由的完整 URL 填入阿里开放平台的应用回调地址。
2. 在 CloudBase 数据库创建 `alibabaOAuthCredentials` 集合并设为「仅管理端可读写」。云函数把商家授权结果保存到该集合的 `seller` 文档。
3. 创建应用后，在云函数控制台配置 `ALIBABA_APP_KEY`、`ALIBABA_APP_SECRET`、`ALIBABA_REDIRECT_URI` 和 `ALIBABA_SELLER_ACCOUNT`。回调地址须与阿里应用配置一致，店铺账号须与阿里 Token 响应的 `account` 一致。
4. 通过回调地址加 `?start=1` 打开官方授权页，店铺账号确认授权后，浏览器会自动返回云函数。页面显示「店铺授权成功」后，核对应用授权状态以及云端文档是否存在。

[阿里巴巴官方授权说明](https://open.alibaba.com/doc/doc.htm?docId=107343&docType=1#/?docId=72) · [CloudBase HTTP 网关配置](https://docs.cloudbase.net/service/access-cloud-function)
