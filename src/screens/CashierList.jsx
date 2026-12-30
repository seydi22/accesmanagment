import { useMemo, useState } from 'react'
import { useI18n, statusText } from '../i18n'
import { displayName, formatMsisdn, initials } from '../mock'

export function CashierList({ cashiers, session, organization, loading, error, onOpen, onCreate }) {
  const { t } = useI18n()
  const code = organization || session?.shortCode || ''
  const [query, setQuery] = useState('')
  const visible = useMemo(() => {
    const text = query.trim().toLowerCase()
    const digits = text.replace(/\D/g, '')
    if (!text) return cashiers
    return cashiers.filter((cashier) => {
      const name = displayName(cashier, '').toLowerCase()
      const phone = String(cashier.msisdn || '')
      return name.includes(text) || (digits && phone.includes(digits))
    })
  }, [cashiers, query])

  return (
    <section className="screen">
      <p className="section-label">{code ? t('org.label', { code }) : t('org.pending')}</p>
      <label className="search">
        <span className="sr-only">{t('list.search')}</span>
        <input
          type="search"
          value={query}
          placeholder={t('list.search')}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>
      {error ? <p className="error">{error}</p> : null}
      {loading ? <p className="count">{t('list.loading')}</p> : null}
      <div className="panel">
        {visible.map((cashier) => (
          <button key={cashier.id} type="button" className="cashier" onClick={() => onOpen(cashier.id)}>
            <span className={`avatar${cashier.status === '03' ? '' : ' is-off'}`}>{initials(cashier, t('operator'))}</span>
            <span className="cashier-body">
              <span className="cashier-name">{displayName(cashier, t('operator'))}</span>
              <span className="cashier-msisdn">{formatMsisdn(cashier.msisdn)}</span>
            </span>
            <span className={`badge s-${cashier.status}`}>{statusText(cashier.status, t)}</span>
            <span className="chevron" aria-hidden="true">
              ›
            </span>
          </button>
        ))}
      </div>
      {!loading && !visible.length && !error ? (
        <p className="count">{query.trim() ? t('list.emptySearch') : t('list.one', { count: 0 })}</p>
      ) : (
        <p className="count">{t(visible.length > 1 ? 'list.many' : 'list.one', { count: visible.length })}</p>
      )}

      {session?.authenticated ? (
        <div className="dock">
          <button type="button" className="btn primary" onClick={onCreate}>
            {t('list.add')}
          </button>
        </div>
      ) : null}
    </section>
  )
}
