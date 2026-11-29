import { useEffect, useState } from 'react'
import Sidebar from '../components/Sidebar'
import {
  IconCalendar,
  IconMenu,
  IconPause,
  IconPencil,
  IconPlay,
  IconPlus,
  IconTrash,
  IconWallet,
} from '../components/Icons'
import { api, errorMessage } from '../api'
import { formatMoney } from '../format'

// Pomocnicze formatowanie daty YYYY-MM-DD do formatu DD.MM.YYYY
function formatIsoDate(isoDateStr) {
  if (!isoDateStr) return '—'
  const parts = isoDateStr.split('-')
  if (parts.length !== 3) return isoDateStr
  const [year, month, day] = parts
  return `${day}.${month}.${year}`
}

export default function Subscriptions() {
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [categories, setCategories] = useState([])
  const [subscriptions, setSubscriptions] = useState([])
  const [loading, setLoading] = useState(true)
  const [toast, setToast] = useState('')

  const [todayDay] = useState(() => new Date().getDate())

  // Stan formularza modala: null = zamknięty, obiekt = otwarty
  const [editor, setEditor] = useState(null)
  const [editorError, setEditorError] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Pobranie subskrypcji i kategorii użytkownika
  function refreshData() {
    Promise.all([api.subscriptions(), api.categories()]).then(([subsRes, catsRes]) => {
      if (subsRes.ok) setSubscriptions(subsRes.data)
      if (catsRes.ok) setCategories(catsRes.data)
    })
  }

  useEffect(() => {
    let active = true
    Promise.all([api.subscriptions(), api.categories()]).then(([subsRes, catsRes]) => {
      if (!active) return
      if (subsRes.ok) setSubscriptions(subsRes.data)
      if (catsRes.ok) setCategories(catsRes.data)
      setLoading(false)
    })
    return () => {
      active = false
    }
  }, [])

  // Automatyczne znikanie powiadomienia toast po 4 sekundach
  useEffect(() => {
    if (!toast) return undefined
    const timer = setTimeout(() => setToast(''), 4000)
    return () => clearTimeout(timer)
  }, [toast])

  // Otwarcie modala dodawania nowej subskrypcji
  function openAddModal() {
    setEditor({
      id: null,
      title: '',
      amount: '',
      category_id: categories[0]?.id || '',
      billing_day: todayDay,
    })
    setEditorError('')
  }

  // Otwarcie modala edycji istniejącej subskrypcji
  function openEditModal(sub) {
    setEditor({
      id: sub.id,
      title: sub.title,
      amount: String(sub.amount),
      category_id: sub.category_id,
      billing_day: sub.billing_day,
    })
    setEditorError('')
  }

  // Zamknięcie modala
  function closeModal() {
    if (isSubmitting) return
    setEditor(null)
    setEditorError('')
  }

  // Zapis subskrypcji (tworzenie lub aktualizacja)
  async function handleSubmit(event) {
    event.preventDefault()
    if (!editor) return

    const title = editor.title.trim()
    const amountNum = parseFloat(editor.amount)
    const billingDayNum = parseInt(editor.billing_day, 10)
    const categoryIdNum = parseInt(editor.category_id, 10)

    if (!title) {
      setEditorError('Podaj nazwę subskrypcji.')
      return
    }
    if (Number.isNaN(amountNum) || amountNum <= 0) {
      setEditorError('Podaj prawidłową kwotę większą od zera.')
      return
    }
    if (Number.isNaN(categoryIdNum) || !categoryIdNum) {
      setEditorError('Wybierz kategorię.')
      return
    }
    if (Number.isNaN(billingDayNum) || billingDayNum < 1 || billingDayNum > 31) {
      setEditorError('Dzień rozliczenia musi mieścić się w przedziale od 1 do 31.')
      return
    }

    setIsSubmitting(true)
    setEditorError('')

    const payload = {
      title,
      amount: amountNum,
      category_id: categoryIdNum,
      billing_day: billingDayNum,
    }

    const isNew = editor.id === null
    const result = isNew
      ? await api.createSubscription(payload)
      : await api.updateSubscription(editor.id, payload)

    setIsSubmitting(false)

    if (!result.ok) {
      setEditorError(errorMessage(result.data, 'Nie udało się zapisać subskrypcji.'))
      return
    }

    closeModal()
    setToast(isNew ? 'Subskrypcja została pomyślnie dodana.' : 'Zapisano zmiany w subskrypcji.')
    refreshData()
  }

  // Przełączanie aktywności subskrypcji (włącz / wstrzymaj)
  async function handleToggleActive(sub) {
    const nextStatus = !sub.is_active
    const result = await api.updateSubscription(sub.id, { is_active: nextStatus })
    if (!result.ok) {
      setToast(errorMessage(result.data, 'Nie udało się zmienić statusu subskrypcji.'))
      return
    }

    setSubscriptions((current) =>
      current.map((item) => (item.id === sub.id ? { ...item, is_active: nextStatus } : item)),
    )
    setToast(nextStatus ? 'Subskrypcja została wznowiona.' : 'Subskrypcja została wstrzymana.')
  }

  // Usuwanie subskrypcji
  async function handleDelete(sub) {
    const confirmed = window.confirm(
      `Czy na pewno chcesz usunąć subskrypcję „${sub.title}”?\nDotychczas naliczone wydatki zostaną zachowane w historii.`,
    )
    if (!confirmed) return

    const result = await api.deleteSubscription(sub.id)
    if (!result.ok) {
      setToast(errorMessage(result.data, 'Nie udało się usunąć subskrypcji.'))
      return
    }

    setSubscriptions((current) => current.filter((item) => item.id !== sub.id))
    setToast('Subskrypcja została usunięta.')
  }

  // Obliczenia podsumowujące
  const activeSubs = subscriptions.filter((s) => s.is_active)
  const totalMonthlyCost = activeSubs.reduce((acc, s) => acc + s.amount, 0)

  return (
    <div className="shell">
      {sidebarOpen ? (
        <button type="button" className="scrim" aria-label="Zamknij menu" onClick={() => setSidebarOpen(false)} />
      ) : null}
      <Sidebar open={sidebarOpen} onClose={() => setSidebarOpen(false)} />

      <main className="content">
        <header className="topbar">
          <div>
            <div className="title-row">
              <button
                type="button"
                className="nav-toggle"
                aria-label="Otwórz menu"
                onClick={() => setSidebarOpen(true)}
              >
                <IconMenu />
              </button>
              <h1>Subskrypcje</h1>
            </div>
            <div className="subtitle">
              Zarządzaj stałymi opłatami cyklicznymi – system automatycznie utworzy wydatek w dniu rozliczenia.
            </div>
          </div>
          <div className="topbar-actions">
            <button type="button" className="btn-primary" onClick={openAddModal}>
              <IconPlus />
              Dodaj subskrypcję
            </button>
          </div>
        </header>

        {/* Podsumowanie miesięczne */}
        <section className="subs-summary-grid">
          <article className="card subs-stat-card">
            <div className="subs-stat-icon">
              <IconWallet />
            </div>
            <div>
              <span className="subs-stat-label">Stałe opłaty miesięczne</span>
              <p className="subs-stat-value">
                {formatMoney(totalMonthlyCost, 'PLN')} <span className="subs-stat-currency">PLN / mies.</span>
              </p>
            </div>
          </article>

          <article className="card subs-stat-card">
            <div className="subs-stat-icon secondary">
              <IconCalendar />
            </div>
            <div>
              <span className="subs-stat-label">Aktywne subskrypcje</span>
              <p className="subs-stat-value">
                {activeSubs.length}{' '}
                <span className="subs-stat-sub">
                  z {subscriptions.length} {subscriptions.length === 1 ? 'zdefiniowanej' : 'zdefiniowanych'}
                </span>
              </p>
            </div>
          </article>
        </section>

        {/* Lista subskrypcji lub stan pusty */}
        {loading ? (
          <div className="card" style={{ padding: '32px', textAlign: 'center', color: '#64748b' }}>
            Ładowanie subskrypcji...
          </div>
        ) : subscriptions.length === 0 ? (
          <article className="card sub-empty-card">
            <div className="sub-empty-icon">
              <IconCalendar size={36} />
            </div>
            <h2>Brak zdefiniowanych subskrypcji</h2>
            <p className="sub-empty-desc">
              Dodaj swoje comiesięczne opłaty (np. Netflix, Spotify, siłownia, internet), aby system sam doliczał je do
              wydatków w odpowiednim dniu każdego miesiąca.
            </p>
            <button type="button" className="btn-primary" onClick={openAddModal}>
              <IconPlus />
              Dodaj pierwszą subskrypcję
            </button>
          </article>
        ) : (
          <section className="subs-cards-grid">
            {subscriptions.map((sub) => {
              const billingDayInfo =
                sub.billing_day >= 29
                  ? `Każdego ${sub.billing_day}. dnia miesiąca (lub w ostatnim dniu)`
                  : `Każdego ${sub.billing_day}. dnia miesiąca`

              return (
                <article key={sub.id} className={`card sub-item-card ${sub.is_active ? '' : 'is-paused'}`}>
                  <div className="sub-item-header">
                    <div className="sub-item-title-wrap">
                      <h3 className="sub-item-title">{sub.title}</h3>
                      <span className="sub-category-tag">
                        {sub.category_color ? (
                          <span
                            className="chip-dot"
                            style={{ background: sub.category_color }}
                            aria-hidden="true"
                          />
                        ) : null}
                        {sub.category_name}
                      </span>
                    </div>
                    <span className={`sub-status-badge ${sub.is_active ? 'active' : 'paused'}`}>
                      {sub.is_active ? 'Aktywna' : 'Wstrzymana'}
                    </span>
                  </div>

                  <div className="sub-item-amount-wrap">
                    <span className="sub-item-amount">{formatMoney(sub.amount, 'PLN')}</span>
                    <span className="sub-item-currency">PLN / mies.</span>
                  </div>

                  <div className="sub-item-meta">
                    <div className="sub-meta-row">
                      <span className="sub-meta-label">Harmonogram:</span>
                      <span className="sub-meta-value">{billingDayInfo}</span>
                    </div>
                    <div className="sub-meta-row">
                      <span className="sub-meta-label">Następna opłata:</span>
                      <span className="sub-meta-value">
                        {sub.is_active ? formatIsoDate(sub.next_billing_date) : 'Wstrzymana (brak naliczeń)'}
                      </span>
                    </div>
                  </div>

                  <div className="sub-item-actions">
                    <button
                      type="button"
                      className="btn-outline btn-sm sub-btn-action"
                      onClick={() => handleToggleActive(sub)}
                      title={sub.is_active ? 'Wstrzymaj naliczanie opłat' : 'Wznów naliczanie opłat'}
                    >
                      {sub.is_active ? (
                        <>
                          <IconPause size={14} /> Wstrzymaj
                        </>
                      ) : (
                        <>
                          <IconPlay size={14} /> Wznów
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      className="btn-outline btn-sm sub-btn-action"
                      onClick={() => openEditModal(sub)}
                      title="Edytuj szczegóły subskrypcji"
                    >
                      <IconPencil size={14} /> Edytuj
                    </button>
                    <button
                      type="button"
                      className="btn-outline btn-sm sub-btn-action sub-btn-delete"
                      onClick={() => handleDelete(sub)}
                      title="Usuń subskrypcję"
                    >
                      <IconTrash size={14} /> Usuń
                    </button>
                  </div>
                </article>
              )
            })}
          </section>
        )}
      </main>

      {/* Modal dodawania i edycji subskrypcji */}
      {editor ? (
        <div className="modal-backdrop" onClick={closeModal}>
          <div
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="sub-modal-title"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="sub-modal-title">{editor.id ? 'Edytuj subskrypcję' : 'Nowa subskrypcja'}</h2>

            <form onSubmit={handleSubmit} noValidate>
              <div className="field">
                <label htmlFor="sub-name">Nazwa subskrypcji</label>
                <input
                  id="sub-name"
                  type="text"
                  placeholder="np. Netflix, Spotify, Siłownia"
                  value={editor.title}
                  onChange={(e) => setEditor({ ...editor, title: e.target.value })}
                  maxLength={150}
                  autoFocus
                />
              </div>

              <div className="field">
                <label htmlFor="sub-amount">Kwota miesięczna (PLN)</label>
                <input
                  id="sub-amount"
                  type="number"
                  min="0.01"
                  step="0.01"
                  inputMode="decimal"
                  placeholder="np. 49.99"
                  value={editor.amount}
                  onChange={(e) => setEditor({ ...editor, amount: e.target.value })}
                />
              </div>

              <div className="field">
                <label htmlFor="sub-category">Kategoria wydatku</label>
                <select
                  id="sub-category"
                  value={editor.category_id}
                  onChange={(e) => setEditor({ ...editor, category_id: e.target.value })}
                >
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="field">
                <label htmlFor="sub-day">Dzień miesiąca rozliczenia (1–31)</label>
                <input
                  id="sub-day"
                  type="number"
                  min="1"
                  max="31"
                  value={editor.billing_day}
                  onChange={(e) => setEditor({ ...editor, billing_day: e.target.value })}
                />

                {/* Podpowiedzi pomocnicze i informacyjne */}
                <div className="sub-day-hint">
                  {parseInt(editor.billing_day, 10) === todayDay ? (
                    <span className="hint-highlight">
                      ✨ Dziś jest {todayDay}. dzień miesiąca — pierwszy wydatek zostanie utworzony od razu po
                      zapisaniu!
                    </span>
                  ) : parseInt(editor.billing_day, 10) < todayDay ? (
                    <span>
                      Dzień {editor.billing_day}. w bieżącym miesiącu już minął. Pierwszy wydatek zostanie naliczony w
                      przyszłym miesiącu.
                    </span>
                  ) : parseInt(editor.billing_day, 10) >= 29 ? (
                    <span>
                      Dla dni 29–31 w krótszych miesiącach (np. luty, kwiecień) opłata naliczy się w ostatnim dniu
                      miesiąca.
                    </span>
                  ) : (
                    <span>W wybranym dniu każdego miesiąca system automatycznie zarejestruje wydatek.</span>
                  )}
                </div>
              </div>

              {editorError ? (
                <p className="auth-error" role="alert" style={{ marginBottom: 12 }}>
                  {editorError}
                </p>
              ) : null}

              <div className="modal-actions">
                <button type="button" className="btn-outline" onClick={closeModal} disabled={isSubmitting}>
                  Anuluj
                </button>
                <button type="submit" className="btn-primary" disabled={isSubmitting}>
                  {isSubmitting ? 'Zapisywanie...' : editor.id ? 'Zapisz zmiany' : 'Dodaj subskrypcję'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Powiadomienie toast */}
      {toast ? (
        <div className="toast-region">
          <aside className="toast" role="status" aria-live="polite">
            {toast}
          </aside>
        </div>
      ) : null}
    </div>
  )
}
