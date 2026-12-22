export const MENUS = [
  {
    id: 'receive',
    label: 'Réception',
    code: 'Receive',
    description: 'Encaisser un paiement client',
  },
  {
    id: 'topup',
    label: 'Recharge',
    code: 'Top-up',
    description: 'Recharger un compte Moov Money',
  },
  {
    id: 'transfer',
    label: 'Transfert',
    code: 'Transfer',
    description: 'Envoyer vers un autre portefeuille',
  },
  {
    id: 'cashin',
    label: 'Dépôt',
    code: 'Cash-in',
    description: 'Déposer des espèces sur un compte',
  },
  {
    id: 'cashout',
    label: 'Retrait',
    code: 'Cash-out',
    description: 'Retirer des espèces',
  },
  {
    id: 'history',
    label: 'Historique',
    code: 'History',
    description: 'Consulter les opérations du point de vente',
  },
]

export const OPERATOR_STATUSES = [
  { code: '02', label: 'Nouveau', hint: 'Le caissier vient d’être créé' },
  { code: '03', label: 'Actif', hint: 'Le caissier peut se connecter' },
  { code: '04', label: 'Supprimé', hint: 'Le caissier est supprimé' },
  { code: '06', label: 'Fermé', hint: 'Le compte opérateur est fermé' },
  { code: '08', label: 'Dormant', hint: 'Le caissier est dormant' },
]

const STATUS_LABELS = {
  '02': 'Nouveau',
  '03': 'Actif',
  '04': 'Supprimé',
  '06': 'Fermé',
  '08': 'Dormant',
}

export function statusLabel(code) {
  return STATUS_LABELS[code] || `Statut ${code || '—'}`
}

const allOff = () => Object.fromEntries(MENUS.map((menu) => [menu.id, false]))

export const INITIAL_CASHIERS = [
  {
    id: 'c1',
    firstName: 'Fatimetou',
    lastName: 'Mint Ahmed',
    msisdn: '22114578',
    nni: '1234567890',
    status: '03',
    permissions: { ...allOff(), receive: true, topup: true, history: true },
  },
  {
    id: 'c2',
    firstName: 'Mohamed Lemine',
    lastName: 'Diallo',
    msisdn: '36449012',
    nni: '1098765432',
    status: '03',
    permissions: { ...allOff(), receive: true, cashin: true, cashout: true, history: true },
  },
  {
    id: 'c3',
    firstName: 'Aminetou',
    lastName: 'Ba',
    msisdn: '44127865',
    nni: '5566778899',
    status: '04',
    permissions: { ...allOff(), receive: true },
  },
]

export function formatMsisdn(msisdn) {
  const digits = String(msisdn).replace(/\D/g, '')
  const local = /^222\d{8}$/.test(digits) ? digits.slice(3) : digits
  return local.replace(/(\d{2})(?=\d)/g, '$1 ').trim()
}

export function displayName(cashier, fallback = 'Opérateur') {
  const name = [cashier.firstName, cashier.lastName].filter(Boolean).join(' ')
  if (name) return name
  const identifier = String(cashier.msisdn || '').trim()
  if (identifier && !/^\d+$/.test(identifier)) return identifier
  return fallback
}

export function initials(cashier, fallback = 'Opérateur') {
  const parts = displayName(cashier, fallback).split(/\s+/).filter(Boolean)
  return parts
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase()
}

const MENU_COPY = {
  receive: { fr: ['Réception', 'Encaisser un paiement client'], en: ['Receive', 'Collect a customer payment'] },
  gimtel: { fr: ['Gimtel', 'Payer une facture Gimtel'], en: ['Gimtel', 'Pay a Gimtel bill'] },
  customerregistration: { fr: ['Inscription client', 'Enregistrer un nouveau client'], en: ['Customer registration', 'Register a new customer'] },
  bank: { fr: ['Banque', 'Opérations bancaires'], en: ['Bank', 'Bank operations'] },
  cashinatmerchant: { fr: ['Dépôt chez le marchand', 'Déposer des espèces chez le marchand'], en: ['Cash in at merchant', 'Deposit cash at the merchant'] },
  cashoutatmerchant: { fr: ['Retrait chez le marchand', 'Retirer des espèces chez le marchand'], en: ['Cash out at merchant', 'Withdraw cash at the merchant'] },
  cashin: { fr: ['Dépôt', 'Déposer des espèces'], en: ['Cash in', 'Deposit cash'] },
  cashout: { fr: ['Retrait', 'Retirer des espèces'], en: ['Cash out', 'Withdraw cash'] },
  recharge: { fr: ['Recharge', 'Recharger un compte'], en: ['Recharge', 'Top up an account'] },
  billpayment: { fr: ['Paiement de facture', 'Régler une facture'], en: ['Bill payment', 'Pay a bill'] },
  selfauthentication: { fr: ['Authentification', 'Vérifier l’identité'], en: ['Authentication', 'Verify identity'] },
  pendingtransaction: { fr: ['Transaction en attente', 'Traiter une opération en attente'], en: ['Pending transaction', 'Handle a pending operation'] },
  businessinitiatecashin: { fr: ['Initier un dépôt', 'Démarrer un dépôt professionnel'], en: ['Initiate cash in', 'Start a business cash in'] },
  businessapprovecashin: { fr: ['Approuver un dépôt', 'Valider un dépôt professionnel'], en: ['Approve cash in', 'Approve a business cash in'] },
  businesscashout: { fr: ['Retrait professionnel', 'Retirer des espèces pour l’activité'], en: ['Business cash out', 'Withdraw cash for the business'] },
  merchanttransfer: { fr: ['Transfert marchand', 'Envoyer vers un autre marchand'], en: ['Merchant transfer', 'Send to another merchant'] },
  b2bpayment: { fr: ['Paiement B2B', 'Payer une autre entreprise'], en: ['B2B payment', 'Pay another business'] },
  ztephoneinstallation: { fr: ['Installation téléphone', 'Installer le téléphone'], en: ['Phone installation', 'Install the phone'] },
  chooselanguage: { fr: ['Choix de la langue', 'Changer la langue de l’application'], en: ['Choose language', 'Change the app language'] },
  pinmanagement: { fr: ['Gestion du code PIN', 'Modifier le code PIN'], en: ['PIN management', 'Change the PIN'] },
  privacysettings: { fr: ['Confidentialité', 'Régler les paramètres de confidentialité'], en: ['Privacy settings', 'Adjust privacy settings'] },
  helpfeedback: { fr: ['Aide', 'Obtenir de l’aide'], en: ['Help', 'Get help'] },
  shareapp: { fr: ['Partager l’application', 'Envoyer l’application à un contact'], en: ['Share app', 'Send the app to a contact'] },
  about: { fr: ['À propos', 'Voir les informations de l’application'], en: ['About', 'View app information'] },
}

function menuKey(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
}

export function menuCopy(funcId, funcName, language) {
  const entry = MENU_COPY[menuKey(funcId)] || MENU_COPY[menuKey(funcName)]
  if (!entry) return { label: funcName || '', description: '' }
  const pair = entry[language === 'en' ? 'en' : 'fr']
  return { label: pair[0], description: pair[1] }
}
