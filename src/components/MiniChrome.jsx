import { useEffect, useState } from 'react'
import { useI18n } from '../i18n'

const RATING_KEY = 'moov-h5-rating'

export function AppMark({ className = 'app-mark' }) {
  return (
    <svg className={className} viewBox="0 0 80 80" aria-hidden="true">
      <circle cx="40" cy="40" r="36" fill="#fff8d6" />
      <path d="M58 18a30 30 0 0 1 8 22" fill="none" stroke="#1a1a1a" strokeWidth="4.5" strokeLinecap="round" />
      <path d="M24 50V30l16 12 16-12v20" fill="none" stroke="#1a1a1a" strokeWidth="4.2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  )
}

function readRating() {
  const value = Number(localStorage.getItem(RATING_KEY))
  return value >= 1 && value <= 5 ? value : 0
}

function closeMiniApp() {
  const bridge = window.consumerapp
  if (bridge && typeof bridge.closeWebView === 'function') {
    bridge.closeWebView()
    return
  }
  const handler = window.webkit?.messageHandlers?.closeWebView
  if (handler && typeof handler.postMessage === 'function') {
    handler.postMessage('')
    return
  }
  window.close()
}

export function Splash({ label }) {
  return (
    <div className="splash" role="status" aria-live="polite">
      <AppMark className="splash-mark" />
      <p>{label}</p>
    </div>
  )
}

export function MiniChrome({ language, onLanguage, organization }) {
  const { t } = useI18n()
  const [open, setOpen] = useState(false)
  const [panel, setPanel] = useState('menu')
  const [rating, setRating] = useState(0)
  const text = {
    more: t('chrome.more'),
    close: t('chrome.close'),
    restart: t('chrome.restart'),
    rate: t('chrome.rate'),
    settings: t('chrome.settings'),
    cancel: t('chrome.cancel'),
    language: t('chrome.language'),
    rateHint: t('chrome.rateHint'),
    rating: (score) => t('chrome.rating', { score }),
    org: organization ? t('org.label', { code: organization }) : '',
    name: t('app.name'),
  }

  useEffect(() => {
    setRating(readRating())
  }, [])

  useEffect(() => {
    if (!open) return undefined
    function onKey(event) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open])

  function showMenu() {
    setPanel('menu')
    setOpen(true)
  }

  function chooseRating(score) {
    localStorage.setItem(RATING_KEY, String(score))
    setRating(score)
    setPanel('menu')
  }

  return (
    <>
      <div className="capsule">
        <button type="button" className="capsule-btn" aria-label={text.more} onClick={showMenu}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="5" cy="12" r="1.6" fill="currentColor" />
            <circle cx="12" cy="12" r="1.6" fill="currentColor" />
            <circle cx="19" cy="12" r="1.6" fill="currentColor" />
          </svg>
        </button>
        <span className="capsule-split" />
        <button type="button" className="capsule-btn" aria-label={text.close} onClick={closeMiniApp}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="12" r="7.2" fill="none" stroke="currentColor" strokeWidth="1.8" />
          </svg>
        </button>
      </div>

      {open ? (
        <div className="sheet-backdrop" onClick={() => setOpen(false)}>
          <div
            className="sheet"
            role="dialog"
            aria-modal="true"
            aria-label={text.more}
            onClick={(event) => event.stopPropagation()}
          >
            <div className="sheet-card">
              <div className="sheet-identity">
                <AppMark />
                <div>
                  <strong>{text.name}</strong>
                  <span>{rating ? `★ ${text.rating(rating.toFixed(1))}` : text.rate}</span>
                </div>
              </div>

              {panel === 'menu' ? (
                <div className="sheet-actions">
                  <button type="button" onClick={() => window.location.reload()}>
                    <span>
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="M19 12a7 7 0 1 1-2-4.9" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
                        <path d="M19 4v4.2h-4.2" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                      </svg>
                    </span>
                    {text.restart}
                  </button>
                  <button type="button" onClick={() => setPanel('rate')}>
                    <span>
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <path d="m12 3.6 2.1 4.6 5 .6-3.7 3.4.9 5-4.3-2.4-4.3 2.4.9-5L4.9 8.8l5-.6L12 3.6Z" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" />
                      </svg>
                    </span>
                    {text.rate}
                  </button>
                  <button type="button" onClick={() => setPanel('settings')}>
                    <span>
                      <svg viewBox="0 0 24 24" aria-hidden="true">
                        <circle cx="12" cy="12" r="3" fill="none" stroke="currentColor" strokeWidth="1.7" />
                        <path d="M12 3.5v2.2M12 18.3v2.2M3.5 12h2.2M18.3 12h2.2M6 6l1.6 1.6M16.4 16.4 18 18M18 6l-1.6 1.6M7.6 16.4 6 18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" />
                      </svg>
                    </span>
                    {text.settings}
                  </button>
                </div>
              ) : null}

              {panel === 'rate' ? (
                <div className="sheet-rate">
                  <p>{text.rateHint}</p>
                  <div>
                    {[1, 2, 3, 4, 5].map((score) => (
                      <button key={score} type="button" aria-label={String(score)} onClick={() => chooseRating(score)}>
                        {score <= rating ? '★' : '☆'}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}

              {panel === 'settings' ? (
                <div className="sheet-settings">
                  <p>{text.language}</p>
                  <div>
                    <button type="button" className={language === 'fr' ? 'is-on' : ''} onClick={() => onLanguage('fr')}>
                      Français
                    </button>
                    <button type="button" className={language === 'en' ? 'is-on' : ''} onClick={() => onLanguage('en')}>
                      English
                    </button>
                  </div>
                  {text.org ? <small>{text.org}</small> : null}
                </div>
              ) : null}
            </div>
            <button type="button" className="sheet-cancel" onClick={() => setOpen(false)}>
              {text.cancel}
            </button>
          </div>
        </div>
      ) : null}
    </>
  )
}
