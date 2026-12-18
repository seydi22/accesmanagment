import { apiUrl } from './api'
import { normalizeLanguage } from './i18n'

function storedLanguage() {
  try {
    return sessionStorage.getItem('h5_language') || ''
  } catch {
    return ''
  }
}

function rememberLanguage(language) {
  try {
    sessionStorage.setItem('h5_language', language)
  } catch {
    /* le navigateur peut interdire le stockage */
  }
}

const params = new URLSearchParams(window.location.search)
export const launchToken = (params.get('token') || '').trim()
export const launchAppId = (params.get('appId') || params.get('appid') || '').trim()
export const launchLanguage = normalizeLanguage(params.get('language') || storedLanguage())
const launchQuery = Object.fromEntries(params.entries())
const hadLanguage = params.has('language')

if (launchToken) {
  params.delete('token')
  const query = params.toString()
  window.history.replaceState(null, '', `${window.location.pathname}${query ? `?${query}` : ''}${window.location.hash}`)
}

rememberLanguage(launchLanguage)

export function languageFromUrl() {
  return hadLanguage
}

let sessionRequest = null

export function establishSession() {
  if (!sessionRequest) {
    sessionRequest = launchToken
      ? fetch(apiUrl('/api/session'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ token: launchToken, language: launchLanguage, appId: launchAppId, query: launchQuery }),
        }).then(async (response) => ({ ok: response.ok, data: await response.json() }))
      : fetch(apiUrl('/api/session')).then(async (response) => ({ ok: response.ok, data: await response.json() }))
  }
  return sessionRequest
}
