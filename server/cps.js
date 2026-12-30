import { userRoleForOperators } from '../shared/operatorRoles.js'

const STATUS_CODES = new Set(['02', '03', '04', '06', '08'])

function xmlEscape(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

export function timestamp(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0')
  return [
    date.getUTCFullYear(),
    pad(date.getUTCMonth() + 1),
    pad(date.getUTCDate()),
    pad(date.getUTCHours()),
    pad(date.getUTCMinutes()),
    pad(date.getUTCSeconds()),
  ].join('')
}

export function toInternationalMsisdn(value) {
  const digits = String(value || '').replace(/\D/g, '')
  if (/^222[234]\d{7}$/.test(digits)) return digits
  if (/^[234]\d{7}$/.test(digits)) return `222${digits}`
  if (/^\d{6,15}$/.test(digits)) return digits
  return null
}

// Numéros mauritaniens uniquement pour l'envoi de SMS et la création.
export function toLocalMsisdn(value) {
  const msisdn = toInternationalMsisdn(value)
  return msisdn && /^222[234]\d{7}$/.test(msisdn) ? msisdn : null
}

function readTag(xml, name) {
  const match = String(xml).match(new RegExp(`<(?:[\\w-]+:)?${name}>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>`))
  return match ? match[1].trim() : ''
}

function cpsConfig() {
  const required = [
    'CPS_URL',
    'CPS_THIRD_PARTY_ID',
    'CPS_PASSWORD',
    'CPS_INITIATOR_IDENTIFIER',
    'CPS_INITIATOR_SECURITY_CREDENTIAL',
  ]
  const missing = required.filter((key) => !process.env[key])
  if (missing.length) {
    const error = new Error(`Configuration CPS incomplète : ${missing.join(', ')}`)
    error.status = 500
    throw error
  }
  return {
    url: process.env.CPS_URL,
    callerType: process.env.CPS_CALLER_TYPE || '2',
    thirdPartyId: process.env.CPS_THIRD_PARTY_ID,
    password: process.env.CPS_PASSWORD,
    keyOwner: process.env.CPS_KEY_OWNER || '1',
    initiatorType: process.env.CPS_INITIATOR_IDENTIFIER_TYPE || '14',
    initiatorId: process.env.CPS_INITIATOR_IDENTIFIER,
    securityCredential: process.env.CPS_INITIATOR_SECURITY_CREDENTIAL,
    headerTimestamp: process.env.CPS_FIXED_TIMESTAMP || timestamp(),
    operatorIdentifierType: process.env.CPS_OPERATOR_IDENTIFIER_TYPE || '12',
    orgReceiverType: process.env.CPS_RECEIVER_IDENTIFIER_TYPE || '4',
    orgReceiverId: '',
    shortCode: '',
    resultUrl: process.env.CPS_RESULT_URL || '',
    roleId: process.env.CPS_OPERATOR_ROLE_ID || '',
    roleExpiry: process.env.CPS_OPERATOR_ROLE_EXPIRY_DATE || '20990320',
    language: process.env.CPS_OPERATOR_LANGUAGE_CODE || 'en',
    authType: process.env.CPS_OPERATOR_AUTH_TYPE || '02',
    idType: process.env.CPS_OPERATOR_ID_TYPE || '01',
    documentReceived: process.env.CPS_OPERATOR_DOCUMENT_RECEIVED || 'Y',
    channel: process.env.CPS_PREFERRED_CHANNEL || '1001',
    username: process.env.CPS_OPERATOR_USERNAME || '',
  }
}

function envelope(header, body) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:api="http://cps.huawei.com/synccpsinterface/api_requestmgr" xmlns:req="http://cps.huawei.com/synccpsinterface/request" xmlns:com="http://cps.huawei.com/synccpsinterface/common" xmlns:cus="http://cps.huawei.com/cpsinterface/customizedrequest">
  <soapenv:Header/>
  <soapenv:Body>
    <api:Request>
      ${header}
      ${body}
    </api:Request>
  </soapenv:Body>
</soapenv:Envelope>`
}

function asyncEnvelope(header, body) {
  return `<?xml version="1.0" encoding="UTF-8"?>
<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/" xmlns:api="http://cps.huawei.com/cpsinterface/api_requestmgr" xmlns:req="http://cps.huawei.com/cpsinterface/request" xmlns:com="http://cps.huawei.com/cpsinterface/common">
  <soapenv:Header/>
  <soapenv:Body>
    <api:Request>
      ${header}
      ${body}
    </api:Request>
  </soapenv:Body>
</soapenv:Envelope>`
}

function asyncCpsUrl(url) {
  return String(url || '').replace('/SYNCAPIRequestMgrService', '/APIRequestMgrService')
}

const SMS_APPLICATION_CODE = 'ThirdParty'
const SMS_FUNCTION_CODE = 'CreateOrgOperator'

function headerXml(cfg, commandId, extras = {}) {
  const originator = extras.originator
    ? `<req:OriginatorConversationID>${xmlEscape(extras.originator)}</req:OriginatorConversationID>`
    : ''
  const resultUrl = extras.resultUrl ? `<req:ResultURL>${xmlEscape(extras.resultUrl)}</req:ResultURL>` : ''
  return `<req:Header>
        <req:Version>1.0</req:Version>
        <req:CommandID>${xmlEscape(commandId)}</req:CommandID>
        ${originator}
        <req:Caller>
          <req:CallerType>${xmlEscape(cfg.callerType)}</req:CallerType>
          <req:ThirdPartyID>${xmlEscape(cfg.thirdPartyId)}</req:ThirdPartyID>
          <req:Password>${xmlEscape(cfg.password)}</req:Password>
          ${resultUrl}
        </req:Caller>
        <req:KeyOwner>${xmlEscape(cfg.keyOwner)}</req:KeyOwner>
        <req:Timestamp>${xmlEscape(cfg.headerTimestamp)}</req:Timestamp>
      </req:Header>`
}

function initiatorXml(cfg) {
  return `<req:Initiator>
            <req:IdentifierType>${xmlEscape(cfg.initiatorType)}</req:IdentifierType>
            <req:Identifier>${xmlEscape(cfg.initiatorId)}</req:Identifier>
            <req:SecurityCredential>${xmlEscape(cfg.securityCredential)}</req:SecurityCredential>
          </req:Initiator>`
}

export function buildChangeStatusXml(cfg, { msisdn, status }) {
  const header = headerXml(cfg, 'ChangeOrgOperatorStatus')
  const body = `<req:Body>
        <req:Identity>
          ${initiatorXml(cfg)}
          <req:ReceiverParty>
            <req:IdentifierType>${xmlEscape(cfg.operatorIdentifierType)}</req:IdentifierType>
            <req:Identifier>${xmlEscape(msisdn)}</req:Identifier>
            <req:ShortCode>${xmlEscape(cfg.shortCode)}</req:ShortCode>
          </req:ReceiverParty>
        </req:Identity>
        <req:ChangeOrgOperatorStatusRequest>
          <req:IdentityStatus>${xmlEscape(status)}</req:IdentityStatus>
        </req:ChangeOrgOperatorStatusRequest>
        <req:Remark>Change organization operator status.</req:Remark>
      </req:Body>`
  return envelope(header, body)
}

export function buildSmsVcSendXml(cfg, { msisdn, transactionId }) {
  const header = headerXml(cfg, 'SMSVCSend', { resultUrl: cfg.resultUrl })
  const body = `<req:Body>
        <req:Identity>
          ${initiatorXml(cfg)}
        </req:Identity>
        <req:SMSVCSendRequest>
          <req:ApplicationCode>${SMS_APPLICATION_CODE}</req:ApplicationCode>
          <req:FunctionCode>${SMS_FUNCTION_CODE}</req:FunctionCode>
          <req:CustomerAccount>${xmlEscape(msisdn)}</req:CustomerAccount>
          <req:Destination>${xmlEscape(msisdn)}</req:Destination>
          <req:DestinationType>1</req:DestinationType>
          <req:Duration>100</req:Duration>
          <req:TransactionID>${xmlEscape(transactionId)}</req:TransactionID>
          <req:LanguageCode>${xmlEscape(cfg.language)}</req:LanguageCode>
        </req:SMSVCSendRequest>
        <req:Remark>CreateOrgOperator</req:Remark>
      </req:Body>`
  return asyncEnvelope(header, body)
}

export function buildCreateOperatorXml(cfg, { msisdn, firstName, nni, originator, roleId, verificationCode }) {
  const header = headerXml(cfg, 'CreateOrgOperator', {
    originator,
    resultUrl: '',
  })
  const username = `<com:UserName>${xmlEscape(cfg.username || msisdn)}</com:UserName>`
  const today = timestamp().slice(0, 8)
  const body = `<req:Body>
        <req:Identity>
          ${initiatorXml(cfg)}
        </req:Identity>
        <req:Verification>
          <req:ApplicationCode>${SMS_APPLICATION_CODE}</req:ApplicationCode>
          <req:FunctionCode>${SMS_FUNCTION_CODE}</req:FunctionCode>
          <req:VerificationCode>${xmlEscape(verificationCode)}</req:VerificationCode>
        </req:Verification>
        <req:CreateOrgOperatorRequest>
          <req:ShortCode>${xmlEscape(cfg.shortCode)}</req:ShortCode>
          <req:LanguageCode>${xmlEscape(cfg.language)}</req:LanguageCode>
          <req:RoleUpdateData>
            <req:RoleItem>
              <req:RoleID>${xmlEscape(roleId || cfg.roleId)}</req:RoleID>
              <req:EffectiveDate>${today}</req:EffectiveDate>
              <req:ExpiryDate>${xmlEscape(cfg.roleExpiry)}</req:ExpiryDate>
            </req:RoleItem>
          </req:RoleUpdateData>
          <req:AuthenticationTypeData>
            <com:AuthenticationItem>
              <com:AuthenticationType>${xmlEscape(cfg.authType)}</com:AuthenticationType>
              ${username}
              <com:OperatorID>${xmlEscape(msisdn)}</com:OperatorID>
            </com:AuthenticationItem>
          </req:AuthenticationTypeData>
          <req:SimpleKYCUpdateData>
            <req:AddField>
              <com:KYCName>[KYC][Personal Details][First Name]</com:KYCName>
              <com:KYCValue>${xmlEscape(firstName)}</com:KYCValue>
            </req:AddField>
            <req:AddField>
              <com:KYCName>[KYC][Contact Details][Preferred Notification Channel]</com:KYCName>
              <com:KYCValue>${xmlEscape(cfg.channel)}</com:KYCValue>
            </req:AddField>
            <req:AddField>
              <com:KYCName>[KYC][Contact Details][Notification Receiving MSISDN]</com:KYCName>
              <com:KYCValue>${xmlEscape(msisdn)}</com:KYCValue>
            </req:AddField>
          </req:SimpleKYCUpdateData>
          <req:UpdateIDDetails>
            <req:AddIDRecord>
              <com:IDTypeValue>${xmlEscape(cfg.idType)}</com:IDTypeValue>
              <com:IDNumber>${xmlEscape(nni)}</com:IDNumber>
              <com:DocumentReceived>${xmlEscape(cfg.documentReceived)}</com:DocumentReceived>
            </req:AddIDRecord>
          </req:UpdateIDDetails>
        </req:CreateOrgOperatorRequest>
      </req:Body>`
  return envelope(header, body)
}

async function postSms(xml) {
  const cfg = cpsConfig()
  let response
  try {
    response = await fetch(asyncCpsUrl(cfg.url), {
      method: 'POST',
      headers: {
        'Content-Type': 'text/xml; charset=utf-8',
        Accept: 'text/xml',
        SOAPAction: 'SMSVCSend',
      },
      body: xml,
      signal: AbortSignal.timeout(30000),
    })
  } catch (error) {
    const wrapped = new Error('Le service Moov Money est injoignable.')
    wrapped.status = 502
    wrapped.code = 'error.unreachable'
    wrapped.cause = error
    throw wrapped
  }

  const text = await response.text()
  const responseCode = readTag(text, 'ResponseCode')
  const responseDesc = readTag(text, 'ResponseDesc')
  const fault = readTag(text, 'faultstring')
  const ok = response.ok && responseCode === '0'
  console.log(`[CPS] SMSVCSend HTTP ${response.status} ResponseCode=${responseCode || '-'}`)
  return {
    ok,
    status: ok ? 200 : response.ok ? 422 : 502,
    error: ok ? '' : 'error.otpSend',
    message: ok ? '' : responseDesc || fault || 'Le code SMS n’a pas pu être envoyé.',
    resultCode: responseCode,
    resultDesc: responseDesc,
    conversationId: readTag(text, 'ConversationID'),
    raw: text,
  }
}

async function postCps(commandId, xml) {
  const cfg = cpsConfig()
  let response
  try {
    response = await fetch(cfg.url, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/xml; charset=utf-8',
        Accept: 'text/xml',
        SOAPAction: commandId,
      },
      body: xml,
      signal: AbortSignal.timeout(30000),
    })
  } catch (error) {
    const wrapped = new Error('Le service Moov Money est injoignable.')
    wrapped.status = 502
    wrapped.code = 'error.unreachable'
    wrapped.cause = error
    throw wrapped
  }

  const text = await response.text()
  const resultCode = readTag(text, 'ResultCode')
  const resultDesc = readTag(text, 'ResultDesc')
  const fault = readTag(text, 'faultstring')
  const ok = response.ok && (resultCode === '0' || resultCode === '0000')
  console.log(`[CPS] ${commandId} HTTP ${response.status} ResultCode=${resultCode || '-'}`)
  const known = {
    3013: 'Un paramètre de la requête a été refusé.',
    7002: 'La configuration envoyée n’est pas acceptée par le testbed.',
    3004: 'Identité introuvable, ou authentification du compte technique refusée.',
    3017: 'Ce numéro n’a pas pu être vérifié. Il est peut-être déjà un opérateur.',
  }
  return {
    ok,
    status: ok ? 200 : response.ok ? 422 : 502,
    error: known[resultCode] ? `cps.${resultCode}` : '',
    message: ok ? '' : [known[resultCode], resultDesc].filter(Boolean).join(' '),
    resultCode,
    resultDesc,
    conversationId: readTag(text, 'ConversationID'),
    oldStatus: readTag(text, 'OldStatus'),
    raw: text,
  }
}

function tagBlocks(xml, name) {
  const expression = new RegExp(`<(?:[\\w-]+:)?${name}\\b[^>]*>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>`, 'g')
  return [...String(xml).matchAll(expression)].map((match) => match[1])
}

export function buildListOperatorsXml(cfg, originator) {
  const header = headerXml(cfg, 'ListOrganizationOperators', { originator })
  const body = `<req:Body>
        <req:Identity>
          ${initiatorXml(cfg)}
          <req:ReceiverParty>
            <req:IdentifierType>4</req:IdentifierType>
            <req:Identifier>${xmlEscape(cfg.orgReceiverId || cfg.shortCode)}</req:Identifier>
          </req:ReceiverParty>
        </req:Identity>
        <req:ListOrganizationOperatorsRequest/>
      </req:Body>`
  return envelope(header, body)
}

export function parseOrganizationOperators(xml) {
  return tagBlocks(xml, 'OrgOperatorItem').map((item) => {
    const authentications = tagBlocks(item, 'AuthenticationItem')
    const handset = authentications.find((block) => readTag(block, 'AuthenticationType') === 'HANDSET')
    const web = authentications.find((block) => readTag(block, 'AuthenticationType') === 'WEB')
    const operatorId = (handset && readTag(handset, 'OperatorID')) || (web && readTag(web, 'UserName'))
    const roles = tagBlocks(item, 'RoleItem').map((role) => ({
      id: readTag(role, 'RoleID'),
      name: readTag(role, 'RoleName'),
    }))
    return {
      id: operatorId,
      firstName: '',
      lastName: '',
      msisdn: operatorId,
      roleName: roles.map((role) => role.name).filter(Boolean).join(', '),
      roles,
      status: readTag(item, 'IdentityStatus'),
      language: readTag(item, 'LanguageCode'),
      createdOn: readTag(item, 'CreationDate'),
      permissions: {},
    }
  })
}

function kycFieldValue(xml, label) {
  const field = tagBlocks(xml, 'KYCField').find((block) => readTag(block, 'KYCName').endsWith(`[${label}]`))
  return field ? readTag(field, 'KYCValue') : ''
}

function buildQueryOperatorKycXml(cfg, msisdn, originator) {
  const header = headerXml(cfg, 'QueryOrgOperatorKYC', { originator })
  const body = `<req:Body>
        <req:Identity>
          ${initiatorXml(cfg)}
          <req:ReceiverParty>
            <req:IdentifierType>${xmlEscape(cfg.operatorIdentifierType)}</req:IdentifierType>
            <req:Identifier>${xmlEscape(msisdn)}</req:Identifier>
            <req:ShortCode>${xmlEscape(cfg.shortCode)}</req:ShortCode>
          </req:ReceiverParty>
        </req:Identity>
        <req:QueryOrgOperatorKYCRequest/>
      </req:Body>`
  return envelope(header, body)
}

async function queryOrgOperatorKyc(cfg, msisdn, originator) {
  const result = await postCps('QueryOrgOperatorKYC', buildQueryOperatorKycXml(cfg, msisdn, originator))
  const raw = result.raw || ''
  if (!result.ok) return { firstName: '', lastName: '' }
  return {
    firstName: kycFieldValue(raw, 'First Name'),
    lastName: kycFieldValue(raw, 'Last Name'),
  }
}

async function mapLimited(items, limit, worker) {
  const output = new Array(items.length)
  let next = 0
  async function run() {
    while (next < items.length) {
      const index = next
      next += 1
      output[index] = await worker(items[index], index)
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => run()))
  return output
}

function orgConfig(shortCode) {
  const code = String(shortCode || '').trim()
  if (!code) {
    const error = new Error('Ouvrez le mini-programme depuis l’application.')
    error.status = 401
    error.code = 'error.sessionRequired'
    throw error
  }
  return { ...cpsConfig(), shortCode: code, orgReceiverId: code }
}

export async function listOrganizationOperators(shortCode) {
  const cfg = orgConfig(shortCode)
  const xml = buildListOperatorsXml(cfg, `S_${timestamp()}`)
  const result = await postCps('ListOrganizationOperators', xml)
  const raw = result.raw
  delete result.raw
  if (!result.ok) return result
  const operators = parseOrganizationOperators(raw)
  result.operators = await mapLimited(operators, 4, async (operator, index) => {
    if (!operator.id) return operator
    try {
      const kyc = await queryOrgOperatorKyc(cfg, operator.id, `S_${timestamp()}${String(index).padStart(2, '0')}`)
      return { ...operator, firstName: kyc.firstName, lastName: kyc.lastName }
    } catch {
      return operator
    }
  })
  result.shortCode = cfg.orgReceiverId || cfg.shortCode
  return result
}

export async function sendOperatorOtp(input = {}) {
  const msisdn = toLocalMsisdn(input.msisdn)
  if (!msisdn) return { ok: false, status: 400, error: 'error.msisdnServer', message: 'Le MSISDN doit contenir 8 chiffres.' }

  const cfg = cpsConfig()
  const transactionId = `${timestamp()}${String(Math.floor(Math.random() * 1000)).padStart(3, '0')}`
  const xml = buildSmsVcSendXml(cfg, { msisdn, transactionId })
  const result = await postSms(xml)
  delete result.raw
  if (result.ok) result.message = 'Code envoyé par SMS.'
  result.msisdn = msisdn
  return result
}

export async function createOrgOperator(input = {}) {
  const msisdn = toLocalMsisdn(input.msisdn)
  const firstName = String(input.firstName || '').trim()
  const nni = String(input.nni || '').replace(/\D/g, '')
  const verificationCode = String(input.otp || input.verificationCode || '').replace(/\D/g, '')
  if (!msisdn) return { ok: false, status: 400, error: 'error.msisdnServer', message: 'Le MSISDN doit contenir 8 chiffres.' }
  if (!/^\d{6}$/.test(verificationCode)) {
    return { ok: false, status: 400, error: 'error.otp', message: 'Le code OTP contient 6 chiffres.' }
  }
  if (!/^[\p{L}][\p{L}\s'’-]*$/u.test(firstName) || firstName.length < 2) {
    return { ok: false, status: 400, error: 'error.firstNameServer', message: 'Le prénom est invalide.' }
  }
  if (!/^\d{10}$/.test(nni)) return { ok: false, status: 400, error: 'error.nniServer', message: 'Le NNI doit contenir 10 chiffres.' }

  const cfg = orgConfig(input.shortCode)
  const listed = await postCps('ListOrganizationOperators', buildListOperatorsXml(cfg, `S_${timestamp()}L`))
  if (!listed.ok) return listed
  const operators = parseOrganizationOperators(listed.raw)
  delete listed.raw
  const roleId = userRoleForOperators(operators)
  const roleNames = [...new Set(operators.flatMap((operator) => operator.roles.map((role) => role.name || role.id)).filter(Boolean))]
  console.log(`[CPS] Rôles déjà présents : ${roleNames.join(', ') || 'aucun'}. Rôle retenu : ${roleId || 'aucun'}.`)
  if (!roleId) {
    return {
      ok: false,
      status: 422,
      error: 'error.role',
      message: 'Le type de l’organisation connectée n’a pas pu être reconnu.',
    }
  }
  const originator = `S_${timestamp()}`
  const xml = buildCreateOperatorXml(cfg, { msisdn, firstName, nni, originator, roleId, verificationCode })
  const result = await postCps('CreateOrgOperator', xml)
  if (result.ok) result.message = 'Caissier créé sur Moov Money.'
  result.msisdn = msisdn
  return result
}

export async function changeOrgOperatorStatus(input = {}) {
  const msisdn = toInternationalMsisdn(input.msisdn)
  const status = String(input.status || '')
  if (!msisdn) return { ok: false, status: 400, error: 'error.msisdnServer', message: 'Le MSISDN doit contenir 8 chiffres.' }
  if (!STATUS_CODES.has(status)) {
    return { ok: false, status: 400, error: 'error.statusValue', message: 'Le statut doit être 02 (Nouveau), 03 (Actif), 04 (Supprimé), 06 (Fermé) ou 08 (Dormant).' }
  }

  const cfg = orgConfig(input.shortCode)
  const xml = buildChangeStatusXml(cfg, { msisdn, status })
  const result = await postCps('ChangeOrgOperatorStatus', xml)
  if (result.ok) result.message = 'Statut mis à jour sur Moov Money.'
  result.msisdn = msisdn
  result.identityStatus = status
  return result
}
