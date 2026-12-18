import { useEffect, useState } from 'react'
import { apiUrl } from '../api'
import { Toggle } from '../components/Toggle'
import { apiText, useI18n } from '../i18n'
import { OPERATOR_STATUSES, formatMsisdn } from '../mock'

export function Permissions({ cashier, onChange, onSave, onBack }) {
  const { language, t } = useI18n()
  const [status, setStatus] = useState(cashier.status)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [confirmClose, setConfirmClose] = useState(false)
  const [menus, setMenus] = useState([])
  const [draft, setDraft] = useState({})
  const [loadingMenus, setLoadingMenus] = useState(true)
  const enabled = menus.filter((menu) => draft[menu.funcId]).length
  const statusChanged = status !== cashier.status
  void onChange

  function selectStatus(code) {
    setStatus(code)
    setError('')
    setConfirmClose(false)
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

  async function save() {
    if (status === '06' && statusChanged && !confirmClose) {
      setConfirmClose(true)
      return
    }
    if (!statusChanged && !menus.length) {
      onBack()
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
          setConfirmClose(false)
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

  return (
    <section className="screen">
      <button type="button" className="back" onClick={onBack}>
        {t('app.back')}
      </button>
      <div className="profile">
        <p>{formatMsisdn(cashier.msisdn)}</p>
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
      <p className="quiet">
        {confirmClose ? t('permissions.confirm') : t(`statusHint.${status}`)}
      </p>

      <div className="section-head">
        <h2>{t('permissions.menus')}</h2>
        <span>
          {enabled}/{menus.length}
        </span>
      </div>

      <div className="panel">
        {loadingMenus ? <p className="count">{t('permissions.loadingMenus')}</p> : null}
        {!loadingMenus && !menus.length && !error ? <p className="count">{t('permissions.menuEmpty')}</p> : null}
        {menus.map((menu) => (
          <Toggle
            key={menu.funcId}
            on={Boolean(draft[menu.funcId])}
            label={menu.funcName}
            code={menu.funcId}
            onChange={(checked) => setDraft((current) => ({ ...current, [menu.funcId]: checked }))}
          />
        ))}
      </div>

      {error ? <p className="error">{error}</p> : null}

      <div className="dock">
        <button type="button" className="btn primary" onClick={save} disabled={busy}>
          {busy ? t('permissions.sending') : confirmClose ? t('permissions.confirmButton') : t('permissions.save')}
        </button>
      </div>
    </section>
  )
}
