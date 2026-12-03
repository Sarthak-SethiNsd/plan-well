import test from 'node:test'
import assert from 'node:assert/strict'
import fallbackFoods from '../data/foodsFallback.json' with { type: 'json' }
import {
  buildGroceryList,
  computeTargets,
  generate7DayPlan,
  getFoodDatabase,
  parseFoodCSV,
} from '../lib/planner.js'

test('computeTargets calculates weight-based calories and macros accurately', () => {
  const targets = computeTargets(75)
  assert.equal(targets.calories, 1800)
  assert.equal(targets.protein, 142.5)
  assert.equal(targets.fat, 52.5)
  assert.equal(targets.fibre, 25.2)
  assert.equal(targets.carbs, 189.4)
})

test('parseFoodCSV handles CRLF, quoted fields, and rejects invalid CSV', () => {
  const validCSV = [
    'Food Name,Category,State,Calories(kcal),Protein(g),Carbs(g),Fat(g),Fibre(g),Unit',
    '"Cooked White Rice",Common Vegetarian,All India,130,2.7,28.2,0.3,0.4,100 g',
    'Whole Milk,Common Vegetarian,All India,61,3.2,4.8,3.3,0,100 ml',
  ].join('\r\n')

  const parsed = parseFoodCSV(validCSV)
  assert.equal(Object.keys(parsed).length, 2)
  assert.equal(parsed['Cooked White Rice'].calories, 130)
  assert.equal(parsed['Whole Milk'].serving, '100 ml')

  assert.deepEqual(parseFoodCSV(''), {})
  assert.deepEqual(parseFoodCSV('Wrong,Header\n1,2'), {})
})

test('getFoodDatabase falls back to bundled foods when fetch fails', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => ({ ok: false, status: 503 })
  try {
    const db = await getFoodDatabase({ timeoutMs: 1000 })
    assert.ok(Object.keys(db).length >= 100)
    assert.ok('Cooked White Rice' in db)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('generate7DayPlan produces valid 7-day plans across diets, meal counts, and supplements', () => {
  const diets = ['Vegetarian', 'Vegetarian + Egg', 'Non-Vegetarian']
  const mealCounts = [2, 3, 4, 5, 6]
  const supplements = [
    {
      type: 'protein_powder',
      macroBasis: 'perServing',
      servingGrams: null,
      perServing: { calories: 120, protein: 24, carbs: 3, fat: 1.5, fibre: 0.5 },
    },
    {
      type: 'protein_bar',
      macroBasis: 'per100g',
      servingGrams: 60,
      perServing: { calories: 210, protein: 20, carbs: 18, fat: 6, fibre: 5 },
    },
  ]

  for (const diet of diets) {
    for (const meals of mealCounts) {
      const plan = generate7DayPlan(75, 'Maharashtra', diet, meals, fallbackFoods, supplements)
      assert.equal(plan.weeklyPlan.length, 7)

      for (const day of plan.weeklyPlan) {
        assert.equal(day.meals.length, meals)
        for (const meal of day.meals) {
          for (const item of meal.items) {
            assert.ok(item.qty > 0, `Expected positive qty for ${item.name}`)
            for (const macro of ['calories', 'protein', 'carbs', 'fat', 'fibre']) {
              assert.ok(Number.isFinite(item.macros[macro]), `Expected finite ${macro}`)
              assert.ok(item.macros[macro] >= 0, `Expected non-negative ${macro}`)
            }
          }
        }
      }

      const grocery = buildGroceryList(plan.weeklyPlan, fallbackFoods)
      assert.ok(grocery.totalItems > 0)
      assert.ok(grocery.categories.some(c => c.category === 'Supplements'))
    }
  }
})

test('buildGroceryList aggregates quantities and formats kg/L/scoops cleanly', () => {
  const mockWeeklyPlan = [
    {
      day: 1,
      meals: [
        {
          meal: 'Breakfast',
          items: [
            { name: 'Cooked Oats', qty: 600, unit: 'g' },
            { name: 'Whole Milk', qty: 500, unit: 'ml' },
            { name: 'Protein Powder', qty: 1, unit: ' scoop' },
          ],
        },
      ],
    },
    {
      day: 2,
      meals: [
        {
          meal: 'Breakfast',
          items: [
            { name: 'Cooked Oats', qty: 600, unit: 'g' },
            { name: 'Whole Milk', qty: 500, unit: 'ml' },
            { name: 'Protein Powder', qty: 1, unit: ' scoop' },
          ],
        },
      ],
    },
  ]

  const grocery = buildGroceryList(mockWeeklyPlan, fallbackFoods)
  assert.equal(grocery.totalItems, 3)

  const grains = grocery.categories.find(c => c.category === 'Grains & Cereals')
  assert.equal(grains.items[0].formattedQty, '1.2 kg (1200 g)')
  assert.equal(grains.items[0].daysCount, 2)

  const dairy = grocery.categories.find(c => c.category === 'Dairy')
  assert.equal(dairy.items[0].formattedQty, '1 L (1000 ml)')

  const supps = grocery.categories.find(c => c.category === 'Supplements')
  assert.equal(supps.items[0].formattedQty, '2 scoops')
})
