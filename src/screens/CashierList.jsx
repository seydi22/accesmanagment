import { useI18n, statusText } from '../i18n'
import { displayName, formatMsisdn, initials } from '../mock'

export function CashierList({ cashiers, session, organization, loading, error, onOpen, onCreate }) {
  const { t } = useI18n()
  const code = organization || session?.shortCode || ''
  return (
    <section className="screen">
      <p className="section-label">{code ? t('org.label', { code }) : t('org.pending')}</p>
      {error ? <p className="error">{error}</p> : null}
      {loading ? <p className="count">{t('list.loading')}</p> : null}
      <div className="panel">
        {cashiers.map((cashier) => (
          <button key={cashier.id} type="button" className="cashier" onClick={() => onOpen(cashier.id)}>
            <span className={`avatar${cashier.status === '03' ? '' : ' is-off'}`}>{initials(cashier, t('operator'))}</span>
            <span className="cashier-body">
              <span className="cashier-name">{displayName(cashier, t('operator'))}</span>
              <span className="cashier-msisdn">{formatMsisdn(cashier.msisdn)}</span>
            </span>
            <span className={`badge s-${cashier.status}`}>{statusText(cashier.status, t)}</span>
          </button>
        ))}
      </div>
      <p className="count">
        {t(cashiers.length > 1 ? 'list.many' : 'list.one', { count: cashiers.length })}
        {session?.authenticated ? ` · ${t('list.session')}` : ''}
      </p>

      <div className="dock">
        <button type="button" className="btn primary" onClick={onCreate}>
          {t('list.add')}
        </button>
      </div>
    </section>
  )
}
