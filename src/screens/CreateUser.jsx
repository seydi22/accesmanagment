import { useEffect, useState } from 'react'
import { apiUrl } from '../api'
import { apiText, useI18n } from '../i18n'
import { MENUS, formatMsisdn } from '../mock'
import { digitsOnly, isValidFirstName, isValidMsisdn, isValidNni, isValidOtp, normalizeMsisdn } from '../validators'

const STEPS = ['msisdn', 'otp', 'name', 'nni']

export function CreateUser({ onBack, onCreated, onChrome }) {
  const { t } = useI18n()
  const [step, setStep] = useState(0)
  const [msisdn, setMsisdn] = useState('')
  const [otp, setOtp] = useState('')
  const [firstName, setFirstName] = useState('')
  const [nni, setNni] = useState('')
  const [error, setError] = useState('')
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState(false)
  const [sendingOtp, setSendingOtp] = useState(false)
  const [reference, setReference] = useState('')

  function validate(index = step) {
    const name = STEPS[index]
    if (name === 'msisdn' && !isValidMsisdn(msisdn)) return t('error.msisdn')
    if (name === 'otp' && !isValidOtp(otp)) return t('error.otp')
    if (name === 'name' && !isValidFirstName(firstName)) return t('error.firstName')
    if (name === 'nni' && !isValidNni(nni)) return t('error.nni')
    return ''
  }

  async function sendOtp() {
    const localMsisdn = normalizeMsisdn(msisdn)
    setSendingOtp(true)
    setError('')
    try {
      const response = await fetch(apiUrl('/api/operators/otp'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ msisdn: localMsisdn }),
      })
      const data = await response.json()
      if (!response.ok) {
        setError(apiText(data, t, 'error.otpSend'))
        return false
      }
      setOtp('')
      return true
    } catch {
      setError(t('error.unreachable'))
      return false
    } finally {
      setSendingOtp(false)
    }
  }

  async function next() {
    const message = validate()
    if (message) {
      setError(message)
      return
    }
    setError('')
    if (step === 0) {
      const sent = await sendOtp()
      if (sent) setStep(1)
      return
    }
    if (step < STEPS.length - 1) {
      setStep((current) => current + 1)
      return
    }

    const localMsisdn = normalizeMsisdn(msisdn)
    setBusy(true)
    try {
      const response = await fetch(apiUrl('/api/operators'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          msisdn: localMsisdn,
          firstName: firstName.trim(),
          nni: digitsOnly(nni),
          otp: digitsOnly(otp),
        }),
      })
      const data = await response.json()
      if (!response.ok) {
        setError(apiText(data, t, 'error.create'))
        return
      }
      setReference(data.conversationId || '')
      onCreated({
        id: crypto.randomUUID(),
        firstName: firstName.trim(),
        lastName: '',
        msisdn: localMsisdn,
        nni: digitsOnly(nni),
        status: '03',
        permissions: Object.fromEntries(MENUS.map((menu) => [menu.id, false])),
      })
      setDone(true)
    } catch {
      setError(t('error.unreachable'))
    } finally {
      setBusy(false)
    }
  }

  function back() {
    setError('')
    if (step === 0 || done) {
      onBack()
      return false
    }
    setStep((current) => current - 1)
    return true
  }

  function goToStep(index) {
    if (busy || sendingOtp || index >= step) return
    setError('')
    setStep(index)
  }

  useEffect(() => {
    onChrome({
      title: done ? t('create.added') : t(`step.${STEPS[step]}.title`),
      onBack: back,
    })
  }, [done, step, onChrome, t])

  if (done) {
    return (
      <section className="screen screen-sub done-screen">
        <div className="success-mark" aria-hidden="true">
          ✓
        </div>
        <h1>{t('create.added')}</h1>
        <p>
          {firstName.trim()} · {formatMsisdn(normalizeMsisdn(msisdn))}
        </p>
        <p className="quiet">{t('create.active')}</p>
        {reference ? <p className="quiet">{t('create.reference', { reference })}</p> : null}
        <div className="dock">
          <button type="button" className="btn primary" onClick={onBack}>
            {t('create.viewList')}
          </button>
        </div>
      </section>
    )
  }

  const current = STEPS[step]

  return (
    <section className="screen screen-sub">
      <ol className="steps" aria-label={t('create.progressLabel')}>
        {STEPS.map((item, index) => {
          const reachable = index < step
          return (
            <li key={item} className={index === step ? 'is-current' : index < step ? 'is-done' : ''}>
              <button
                type="button"
                disabled={!reachable || busy || sendingOtp}
                aria-current={index === step ? 'step' : undefined}
                aria-label={t('create.stepJump', { title: t(`step.${item}.title`) })}
                onClick={() => goToStep(index)}
              />
            </li>
          )
        })}
      </ol>

      <div className="screen-intro">
        <p className="eyebrow">
          {t('create.progress', { step: step + 1, total: STEPS.length, hint: t(`step.${current}.hint`) })}
        </p>
        <h1>{t(`step.${current}.title`)}</h1>
      </div>

      <form
        className="wizard"
        onSubmit={(event) => {
          event.preventDefault()
          next()
        }}
      >
        {step === 0 ? (
          <label className="field">
            <span>{t('step.msisdn.title')}</span>
            <input
              inputMode="numeric"
              autoComplete="tel"
              autoFocus
              placeholder="22 11 22 33"
              value={formatMsisdn(normalizeMsisdn(msisdn))}
              onChange={(event) => {
                const nextMsisdn = normalizeMsisdn(event.target.value)
                setMsisdn(nextMsisdn)
                if (nextMsisdn !== normalizeMsisdn(msisdn)) setOtp('')
                setError('')
              }}
            />
            <small>{t('create.msisdnHint')}</small>
          </label>
        ) : null}

        {step === 1 ? (
          <label className="field">
            <span>{t('step.otp.title')}</span>
            <input
              className="otp"
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              maxLength={6}
              placeholder="••••••"
              value={digitsOnly(otp).slice(0, 6)}
              onChange={(event) => {
                setOtp(digitsOnly(event.target.value).slice(0, 6))
                setError('')
              }}
            />
            <small>{t('create.otpHint', { msisdn: formatMsisdn(normalizeMsisdn(msisdn)) })}</small>
            <button type="button" className="linkish" disabled={sendingOtp || busy} onClick={sendOtp}>
              {sendingOtp ? t('create.sendingOtp') : t('create.resendOtp')}
            </button>
          </label>
        ) : null}

        {step === 2 ? (
          <label className="field">
            <span>{t('field.firstName')}</span>
            <input
              autoComplete="given-name"
              autoFocus
              placeholder="Ex. Fatimetou"
              value={firstName}
              onChange={(event) => {
                setFirstName(event.target.value)
                setError('')
              }}
            />
          </label>
        ) : null}

        {step === 3 ? (
          <label className="field">
            <span>{t('step.nni.title')}</span>
            <input
              inputMode="numeric"
              autoFocus
              placeholder={t('create.nniPlaceholder')}
              value={digitsOnly(nni).slice(0, 10)}
              onChange={(event) => {
                setNni(digitsOnly(event.target.value).slice(0, 10))
                setError('')
              }}
            />
          </label>
        ) : null}

        {error ? <p className="error">{error}</p> : null}

        <div className="dock">
          <button type="submit" className="btn primary" disabled={busy || sendingOtp}>
            {sendingOtp ? t('create.sendingOtp') : busy ? t('create.creating') : step === STEPS.length - 1 ? t('create.submit') : t('create.continue')}
          </button>
        </div>
      </form>
    </section>
  )
}
