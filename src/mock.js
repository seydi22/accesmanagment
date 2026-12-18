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
