import { useEffect, useRef, useState } from 'react'
import Head from 'next/head'
import Link from 'next/link'
import AuthNav from '../components/AuthNav'
import { deleteMealPlan, getMealPlans } from '../lib/firebase'
import { buildGroceryList } from '../lib/planner'
import { useAuth } from '../lib/useAuth'
import homeStyles from '../styles/Home.module.css'
import styles from '../styles/MyPlans.module.css'

function formatDate(value) {
  if (!value) return 'Date unavailable'
  const date = typeof value.toDate === 'function' ? value.toDate() : new Date(value)
  if (Number.isNaN(date.getTime())) return 'Date unavailable'
  return date.toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  })
}

function prettyDietType(value) {
  return {
    vegetarian: 'Vegetarian',
    'vegetarian+egg': 'Vegetarian + Egg',
    'non-vegetarian': 'Non-Vegetarian',
  }[value] || value
}

function SavedPlanDetails({ savedPlan }) {
  const plan = savedPlan?.plan
  if (!plan?.weeklyPlan) {
    return <p className={styles.emptyText}>This saved plan could not be displayed.</p>
  }

  const grocery = buildGroceryList(plan.weeklyPlan)

  return (
    <div className={styles.detailStack}>
      {grocery.categories.length > 0 && (
        <section className={styles.detailDay}>
          <h3>🛒 7-Day Grocery List ({grocery.totalItems} items)</h3>
          <div className={styles.groceryGrid}>
            {grocery.categories.map(group => (
              <div key={group.category} className={styles.groceryGroup}>
                <h4>{group.category}</h4>
                <div className={styles.detailFoods}>
                  {group.items.map(item => (
                    <div key={`${group.category}-${item.name}`} className={styles.detailFoodRow}>
                      <span>{item.name}</span>
                      <strong>{item.formattedQty}</strong>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
      {plan.weeklyPlan.map(day => (
        <section key={day.day} className={styles.detailDay}>
          <h3>Day {day.day}</h3>
          {day.meals.map((meal, index) => (
            <div key={`${day.day}-${meal.meal}-${index}`} className={styles.detailMeal}>
              <div className={styles.detailMealHeader}>
                <strong>{meal.meal}</strong>
              </div>
              <div className={styles.detailFoods}>
                {meal.items.map((item, itemIndex) => (
                  <div key={`${item.name}-${itemIndex}`} className={styles.detailFoodRow}>
                    <span>{item.name}</span>
                    <strong>{item.qty}{item.unit}</strong>
                  </div>
                ))}
              </div>
              <p className={styles.detailMacros}>
                Cal: {meal.mealTotals.calories} kcal | Protein: {meal.mealTotals.protein}g | Carbs: {meal.mealTotals.carbs}g | Fat: {meal.mealTotals.fat}g
              </p>
            </div>
          ))}
        </section>
      ))}
    </div>
  )
}

export default function MyPlans() {
  const auth = useAuth()
  const [plans, setPlans] = useState([])
  const [loadingPlans, setLoadingPlans] = useState(false)
  const [error, setError] = useState('')
  const [selectedPlan, setSelectedPlan] = useState(null)
  const [deletingId, setDeletingId]           = useState('')
  const [downloadingPlanId, setDownloadingPlanId] = useState('')
  const closeBtnRef = useRef(null)

  useEffect(() => {
    if (!selectedPlan) return undefined
    closeBtnRef.current?.focus()
    function handleKeyDown(event) {
      if (event.key === 'Escape') setSelectedPlan(null)
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [selectedPlan])

  useEffect(() => {
    if (auth.loading) return
    if (!auth.user) {
      setPlans([])
      setLoadingPlans(false)
      return
    }

    let active = true
    setLoadingPlans(true)
    setError('')

    getMealPlans(auth.user.uid)
      .then(items => {
        if (active) setPlans(items)
      })
      .catch(err => {
        console.error('Failed to load meal plans:', err)
        if (active) setError('We could not load your saved meal plans. Please try again.')
      })
      .finally(() => {
        if (active) setLoadingPlans(false)
      })

    return () => {
      active = false
    }
  }, [auth.loading, auth.user])

  async function handleDelete(planId) {
    const confirmed = window.confirm('Delete this saved meal plan? This cannot be undone.')
    if (!confirmed) return

    setDeletingId(planId)
    setError('')
    try {
      await deleteMealPlan(planId)
      setPlans(currentPlans => currentPlans.filter(plan => plan.id !== planId))
      if (selectedPlan?.id === planId) setSelectedPlan(null)
    } catch (err) {
      console.error('Failed to delete meal plan:', err)
      setError('We could not delete that meal plan. Please try again.')
    } finally {
      setDeletingId('')
    }
  }

  async function handleDownloadPDF(savedPlan) {
    if (downloadingPlanId) return
    setDownloadingPlanId(savedPlan.id)
    setError('')
    try {
      const { generateMealPlanPDF } = await import('../lib/generatePDF')
      // Saved plans don't carry the foods DB, so the reference table is omitted.
      await generateMealPlanPDF(savedPlan.plan, null)
    } catch (err) {
      console.error('PDF generation failed:', err)
      setError('We could not generate the PDF for that meal plan. Please try again.')
    } finally {
      setDownloadingPlanId('')
    }
  }

  return (
    <>
      <Head>
        <title>My Meal Plans - Plan Well</title>
        <meta name="description" content="View saved Plan Well meal plans." />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </Head>

      <div className={homeStyles.page}>
        <header className={homeStyles.header}>
          <div className={homeStyles.headerInner}>
            <Link href="/" className={homeStyles.logo}>
              <span className={homeStyles.logoIcon}>🥗</span>
              <span className={homeStyles.logoText}>Plan Well</span>
            </Link>
            <AuthNav
              user={auth.user}
              loading={auth.loading}
              isConfigured={auth.isFirebaseConfigured}
              onSignIn={auth.signIn}
              onSignOut={auth.signOut}
            />
          </div>
        </header>

        <main className={styles.pageShell}>
          <section className={styles.pageHeader}>
            <h1>My Meal Plans</h1>
            <p>Review your saved 7-day meal plans and open the full details whenever you need them.</p>
          </section>

          {!auth.loading && !auth.user && (
            <div className={styles.stateCard}>Please sign in to view your saved meal plans.</div>
          )}

          {auth.user && loadingPlans && (
            <div className={styles.stateCard}>Loading your saved meal plans...</div>
          )}

          {auth.user && error && (
            <div className={styles.errorCard}>{error}</div>
          )}

          {auth.user && !loadingPlans && !error && plans.length === 0 && (
            <div className={styles.stateCard}>You haven't generated any meal plans yet.</div>
          )}

          {auth.user && plans.length > 0 && (
            <div className={styles.planGrid}>
              {plans.map(plan => (
                <article key={plan.id} className={styles.planCard}>
                  <div>
                    <p className={styles.dateLabel}>{formatDate(plan.createdAt)}</p>
                    <h2>{prettyDietType(plan.dietType)}</h2>
                  </div>
                  <dl className={styles.planMeta}>
                    <div><dt>Weight</dt><dd>{plan.weight} kg</dd></div>
                    <div><dt>State</dt><dd>{plan.state}</dd></div>
                    <div><dt>Meals</dt><dd>{plan.mealsPerDay} per day</dd></div>
                  </dl>
                  <div className={styles.cardActions}>
                    <button type="button" className={styles.primaryBtn} onClick={() => setSelectedPlan(plan)}>View Plan</button>
                    <button
                      type="button"
                      className={styles.downloadBtn}
                      onClick={() => handleDownloadPDF(plan)}
                      disabled={downloadingPlanId === plan.id}
                    >
                      {downloadingPlanId === plan.id ? 'Generating...' : '📄 Download PDF'}
                    </button>
                    <button type="button" className={styles.dangerBtn} onClick={() => handleDelete(plan.id)} disabled={deletingId === plan.id}>
                      {deletingId === plan.id ? 'Deleting...' : 'Delete Plan'}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </main>

        {selectedPlan && (
          <div
            className={styles.modalBackdrop}
            role="dialog"
            aria-modal="true"
            aria-label="Saved meal plan details"
            onClick={event => {
              if (event.target === event.currentTarget) setSelectedPlan(null)
            }}
          >
            <div className={styles.modal}>
              <div className={styles.modalHeader}>
                <div>
                  <p className={styles.dateLabel}>{formatDate(selectedPlan.createdAt)}</p>
                  <h2>{prettyDietType(selectedPlan.dietType)} Plan</h2>
                </div>
                <div className={styles.modalActions}>
                  <button
                    type="button"
                    className={styles.downloadBtn}
                    onClick={() => handleDownloadPDF(selectedPlan)}
                    disabled={downloadingPlanId === selectedPlan.id}
                  >
                    {downloadingPlanId === selectedPlan.id ? 'Generating...' : '📄 Download PDF'}
                  </button>
                  <button ref={closeBtnRef} type="button" className={styles.closeBtn} onClick={() => setSelectedPlan(null)}>Close</button>
                </div>
              </div>
              <SavedPlanDetails savedPlan={selectedPlan} />
            </div>
          </div>
        )}
      </div>
    </>
  )
}
