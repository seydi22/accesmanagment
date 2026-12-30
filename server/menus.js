import { callSignedApi } from './sso.js'

const METHOD = 'payment.querystaffmenu'

// Format : MENU_ADMIN_INITIATORS=shortCode:identifiant,shortCode:identifiant
function configuredAdmin(shortCode) {
  for (const pair of String(process.env.MENU_ADMIN_INITIATORS || '').split(',')) {
    const [code, admin] = pair.split(':').map((part) => part.trim())
    if (code && code === shortCode && admin) return admin
  }
  return ''
}

function fail(status, code, message) {
  const error = new Error(message)
  error.status = status
  error.code = code
  return error
}

function menuContext(session, receiverIdentifier, language) {
  const shortCode = String(session?.shortCode || '').trim()
  const appid = String(session?.identityId || session?.merchantAppId || '').trim()
  const recordedAdmin = configuredAdmin(shortCode)
  const operatorFromToken = String(session?.identifier || '').trim()
  const initiatorIdentifier = operatorFromToken || recordedAdmin
  console.log(`[Menus] initiateur=${operatorFromToken ? 'jeton' : recordedAdmin ? 'dossier' : 'absent'}`)
  const receiver = String(receiverIdentifier || '').trim()
  if (!shortCode) throw fail(401, 'error.session', 'La session partner app est absente.')
  if (!appid) throw fail(422, 'error.menuIdentity', 'Huawei n’a pas renvoyé l’identifiant de l’organisation.')
  if (!initiatorIdentifier) {
    throw fail(422, 'error.menuIdentity', 'Huawei n’a pas renvoyé l’identifiant de l’opérateur connecté.')
  }
  if (!receiver) throw fail(400, 'error.msisdnServer', 'L’opérateur à modifier est absent.')
  const lang = language === 'en' ? 'en' : 'fr'
  return {
    appid,
    merch_code: shortCode,
    receiverIdentifier: receiver,
    receiverIdentifierType: '05',
    receiverShortCode: shortCode,
    initiatorIdentifierType: '05',
    initiatorIdentifier,
    initiatorShortCode: shortCode,
    language: lang,
  }
}

function readMenus(body) {
  const content = body?.biz_content && typeof body.biz_content === 'object' ? body.biz_content : {}
  const source = content.menuPermissions
  const list = Array.isArray(source) ? source : []
  return list
    .map((item) => ({
      funcId: String(item?.funcId || '').trim(),
      funcName: String(item?.funcName || item?.funcId || '').trim(),
      funcPermission: String(item?.funcPermission) === '1' ? '1' : '0',
    }))
    .filter((item) => item.funcId)
}

export async function queryStaffMenus(session, receiverIdentifier, language) {
  const biz = menuContext(session, receiverIdentifier, language)
  const body = await callSignedApi({
    path: '/staff/queryMenuPermission',
    method: METHOD,
    biz,
  })
  return { ok: true, menus: readMenus(body) }
}

export async function updateStaffMenus(session, receiverIdentifier, language, menus) {
  const biz = menuContext(session, receiverIdentifier, language)
  delete biz.language
  const list = Array.isArray(menus) ? menus : []
  biz.menuPermissions = list
    .map((item) => ({
      funcId: String(item?.funcId || '').trim(),
      funcName: String(item?.funcName || item?.funcId || '').trim(),
      funcPermission: String(item?.funcPermission) === '1' ? '1' : '0',
    }))
    .filter((item) => item.funcId)
  if (!biz.menuPermissions.length) throw fail(400, 'error.menuSave', 'Aucun menu à enregistrer.')
  await callSignedApi({
    path: '/staff/updateMenuPermission',
    method: METHOD,
    biz,
  })
  return { ok: true, menus: biz.menuPermissions }
}
