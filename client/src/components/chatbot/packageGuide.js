import { formatINR } from '../../utils/adminHelpers'

export const PACKAGE_PROMPT = 'Suggest me the best package'
export const PACKAGE_PREFERENCES = ['Budget', 'Balanced', 'Premium']

const TIERS = [
  { name: 'Silver', feature: 'basic accommodation, ritual assistance and local transport' },
  { name: 'Gold', feature: 'premium accommodation, AC transport and Satvik meals' },
  { name: 'Platinum', feature: 'luxury accommodation, premium AC transport and complete ritual management' },
]

const RECOMMENDATION_INTENT = /\b(?:recommend|suggest)\b.*\b(?:package|plan)\b|\b(?:best|which)\s+(?:package|plan)\b|\b(?:kaunsa|konsa|kaun sa)\s+package\b|पैकेज.*(?:सुझा|बताओ|बेहतर|कौन)|(?:कौन|सुझा).*पैकेज/i
const CANCEL = /^(?:cancel|stop|never mind|rehne do|रहने दो|रद्द करें)[.!]?$/i

function budgetInRupees(text) {
  const value = text.toLowerCase().replace(/[₹,]/g, '').trim()
  const match = value.match(/^(?:rs\.?\s*)?(\d+(?:\.\d{1,2})?)\s*(k|thousand|lakh|lac|rupees?|inr|हज़ार|हजार|लाख)?$/i)
  if (!match) return null
  const multiplier = /^(lakh|lac|लाख)$/.test(match[2]) ? 100000 : /^(k|thousand|हज़ार|हजार)$/.test(match[2]) ? 1000 : 1
  const amount = Number(match[1]) * multiplier
  return Number.isFinite(amount) && amount > 0 && amount <= Number.MAX_SAFE_INTEGER ? amount : null
}

export function guidePackage(state, input, prices) {
  const text = input.trim().replace(/[०-९]/g, (digit) => String(digit.charCodeAt(0) - 0x0966))
  if (RECOMMENDATION_INTENT.test(text)) {
    return { state: { step: 'travellers' }, content: 'How many people are travelling? Enter a number from 1 to 10.' }
  }
  if (!state) return null
  if (CANCEL.test(text)) return { state: null, content: 'Package suggestion cancelled. You can start again whenever you like.' }

  if (state.step === 'travellers') {
    const travellers = Number(text.match(/^(\d{1,2})(?:\s+(?:people|persons?|travellers?|adults?|लोग))?$/i)?.[1])
    if (!Number.isInteger(travellers) || travellers < 1 || travellers > 10) {
      return { state, content: 'Please enter the number of travellers from 1 to 10.' }
    }
    return { state: { step: 'budget', travellers }, content: 'What’s your total budget for everyone, in rupees? For example, ₹45,000 or 45k.' }
  }

  if (state.step === 'budget') {
    const budget = budgetInRupees(text)
    if (budget === null) return { state, content: 'Please enter your total budget in rupees, for example ₹45,000 or 45k.' }
    return {
      state: { ...state, step: 'preference', budget },
      content: 'What matters most to you? Choose Budget, Balanced or Premium.',
    }
  }

  const preference = PACKAGE_PREFERENCES.findIndex((label) => label.toLowerCase() === text.toLowerCase())
  if (preference === -1) return { state, content: 'Please choose Budget, Balanced or Premium.' }

  const { travellers, budget } = state
  const options = TIERS.map((tier) => ({ ...tier, total: prices[tier.name] * travellers }))
  const minimum = options.reduce((lowest, tier) => tier.total < lowest.total ? tier : lowest)
  const pick = options.slice(0, preference + 1).findLast((tier) => tier.total <= budget)
    ?? (minimum.total <= budget ? minimum : undefined)
  if (!pick) {
    return {
      state: { step: 'budget', travellers },
      content: `The lowest listed total for ${travellers} traveller(s) is ${formatINR(minimum.total)} for ${minimum.name}. Enter a higher budget to try again, or type Cancel.`,
    }
  }

  return {
    state: null,
    content: pick === options[preference]
      ? `I'd suggest **${pick.name}** for ${pick.feature}.`
      : `I'd suggest **${pick.name}**. It fits your budget and includes ${pick.feature}.`,
    recommendation: { recommended_package: pick.name, travellers, totalPrice: pick.total },
  }
}
