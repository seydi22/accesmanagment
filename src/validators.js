export function digitsOnly(value) {
  return String(value || '').replace(/\D/g, '')
}

export function normalizeMsisdn(value) {
  const digits = digitsOnly(value)
  if (digits.startsWith('222') && digits.length >= 11) return digits.slice(3, 11)
  return digits.slice(0, 8)
}

export function isValidMsisdn(value) {
  return /^[234]\d{7}$/.test(normalizeMsisdn(value))
}

export function isValidOtp(value) {
  return /^\d{6}$/.test(digitsOnly(value))
}

export function isValidFirstName(value) {
  const name = String(value || '').trim()
  return /^[\p{L}][\p{L}\s'’-]{1,39}$/u.test(name)
}

export function isValidNni(value) {
  return /^\d{10}$/.test(digitsOnly(value))
}
