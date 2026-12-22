import { useEffect, useState } from 'react'
import { apiUrl } from '../api'
import { Toggle } from '../components/Toggle'
import { apiText, statusText, useI18n } from '../i18n'
import { OPERATOR_STATUSES, displayName, formatMsisdn, initials, menuCopy } from '../mock'

export function Permissions({ cashier, onChange, onSave }) {
  const { language, t } = useI18n()
  const [status, setStatus] = useState(cashier.status)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [menus, setMenus] = useState([])
  const [draft, setDraft] = useState({})
  const [loadingMenus, setLoadingMenus] = useState(true)
  const enabled = menus.filter((menu) => draft[menu.funcId]).length
  const statusChanged = status !== cashier.status
  const critical = statusChanged && (status === '04' || status === '06')
  void onChange

  function selectStatus(code) {
    setStatus(code)
    setError('')
    setConfirmOpen(false)
  }

  useEffect(() => {
    let ignore = false
    setLoadingMenus(true)
    setError('')
    fetch(apiUrl(`/api/operators/${encodeURIComponent(cashier.msisdn)}/menus?language=${language}`))
      .then(async (response) => ({ ok: response.ok, data: await response.json() }))
      .then(({ ok, data }) => {
        if (ignore) return
        if (!ok) {
          setMenus([])
          setDraft({})
          setError(apiText(data, t, 'error.menus'))
          return
        }
        const list = data.menus || []
        setMenus(list)
        setDraft(Object.fromEntries(list.map((menu) => [menu.funcId, menu.funcPermission === '1'])))
      })
      .catch(() => {
        if (!ignore) setError(t('error.unreachable'))
      })
      .finally(() => {
        if (!ignore) setLoadingMenus(false)
      })
    return () => {
      ignore = true
    }
  }, [cashier.msisdn, language])

  async function save(confirmed = false) {
    if (critical && !confirmed) {
      setConfirmOpen(true)
      return
    }
    if (!statusChanged && !menus.length) {
      onSave({ ...cashier, status }, { statusChanged: false, menusChanged: false })
      return
    }

    setBusy(true)
    setError('')
    try {
      if (statusChanged) {
        const response = await fetch(apiUrl('/api/operators/status'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ msisdn: cashier.msisdn, status }),
        })
        const data = await response.json()
        if (!response.ok) {
          setError(apiText(data, t, 'error.status'))
          setConfirmOpen(false)
          return
        }
      }
      if (menus.length) {
        const response = await fetch(apiUrl('/api/operators/menus'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            msisdn: cashier.msisdn,
            language,
            menus: menus.map((menu) => ({
              funcId: menu.funcId,
              funcName: menu.funcName,
              funcPermission: draft[menu.funcId] ? '1' : '0',
            })),
          }),
        })
        const data = await response.json()
        if (!response.ok) {
          setError(apiText(data, t, 'error.menuSave'))
          return
        }
      }
      onSave({ ...cashier, status }, { statusChanged, menusChanged: menus.length > 0 })
    } catch {
      setError(t('error.unreachable'))
    } finally {
      setBusy(false)
    }
  }

  const name = displayName(cashier, t('operator'))

  return (
    <section className="screen screen-sub">
      <div className="profile-card">
        <span className={`avatar${cashier.status === '03' ? '' : ' is-off'}`}>{initials(cashier, t('operator'))}</span>
        <div className="cashier-body">
          <strong className="cashier-name">{name}</strong>
          <span className="cashier-msisdn">{formatMsisdn(cashier.msisdn)}</span>
        </div>
        <span className={`badge s-${cashier.status}`}>{statusText(cashier.status, t)}</span>
      </div>

      <div className="section-head">
        <h2>{t('permissions.title')}</h2>
      </div>
      <div className="panel">
        <div className="status-choices" role="group" aria-label={t('permissions.title')}>
          {OPERATOR_STATUSES.map((item) => (
            <button
              key={item.code}
              type="button"
              className={`status-choice s-${item.code}${status === item.code ? ' is-on' : ''}`}
              aria-pressed={status === item.code}
              onClick={() => selectStatus(item.code)}
            >
              {t(`status.${item.code}`)}
            </button>
          ))}
        </div>
      </div>
      <p className="quiet">{t(`statusHint.${status}`)}</p>

      <div className="section-head">
        <h2>{t('permissions.menus')}</h2>
        <span>
          {enabled}/{menus.length}
        </span>
      </div>

      <div className="panel">
        {loadingMenus ? <p className="count">{t('permissions.loadingMenus')}</p> : null}
        {!loadingMenus && !menus.length && !error ? <p className="count">{t('permissions.menuEmpty')}</p> : null}
        {menus.map((menu) => {
          const copy = menuCopy(menu.funcId, menu.funcName, language)
          return (
            <Toggle
              key={menu.funcId}
              on={Boolean(draft[menu.funcId])}
              label={copy.label || menu.funcName}
              description={copy.description}
              onChange={(checked) => setDraft((current) => ({ ...current, [menu.funcId]: checked }))}
            />
          )
        })}
      </div>

      {error ? <p className="error">{error}</p> : null}

      <div className="dock">
        <button type="button" className="btn primary" onClick={() => save(false)} disabled={busy}>
          {busy ? t('permissions.sending') : t('permissions.save')}
        </button>
      </div>

      {confirmOpen ? (
        <div className="sheet-backdrop" onClick={() => setConfirmOpen(false)}>
          <div className="confirm-card" role="dialog" aria-modal="true" aria-labelledby="confirm-title" onClick={(event) => event.stopPropagation()}>
            <h2 id="confirm-title">{status === '04' ? t('permissions.confirmDeleteTitle') : t('permissions.confirmCloseTitle')}</h2>
            <p>{status === '04' ? t('permissions.confirmDeleteText') : t('permissions.confirmCloseText')}</p>
            <button type="button" className="btn primary" onClick={() => save(true)} disabled={busy}>
              {busy ? t('permissions.sending') : t('permissions.confirmAction')}
            </button>
            <button type="button" className="btn ghost" onClick={() => setConfirmOpen(false)}>
              {t('permissions.cancel')}
            </button>
          </div>
        </div>
      ) : null}
    </section>
  )
}
