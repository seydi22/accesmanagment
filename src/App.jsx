import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { apiUrl } from './api'
import { establishSession, languageFromUrl, launchLanguage, launchToken } from './launch'
import { displayName } from './mock'
import { LanguageProvider, apiText, translate } from './i18n'
import { MiniChrome, Splash } from './components/MiniChrome'
import { CashierList } from './screens/CashierList'
import { CreateUser } from './screens/CreateUser'
import { Permissions } from './screens/Permissions'

export default function App() {
  const [language, setLanguage] = useState(launchLanguage)
  const t = (key, vars) => translate(language, key, vars)
  const [screen, setScreen] = useState('list')
  const [cashiers, setCashiers] = useState([])
  const [loadingList, setLoadingList] = useState(true)
  const [listError, setListError] = useState('')
  const [selectedId, setSelectedId] = useState(null)
  const [session, setSession] = useState(null)
  const [organization, setOrganization] = useState('')
  const [sessionReady, setSessionReady] = useState(false)
  const [toast, setToast] = useState('')
  const [booting, setBooting] = useState(true)
  const [chrome, setChrome] = useState({ title: t('app.name'), onBack: null })
  const publishChrome = useCallback((next) => setChrome(next), [])
  const screenRef = useRef(screen)
  const chromeRef = useRef(chrome)
  screenRef.current = screen
  chromeRef.current = chrome

  const loadOperators = useCallback(async () => {
    setLoadingList(true)
    try {
      const response = await fetch(apiUrl('/api/operators'))
      const data = await response.json()
      if (!response.ok) {
        setListError(apiText(data, (key, vars) => translate(language, key, vars), 'error.list'))
        setCashiers([])
        return
      }
      setListError('')
      setOrganization(data.shortCode || '')
      setCashiers(data.operators || [])
    } catch {
      setListError(translate(language, 'error.unreachable'))
    } finally {
      setLoadingList(false)
    }
  }, [language])

  useEffect(() => {
    if (sessionReady) loadOperators()
  }, [sessionReady, loadOperators])

  useEffect(() => {
    document.documentElement.lang = language
    document.title = chrome.title || translate(language, 'app.name')
  }, [language, chrome.title])

  useEffect(() => {
    let ignore = false
    establishSession()
      .then(({ ok, data }) => {
        if (ignore) return
        setSession(data)
        if (!languageFromUrl() && data.language) setLanguage(data.language === 'en' ? 'en' : 'fr')
        if (launchToken && (!ok || !data.shortCode)) {
          setListError(data.message || translate(launchLanguage, 'error.session'))
          setLoadingList(false)
          setCashiers([])
          return
        }
        if (data.shortCode) setOrganization(data.shortCode)
        setSessionReady(true)
      })
      .catch(() => {
        if (ignore) return
        setSession({ authenticated: false })
        if (launchToken) {
          setListError(translate(launchLanguage, 'error.session'))
          setLoadingList(false)
          return
        }
        setSessionReady(true)
      })
    return () => {
      ignore = true
    }
  }, [])

  useEffect(() => {
    if (!toast) return undefined
    const timer = setTimeout(() => setToast(''), 2400)
    return () => clearTimeout(timer)
  }, [toast])

  const selected = cashiers.find((cashier) => cashier.id === selectedId) || null

  useEffect(() => {
    if (listError || (sessionReady && !loadingList)) setBooting(false)
  }, [listError, sessionReady, loadingList])

  useLayoutEffect(() => {
    document.getElementById('boot')?.remove()
  }, [])

  useEffect(() => {
    const meta = document.querySelector('meta[name="theme-color"]')
    if (meta) meta.setAttribute('content', booting ? '#ffffff' : '#FFCC00')
  }, [booting])

  useEffect(() => {
    window.history.replaceState({ screen: 'list' }, '')
    function onPop() {
      if (screenRef.current === 'create') {
        const stay = chromeRef.current.onBack?.()
        if (stay) window.history.pushState({ screen: 'create' }, '')
        return
      }
      setScreen('list')
      setSelectedId(null)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  useEffect(() => {
    if (screen === 'list') {
      setChrome({ title: t('app.name'), onBack: null })
    } else if (screen === 'permissions' && selected) {
      const name = displayName(selected, t('operator'))
      setChrome({ title: name === t('operator') ? t('detail.title') : name, onBack: () => setScreen('list') })
    }
  }, [screen, selected, language])

  function openScreen(next, id = null) {
    setSelectedId(id)
    setScreen(next)
    window.history.pushState({ screen: next, id }, '')
  }

  function returnToList() {
    setScreen('list')
    setSelectedId(null)
    window.history.replaceState({ screen: 'list' }, '')
  }

  function updateCashier(next) {
    setCashiers((current) => current.map((cashier) => (cashier.id === next.id ? next : cashier)))
  }

  return (
    <LanguageProvider language={language}>
      <div className="app">
        {booting ? null : (
          <MiniChrome language={language} organization={organization} onLanguage={setLanguage} />
        )}
        <main>
          {screen === 'list' ? (
            <CashierList
            session={session}
            organization={organization}
            loading={loadingList}
              error={listError}
              cashiers={cashiers}
              onOpen={(id) => openScreen('permissions', id)}
              onCreate={() => openScreen('create')}
            />
          ) : null}

          {screen === 'permissions' && selected ? (
            <Permissions
              cashier={selected}
              onChange={updateCashier}
              onSave={(next, info) => {
                updateCashier(next)
                if (info?.menusChanged || info?.statusChanged) {
                  setToast(info?.menusChanged ? t('app.toastMenus') : t('app.toastStatus'))
                }
                returnToList()
                if (info?.statusChanged) loadOperators()
              }}
            />
          ) : null}

          {screen === 'create' ? (
            <CreateUser
              onChrome={publishChrome}
              onBack={returnToList}
              onCreated={() => {
                loadOperators()
              }}
            />
          ) : null}
        </main>

        {toast ? <div className="toast">{toast}</div> : null}
        {booting ? <Splash label={t('app.name')} /> : null}
      </div>
    </LanguageProvider>
  )
}
