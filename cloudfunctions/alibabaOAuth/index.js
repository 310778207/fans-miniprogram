const { createHmac, randomBytes, timingSafeEqual } = require('crypto')
const https = require('https')
const cloud = require('wx-server-sdk')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const API_ORIGIN = 'https://open-api.alibaba.com'
const TOKEN_API = '/auth/token/create'
const COOKIE_NAME = '__Host-alibaba_oauth_state'
const STATE_MAX_AGE = 600

function response(statusCode, body, headers = {}) {
  return {
    statusCode,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      'Referrer-Policy': 'no-referrer',
      ...headers
    },
    body
  }
}

function stateCookie(value, maxAge) {
  return `${COOKIE_NAME}=${value}; Max-Age=${maxAge}; Path=/; Secure; HttpOnly; SameSite=Lax`
}

function startAuthorization(appKey, redirectUri) {
  const state = randomBytes(32).toString('hex')
  const authorizeUrl = new URL('/oauth/authorize', API_ORIGIN)
  authorizeUrl.search = new URLSearchParams({
    response_type: 'code',
    force_auth: 'true',
    redirect_uri: redirectUri,
    client_id: appKey,
    state
  }).toString()
  return response(302, '', {
    Location: authorizeUrl.toString(),
    'Set-Cookie': stateCookie(state, STATE_MAX_AGE)
  })
}

function hasMatchingState(state, headers) {
  const cookieHeader = headers.cookie || headers.Cookie || ''
  const match = cookieHeader.match(new RegExp(`(?:^|;\\s*)${COOKIE_NAME}=([a-f0-9]{64})(?:;|$)`))
  return typeof state === 'string' && /^[a-f0-9]{64}$/.test(state) && !!match &&
    timingSafeEqual(Buffer.from(state), Buffer.from(match[1]))
}

async function exchangeCode(code, appKey, appSecret) {
  const parameters = { app_key: appKey, code, sign_method: 'sha256', timestamp: String(Date.now()) }
  const signedText = TOKEN_API + Object.keys(parameters).sort().map((key) => key + parameters[key]).join('')
  parameters.sign = createHmac('sha256', appSecret).update(signedText).digest('hex').toUpperCase()
  const body = new URLSearchParams(parameters).toString()

  return new Promise((resolve, reject) => {
    const request = https.request(`${API_ORIGIN}/rest${TOKEN_API}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(body)
      }
    }, (result) => {
      let data = ''
      result.setEncoding('utf8')
      result.on('data', (chunk) => { data += chunk })
      result.on('error', reject)
      result.on('end', () => {
        try {
          if (result.statusCode !== 200) throw new Error('Token request failed')
          resolve(JSON.parse(data))
        } catch (error) {
          reject(error)
        }
      })
    })
    request.setTimeout(8000, () => request.destroy(new Error('Token request timed out')))
    request.on('error', reject)
    request.end(body)
  })
}

exports.main = async (event = {}) => {
  if (event.httpMethod !== 'GET') return response(405, '请通过授权页面访问。', { Allow: 'GET' })

  const {
    ALIBABA_APP_KEY: appKey,
    ALIBABA_APP_SECRET: appSecret,
    ALIBABA_REDIRECT_URI: redirectUri,
    ALIBABA_SELLER_ACCOUNT: sellerAccount
  } = process.env
  if (!appKey || !appSecret || !redirectUri || !sellerAccount) {
    return response(503, '阿里巴巴商品同步应用尚未完成配置。')
  }

  const query = event.queryStringParameters || {}
  if (query.start === '1' && !query.code && !query.error) return startAuthorization(appKey, redirectUri)

  const clearState = { 'Set-Cookie': stateCookie('', 0) }
  if (typeof query.code !== 'string' || !query.code || query.code.length > 1024 ||
      !hasMatchingState(query.state, event.headers || {})) {
    return response(400, '授权未完成或已失效，请从授权入口重新开始。', clearState)
  }

  try {
    const token = await exchangeCode(query.code, appKey, appSecret)
    if (String(token.code) !== '0' || !token.access_token || !token.refresh_token) {
      return response(502, '阿里巴巴未返回可用授权，请重新授权。', clearState)
    }
    if (typeof token.account !== 'string' || token.account.toLowerCase() !== sellerAccount.trim().toLowerCase()) {
      return response(403, '请使用配置的店铺账号重新授权。', clearState)
    }

    const database = cloud.database()
    await database.collection('alibabaOAuthCredentials').doc('seller').set({
      data: {
        account: token.account,
        accessToken: token.access_token,
        refreshToken: token.refresh_token,
        expiresIn: token.expires_in,
        refreshExpiresIn: token.refresh_expires_in,
        updatedAt: database.serverDate()
      }
    })
    return response(200, '店铺授权成功，可以关闭此页面。', clearState)
  } catch (error) {
    return response(502, '保存店铺授权失败，请检查云端配置后重新授权。', clearState)
  }
}
