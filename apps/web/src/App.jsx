import AdminStyleRecommendations from './components/AdminStyleRecommendations'
import TransactionHistory from './components/TransactionHistory';
import TradeTile from './components/TradeTile';
import ListingConditionSelector from './components/ListingConditionSelector';
import { useSignIn, useSignUp } from '@clerk/react/legacy';
import { jouftUserId } from '../../../packages/app-client/src/clerkIdentity.mjs';
import {downloadableShippingLabels} from '../../../packages/app-client/src/shippingPurchaseControls.mjs';
import {loadTradeDetails} from '../../../packages/app-client/src/tradeDetails.mjs';
import TradeDetails from './components/TradeDetails';
import { notificationCursor } from '../../../packages/app-client/src/notificationCursor.mjs';
import MarketplaceGuidance from './components/MarketplaceGuidance';
import ProfileSizeSelect from './components/ProfileSizeSelect';
import { PROFILE_SECTION_INFO, PROFILE_APPAREL_SIZES, PROFILE_SHOE_SIZES, sectionSnapshot, sectionSavePayload, withProfileGender, subscriptionPlanAction } from '../../../packages/app-client/src/profileSettings.mjs';
import ActivityBanner from './components/ActivityBanner';
import { enqueueActivityBanner, dismissActivityBanner } from '../../../packages/app-client/src/activityBanners.mjs';
import { MATCHING_EXPLANATION, marketplaceEmptyMessage } from '../../../packages/app-client/src/marketplaceGuidance.mjs';
import { listingDisplaySize } from '../../../packages/app-client/src/listingSizes.mjs';
import ListingSubcategorySelector from './components/ListingSubcategorySelector';
import { validListingSubcategory } from '../../../packages/app-client/src/listingSubcategories.mjs';
import ListingSizeSelector from './components/ListingSizeSelector';
import { tradeAcceptanceIssue } from '../../../packages/app-client/src/tradeAcceptance.mjs'
import ShippingPurchaseDialog from './components/ShippingPurchaseDialog'
import { shippingLabelNotice } from '../../../packages/app-client/src/shippingLabelNotice.mjs'
import { inboxShippingState } from '../../../packages/app-client/src/inboxShippingState.mjs'
import { CONTIGUOUS_US_STATES, SHIPPING_REGION_NOTICE } from '../../../packages/app-client/src/shippingRegions.mjs'
import AdminShippingRates from './components/AdminShippingRates'
import AdminShippingPurchases from './components/AdminShippingPurchases'
import { shippingConfirmationText } from '../../../packages/app-client/src/shippingConfirmation.mjs'
import { isAlreadySignedInError } from './lib/authSession.mjs'
import AccessRequestPage from './components/AccessRequestPage'
import AdminAccessRequests from './components/AdminAccessRequests'
import { defaultUsername } from '../../../packages/app-client/src/username.mjs'
import { reviewDescription } from './lib/reviewDescription.mjs'
import TrialInvitations from './components/TrialInvitations'
import SupportPage from './components/SupportPage'
import { JOUFT_GOAL_OPTIONS, normalizeProfileGoals, needsGoalSelection } from './lib/profileGoals'
import { Fragment, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { MANNEQUIN_DISCLAIMER, isMannequinImage, closetCardImages, marketplaceCardImages } from '../../../packages/app-client/src/mannequinDisclosure'
import {
  useAuth,
  useClerk,
  useUser,
} from '@clerk/react'
import { FiBell } from 'react-icons/fi'
import { FaFacebookF, FaPinterestP } from 'react-icons/fa'
import { createWebApiClient, setWebBearerTokenProvider } from './lib/apiClient'
import { navigateTabLink, initializeAppHistory, writeAppHistory, backInApp } from './lib/navigation.mjs'
import { reconcileListingImages } from './lib/listingMedia.mjs'
import { createPhotoCarousel, movePhotoCarousel } from './lib/photoCarousel.mjs'
import { withPhotoCheckTimeout } from '../../../packages/app-client/src/photoCheck.js'
import { tradeOfferGroup, tradeOfferStatusMessage, tradeOfferDetailsAction } from '../../../packages/app-client/src/tradeOffers.js'
import TradeItemPicker from './components/TradeItemPicker'
import ListingPhotoEditor from './components/ListingPhotoEditor'
import PhotoNavigation from './components/PhotoNavigation'
import NotificationsPage from './components/NotificationsPage'
import EmailUpdatesPreference from './components/EmailUpdatesPreference'
import AnalysisGuidePage from './components/AnalysisGuidePage'
import ListingAgentChat from './components/ListingAgentChat'
import AssistantConversation from './components/AssistantConversation'
import { matchPhotoUrls } from '../../../packages/app-client/src/matchPhotos'
import jouftLogo from './assets/jouft-logo.png'

const API_DEFAULT =
  import.meta.env.VITE_API_BASE_URL ||
  (typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:8000')
const CLERK_ENABLED = Boolean(import.meta.env.VITE_CLERK_PUBLISHABLE_KEY)
const LISTING_AGENT_ENABLED = import.meta.env.VITE_LISTING_AGENT_ENABLED === 'true'
const CONVERSATION_PILOT_ENABLED = import.meta.env.VITE_ASSISTANT_CONVERSATIONS_ENABLED === 'true'
const IS_PROD = Boolean(import.meta.env.PROD)
const VALID_TABS = new Set(['market', 'portfolio', 'closet_matches', 'inbox', 'trade_details', 'sender_items', 'profile', 'profile_setup', 'admin', 'style_recommendations', 'trade', 'edit_listing', 'review_listing', 'notifications', 'assistant'])
const TEMP_SHOW_PROFILE_QUESTIONNAIRE_ON_LOGIN = false
const LISTINGS_PAGE_SIZE = 24

function LogoJ({ small = false }) {
  return <span className={`app-assistant-logo-j${small ? ' is-small' : ''}`} aria-hidden="true"><img src={jouftLogo} alt="" /></span>
}

function tabFromLocation() {
  if (typeof window === 'undefined') return 'market'
  const params = new URLSearchParams(window.location.search)
  const tab = String(params.get('tab') || '').trim().toLowerCase()
  return VALID_TABS.has(tab) ? tab : 'market'
}

function hasExplicitTabInLocation() {
  if (typeof window === 'undefined') return false
  const params = new URLSearchParams(window.location.search)
  const tab = String(params.get('tab') || '').trim().toLowerCase()
  return VALID_TABS.has(tab)
}

function tabHref(tab) {
  return `/?tab=${encodeURIComponent(tab)}`
}

function valueHasAdminRole(value) {
  if (!value) return false
  if (typeof value === 'string') return value.trim().toLowerCase() === 'admin'
  if (Array.isArray(value)) return value.some(valueHasAdminRole)
  return false
}

function hasAdminRoleFromObject(value) {
  if (!value || typeof value !== 'object') return false
  const candidates = [
    value.role,
    value.roles,
    value.orgRole,
    value.org_role,
    value.organizationRole,
    value.organization_role,
    value.permissions,
  ]
  for (const key of ['publicMetadata', 'privateMetadata', 'metadata']) {
    const metadata = value[key]
    if (metadata && typeof metadata === 'object') {
      candidates.push(metadata.role, metadata.roles, metadata.permissions)
    }
  }
  return candidates.some(valueHasAdminRole)
}

const PASSWORD_MIN_LENGTH = 8
const PASSWORD_REQUIREMENTS = [
  `At least ${PASSWORD_MIN_LENGTH} characters`,
  'At least one letter',
  'At least one uppercase letter',
  'At least one number',
]

function passwordValidationError(value) {
  const password = String(value || '')
  if (password.length < PASSWORD_MIN_LENGTH) return `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`
  if (!/[A-Za-z]/.test(password)) return 'Password must include at least one letter.'
  if (!/[A-Z]/.test(password)) return 'Password must include at least one uppercase letter.'
  if (!/\d/.test(password)) return 'Password must include at least one number.'
  return ''
}

function editListingHref(listingId) {
  return `/?tab=edit_listing&listing=${encodeURIComponent(listingId || '')}`
}

function reviewListingHref(listingId) {
  return `/?tab=review_listing&listing=${encodeURIComponent(listingId || '')}`
}

function marketListingHref(listingId) {
  return `/?tab=market&listing=${encodeURIComponent(listingId || '')}`
}

function closetMatchesHref(listingId) {
  return `/?tab=closet_matches&listing=${encodeURIComponent(listingId || '')}`
}

function listingIdFromLocation() {
  if (typeof window === 'undefined') return ''
  const params = new URLSearchParams(window.location.search)
  return String(params.get('listing') || '').trim()
}

function ownerFirstName(name, fallback = 'Member') {
  const value = String(name || '').trim()
  if (!value) return fallback
  return `@${value.replace(/^@/, '').replace(/\s+/g, '_')}`
}

const seedListings = [
  {
    id: 'seed-1', owner: 'Mara', title: 'Louis Vuitton Neverfull MM Monogram Tote', mode: 'trade', category: 'handbag', brand: 'Louis Vuitton', condition: 'LikeNew', estimatedValue: 960, city: 'New York, NY', image: 'https://images.unsplash.com/photo-1584917865442-de89df76afd3?auto=format&fit=crop&w=800&q=80', wants: 'Designer tote or shoulder bag in the $850-$1,100 range', tags: ['authenticated', 'monogram', 'trade-only'],
  },
  {
    id: 'seed-2', owner: 'Eli', title: 'Nike Dunk Low Panda (US 10)', mode: 'trade', category: 'shoes', brand: 'Nike', condition: 'LikeNew', estimatedValue: 110, city: 'Austin, TX', image: 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?auto=format&fit=crop&w=800&q=80', wants: 'Open to sneaker or streetwear trades', tags: ['sneakers', 'size-10', 'verified-receipt'],
  },
  {
    id: 'seed-3', owner: 'Nina', title: 'Burberry Nova Check Wool Scarf', mode: 'trade', category: 'clothes', brand: 'Burberry', condition: 'LikeNew', estimatedValue: 170, city: 'Seattle, WA', image: 'https://images.unsplash.com/photo-1520903920243-00d872a2d1c9?auto=format&fit=crop&w=800&q=80', wants: 'Trade for premium sneakers or a small leather good', tags: ['accessory', 'winter', 'trade'],
  },
  {
    id: 'seed-4', owner: 'Jordan', title: 'Coach Tabby Shoulder Bag 26', mode: 'trade', category: 'handbag', brand: 'Coach', condition: 'LikeNew', estimatedValue: 280, city: 'Chicago, IL', image: 'https://images.unsplash.com/photo-1594223274512-ad4803739b7c?auto=format&fit=crop&w=800&q=80', wants: 'Open to equal-value trade', tags: ['shoulder-bag', 'neutral', 'modern'],
  },
]

function money(value) {
  if (value == null || Number.isNaN(Number(value))) return 'N/A'
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(Number(value))
}

function itemMoney(value) { return value != null && Number(value)>0 ? money(value) : '' }

function moneyWithCents(value, currency = 'USD') {
  if (value == null || value === '' || Number.isNaN(Number(value))) return 'N/A'
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency || 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value))
}

const JOUFT_SENDER_SHIPPING_FLAT_RATE = 6.49
const JOUFT_SENDER_SHIPPING_FLAT_RATE_MAX_OZ = 32

function estimatedShippingWeightOzFromListing(listing) {
  const weight = listing?.analysis?.item_profile?.shipping_profile?.estimated_weight_oz
  if (typeof weight === 'number' && weight >= 1 && weight <= 240) return weight
  if (typeof weight === 'string') {
    const match = weight.match(/(\d+(?:\.\d+)?)/)
    if (match) {
      let numeric = Number(match[1])
      if (/\blb|\bpound/i.test(weight)) numeric *= 16
      if (numeric >= 1 && numeric <= 240) return numeric
    }
  }
  return JOUFT_SENDER_SHIPPING_FLAT_RATE_MAX_OZ
}

function estimatedSenderShippingChargeForListings(listings) {
  const selected = Array.isArray(listings) ? listings.filter(Boolean) : []
  if (selected.length === 0) return null
  const maxWeightOz = Math.max(...selected.map(estimatedShippingWeightOzFromListing))
  if (maxWeightOz <= JOUFT_SENDER_SHIPPING_FLAT_RATE_MAX_OZ) {
    return { amount: JOUFT_SENDER_SHIPPING_FLAT_RATE, currency: 'USD', display: '$6.49' }
  }
  return null
}

function normalizeMode() {
  return 'Trade'
}

function confidenceLabel(value) {
  if (value == null) return 'n/a'
  return `${Math.round(value * 100)}%`
}

function VisualConditionDebug({ assessment }) {
  if (!assessment || typeof assessment !== 'object') return null
  const evidence = Array.isArray(assessment.evidence)
    ? assessment.evidence.filter((entry) => typeof entry === 'string' && entry.trim())
    : []
  const fields = [
    ['Wear level', assessment.wear_level],
    ['Box included', assessment.box_included],
    ['Dust bag', assessment.dust_bag_included],
    ['New-in-box signal', assessment.new_in_box_signal],
    ['Pricing tier', assessment.pricing_tier],
    ['Confidence', assessment.confidence == null ? null : confidenceLabel(assessment.confidence)],
  ].filter(([, value]) => value != null && String(value).trim())
  if (fields.length === 0 && evidence.length === 0) return null
  return (
    <div className="visual-condition-debug">
      <p className="eyebrow">Visual Condition Assessment</p>
      {fields.length > 0 && (
        <div className="metric-grid visual-condition-grid">
          {fields.map(([label, value]) => (
            <div key={label}>
              <span>{label}</span>
              <strong>{String(value).includes('_') ? titleCase(String(value).replace(/_/g, ' ')) : String(value)}</strong>
            </div>
          ))}
        </div>
      )}
      {evidence.length > 0 && (
        <div className="visual-condition-evidence">
          <span>Evidence</span>
          <ul>
            {evidence.slice(0, 8).map((entry, idx) => (
              <li key={`${entry}-${idx}`}>{entry}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

function makeId(prefix) {
  const cryptoApi = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return `${prefix}-${cryptoApi.randomUUID()}`
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

function listingRecordId(listing) {
  return String(listing?.listing_id || listing?.id || '').trim()
}

function offerParticipantName(offer, role = 'from') {
  const direct = String(role === 'to' ? offer?.to_name || '' : offer?.from_name || '').trim()
  if (direct && !direct.toLowerCase().startsWith('user_')) return direct.split(/\s+/)[0]
  const subject = String(role === 'to' ? offer?.to_subject || '' : offer?.from_subject || '').trim()
  return subject && !subject.toLowerCase().startsWith('user_') ? subject.split(/\s+/)[0] : 'Member'
}

function emptyShippingAddress() {
  return {
    id: makeId('ship'),
    label: '',
    full_name: '',
    address_line1: '',
    address_line2: '',
    city: '',
    state: '',
    postal_code: '',
    country: 'US',
    is_default: false,
  }
}

function normalizeShippingAddresses(addresses, fallback = null) {
  const normalized = Array.isArray(addresses)
    ? addresses
      .filter((a) => a && typeof a === 'object')
      .map((a) => ({
        id: typeof a.id === 'string' && a.id.trim() ? a.id : makeId('ship'),
        label: typeof a.label === 'string' ? a.label : '',
        full_name: typeof a.full_name === 'string' ? a.full_name : '',
        address_line1: typeof a.address_line1 === 'string' ? a.address_line1 : '',
        address_line2: typeof a.address_line2 === 'string' ? a.address_line2 : '',
        city: typeof a.city === 'string' ? a.city : '',
        state: typeof a.state === 'string' ? a.state : '',
        postal_code: typeof a.postal_code === 'string' ? a.postal_code : '',
        country: typeof a.country === 'string' && a.country.trim() ? a.country : 'US',
        is_default: Boolean(a.is_default),
      }))
    : []
  if (normalized.length > 0) return normalized
  if (fallback && typeof fallback === 'object') {
    const hasLegacy = ['shipping_full_name', 'shipping_address_line1', 'shipping_address_line2', 'shipping_city', 'shipping_state', 'shipping_postal_code', 'shipping_country']
      .some((key) => typeof fallback?.[key] === 'string' && fallback[key].trim())
    if (hasLegacy) {
      return [{
        ...emptyShippingAddress(),
        label: 'Primary',
        full_name: fallback.shipping_full_name || '',
        address_line1: fallback.shipping_address_line1 || '',
        address_line2: fallback.shipping_address_line2 || '',
        city: fallback.shipping_city || '',
        state: fallback.shipping_state || '',
        postal_code: fallback.shipping_postal_code || '',
        country: fallback.shipping_country || 'US',
        is_default: true,
      }]
    }
  }
  return [emptyShippingAddress()]
}

function isCompleteShippingAddress(address) {
  return Boolean(
    String(address?.full_name || '').trim()
    && String(address?.address_line1 || '').trim()
    && String(address?.city || '').trim()
    && String(address?.state || '').trim()
    && String(address?.postal_code || '').trim()
    && String(address?.country || '').trim()
  )
}

function completeShippingAddresses(addresses) {
  return (Array.isArray(addresses) ? addresses : []).filter(isCompleteShippingAddress)
}

function normalizeMultiSizeValue(value) {
  if (Array.isArray(value)) {
    return value
      .map((entry) => (typeof entry === 'string' ? entry.trim() : ''))
      .filter(Boolean)
  }
  if (typeof value !== 'string') return []
  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean)
}

function serializeMultiSizeValue(values) {
  const normalized = normalizeMultiSizeValue(values)
  if (normalized.length === 0) return null
  return normalized.join(', ')
}

function buildSuggestedDescriptionFromProfile(profile, condition = '', brand = '') {
  const modelName = profile?.model_identification?.name?.trim?.() || ''
  const generated = profile?.listing_description?.trim?.() || ''
  const normalizedCondition = String(condition || '').trim()
  const generatedContradictsCondition = ['New', 'NewWithTags'].includes(normalizedCondition)
    && /pre-owned/i.test(generated)
  const generatedMentionsListingAction = /\b(i\s*(?:am|['’]m)\s+(?:listing|selling)|listing my)\b/i.test(generated)
  if (generated && !generatedMentionsListingAction && !generatedContradictsCondition) return generated

  const attrs = Array.isArray(profile?.model_identification?.attributes)
    ? profile.model_identification.attributes.filter((a) => typeof a === 'string' && a.trim())
    : []
  const signatures = Array.isArray(profile?.visual_signatures)
    ? profile.visual_signatures.filter((a) => typeof a === 'string' && a.trim())
    : []
  const details = (attrs.length ? attrs : signatures).slice(0, 4)
  const normalizedBrand = String(brand || profile?.candidate_brand || '').trim()
  const itemName = normalizedBrand && modelName && !modelName.toLowerCase().includes(normalizedBrand.toLowerCase())
    ? `${normalizedBrand} ${modelName}`
    : (modelName || normalizedBrand || 'item')
  if (itemName === 'item' && details.length === 0) return ''

  const sentences = [`${itemName}.`]
  if (normalizedCondition === 'NewWithTags') sentences.push("It's new with tags.")
  else if (normalizedCondition === 'New') sentences.push("It's new.")
  else if (normalizedCondition === 'LikeNew') sentences.push("It's in like-new condition.")
  if (details.length) sentences.push(`It features ${details.join(', ')}.`)
  return sentences.join(' ')
}

function isLegacyGeneratedDescription(value, profile) {
  const description = String(value || '').trim()
  const modelName = profile?.model_identification?.name?.trim?.() || ''
  const attrs = Array.isArray(profile?.model_identification?.attributes)
    ? profile.model_identification.attributes.filter((entry) => typeof entry === 'string' && entry.trim()).slice(0, 6)
    : []
  if (!description) return false
  if (modelName && description === `Pre-owned ${modelName}.`) return true
  if (modelName && attrs.length && description === `${modelName}. Key details: ${attrs.join(', ')}.`) return true
  return !modelName && attrs.length > 0 && description === `Key details: ${attrs.join(', ')}.`
}

function isGenericTradeNote(value) {
  const normalized = String(value || '').trim().toLowerCase().replace(/[.!\s]+$/g, '')
  return normalized === 'open to similar-value offers'
    || normalized === 'open to similar value offers'
    || normalized === 'no description provided'
}

function meaningfulDescription(value) {
  const text = String(value || '').trim()
  return text && !isGenericTradeNote(text) ? text : ''
}

function cleanupParagraphBreaks(value) {
  return String(value || '')
    .replace(/\r\n/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

function sentenceChunks(value) {
  return String(value || '')
    .match(/[^.!?]+[.!?]+(?:["')\]]+)?|[^.!?]+$/g)
    ?.map((sentence) => sentence.trim())
    .filter(Boolean) || []
}

function splitCommaDetails(value) {
  const normalized = String(value || '').replace(/\s+/g, ' ').trim()
  if (normalized.length < 140) return [normalized].filter(Boolean)
  const parts = normalized
    .split(/,\s+(?=(?:and\s+)?(?:a|an|the|small|large|stacked|single|double|gold|silver|black|white|beige|brown|red|blue|green|pink|leather|canvas|suede|wool|cotton|silk|chain|logo|hardware|strap|heel|toe|zip|pocket|closure|handle|shoulder|silhouette)\b)/i)
    .map((part) => part.trim())
    .filter(Boolean)
  if (parts.length < 3) return [normalized]
  const grouped = []
  for (let i = 0; i < parts.length; i += 2) grouped.push(parts.slice(i, i + 2).join(', '))
  return grouped
}

function organizeDescriptionParagraphs(value) {
  const existing = cleanupParagraphBreaks(value)
  if (!existing) return ''

  const normalized = existing.replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim()
  const paragraphs = []
  const labeledPattern = /\b(Key details|Condition|Wear|Flaws|Measurements|Size|Material|Materials|Color|Hardware|Authenticity|Notes|Trade notes):/gi
  const labeledMatches = [...normalized.matchAll(labeledPattern)]

  if (labeledMatches.length > 0) {
    const firstLabel = labeledMatches[0]
    const intro = normalized.slice(0, firstLabel.index).trim()
    if (intro) paragraphs.push(...sentenceChunks(intro).slice(0, 2))

    labeledMatches.forEach((match, index) => {
      const start = match.index
      const end = index + 1 < labeledMatches.length ? labeledMatches[index + 1].index : normalized.length
      const section = normalized.slice(start, end).trim()
      if (!section) return
      const [labelPart, ...bodyParts] = section.split(':')
      const label = labelPart.trim()
      const body = bodyParts.join(':').trim()
      if (!body) {
        paragraphs.push(section)
        return
      }
      const bodySentences = sentenceChunks(body)
      if (label.toLowerCase() === 'key details' && bodySentences.length <= 1) {
        const detailParagraphs = splitCommaDetails(body)
        paragraphs.push(`${label}: ${detailParagraphs.shift()}`)
        paragraphs.push(...detailParagraphs)
        return
      }
      paragraphs.push(`${label}: ${bodySentences.shift() || body}`)
      paragraphs.push(...bodySentences)
    })
  } else {
    const sentences = sentenceChunks(normalized)
    if (sentences.length <= 2) return normalized
    paragraphs.push(sentences.shift())
    while (sentences.length > 0) paragraphs.push(sentences.splice(0, 2).join(' '))
  }

  return cleanupParagraphBreaks(paragraphs.filter(Boolean).join('\n\n'))
}

function getListingDescription(item) {
  if (!item) return ''
  const profile = item.analysis?.item_profile
  const description = meaningfulDescription(item.description)
  if (description && !isLegacyGeneratedDescription(description, profile)) return description
  const suggested = buildSuggestedDescriptionFromProfile(profile, item.condition, item.brand)
  if (suggested) return suggested
  const wants = meaningfulDescription(item.wants)
  if (wants) return wants
  return ''
}

function ListingDescriptionParagraphs({ item, fallback = 'No description provided.', className = 'listing-description-paragraphs' }) {
  const description = organizeDescriptionParagraphs(getListingDescription(item))
  if (!description) return <p className="listing-notes">{fallback}</p>
  return (
    <div className={className}>
      {description.split(/\n{2,}/).map((paragraph, idx) => (
        <p key={`${item?.id || item?.listing_id || 'listing'}-description-${idx}`} className="listing-notes">
          {paragraph}
        </p>
      ))}
    </div>
  )
}

function getListingGallery(item) {
  if (!item) return []
  const listedImageEntries = Array.isArray(item.listedImages) && item.listedImages.length > 0
    ? item.listedImages
    : Array.isArray(item.listed_images) && item.listed_images.length > 0 ? item.listed_images : []
  const raw = listedImageEntries.length > 0
    ? listedImageEntries.map((entry) => entry?.d_img || entry?.display_image || entry?.image || entry?.p_img)
    : Array.isArray(item.images) && item.images.length > 0 ? item.images : [item.image]
  const seen = new Set()
  return raw.filter((src) => {
    const value = typeof src === 'string' ? src.trim() : ''
    if (!value || seen.has(value)) return false
    seen.add(value)
    return true
  })
}

function missingPublishFields(listing) {
  const missing = []
  const gallery = getListingGallery(listing)
  const title = String(listing?.title || '').trim()
  const category = String(listing?.category || '').trim().toLowerCase()
  const brand = String(listing?.brand || '').trim()
  const condition = String(listing?.condition || '').trim()
  const value = Number(listing?.estimatedValue || 0)
  const size = String(listing?.size || '').trim()
  const validCategories = new Set(['clothes', 'shoes', 'handbag', 'accessories'])
  const validConditions = new Set(['NewWithTags', 'New', 'LikeNew'])

  if (gallery.length < 1) missing.push('photos')
  if (!title || title.toLowerCase() === 'new listing' || title.toLowerCase() === 'untitled listing') missing.push('title')
  if (!validCategories.has(category)) missing.push('category')
  if (!brand || ['unknown', 'analyzing...', 'n/a'].includes(brand.toLowerCase())) missing.push('brand')
  if (!validConditions.has(condition)) missing.push('condition')
  if (listing?.item_review_required) missing.push('manual review')
  if ((category === 'clothes' || category === 'shoes') && !size) missing.push('size')
  return missing
}

function missingPublishFieldsMessage(listing) {
  const missing = missingPublishFields(listing)
  if (listing?.item_review_required || listing?.analysis?.pricing_review?.status === 'pending') return "This listing needs manual review before publishing."
  if (missing.length < 1) return ''
  return `Listing missing fields: ${missing.join(', ')}. Please edit the listing and add the missing information before publishing.`
}

function getUploadedImageUrlsFromAnalysis(analysis) {
  if (!analysis || !Array.isArray(analysis.uploaded_images)) return []
  return analysis.uploaded_images
    .map((u) => (typeof u?.image_url === 'string' ? u.image_url.trim() : ''))
    .filter(isPersistableImageUrl)
}

function isPersistableImageUrl(value) {
  if (typeof value !== 'string') return false
  const trimmed = value.trim()
  return /^https?:\/\//i.test(trimmed) || trimmed.startsWith('/')
}

function persistableImageUrls(values) {
  const list = Array.isArray(values) ? values : [values]
  return Array.from(new Set(list.map((value) => (typeof value === 'string' ? value.trim() : '')).filter(isPersistableImageUrl)))
}

function shouldRenderListingImageAsBlob(value) {
  if (typeof value !== 'string') return false
  const trimmed = value.trim()
  if (!trimmed) return false
  if (trimmed.startsWith('/v1/images/')) return true
  try {
    return new URL(trimmed, typeof window !== 'undefined' ? window.location.origin : 'http://localhost').pathname.startsWith('/v1/images/')
  } catch {
    return false
  }
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function fetchListingImageBlobUrl(src, signal) {
  let lastError = null
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
    try {
      const resp = await fetch(src, { signal, cache: 'force-cache' })
      if (!resp.ok) throw new Error(`Image request failed with ${resp.status}`)
      const blob = await resp.blob()
      if (!blob || blob.size < 1) throw new Error('Image response was empty.')
      return URL.createObjectURL(blob)
    } catch (err) {
      if (err?.name === 'AbortError') throw err
      lastError = err
      await wait(250 * (attempt + 1))
    }
  }
  throw lastError || new Error('Image request failed.')
}

function sameStringList(left, right) {
  const a = Array.isArray(left) ? left.map((value) => String(value || '').trim()) : []
  const b = Array.isArray(right) ? right.map((value) => String(value || '').trim()) : []
  if (a.length !== b.length) return false
  return a.every((value, index) => value === b[index])
}

function displayConditionLabel(input) {
  const normalized = String(input || '').replace(/[-_\s]+/g, '').toLowerCase()
  if (normalized === 'newwithtags' || normalized === 'nwt') return 'New with Tags'
  if (normalized === 'likenew') return 'Like New'
  return String(input || 'Unknown condition').trim() || 'Unknown condition'
}

function shipmentTrackingLabel(shipment) {
  const raw = String(shipment?.tracking_status || shipment?.status || '').trim().toLowerCase()
  const labels = {
    label_created: 'Label created',
    pre_transit: 'Label created',
    shipped: 'In transit',
    transit: 'In transit',
    out_for_delivery: 'Out for delivery',
    delivered: 'Delivered',
    returned: 'Returned',
    exception: 'Delivery exception',
  }
  return labels[raw] || (raw ? raw.replace(/_/g, ' ') : 'Tracking pending')
}

function buildListingShareCaption(item) {
  const title = String(item?.title || 'Listing').trim()
  const brand = String(item?.brand || 'Unknown brand').trim()
  const condition = displayConditionLabel(item?.condition)
  const description = getListingDescription(item)
  const imageLinks = getListingGallery(item).slice(0, 3)
  const imageLine = imageLinks.length > 0 ? ` Images: ${imageLinks.join(' ')}` : ''
  return `${title} | ${brand} | ${condition}. ${description}${imageLine} #Jouft #FashionExchange`
}

function sizeOptionsForCategory(category) {
  if (category === 'shoes') return PROFILE_SHOE_SIZES
  if (category === 'clothes') return APPAREL_SIZE_OPTIONS
  if (category === 'handbag') return ['Mini', 'Small', 'Medium', 'Large']
  if (category === 'accessories') return ACCESSORY_SIZE_OPTIONS
  return []
}

const IMAGE_ROLE_LABELS = {
  full_front: 'Full front', full_back: 'Full back', side_or_profile: 'Side/profile',
  brand_label: 'Brand label', size_or_material_label: 'Size/material label',
  hardware_or_detail: 'Hardware/detail', condition_or_wear: 'Condition/wear',
  shoe_sole: 'Shoe sole', bag_interior: 'Bag interior',
  serial_or_authentication_mark: 'Serial/authentication mark', other: 'Other view',
}

const IMAGE_ROLE_GUIDANCE = {
  full_front: 'To identify the item and its overall style, add a clear photo of the complete front.',
  full_back: 'To understand the complete design and condition, add a clear photo of the back.',
  side_or_profile: 'To identify the shape and style, add a clear side or profile photo.',
  brand_label: 'To identify the brand, add a clear photo of the brand label or logo.',
  size_or_material_label: 'To confirm the size and material, add a clear photo of the size or care label.',
  hardware_or_detail: 'To identify important design details, add a close-up of the hardware or construction.',
  condition_or_wear: 'To assess condition accurately, add a close-up of any wear, marks, or damage.',
  shoe_sole: 'To assess wear and confirm shoe details, add a clear photo of the sole.',
  bag_interior: 'To identify the bag and assess its condition, add a clear photo of the interior.',
  serial_or_authentication_mark: 'To capture identifying details, add a clear photo of the serial or maker mark.',
}

function imageRoleGuidance(role) {
  return IMAGE_ROLE_GUIDANCE[role] || `For a more complete analysis, add a clear ${String(IMAGE_ROLE_LABELS[role] || role).toLowerCase()} photo.`
}

function PhotoAnalysisSummary({ result }) {
  if (!result) return null
  const detectedRoles = [...new Set((result.images || []).flatMap((image) => [image.role, ...(image.additional_roles || [])]).filter(Boolean))]
  const categoryLabel = result.category
    ? `${String(result.category).charAt(0).toUpperCase()}${String(result.category).slice(1)}`
    : 'Item'
  const missingRequired = result.missing_required || []
  return (
    <div className="app-assistant-turn assistant app-assistant-photo-analysis" role="status">
      <span aria-hidden="true"><LogoJ small /></span>
      <div>
        <strong>Photo check complete</strong>
        <p>Category: {categoryLabel}</p>
        {detectedRoles.length > 0 && <p>Views identified: {detectedRoles.map((role) => IMAGE_ROLE_LABELS[role] || role).join(', ')}.</p>}
        <p>{missingRequired.length === 0 ? 'Required photo coverage is complete.' : `${missingRequired.length} required ${missingRequired.length === 1 ? 'view is' : 'views are'} still needed.`}</p>
      </div>
    </div>
  )
}

function PhotoGuideIllustration({ category, title }) {
  const categoryKey = String(category || '').toLowerCase()
  const titleKey = String(title || '').toLowerCase()
  const key = `${categoryKey} ${titleKey}`
  const line = '#9b7a45'
  const fill = '#f5ead4'
  const muted = '#c3aa7a'
  if (categoryKey === 'clothes' && (titleKey.includes('front') || titleKey.includes('back'))) {
    return (
      <svg className="photo-guide-svg" viewBox="0 0 120 78" role="img" aria-label={`${title} photo example`}>
        <path d="M43 13 H77 L91 29 L80 40 V66 H40 V40 L29 29 Z" fill={fill} stroke={line} strokeWidth="2.5" />
        <path d="M51 13 C53 23 67 23 69 13" fill="none" stroke={line} strokeWidth="2" />
        <line x1="60" y1="26" x2="60" y2="62" stroke={muted} strokeWidth="2" />
        {titleKey.includes('back') ? <line x1="45" y1="22" x2="75" y2="22" stroke={muted} strokeWidth="2" /> : null}
      </svg>
    )
  }
  if (categoryKey === 'clothes' && titleKey.includes('fabric')) {
    return (
      <svg className="photo-guide-svg" viewBox="0 0 120 78" role="img" aria-label={`${title} photo example`}>
        <rect x="22" y="14" width="76" height="50" rx="2" fill={fill} stroke={line} strokeWidth="2.5" />
        <path d="M30 20 V58 M42 20 V58 M54 20 V58 M66 20 V58 M78 20 V58 M90 20 V58" stroke={muted} strokeWidth="1.6" opacity=".8" />
        <path d="M27 28 H93 M27 40 H93 M27 52 H93" stroke={line} strokeWidth="1.7" opacity=".75" />
        <path d="M28 28 C36 22 45 34 54 28 C63 22 72 34 91 28" fill="none" stroke={muted} strokeWidth="1.6" />
      </svg>
    )
  }
  if (categoryKey === 'clothes' && titleKey.includes('detail')) {
    return (
      <svg className="photo-guide-svg" viewBox="0 0 120 78" role="img" aria-label={`${title} photo example`}>
        <path d="M37 14 H83 L88 64 H32 Z" fill={fill} stroke={line} strokeWidth="2.5" />
        <line x1="60" y1="17" x2="60" y2="63" stroke={muted} strokeWidth="2" />
        <circle cx="52" cy="29" r="4" fill="none" stroke={line} strokeWidth="2" />
        <circle cx="52" cy="43" r="4" fill="none" stroke={line} strokeWidth="2" />
        <circle cx="52" cy="57" r="4" fill="none" stroke={line} strokeWidth="2" />
        <path d="M68 25 H81 M68 39 H81 M68 53 H81" stroke={muted} strokeWidth="2" />
      </svg>
    )
  }
  if (categoryKey === 'clothes' && titleKey.includes('wear')) {
    return (
      <svg className="photo-guide-svg" viewBox="0 0 120 78" role="img" aria-label={`${title} photo example`}>
        <rect x="24" y="15" width="72" height="48" rx="2" fill={fill} stroke={line} strokeWidth="2.5" />
        <circle cx="69" cy="35" r="16" fill="rgba(255,255,255,.30)" stroke={line} strokeWidth="2.2" />
        <line x1="80" y1="47" x2="91" y2="58" stroke={line} strokeWidth="2.4" strokeLinecap="round" />
        <path d="M62 32 C65 29 69 39 73 33" fill="none" stroke={muted} strokeWidth="2" />
        <path d="M39 26 H54 M39 38 H51 M39 50 H56" stroke={muted} strokeWidth="1.7" opacity=".8" />
      </svg>
    )
  }
  if (categoryKey === 'shoes' && (titleKey.includes('bottom') || titleKey.includes('sole'))) {
    return (
      <svg className="photo-guide-svg" viewBox="0 0 120 78" role="img" aria-label={`${title} photo example`}>
        <path d="M35 14 C52 9 79 21 88 42 C96 60 83 69 62 64 C42 59 25 42 25 27 C25 20 28 16 35 14Z" fill={fill} stroke={line} strokeWidth="2.5" />
        <line x1="42" y1="25" x2="76" y2="50" stroke={muted} strokeWidth="2" />
        <line x1="36" y1="35" x2="65" y2="57" stroke={muted} strokeWidth="2" />
        <circle cx="51" cy="30" r="3" fill={line} opacity=".7" />
        <circle cx="62" cy="38" r="3" fill={line} opacity=".7" />
        <circle cx="73" cy="46" r="3" fill={line} opacity=".7" />
      </svg>
    )
  }
  if (categoryKey === 'shoes') {
    return (
      <svg className="photo-guide-svg" viewBox="0 0 120 78" role="img" aria-label={`${title} photo example`}>
        <path d="M18 48 C31 47 42 37 53 34 C63 31 73 41 86 45 C95 48 99 54 94 58 L31 58 C22 58 17 55 18 48Z" fill={fill} stroke={line} strokeWidth="2.5" />
        <path d="M30 36 C42 35 53 27 63 25 C72 23 82 31 94 35" fill="none" stroke={muted} strokeWidth="2.2" />
        <line x1="84" y1="45" x2="95" y2="34" stroke={line} strokeWidth="2.2" />
      </svg>
    )
  }
  if (categoryKey === 'handbag' && titleKey.includes('interior')) {
    return (
      <svg className="photo-guide-svg" viewBox="0 0 120 78" role="img" aria-label={`${title} photo example`}>
        <path d="M28 28 H92 L86 64 H34 Z" fill={fill} stroke={line} strokeWidth="2.5" />
        <path d="M35 28 C38 13 82 13 85 28" fill="none" stroke={line} strokeWidth="2.5" />
        <path d="M41 36 H79 L76 55 H44 Z" fill="none" stroke={muted} strokeWidth="2" />
        <line x1="60" y1="36" x2="60" y2="55" stroke={muted} strokeWidth="2" />
      </svg>
    )
  }
  if (categoryKey === 'handbag' && (titleKey.includes('front') || titleKey.includes('back') || titleKey.includes('base') || titleKey.includes('corner'))) {
    return (
      <svg className="photo-guide-svg" viewBox="0 0 120 78" role="img" aria-label={`${title} photo example`}>
        <path d="M29 30 H91 L85 66 H35 Z" fill={fill} stroke={line} strokeWidth="2.5" />
        <path d="M43 30 C43 14 77 14 77 30" fill="none" stroke={line} strokeWidth="2.5" />
        <circle cx="43" cy="36" r="2.5" fill={line} />
        <circle cx="77" cy="36" r="2.5" fill={line} />
        <line x1="38" y1="58" x2="82" y2="58" stroke={muted} strokeWidth="2" />
      </svg>
    )
  }
  if (key.includes('label') || key.includes('brand') || key.includes('size')) {
    return (
      <svg className="photo-guide-svg" viewBox="0 0 120 78" role="img" aria-label={`${title} photo example`}>
        <rect x="14" y="10" width="92" height="58" rx="2" fill="none" stroke={muted} strokeWidth="1.5" />
        <rect x="39" y="17" width="42" height="34" rx="2" fill={fill} stroke={line} strokeWidth="2.5" />
        <line x1="47" y1="28" x2="73" y2="28" stroke={line} strokeWidth="2" />
        <line x1="47" y1="37" x2="69" y2="37" stroke={muted} strokeWidth="2" />
        <circle cx="81" cy="19" r="3" fill={line} opacity=".8" />
      </svg>
    )
  }
  if (key.includes('bag')) {
    return (
      <svg className="photo-guide-svg" viewBox="0 0 120 78" role="img" aria-label={`${title} photo example`}>
        <path d="M29 30 H91 L85 66 H35 Z" fill={fill} stroke={line} strokeWidth="2.5" />
        <path d="M43 30 C43 14 77 14 77 30" fill="none" stroke={line} strokeWidth="2.5" />
        <circle cx="43" cy="36" r="2.5" fill={line} />
        <circle cx="77" cy="36" r="2.5" fill={line} />
        <line x1="38" y1="58" x2="82" y2="58" stroke={muted} strokeWidth="2" />
      </svg>
    )
  }
  if (key.includes('hardware') || key.includes('closure')) {
    return (
      <svg className="photo-guide-svg" viewBox="0 0 120 78" role="img" aria-label={`${title} photo example`}>
        <rect x="24" y="34" width="72" height="14" rx="7" fill={fill} stroke={line} strokeWidth="2.5" />
        <circle cx="43" cy="41" r="9" fill="none" stroke={line} strokeWidth="2.5" />
        <circle cx="77" cy="41" r="9" fill="none" stroke={line} strokeWidth="2.5" />
        <line x1="43" y1="41" x2="77" y2="41" stroke={muted} strokeWidth="2" />
      </svg>
    )
  }
  if (key.includes('fabric') || key.includes('material') || key.includes('wear') || key.includes('detail')) {
    return (
      <svg className="photo-guide-svg" viewBox="0 0 120 78" role="img" aria-label={`${title} photo example`}>
        <rect x="22" y="14" width="76" height="50" rx="2" fill={fill} stroke={line} strokeWidth="2.5" />
        <path d="M32 24 C43 35 48 16 59 28 C68 38 76 25 88 36" fill="none" stroke={muted} strokeWidth="2" />
        <path d="M32 44 C42 54 52 36 63 49 C72 59 80 44 89 54" fill="none" stroke={muted} strokeWidth="2" />
        <circle cx="83" cy="24" r="7" fill="none" stroke={line} strokeWidth="2" />
      </svg>
    )
  }
  if (key.includes('clothes') || key.includes('garment')) {
    return (
      <svg className="photo-guide-svg" viewBox="0 0 120 78" role="img" aria-label={`${title} photo example`}>
        <path d="M43 13 H77 L91 29 L80 40 V66 H40 V40 L29 29 Z" fill={fill} stroke={line} strokeWidth="2.5" />
        <path d="M51 13 C53 23 67 23 69 13" fill="none" stroke={line} strokeWidth="2" />
        <line x1="60" y1="26" x2="60" y2="62" stroke={muted} strokeWidth="2" />
      </svg>
    )
  }
  return (
    <svg className="photo-guide-svg" viewBox="0 0 120 78" role="img" aria-label={`${title || 'Item'} photo example`}>
      <rect x="18" y="12" width="84" height="54" rx="2" fill="none" stroke={muted} strokeWidth="1.5" />
      <path d="M36 52 C41 29 53 19 67 22 C80 25 88 39 85 52 Z" fill={fill} stroke={line} strokeWidth="2.5" />
      <rect x="78" y="44" width="18" height="12" fill="none" stroke={line} strokeWidth="2" />
    </svg>
  )
}

const US_NUMERIC_APPAREL_SIZE_OPTIONS = ['00', '0', '2', '4', '6', '8', '10', '12', '14', '16', '18', '20', '22', '24']
const FEMALE_ALPHA_APPAREL_SIZE_OPTIONS = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL']
const MALE_ALPHA_APPAREL_SIZE_OPTIONS = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL']
const FEMALE_APPAREL_SIZE_OPTIONS = [...FEMALE_ALPHA_APPAREL_SIZE_OPTIONS, ...US_NUMERIC_APPAREL_SIZE_OPTIONS]
const MALE_APPAREL_SIZE_OPTIONS = [...MALE_ALPHA_APPAREL_SIZE_OPTIONS, ...US_NUMERIC_APPAREL_SIZE_OPTIONS]
const APPAREL_SIZE_OPTIONS = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', ...US_NUMERIC_APPAREL_SIZE_OPTIONS]
const ACCESSORY_SIZE_OPTIONS = ['One Size', 'Mini', 'Small', 'Medium', 'Large', 'Adjustable']
const FEMALE_SHOE_SIZE_OPTIONS = ['US 5', 'US 5.5', 'US 6', 'US 6.5', 'US 7', 'US 7.5', 'US 8', 'US 8.5', 'US 9', 'US 9.5', 'US 10', 'US 10.5', 'US 11', 'US 12']
const MALE_SHOE_SIZE_OPTIONS = ['US 6', 'US 6.5', 'US 7', 'US 7.5', 'US 8', 'US 8.5', 'US 9', 'US 9.5', 'US 10', 'US 10.5', 'US 11', 'US 11.5', 'US 12', 'US 13', 'US 14']
const PROFILE_CATEGORY_OPTIONS = ['Dresses', 'Jackets', 'Shoes', 'Handbags', 'Skirts', 'Accessories']
const STYLE_DESCRIPTOR_OPTIONS = [
  { value: 'Classic', className: 'classic', description: 'Tailored staples, polish, refined neutrals' },
  { value: 'Trendy', className: 'trendy', description: 'Current silhouettes, bold accents, high rotation' },
  { value: 'Unique', className: 'unique', description: 'Statement finds, unexpected texture, rare details' },
]
const PROFILE_SETUP_TOTAL_STEPS = 5
const SUBSCRIPTION_PLANS = [
  { id: 'free', name: 'Free', monthlyPrice: 0, listingsPerMonth: 3, description: '3 listings per month' },
  { id: 'starter', name: 'Starter', monthlyPrice: 15, listingsPerMonth: 25, description: 'Up to 25 listings per month' },
  { id: 'pro', name: 'Pro', monthlyPrice: 25, listingsPerMonth: null, description: 'Unlimited listings' },
]
const CLERK_AUTH_APPEARANCE = {
  variables: {
    colorPrimary: '#0d1118',
    borderRadius: '0px',
    fontFamily: '"Plus Jakarta Sans", "Helvetica Neue", Arial, sans-serif',
  },
  elements: {
    rootBox: 'auth-clerk-root',
    card: 'auth-clerk-card',
    formButtonPrimary: 'auth-clerk-primary-btn',
  },
}

function normalizeSubscriptionPlanId(plan) {
  const raw = String(plan || '').trim().toLowerCase()
  if (!raw) return 'free'
  if (raw === 'starter') return 'starter'
  if (raw === 'pro') return 'pro'
  if (raw.includes('free')) return 'free'
  if (raw.includes('15') || raw.includes('starter')) return 'starter'
  if (raw.includes('25') || raw.includes('pro') || raw.includes('unlimited')) return 'pro'
  return 'free'
}

function subscriptionPlanIdForApi(plan) {
  const normalized = normalizeSubscriptionPlanId(plan)
  if (normalized === 'starter') return 'starter_15'
  if (normalized === 'pro') return 'pro_25'
  return 'free'
}

function normalizeSelectableSubscriptionPlanId(plan) {
  const normalized = normalizeSubscriptionPlanId(plan)
  return SUBSCRIPTION_PLANS.some((entry) => entry.id === normalized)
    ? normalized
    : 'free'
}

function normalizeBillingCycle(cycle) {
  return String(cycle || '').toLowerCase() === 'annual' ? 'annual' : 'monthly'
}

function titleCase(input) {
  return String(input || '')
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1).toLowerCase()}`)
    .join(' ')
}

function resolveSignupFullName(session, profileData) {
  const profileParts = [profileData?.firstName, profileData?.lastName]
    .map((part) => (typeof part === 'string' ? part.trim() : ''))
    .filter(Boolean)
  if (profileParts.length > 0) return profileParts.join(' ')
  const profileName = typeof profileData?.name === 'string' ? profileData.name.trim() : ''
  if (profileName) return profileName
  return typeof session?.name === 'string' ? session.name.trim() : ''
}

function BirthdaySelect({ value, onChange, invalid }) {
  const [year = '', month = '', day = ''] = (value || '').split('-')
  const currentYear = new Date().getUTCFullYear()
  const years = Array.from({ length: 103 }, (_, index) => String(currentYear - 18 - index))
  if (year && !years.includes(year)) years.unshift(year)
  const days = new Date(Date.UTC(Number(year) || 2000, Number(month) || 1, 0)).getUTCDate()
  function update(part, next) {
    const parts = { year, month, day, [part]: next }
    const maxDay = new Date(Date.UTC(Number(parts.year) || 2000, Number(parts.month) || 1, 0)).getUTCDate()
    if (Number(parts.day) > maxDay) parts.day = ''
    onChange(`${parts.year}-${parts.month}-${parts.day}`)
  }
  return (
    <fieldset className="birthday-field">
      <legend>Birthday</legend>
      <div className="birthday-selects">
        <select aria-label="Birth month" aria-describedby="profile-birthday-age-note" aria-invalid={invalid} value={month} onChange={(event) => update('month', event.target.value)} required>
          <option value="">Month</option>
          {Array.from({ length: 12 }, (_, index) => <option key={index} value={String(index + 1).padStart(2, '0')}>{new Date(2000, index, 1).toLocaleString('en-US', { month: 'long' })}</option>)}
        </select>
        <select aria-label="Birth day" aria-describedby="profile-birthday-age-note" aria-invalid={invalid} value={day} onChange={(event) => update('day', event.target.value)} required>
          <option value="">Day</option>
          {Array.from({ length: days }, (_, index) => <option key={index} value={String(index + 1).padStart(2, '0')}>{index + 1}</option>)}
        </select>
        <select aria-label="Birth year" aria-describedby="profile-birthday-age-note" aria-invalid={invalid} value={year} onChange={(event) => update('year', event.target.value)} required>
          <option value="">Year</option>
          {years.map((item) => <option key={item} value={item}>{item}</option>)}
        </select>
      </div>
      <p id="profile-birthday-age-note" className="tiny-note">You must be at least 18 years old to use Jouft.</p>
    </fieldset>
  )
}

function isAdultBirthday(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false
  const born = new Date(`${value}T00:00:00Z`)
  if (!Number.isFinite(born.getTime()) || born.toISOString().slice(0, 10) !== value) return false
  const today = new Date()
  const age = today.getUTCFullYear() - born.getUTCFullYear()
    - (today.toISOString().slice(5, 10) < value.slice(5, 10) ? 1 : 0)
  return age >= 18
}

function isProfileSetupRequired(profile) {
  const firstName = String(profile?.first_name || profile?.firstName || '').trim()
  const lastName = String(profile?.last_name || profile?.lastName || '').trim()
  const email = String(profile?.email || '').trim()
  const gender = String(profile?.gender || '').trim()
  const birthday = String(profile?.birthday || '').trim()
  const addresses = completeShippingAddresses(normalizeShippingAddresses(profile?.shipping_addresses, profile))
  const hasSizes = normalizeMultiSizeValue(profile?.tops_size).length > 0
    || normalizeMultiSizeValue(profile?.dresses_size).length > 0
    || normalizeMultiSizeValue(profile?.bottoms_size).length > 0
    || normalizeMultiSizeValue(profile?.shoes_size).length > 0
  const hasStyle = Array.isArray(profile?.style_descriptors) && profile.style_descriptors.length > 0
  const hasGoal = !needsGoalSelection(profile?.jouft_goals)
  const plan = normalizeSubscriptionPlanId(profile?.subscription_plan)
  const status = String(profile?.subscription_status || '').trim().toLowerCase()
  const hasSubscription = plan === 'free' || ['active', 'trialing'].includes(status)
  return !firstName || !lastName || !email || !gender || !isAdultBirthday(birthday) || addresses.length === 0 || !hasSizes || !hasStyle || !hasGoal || !hasSubscription
}

function brandSizeChartUrl(brand, category) {
  const name = String(brand || '').trim().toLowerCase()
  if (!name || name === 'unknown') return null
  const key = `${name}:${category || ''}`
  const byCategory = {
    'gucci:shoes': 'https://www.gucci.com/us/en/st/stories/article/women-shoes-size-guide',
    'gucci:clothes': 'https://www.gucci.com/us/en/st/gucci-clothing-size-chart',
    'burberry:shoes': 'https://us.burberry.com/customer-service/size-guide/',
    'burberry:clothes': 'https://us.burberry.com/customer-service/size-guide/',
    'jimmy choo:shoes': 'https://us.jimmychoo.com/en/customer-services/size-guide/',
    'balenciaga:shoes': 'https://www.balenciaga.com/en-us/size-guide',
    'chanel:shoes': 'https://www.chanel.com/us/fashion/size-guide/',
    'coach:shoes': 'https://www.coach.com/customer-service-size-guide',
    'louis vuitton:shoes': 'https://us.louisvuitton.com/eng-us/faq/size-guide',
    'prada:shoes': 'https://www.prada.com/us/en/customer-service/size-guide.html',
  }
  if (byCategory[key]) return byCategory[key]
  const generic = {
    gucci: 'https://www.gucci.com/us/en/st/stories/article/size-guide',
    burberry: 'https://us.burberry.com/customer-service/size-guide/',
    'jimmy choo': 'https://us.jimmychoo.com/en/customer-services/size-guide/',
    balenciaga: 'https://www.balenciaga.com/en-us/size-guide',
    chanel: 'https://www.chanel.com/us/fashion/size-guide/',
    coach: 'https://www.coach.com/customer-service-size-guide',
    'louis vuitton': 'https://us.louisvuitton.com/eng-us/faq/size-guide',
    prada: 'https://www.prada.com/us/en/customer-service/size-guide.html',
  }
  return generic[name] || null
}

function fileToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '')
    reader.onerror = () => reject(reader.error || new Error('Failed reading file'))
    reader.readAsDataURL(file)
  })
}

let stripeJsPromise = null
function loadStripeJs() {
  if (typeof window === 'undefined') return Promise.reject(new Error('Browser context required'))
  if (window.Stripe) return Promise.resolve(window.Stripe)
  if (!stripeJsPromise) {
    stripeJsPromise = new Promise((resolve, reject) => {
      const existing = document.querySelector('script[data-stripe-js="true"]')
      if (existing) {
        existing.addEventListener('load', () => resolve(window.Stripe))
        existing.addEventListener('error', () => reject(new Error('Failed to load Stripe.js')))
        return
      }
      const script = document.createElement('script')
      script.src = 'https://js.stripe.com/v3/'
      script.async = true
      script.dataset.stripeJs = 'true'
      script.onload = () => resolve(window.Stripe)
      script.onerror = () => reject(new Error('Failed to load Stripe.js'))
      document.head.appendChild(script)
    })
  }
  return stripeJsPromise
}

const UPLOAD_MAX_DIMENSION = 1600
const UPLOAD_JPEG_QUALITY = 0.82

function uploadBaseName(name, index) {
  const fallback = `upload-${index + 1}`
  const cleanName = String(name || fallback)
  const dotIndex = cleanName.lastIndexOf('.')
  return dotIndex > 0 ? cleanName.slice(0, dotIndex) : cleanName
}

async function sha256Hex(blob) {
  if (!window.crypto?.subtle) return null
  const buffer = await blob.arrayBuffer()
  const digest = await window.crypto.subtle.digest('SHA-256', buffer)
  return Array.from(new Uint8Array(digest)).map((byte) => byte.toString(16).padStart(2, '0')).join('')
}

async function resizeImageForUpload(file, index) {
  const sourceType = file?.type || 'image/jpeg'
  if (!sourceType.startsWith('image/')) return file
  let bitmap
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
  } catch {
    bitmap = await createImageBitmap(file)
  }
  const scale = Math.min(1, UPLOAD_MAX_DIMENSION / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const context = canvas.getContext('2d')
  context.drawImage(bitmap, 0, 0, width, height)
  if (typeof bitmap.close === 'function') bitmap.close()
  const blob = await new Promise((resolve, reject) => {
    canvas.toBlob((nextBlob) => {
      if (nextBlob) resolve(nextBlob)
      else reject(new Error('Could not prepare image for upload'))
    }, 'image/jpeg', UPLOAD_JPEG_QUALITY)
  })
  return new File([blob], `${uploadBaseName(file?.name, index)}.jpg`, {
    type: 'image/jpeg',
    lastModified: Date.now(),
  })
}

async function prepareImagesForUpload(images) {
  return Promise.all((images || []).map(async (file, index) => {
    const preparedFile = await resizeImageForUpload(file, index)
    return {
      file: preparedFile,
      filename: preparedFile.name || `upload-${index + 1}.jpg`,
      contentType: preparedFile.type || 'image/jpeg',
      contentLength: preparedFile.size,
      contentHash: await sha256Hex(preparedFile),
    }
  }))
}

async function analyzeItem({ apiBaseUrl, apiKey, bearerToken, images, category, userCondition, itemDescription, itemSize, debug }) {
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  return client.analyzeItem(
    {
      images: (images || []).map((file) => ({ file })),
      category,
      userCondition,
      itemDescription,
      itemSize,
      debug,
    },
    authContext(bearerToken),
  )
}

async function uploadListingImages({ apiBaseUrl, apiKey, bearerToken, images, roleAssignments = [] }) {
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  let prepared
  try {
    prepared = await prepareImagesForUpload(images || [])
  } catch (err) {
    console.warn('Client image preparation failed; falling back to original upload.', err)
    prepared = (images || []).map((file, index) => ({
      file,
      filename: file?.name || `upload-${index + 1}.jpg`,
      contentType: file?.type || 'image/jpeg',
      contentLength: file?.size || null,
      contentHash: null,
    }))
  }
  const auth = authContext(bearerToken)
  try {
    const presigned = await client.createImageUploadSlots(
      {
        images: prepared.map((entry) => ({
          filename: entry.filename,
          contentType: entry.contentType,
          contentLength: entry.contentLength,
        })),
      },
      auth,
    )
    const slots = presigned?.upload_slots || []
    if (slots.length !== prepared.length) throw new Error('Upload slot count did not match selected images.')
    await Promise.all(slots.map(async (slot, index) => {
      const resp = await fetch(slot.upload_url, {
        method: slot.method || 'PUT',
        headers: slot.headers || { 'Content-Type': prepared[index].contentType },
        body: prepared[index].file,
      })
      if (!resp.ok) throw new Error(`Direct image upload failed (${resp.status})`)
    }))
    return client.confirmImageUploads(
      {
        itemId: presigned.item_id,
        uploadedImages: slots.map((slot, index) => ({
          image_id: slot.image_id,
          filename: prepared[index].filename,
          content_type: prepared[index].contentType,
          storage_uri: slot.storage_uri,
          role_hint: roleAssignments[index]?.role || slot.role_hint,
          content_hash: prepared[index].contentHash,
        })),
      },
      auth,
    )
  } catch (err) {
    console.warn('Direct image upload failed; falling back to API upload.', err)
    return client.uploadImages(
      {
        images: prepared.map((entry) => ({ file: entry.file })),
        roleHints: roleAssignments.map((entry) => entry?.role || 'other'),
      },
      auth,
    )
  }
}

async function queueListingAnalysisJob({ apiBaseUrl, apiKey, bearerToken, listingId, images, category, userCondition, itemDescription, itemSize, debug }) {
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  return client.queueListingAnalysis(
    {
      listingId,
      images: (images || []).map((file) => ({ file })),
      category,
      userCondition,
      itemDescription,
      itemSize,
      debug,
    },
    authContext(bearerToken),
  )
}

async function fetchAdminAnalyses({ apiBaseUrl, apiKey, bearerToken, limit = 50 }) {
  const headers = {}
  if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`
  else if (apiKey) headers['x-api-key'] = apiKey

  const resp = await fetch(`${apiBaseUrl.replace(/\/$/, '')}/v1/admin/analyses?limit=${limit}`, {
    method: 'GET',
    headers,
  })

  let payload = null
  try { payload = await resp.json() } catch {}
  if (!resp.ok) {
    const detail = Array.isArray(payload?.detail) ? payload.detail[0]?.msg : payload?.detail
    throw new Error(detail || `API error (${resp.status})`)
  }
  return payload
}

async function fetchAdminDashboard({ apiBaseUrl, apiKey, bearerToken, limit = 50 }) {
  const headers = {}
  if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`
  else if (apiKey) headers['x-api-key'] = apiKey
  const resp = await fetch(`${apiBaseUrl.replace(/\/$/, '')}/v1/admin/dashboard?limit=${limit}`, { method: 'GET', headers })
  let payload = null
  try { payload = await resp.json() } catch {}
  if (!resp.ok) {
    const detail = Array.isArray(payload?.detail) ? payload.detail[0]?.msg : payload?.detail
    throw new Error(detail || `API error (${resp.status})`)
  }
  return payload
}

async function fetchAdminExperienceReport({ apiBaseUrl, apiKey, bearerToken, days = 30 }) {
  const headers = {}
  if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`
  else if (apiKey) headers['x-api-key'] = apiKey
  const resp = await fetch(`${apiBaseUrl.replace(/\/$/, '')}/v1/admin/experience-report?days=${days}`, { headers })
  const payload = await resp.json().catch(() => null)
  if (!resp.ok) throw new Error(payload?.detail || `API error (${resp.status})`)
  return payload
}

async function fetchAdminMarketplaceIntelligence({ apiBaseUrl, apiKey, bearerToken, days = 30 }) {
  const headers = {}
  if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`
  else if (apiKey) headers['x-api-key'] = apiKey
  const resp = await fetch(`${apiBaseUrl.replace(/\/$/, '')}/v1/admin/marketplace-intelligence?days=${days}`, { headers })
  const payload = await resp.json().catch(() => null)
  if (!resp.ok) throw new Error(payload?.detail || `API error (${resp.status})`)
  return payload
}

async function fetchAdminUsers({ apiBaseUrl, bearerToken, limit = 200 }) {
  const resp = await fetch(`${apiBaseUrl.replace(/\/$/, '')}/v1/admin/users?limit=${limit}`, {
    headers: { Authorization: `Bearer ${bearerToken}` },
  })
  const payload = await resp.json().catch(() => null)
  if (!resp.ok) throw new Error(payload?.detail || `API error (${resp.status})`)
  return payload
}

async function createAdminImpersonation({ apiBaseUrl, bearerToken, userSubject }) {
  const resp = await fetch(`${apiBaseUrl.replace(/\/$/, '')}/v1/admin/impersonation-sessions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearerToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ user_subject: userSubject }),
  })
  const payload = await resp.json().catch(() => null)
  if (!resp.ok) throw new Error(payload?.detail || `API error (${resp.status})`)
  return payload
}

async function sendExperienceEvent({ apiBaseUrl, apiKey, bearerToken, event }) {
  const headers = { 'Content-Type': 'application/json' }
  if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`
  else if (apiKey) headers['x-api-key'] = apiKey
  const resp = await fetch(`${apiBaseUrl.replace(/\/$/, '')}/v1/experience/events`, {
    method: 'POST',
    headers,
    body: JSON.stringify(event),
  })
  if (!resp.ok) throw new Error(`Experience event rejected (${resp.status})`)
}

async function createAdminSupportNote({ apiBaseUrl, apiKey, bearerToken, note }) {
  const headers = { 'Content-Type': 'application/json' }
  if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`
  else if (apiKey) headers['x-api-key'] = apiKey
  const resp = await fetch(`${apiBaseUrl.replace(/\/$/, '')}/v1/admin/support-notes`, {
    method: 'POST',
    headers,
    body: JSON.stringify(note),
  })
  let payload = null
  try { payload = await resp.json() } catch {}
  if (!resp.ok) {
    const detail = Array.isArray(payload?.detail) ? payload.detail[0]?.msg : payload?.detail
    throw new Error(detail || `API error (${resp.status})`)
  }
  return payload
}

async function rerunAdminListingAnalysis({ apiBaseUrl, apiKey, bearerToken, listingId }) {
  const headers = {}
  if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`
  else if (apiKey) headers['x-api-key'] = apiKey
  const resp = await fetch(`${apiBaseUrl.replace(/\/$/, '')}/v1/admin/listings/${encodeURIComponent(listingId)}/rerun-analysis`, {
    method: 'POST',
    headers,
  })
  let payload = null
  try { payload = await resp.json() } catch {}
  if (!resp.ok) {
    const detail = Array.isArray(payload?.detail) ? payload.detail[0]?.msg : payload?.detail
    throw new Error(detail || `API error (${resp.status})`)
  }
  return payload
}

async function submitAdminAnalysisCorrection({ apiBaseUrl, apiKey, bearerToken, analysisId, correction }) {
  const headers = { 'Content-Type': 'application/json' }
  if (bearerToken) headers.Authorization = `Bearer ${bearerToken}`
  else if (apiKey) headers['x-api-key'] = apiKey
  const resp = await fetch(`${apiBaseUrl.replace(/\/$/, '')}/v1/admin/analyses/${encodeURIComponent(analysisId)}/corrections`, {
    method: 'POST',
    headers,
    body: JSON.stringify(correction),
  })
  const payload = await resp.json().catch(() => null)
  if (!resp.ok) throw new Error(payload?.detail || `API error (${resp.status})`)
  return payload
}

async function updateAdminIncident({ apiBaseUrl, bearerToken, incidentId, update }) {
  const resp = await fetch(`${apiBaseUrl.replace(/\/$/, '')}/v1/admin/incidents/${encodeURIComponent(incidentId)}`, {
    method: 'PATCH',
    headers: { Authorization: `Bearer ${bearerToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(update),
  })
  const payload = await resp.json().catch(() => null)
  if (!resp.ok) throw new Error(payload?.detail || `API error (${resp.status})`)
  return payload
}

async function runAdminIncidentEvaluation({ apiBaseUrl, bearerToken, incidentId, outcome = 'auto', notes = '' }) {
  const resp = await fetch(`${apiBaseUrl.replace(/\/$/, '')}/v1/admin/incidents/${encodeURIComponent(incidentId)}/evaluation-runs`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${bearerToken}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ outcome, notes }),
  })
  const payload = await resp.json().catch(() => null)
  if (!resp.ok) throw new Error(payload?.detail || `API error (${resp.status})`)
  return payload
}

async function fetchMyListings({ apiBaseUrl, apiKey, bearerToken, limit = 100, offset = 0, q = '' }) {
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  const payload = await client.listMyListings(limit, authContext(bearerToken), { offset, q })
  return {
    items: payload?.items || [],
    hasMore: Boolean(payload?.has_more),
    nextOffset: Number.isFinite(Number(payload?.next_offset)) ? Number(payload.next_offset) : null,
  }
}

async function fetchMarketplaceListings({ apiBaseUrl, apiKey, bearerToken, limit = 50, offset = 0 }) {
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  const payload = await client.listMarketplace(limit, authContext(bearerToken), { offset })
  return {
    items: payload?.items || [],
    hasMore: Boolean(payload?.has_more),
    nextOffset: Number.isFinite(Number(payload?.next_offset)) ? Number(payload.next_offset) : null,
  }
}

async function fetchClosetListingMatches({ apiBaseUrl, apiKey, bearerToken, listingId, limit = 100, offset = 0 }) {
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  const items = []
  let nextOffset = offset
  do {
    const page = await client.listClosetListingMatches(listingId, limit, authContext(bearerToken), { offset: nextOffset })
    items.push(...(page?.items || []))
    nextOffset = page?.has_more && Number.isFinite(Number(page?.next_offset)) ? Number(page.next_offset) : null
  } while (nextOffset !== null)
  return { count: items.length, items }
}

async function fetchOfferCandidates({ apiBaseUrl, apiKey, bearerToken, targetListingId, limit = 100 }) {
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  const payload = await client.listOfferCandidates(targetListingId, limit, authContext(bearerToken))
  return payload?.items || []
}

async function createListingRemote({ apiBaseUrl, apiKey, bearerToken, payload }) {
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  return client.createListing(payload, authContext(bearerToken))
}

async function updateListingRemote({ apiBaseUrl, apiKey, bearerToken, listingId, payload }) {
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  return client.updateListing(listingId, payload, authContext(bearerToken))
}

async function deleteListingRemote({ apiBaseUrl, apiKey, bearerToken, listingId }) {
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  return client.deleteListing(listingId, authContext(bearerToken))
}

async function createListingSupportRemote({ apiBaseUrl, apiKey, bearerToken, listingId, payload }) {
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  return client.createListingSupportRequest(listingId, payload, authContext(bearerToken))
}

async function fetchProfileQuizRemote({ apiBaseUrl, apiKey, bearerToken }) {
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  return client.profileQuiz(authContext(bearerToken))
}

async function saveProfileQuizRemote({ apiBaseUrl, apiKey, bearerToken, payload }) {
  const normalizedPayload = {
    ...payload,
    gender: payload?.gender ? payload.gender : null,
  }
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  return client.put('/v1/me/profile-quiz', normalizedPayload, authContext(bearerToken))
}

async function fetchClientStateRemote({ apiBaseUrl, apiKey, bearerToken }) {
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  return client.clientState(authContext(bearerToken))
}

async function saveClientStateRemote({ apiBaseUrl, apiKey, bearerToken, payload }) {
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  return client.saveClientState(payload, authContext(bearerToken))
}

async function fetchNotificationsRemote({ apiBaseUrl, apiKey, bearerToken, limit = 50 }) {
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  return client.listNotifications(limit, authContext(bearerToken))
}

async function deleteNotificationRemote({ apiBaseUrl, apiKey, bearerToken, notificationId }) {
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  return client.deleteNotification(notificationId, authContext(bearerToken))
}

async function likeListingRemote({ apiBaseUrl, apiKey, bearerToken, listingId }) {
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  return client.likeListing(listingId, authContext(bearerToken))
}

async function fetchGooglePlacesAddressSuggestionsRemote({ apiBaseUrl, apiKey, bearerToken, q, city, state, postalCode }) {
  const params = new URLSearchParams()
  if (q) params.set('q', q)
  if (city) params.set('city', city)
  if (state) params.set('state', state)
  if (postalCode) params.set('postal_code', postalCode)
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  const data = await client.get(`/v1/google/places/address-suggest?${params.toString()}`, authContext(bearerToken))
  return Array.isArray(data?.suggestions) ? data.suggestions : []
}

async function fetchPaymentMethodsRemote({ apiBaseUrl, apiKey, bearerToken }) {
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  const data = await client.paymentMethods(authContext(bearerToken))
  return Array.isArray(data?.items) ? data.items : []
}

async function createPaymentMethodRemote({ apiBaseUrl, apiKey, bearerToken, payload }) {
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  return client.post('/v1/me/payment-methods', payload, authContext(bearerToken))
}

async function deletePaymentMethodRemote({ apiBaseUrl, apiKey, bearerToken, paymentMethodId }) {
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  return client.delete(`/v1/me/payment-methods/${paymentMethodId}`, authContext(bearerToken))
}

async function setDefaultPaymentMethodRemote({ apiBaseUrl, apiKey, bearerToken, paymentMethodId }) {
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  return client.post(`/v1/me/payment-methods/${paymentMethodId}/default`, {}, authContext(bearerToken))
}

async function createStripeSetupCheckoutSessionRemote({ apiBaseUrl, apiKey, bearerToken, successUrl, cancelUrl }) {
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  return client.createSetupCheckoutSession(
    { successUrl, cancelUrl },
    authContext(bearerToken),
  )
}

async function syncStripePaymentMethodsRemote({ apiBaseUrl, apiKey, bearerToken }) {
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  const data = await client.syncStripePaymentMethods(authContext(bearerToken))
  return Array.isArray(data?.items) ? data.items : []
}

async function createStripeSetupIntentRemote({ apiBaseUrl, apiKey, bearerToken }) {
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  return client.post('/v1/me/payment-methods/stripe/setup-intent', {}, authContext(bearerToken))
}

async function activateSubscriptionRemote({ apiBaseUrl, apiKey, bearerToken, plan, billingCycle, paymentMethodId = '', authorizationText = '' }) {
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  return client.post(
    '/v1/me/subscription/activate',
    {
      plan: subscriptionPlanIdForApi(plan),
      billing_cycle: normalizeBillingCycle(billingCycle),
      payment_method_id: paymentMethodId || null,
      consent_confirmed: true,
      terms_version: '2026-09-22',
      authorization_text: authorizationText,
      platform: 'web',
    },
    authContext(bearerToken),
  )
}

async function cancelSubscriptionRemote({ apiBaseUrl, apiKey, bearerToken }) {
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  return client.post('/v1/me/subscription/cancel', { cancel_at_period_end: true }, authContext(bearerToken))
}

async function createComplianceRequestRemote({ apiBaseUrl, apiKey, bearerToken, requestType, details = '' }) {
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  return client.post('/v1/me/compliance-requests', { request_type: requestType, details }, authContext(bearerToken))
}

async function fetchSubscriptionAcknowledgmentsRemote({ apiBaseUrl, apiKey, bearerToken }) {
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  return client.get('/v1/me/subscription/acknowledgments', authContext(bearerToken))
}

async function createTradeCaseRemote({ apiBaseUrl, apiKey, bearerToken, offerId, caseType, description }) {
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  return client.post(
    `/v1/offers/${encodeURIComponent(offerId)}/cases`,
    { case_type: caseType, description, evidence: [] },
    authContext(bearerToken),
  )
}

async function createOfferRemote({ apiBaseUrl, apiKey, bearerToken, payload }) {
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  return client.createOffer(payload, authContext(bearerToken))
}

async function fetchIncomingOffersRemote({ apiBaseUrl, apiKey, bearerToken, status = 'pending', limit = 50, offerId = '' }) {
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  return client.incomingOffers(status, limit, authContext(bearerToken), offerId)
}

async function actionOfferRemote({ apiBaseUrl, apiKey, bearerToken, offerId, status, receiveAddress = null, selectedOfferedListingId = null }) {
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  return client.offerAction(offerId, status, receiveAddress, selectedOfferedListingId, authContext(bearerToken))
}

async function fetchShippingQuoteRemote({ apiBaseUrl, apiKey, bearerToken, offerId }) {
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  return client.post(`/v1/offers/${offerId}/shipping-quote`, {}, authContext(bearerToken))
}

async function createShippingLabelsRemote({ apiBaseUrl, apiKey, bearerToken, offerId, rateId = null, refreshPurchaseId = null, paymentMethodId = null }) {
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  return client.post(
    `/v1/offers/${offerId}/shipping-labels`,
    { confirmed: true, rate_id: rateId || null, refresh_purchase_id: refreshPurchaseId, payment_method_id: paymentMethodId },
    authContext(bearerToken),
  )
}

async function fetchShippingLabelsRemote({ apiBaseUrl, apiKey, bearerToken, offerId }) {
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  return client.get(`/v1/offers/${offerId}/shipping-labels`, authContext(bearerToken))
}

async function fetchShippingLabelDocumentRemote({ apiBaseUrl, apiKey, bearerToken, shipmentId }) {
  const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
  return client.get(`/v1/shipments/${shipmentId}/label`, authContext(bearerToken))
}

function SiteFooter() {
  return (
    <footer className="auth-site-footer">
      <strong>JOUFT<sup className="auth-footer-trademark" aria-label="trademark">™</sup></strong>
      <nav className="auth-footer-links" aria-label="Footer">
        <span>ABOUT</span><a href="/#contact">CONTACT US</a><a href="/support">HELP &amp; SUPPORT</a><a href="/terms">TERMS</a><a href="/privacy">PRIVACY</a>
      </nav>
      <small>© {new Date().getFullYear()} JOUFT. ALL RIGHTS RESERVED.</small>
    </footer>
  )
}

export default function App() {
  return (
    <div className="application-layout">
      <div className="application-content"><AppContent /></div>
      <SiteFooter />
    </div>
  )
}

function AppContent() {
  if (window.location.pathname.replace(/\/$/, '') === '/request-access') return <AccessRequestPage apiBaseUrl={API_DEFAULT} />
  if (typeof window !== 'undefined' && window.location.pathname.replace(/\/$/, '') === '/support') {
    return <SupportPage />
  }
  if (typeof window !== 'undefined' && ['/docs/home', '/docs/system-architecture', '/docs/listing-analysis'].includes(window.location.pathname)) {
    return CLERK_ENABLED ? <AnalysisGuidePage apiBaseUrl={API_DEFAULT} document={window.location.pathname.split('/').pop()} /> : <p>Sign-in is required to access this guide.</p>
  }
  if (typeof window !== 'undefined' && window.location.pathname === '/terms') {
    return <TermsPage />
  }
  if (typeof window !== 'undefined' && window.location.pathname === '/privacy') {
    return <PrivacyPolicyPage />
  }
  if (typeof window !== 'undefined' && window.location.pathname.replace(/\/$/, '') === '/data-deletion') {
    return <DataDeletionPage />
  }
  if (CLERK_ENABLED) return <ClerkMarketplaceApp />
  return <LocalMarketplaceApp />
}

const TERMS_SECTIONS = [
  {
    title: '1. Overview',
    body: [
      'JOUFT is a platform that enables users to trade clothing and accessories with other users.',
      'JOUFT facilitates trades but does not own, inspect, or guarantee any listed items.',
    ],
  },
  {
    title: '2. Eligibility and Accounts',
    body: ['You are responsible for all activity under your account.'],
    items: [
      'Be at least 18 years old',
      'Provide accurate information',
      'Maintain the security of your account',
    ],
  },
  {
    title: '3. Listings',
    body: ['By listing an item, you agree that:', 'JOUFT may remove listings at its discretion.'],
    items: [
      'You own the item',
      'The item is authentic',
      'The description and images are accurate',
      'The item complies with platform rules',
    ],
  },
  {
    title: '4. Trades (Binding Agreement)',
    body: ['Trades are binding once accepted.', 'By confirming a trade, you agree to:', 'Failure to complete a trade will result in penalties.'],
    items: [
      'Ship your item',
      'Pay all applicable fees',
      'Complete the transaction in good faith',
    ],
  },
  {
    title: '5. Shipping (Required)',
    body: [
      'Shipping is required for all trades.',
      'You agree to:',
      'Shipping fees may include both carrier costs and a service fee.',
      'You may not complete trades outside the platform.',
    ],
    items: [
      'Use JOUFT-provided shipping labels',
      'Pay a shipping fee',
      'Ship within 72 hours',
    ],
  },
  {
    title: '6. Fees',
    body: ['You may be charged:', 'Fees may vary during promotional or beta periods.', 'All fees are disclosed before confirmation.'],
    items: [
      'Shipping fee (mandatory)',
      'Trade fee (may apply, including during beta periods)',
      'Membership fee (if applicable)',
      'Optional services (authentication, promotions)',
    ],
  },
  {
    title: '7. Authorization of Charges',
    body: [
      'By using JOUFT and confirming a trade, you authorize JOUFT to charge your payment method for:',
      'Paid memberships renew at the displayed monthly or annual interval until canceled. The amount, billing interval, payment method, applicable terms version, and confirmation time are recorded when you authorize payment.',
      'Failure to maintain a valid payment method may result in account suspension.',
    ],
    items: [
      'Shipping fees',
      'Trade fees',
      'Membership fees',
      'Penalty fees',
    ],
  },
  {
    title: '8. Non-Shipment Penalty',
    body: ['If you confirm a trade and fail to ship within the required timeframe:', 'Repeated violations will result in suspension or permanent removal.'],
    items: [
      'A non-shipment penalty fee will be automatically charged',
      'The trade will be canceled',
      'The penalty amount will be determined based on the value band of the item',
      'All or a portion of the penalty may be used to compensate the affected user',
    ],
  },
  {
    title: '9. Value Bands',
    body: ['Items may be grouped into value ranges ("value bands") to:', 'Value bands are estimates and do not guarantee market value.'],
    items: [
      'Facilitate trade matching',
      'Determine penalty amounts',
    ],
  },
  {
    title: '10. Authentication (Optional)',
    body: ['Authentication services may be offered:'],
    items: [
      'Additional fees apply',
      'Results are not guaranteed',
    ],
  },
  {
    title: '11. Item Misrepresentation',
    body: ['If an item is materially different from its description:', 'JOUFT determines outcomes at its discretion.'],
    items: [
      'JOUFT may cancel or reverse the trade',
      'The responsible user may be penalized',
      'The affected user may be compensated',
    ],
  },
  {
    title: '12. Counterfeit Items',
    body: ['If an item is determined to be counterfeit:'],
    items: [
      'The trade will be canceled',
      'The listing user may be permanently banned',
      'Fees may be forfeited',
    ],
  },
  {
    title: '13. Shipping Issues',
    items: [
      'Responsibility transfers once the package is scanned by the carrier',
      'JOUFT is not responsible for shipping delays, loss, or damage',
      'Users agree to cooperate with carrier claims',
    ],
  },
  {
    title: '14. Disputes Between Users',
    body: ['If a dispute arises:', 'All decisions made by JOUFT are final and binding.'],
    items: [
      'Users must provide requested evidence',
      'JOUFT may review and resolve disputes',
    ],
  },
  {
    title: '15. User Conduct',
    body: ['You may not:', 'Violations may result in suspension or removal.'],
    items: [
      'Misrepresent items',
      'List counterfeit goods',
      'Fail to complete trades',
      'Attempt to bypass the platform',
    ],
  },
  {
    title: '16. Data Use and Platform Insights',
    body: [
      'JOUFT may use aggregated and anonymized data derived from user activity to:',
      'This data does not identify individual users.',
    ],
    items: [
      'Improve the platform',
      'Develop insights and analytics',
      'Support partnerships, including with brands and advertisers',
    ],
  },
  {
    title: '17. Payments',
    body: [
      'Payments are processed through third-party providers.',
      'All fees are non-refundable unless required by law.',
    ],
  },
  {
    title: '18. Limitation of Liability',
    body: ['JOUFT is not liable for:'],
    items: [
      'Lost or damaged items',
      'Failed trades',
      'User actions',
      'Indirect damages',
    ],
  },
  {
    title: '19. Dispute Resolution (Legal)',
    body: ['All disputes shall be resolved through binding arbitration.', 'You waive:', 'Arbitration will take place in CA.'],
    items: [
      'Jury trial',
      'Class actions',
    ],
  },
  {
    title: '20. Changes to Terms',
    body: [
      'JOUFT may update these Terms at any time.',
      'Continued use constitutes acceptance.',
    ],
  },
  {
    title: '21. Contact',
    contact: 'Email: admin@jouft.com · Phone: (949) 354-4133',
  },
]

const PRIVACY_POLICY_SECTIONS = [
  {
    title: '1. Information We Collect',
    items: [
      'Account information (name, email, preferences)',
      'Transaction data (listings, trades, shipping)',
      'Device and usage data',
      'Payment authorization evidence, including the amount and terms accepted, confirmation time, IP address, device or browser information, and processor transaction identifiers',
    ],
  },
  {
    title: '2. How We Use Information',
    body: [
      'We use information to operate the platform, process trades and payments, improve user experience, prevent fraud, and respond to payment disputes.',
      'We may also use aggregated and anonymized data to generate insights and analytics, including for brand and advertising partnerships.',
    ],
  },
  {
    title: '3. Sharing of Information',
    body: [
      'We may share data with shipping providers, payment processors, and authentication partners.',
      'We may share aggregated and anonymized insights with partners.',
      'We do not sell personal data.',
    ],
  },
  {
    title: '4. Data Security',
    body: ['We take reasonable measures to protect your data but cannot guarantee absolute security.'],
  },
  {
    title: '5. Your Rights (California Residents)',
    body: ['You may request access or request deletion.'],
    contact: 'Contact: admin@jouft.com',
  },
  {
    title: '6. Cookies',
    body: ['We use cookies to improve functionality and analyze usage.'],
  },
  {
    title: '7. Updates',
    body: ['We may update this policy at any time.'],
  },
  {
    title: '8. Contact',
    contact: 'Email: admin@jouft.com · Phone: (949) 354-4133',
  },
]

const CONTACT_DETAILS = [
  {
    title: 'Contact Email',
    contact: 'admin@jouft.com',
  },
  {
    title: 'Phone',
    phone: '(949) 354-4133',
    phoneHref: 'tel:+19493544133',
  },
]

function PrivacyPolicyPage() {
  return (
    <main className="legal-page">
      <header className="legal-header">
        <a className="legal-wordmark" href="/">JOUFT</a>
        <a className="legal-back-link" href="/">Back to Jouft</a>
      </header>
      <section className="legal-card">
        <p className="eyebrow">Legal</p>
        <h1>Privacy Policy</h1>
        <div className="legal-divider" />
        {PRIVACY_POLICY_SECTIONS.map((section) => (
          <section className="legal-section" key={section.title}>
            <h2>{section.title}</h2>
            {section.items ? (
              <ul>
                {section.items.map((item) => <li key={item}>{item}</li>)}
              </ul>
            ) : null}
            {section.body?.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
            {section.contact ? <p className="legal-contact">{section.contact}</p> : null}
            {section.title === '5. Your Rights (California Residents)' && <p>All Jouft users, including users who sign in with Facebook, can request deletion. See our <a href="/data-deletion">user data deletion instructions</a>.</p>}
          </section>
        ))}
      </section>
    </main>
  )
}

function DataDeletionPage() {
  return (
    <main className="legal-page">
      <header className="legal-header">
        <a className="legal-wordmark" href="/">JOUFT</a>
        <a className="legal-back-link" href="/privacy">Privacy Policy</a>
      </header>
      <section className="legal-card">
        <p className="eyebrow">Privacy</p>
        <h1>User Data Deletion</h1>
        <div className="legal-divider" />
        <section className="legal-section">
          <h2>Request deletion of your Jouft data</h2>
          <p>You can request deletion of your Jouft account and associated personal data, including data received through Facebook Login. You do not need to sign in to submit a request.</p>
          <ol>
            <li>Email <a href="mailto:admin@jouft.com?subject=Jouft%20data%20deletion%20request">admin@jouft.com</a> with the subject “Jouft data deletion request”.</li>
            <li>Include the email address associated with your Jouft account. If you used Facebook Login, mention that in your request. If possible, send your request from your account email address.</li>
            <li>Specify whether you want your entire account deleted or particular personal data removed.</li>
          </ol>
          <p>Do not send passwords, payment card details, or identity documents. If you cannot access your account email, contact us at the same address for help verifying ownership.</p>
        </section>
        <section className="legal-section">
          <h2>What happens next</h2>
          <p>Our team will verify account ownership before processing your request and contact you by email about its status and completion. You can follow up at admin@jouft.com.</p>
          <p>For an account deletion request, we review the personal data associated with your account, including your profile, listings and uploaded photos, preferences, and linked Facebook account information, for deletion or de-identification. Some records may need to be retained for legal obligations, fraud prevention, payment disputes, or unresolved transactions. We will explain any applicable retention when responding to your request.</p>
          <p>This page provides instructions for a manually processed request; opening the page or sending an email does not automatically delete your account. Deleting your Jouft account does not delete your Facebook account.</p>
        </section>
        <section className="legal-section">
          <h2>Disconnect Facebook</h2>
          <p>You can also remove Jouft from Facebook’s Apps and Websites settings to revoke its access. Disconnecting Facebook does not itself delete data already stored by Jouft; use the email instructions above to request deletion.</p>
          <p>Read our <a href="/privacy">Privacy Policy</a> for more information.</p>
        </section>
      </section>
    </main>
  )
}

function TermsPage() {
  return (
    <main className="legal-page">
      <header className="legal-header">
        <a className="legal-wordmark" href="/">JOUFT</a>
        <a className="legal-back-link" href="/">Back to Jouft</a>
      </header>
      <section className="legal-card">
        <p className="eyebrow">Legal</p>
        <h1>Terms</h1>
        <div className="legal-divider" />
        {TERMS_SECTIONS.map((section) => (
          <section className="legal-section" key={section.title}>
            <h2>{section.title}</h2>
            {section.body?.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
            {section.items ? (
              <ul>
                {section.items.map((item) => <li key={item}>{item}</li>)}
              </ul>
            ) : null}
            {section.contact ? <p className="legal-contact">{section.contact}</p> : null}
          </section>
        ))}
      </section>
    </main>
  )
}

function clerkAuthErrorMessage(error, fallback) {
  const message = error?.errors?.[0]?.longMessage || error?.errors?.[0]?.message || error?.message || fallback
  if (String(message || '').toLowerCase().includes('verification strategy')) {
    return `${message} Enable email code verification in Clerk, or update the custom auth flow to match the enabled Clerk verification method.`
  }
  return message
}

function PasswordRequirements({ password }) {
  const checks = [
    [password.length >= PASSWORD_MIN_LENGTH, PASSWORD_REQUIREMENTS[0]],
    [/[A-Za-z]/.test(password), PASSWORD_REQUIREMENTS[1]],
    [/[A-Z]/.test(password), PASSWORD_REQUIREMENTS[2]],
    [/\d/.test(password), PASSWORD_REQUIREMENTS[3]],
  ]
  return (
    <div className="password-requirements" aria-live="polite">
      {checks.map(([met, label]) => (
        <span key={label} className={met ? 'met' : ''}>{label}</span>
      ))}
    </div>
  )
}

function WebClerkAuthModal({ mode: initialMode, entryPoint = 'login', onClose }) {
  const [mode, setMode] = useState(initialMode === 'signup' ? 'signup' : 'login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [verificationCode, setVerificationCode] = useState('')
  const [pendingSignInVerification, setPendingSignInVerification] = useState(false)
  const [signInVerificationStep, setSignInVerificationStep] = useState('first_email_code')
  const [pendingSignUpVerification, setPendingSignUpVerification] = useState(false)
  const [pendingPasswordReset, setPendingPasswordReset] = useState(false)
  const [busy, setBusy] = useState(false)
  const [oauthBusy, setOauthBusy] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const { isLoaded: authLoaded, isSignedIn } = useAuth()
  useEffect(() => {
    if (authLoaded && isSignedIn) window.location.replace('/?tab=portfolio')
  }, [authLoaded, isSignedIn])

  function handleAuthError(error, fallback) {
    if (isAlreadySignedInError(error)) {
      // Restore the existing browser session directly in My Closet.
      window.location.replace('/?tab=portfolio')
      return
    }
    setError(clerkAuthErrorMessage(error, fallback))
  }

  const { isLoaded: signInLoaded, signIn, setActive: setSignInActive } = useSignIn()
  const { isLoaded: signUpLoaded, signUp, setActive: setSignUpActive } = useSignUp()

  const resetAuthFlow = useCallback((nextMode) => {
    setMode(nextMode)
    setError('')
    setNotice('')
    setVerificationCode('')
    setPassword('')
    setConfirmPassword('')
    setShowPassword(false)
    setPendingSignInVerification(false)
    setSignInVerificationStep('first_email_code')
    setPendingSignUpVerification(false)
    setPendingPasswordReset(false)
  }, [])

  const returnToEmailEntry = useCallback(() => {
    setError('')
    setNotice('')
    setVerificationCode('')
    setConfirmPassword('')
    setShowPassword(false)
    setPendingSignInVerification(false)
    setSignInVerificationStep('first_email_code')
    setPendingSignUpVerification(false)
    setPendingPasswordReset(false)
  }, [])

  const prepareSignInSecondFactor = useCallback(async (result) => {
    const secondFactors = Array.isArray(result?.supportedSecondFactors) ? result.supportedSecondFactors : []
    const emailCodeFactor = secondFactors.find((factor) => factor?.strategy === 'email_code')
    if (emailCodeFactor?.emailAddressId) {
      await signIn.prepareSecondFactor({ strategy: 'email_code', emailAddressId: emailCodeFactor.emailAddressId })
      setSignInVerificationStep('second_email_code')
      setPendingSignInVerification(true)
      setNotice('Enter the additional sign-in code Clerk sent to your email.')
      return
    }
    const totpFactor = secondFactors.find((factor) => factor?.strategy === 'totp')
    if (totpFactor) {
      setSignInVerificationStep('second_totp')
      setPendingSignInVerification(true)
      setNotice('Enter the authenticator code for this account.')
      return
    }
    setError('This account requires another sign-in step that the web app does not support yet.')
  }, [signIn])

  const prepareSignInEmailCode = useCallback(async (result) => {
    const passwordFactor = (result?.supportedFirstFactors || []).find((factor) => factor?.strategy === 'password')
    if (passwordFactor) {
      if (!password.trim()) {
        setError('Enter your password to sign in.')
        return
      }
      const passwordResult = await signIn.attemptFirstFactor({ strategy: 'password', password })
      if (passwordResult?.status === 'complete' && passwordResult?.createdSessionId) {
        await setSignInActive({ session: passwordResult.createdSessionId })
        return
      }
      if (['needs_second_factor', 'needs_client_trust'].includes(passwordResult?.status)) {
        await prepareSignInSecondFactor(passwordResult)
        return
      }
      setError('Additional sign-in steps are required for this account.')
      return
    }

    const emailCodeFactor = (result?.supportedFirstFactors || []).find((factor) => factor?.strategy === 'email_code')
    if (!emailCodeFactor?.emailAddressId) {
      setError('This account needs a sign-in method that the web app does not support yet.')
      return
    }
    await signIn.prepareFirstFactor({ strategy: 'email_code', emailAddressId: emailCodeFactor.emailAddressId })
    setSignInVerificationStep('first_email_code')
    setPendingSignInVerification(true)
    setNotice('Enter the sign-in code Clerk sent to your email.')
  }, [password, prepareSignInSecondFactor, setSignInActive, signIn])

  async function submitOAuth(provider) {
    const providerLabel = provider === 'google' ? 'Google' : 'Facebook'
    const strategy = provider === 'google' ? 'oauth_google' : 'oauth_facebook'
    const actor = mode === 'signup' ? signUp : signIn
    const isLoaded = mode === 'signup' ? signUpLoaded : signInLoaded
    if (!isLoaded || !actor?.authenticateWithRedirect) return
    setOauthBusy(provider)
    setError('')
    setNotice('')
    try {
      await actor.authenticateWithRedirect({
        strategy,
        redirectUrl: window.location.href,
        redirectUrlComplete: window.location.origin,
      })
    } catch (e) {
      handleAuthError(e, `${providerLabel} sign-in failed.`)
      setOauthBusy('')
    }
  }

  async function submitSignInVerification() {
    if (!signInLoaded) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const result = signInVerificationStep === 'second_email_code'
        ? await signIn.attemptSecondFactor({ strategy: 'email_code', code: verificationCode.trim() })
        : signInVerificationStep === 'second_totp'
          ? await signIn.attemptSecondFactor({ strategy: 'totp', code: verificationCode.trim() })
          : await signIn.attemptFirstFactor({ strategy: 'email_code', code: verificationCode.trim() })
      if (result?.status === 'complete' && result?.createdSessionId) {
        await setSignInActive({ session: result.createdSessionId })
        return
      }
      if (['needs_second_factor', 'needs_client_trust'].includes(result?.status)) {
        await prepareSignInSecondFactor(result)
        return
      }
      setError('Additional sign-in steps are required for this account.')
    } catch (e) {
      handleAuthError(e, 'Verification failed.')
    } finally {
      setBusy(false)
    }
  }

  async function submitSignIn() {
    if (!signInLoaded) return
    if (pendingSignInVerification) {
      await submitSignInVerification()
      return
    }
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const payload = { identifier: email.trim() }
      if (password.trim()) payload.password = password
      const result = await signIn.create(payload)
      if (result?.status === 'complete' && result?.createdSessionId) {
        await setSignInActive({ session: result.createdSessionId })
        return
      }
      if (['needs_second_factor', 'needs_client_trust'].includes(result?.status)) {
        await prepareSignInSecondFactor(result)
        return
      }
      await prepareSignInEmailCode(result)
    } catch (e) {
      handleAuthError(e, 'Sign in failed.')
    } finally {
      setBusy(false)
    }
  }

  async function submitSignUpVerification() {
    if (!signUpLoaded) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const result = await signUp.attemptEmailAddressVerification({ code: verificationCode.trim() })
      if (result?.status === 'complete' && result?.createdSessionId) {
        await setSignUpActive({ session: result.createdSessionId })
        return
      }
      setError('Additional sign-up steps are required for this account.')
    } catch (e) {
      handleAuthError(e, 'Verification failed.')
    } finally {
      setBusy(false)
    }
  }

  async function submitSignUp() {
    if (!signUpLoaded) return
    if (pendingSignUpVerification) {
      await submitSignUpVerification()
      return
    }
    const passwordError = passwordValidationError(password)
    if (passwordError) {
      setError(passwordError)
      return
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.')
      return
    }
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const result = await signUp.create({ emailAddress: email.trim(), password })
      if (result?.status === 'complete' && result?.createdSessionId) {
        await setSignUpActive({ session: result.createdSessionId })
        return
      }
      await signUp.prepareEmailAddressVerification({ strategy: 'email_code' })
      setPendingSignUpVerification(true)
      setNotice('Enter the verification code Clerk sent to your email.')
    } catch (e) {
      handleAuthError(e, 'Sign up failed.')
    } finally {
      setBusy(false)
    }
  }

  async function submitPasswordReset() {
    if (!signInLoaded) return
    const identifier = email.trim()
    if (!identifier) {
      setError('Enter your email address to reset your password.')
      return
    }
    setBusy(true)
    setError('')
    setNotice('')
    try {
      if (!pendingPasswordReset) {
        await signIn.create({ strategy: 'reset_password_email_code', identifier })
        setPendingPasswordReset(true)
        setNotice('Clerk sent a password reset code to your email.')
        return
      }
      const passwordError = passwordValidationError(password)
      if (passwordError) {
        setError(passwordError)
        return
      }
      const result = await signIn.attemptFirstFactor({
        strategy: 'reset_password_email_code',
        code: verificationCode.trim(),
        password,
      })
      if (result?.status === 'needs_new_password') {
        const resetResult = await signIn.resetPassword({ password, signOutOfOtherSessions: true })
        if (resetResult?.status === 'complete' && resetResult?.createdSessionId) {
          await setSignInActive({ session: resetResult.createdSessionId })
          return
        }
      }
      if (result?.status === 'complete' && result?.createdSessionId) {
        await setSignInActive({ session: result.createdSessionId })
        return
      }
      setError('Additional password reset steps are required for this account.')
    } catch (e) {
      handleAuthError(e, 'Password reset failed.')
    } finally {
      setBusy(false)
    }
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (mode === 'reset_password') {
      await submitPasswordReset()
    } else if (mode === 'login') {
      await submitSignIn()
    } else {
      await submitSignUp()
    }
  }

  const title = mode === 'reset_password' ? 'Reset Password' : entryPoint === 'request_access' ? 'Join waiting list' : mode === 'login' ? 'Sign In' : 'Create Account'
  const verificationPending = pendingSignInVerification || pendingSignUpVerification
  const shouldShowPasswordRequirements = (mode === 'signup' && !verificationPending) || (mode === 'reset_password' && pendingPasswordReset)
  const submitText = busy
    ? 'Please wait...'
    : mode === 'reset_password'
      ? (pendingPasswordReset ? 'Reset Password' : 'Send Reset Code')
      : verificationPending
        ? 'Verify Email'
        : mode === 'login'
          ? 'Sign In'
          : 'Create Account'

  return (
    <div className="auth-modal-shell" onClick={onClose}>
      <section className="auth-panel auth-panel-modal auth-panel-clerk" onClick={(e) => e.stopPropagation()}>
        <div className="auth-panel-head auth-panel-head-clerk">
          <p className="eyebrow">{title}</p>
          <button className="ghost small" type="button" onClick={onClose}>Close</button>
        </div>
        <form className="auth-form auth-form-clerk-custom" onSubmit={handleSubmit}>
          <div className="auth-social-row">
            <button className="ghost auth-social-btn" type="button" onClick={() => submitOAuth('facebook')} disabled={Boolean(oauthBusy || busy)}>
              <FaFacebookF aria-hidden="true" />
              <span>{oauthBusy === 'facebook' ? 'Connecting...' : 'Facebook'}</span>
            </button>
            <button className="ghost auth-social-btn" type="button" onClick={() => submitOAuth('google')} disabled={Boolean(oauthBusy || busy)}>
              <span className="google-mark" aria-hidden="true">G</span>
              <span>{oauthBusy === 'google' ? 'Connecting...' : 'Google'}</span>
            </button>
          </div>
          <div className="auth-divider"><span />or<span /></div>
          {entryPoint === 'request_access' ? null : (
            <div className="mode-row auth-mode-row">
              <button className={mode === 'login' ? 'active' : ''} type="button" onClick={() => resetAuthFlow('login')}>Sign In</button>
            </div>
          )}
          <label>
            <span>Email</span>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoCapitalize="none"
              autoComplete="email"
              disabled={verificationPending}
              required
            />
          </label>
          {(verificationPending || pendingPasswordReset) && (
            <button className="auth-link-button" type="button" onClick={returnToEmailEntry} disabled={busy}>Change email</button>
          )}
          {mode === 'reset_password' ? (
            pendingPasswordReset ? (
              <>
                <label>
                  <span>Reset Code</span>
                  <input value={verificationCode} onChange={(e) => setVerificationCode(e.target.value)} autoComplete="one-time-code" required />
                </label>
                <label>
                  <span>New Password</span>
                  <span className="password-input-wrap">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      autoComplete="new-password"
                      minLength={PASSWORD_MIN_LENGTH}
                      pattern="(?=.*[A-Za-z])(?=.*[A-Z])(?=.*\d).{8,}"
                      required
                    />
                    <button className="password-visibility-toggle" type="button" onClick={() => setShowPassword((value) => !value)}>
                      {showPassword ? 'Hide' : 'Show'}
                    </button>
                  </span>
                </label>
                {shouldShowPasswordRequirements ? <PasswordRequirements password={password} /> : null}
              </>
            ) : null
          ) : !verificationPending ? (
            <>
              <label>
                <span>Password</span>
                <span className="password-input-wrap">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    minLength={mode === 'signup' ? PASSWORD_MIN_LENGTH : undefined}
                    pattern={mode === 'signup' ? '(?=.*[A-Za-z])(?=.*[A-Z])(?=.*\\d).{8,}' : undefined}
                    required
                  />
                  <button className="password-visibility-toggle" type="button" onClick={() => setShowPassword((value) => !value)}>
                    {showPassword ? 'Hide' : 'Show'}
                  </button>
                </span>
              </label>
              {mode === 'signup' ? (
                <label>
                  <span>Confirm Password</span>
                  <span className="password-input-wrap">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      autoComplete="new-password"
                      minLength={PASSWORD_MIN_LENGTH}
                      pattern="(?=.*[A-Za-z])(?=.*[A-Z])(?=.*\d).{8,}"
                      required
                    />
                    <button className="password-visibility-toggle" type="button" onClick={() => setShowPassword((value) => !value)}>
                      {showPassword ? 'Hide' : 'Show'}
                    </button>
                  </span>
                </label>
              ) : null}
              {shouldShowPasswordRequirements ? <PasswordRequirements password={password} /> : null}
              {mode === 'login' ? (
                <button className="auth-link-button" type="button" onClick={() => resetAuthFlow('reset_password')}>Forgot password?</button>
              ) : null}
            </>
          ) : (
            <label>
              <span>Verification Code</span>
              <input value={verificationCode} onChange={(e) => setVerificationCode(e.target.value)} autoComplete="one-time-code" required />
            </label>
          )}
          {error ? <p className="error-text">{error}</p> : null}
          {notice ? <p className="ok-text">{notice}</p> : null}
          <button className="primary" type="submit" disabled={busy || Boolean(oauthBusy)}>{submitText}</button>
          {mode === 'reset_password' ? (
            <button className="auth-link-button" type="button" onClick={() => resetAuthFlow('login')}>Back to sign in</button>
          ) : null}
        </form>
      </section>
    </div>
  )
}

function ClerkMarketplaceApp() {
  const { isLoaded, isSignedIn, getToken } = useAuth()
  const { signOut } = useClerk()
  const { user } = useUser()
  const [authMode, setAuthMode] = useState('login')
  const [authEntryPoint, setAuthEntryPoint] = useState('login')
  const [authPanelOpen, setAuthPanelOpen] = useState(false)
  const [authPanelKey, setAuthPanelKey] = useState(0)
  const [impersonation, setImpersonation] = useState(null)
  const getAdminBearerToken = useCallback((options) => getToken(options), [getToken])
  const getBearerToken = useCallback(
    (options) => impersonation?.token || getToken(options),
    [getToken, impersonation?.token],
  )
  const handleLogout = useCallback(() => signOut({ redirectUrl: '/' }), [signOut])
  const accountActions = useMemo(() => ({
    changePassword: async ({ currentPassword, newPassword }) => {
      await user.updatePassword({ currentPassword, newPassword, signOutOfOtherSessions: true })
    },
  }), [user])
  useEffect(() => {
    setWebBearerTokenProvider(getBearerToken)
    return () => setWebBearerTokenProvider(null)
  }, [getBearerToken])
  const openFreshAuthPanel = useCallback((nextMode) => {
    setAuthMode(nextMode)
    setAuthEntryPoint(nextMode === 'signup' ? 'request_access' : 'login')
    setAuthPanelKey((key) => key + 1)
    setAuthPanelOpen(true)
  }, [])

  if (!isLoaded) return <LoadingShell message="Loading authentication..." />

  if (!isSignedIn || !user) {
    return (
      <AuthShell
        actions={(
        <div className="auth-cta-actions auth-cta-actions-fixed">
          <button className="ghost" type="button" onClick={() => openFreshAuthPanel('login')}>Log In</button>
          <button className="primary waitlist-logo-font" type="button" onClick={() => window.location.assign('/request-access')}>Join waiting list</button>
        </div>
        )}
      >
        {authPanelOpen && (
          <WebClerkAuthModal
            key={`auth-${authPanelKey}`}
            mode={authMode}
            entryPoint={authEntryPoint}
            onClose={() => setAuthPanelOpen(false)}
          />
        )}
      </AuthShell>
    )
  }

  const session = {
    id: jouftUserId(user.id),
    name: [user.firstName, user.lastName].filter(Boolean).join(' ') || user.username || user.primaryEmailAddress?.emailAddress || 'User',
    email: user.primaryEmailAddress?.emailAddress || '',
    emailVerified: user.primaryEmailAddress?.verification?.status === 'verified',
    publicMetadata: user.publicMetadata || {},
    privateMetadata: user.privateMetadata || {},
    unsafeMetadata: user.unsafeMetadata || {},
  }
  const profileData = {
    userId: jouftUserId(user.id) || '',
    name: [user.firstName, user.lastName].filter(Boolean).join(' ') || '',
    firstName: user.firstName || '',
    lastName: user.lastName || '',
    username: user.username || '',
    email: user.primaryEmailAddress?.emailAddress || '',
    phone: user.primaryPhoneNumber?.phoneNumber || '',
    createdAt: user.createdAt ? new Date(user.createdAt).toLocaleString() : '',
    publicMetadata: user.publicMetadata || {},
    privateMetadata: user.privateMetadata || {},
    unsafeMetadata: user.unsafeMetadata || {},
  }
  const effectiveSession = impersonation ? {
    id: impersonation.user.owner_subject,
    name: [impersonation.user.first_name, impersonation.user.last_name].filter(Boolean).join(' ') || impersonation.user.email || 'Member',
    email: impersonation.user.email || '',
    emailVerified: true,
  } : session
  const effectiveProfile = impersonation ? {
    userId: impersonation.user.owner_subject,
    name: [impersonation.user.first_name, impersonation.user.last_name].filter(Boolean).join(' '),
    firstName: impersonation.user.first_name || '',
    lastName: impersonation.user.last_name || '',
    email: impersonation.user.email || '',
  } : profileData

  return (
    <MarketplaceWorkspace
	      key={effectiveSession.id}
	      session={effectiveSession}
	      profileData={effectiveProfile}
	      onLogout={handleLogout}
	      clerkEnabled
	      getBearerToken={getBearerToken}
      getAdminBearerToken={getAdminBearerToken}
      impersonation={impersonation}
      onStartImpersonation={setImpersonation}
      onExitImpersonation={() => setImpersonation(null)}
      accountActions={impersonation ? null : accountActions}
    />
  )
}

function LocalMarketplaceApp() {
  const [authMode, setAuthMode] = useState('login')
  const [authPanelOpen, setAuthPanelOpen] = useState(false)
  const [session, setSession] = useState(null)
  const [users, setUsers] = useState([])
  const [authEmail, setAuthEmail] = useState('')
  const [authPassword, setAuthPassword] = useState('')
  const [authConfirmPassword, setAuthConfirmPassword] = useState('')
  const [showAuthPassword, setShowAuthPassword] = useState(false)
  const [authName, setAuthName] = useState('')
  const [authError, setAuthError] = useState('')
  const handleLogout = useCallback(() => setSession(null), [])

  function handleAuthSubmit(e) {
    e.preventDefault()
    setAuthError('')
    const email = authEmail.trim().toLowerCase()
    if (!email || !authPassword.trim()) return setAuthError('Email and password are required.')
    if (authMode === 'signup') {
      if (!authName.trim()) return setAuthError('Display name is required for sign up.')
      const passwordError = passwordValidationError(authPassword)
      if (passwordError) return setAuthError(passwordError)
      if (authPassword !== authConfirmPassword) return setAuthError('Passwords do not match.')
      if (users.some((u) => u.email === email)) return setAuthError('Account already exists. Log in instead.')
      const nextUser = { id: makeId('user'), email, password: authPassword, name: authName.trim() }
      setUsers((prev) => [...prev, nextUser])
      setSession({ id: nextUser.id, email: nextUser.email, name: nextUser.name })
      setAuthPassword('')
      setAuthConfirmPassword('')
      return
    }
    const found = users.find((u) => u.email === email && u.password === authPassword)
    if (!found) return setAuthError('Invalid credentials. Use demo signup first or correct your password.')
    setSession({ id: found.id, email: found.email, name: found.name })
    setAuthPassword('')
    setAuthConfirmPassword('')
  }

  if (!session) {
    return (
      <AuthShell
        actions={(
        <div className="auth-cta-actions auth-cta-actions-fixed">
          <button className="ghost" type="button" onClick={() => { setAuthMode('login'); setAuthConfirmPassword(''); setShowAuthPassword(false); setAuthPanelOpen(true) }}>Log In</button>
          <button className="primary waitlist-logo-font" type="button" onClick={() => window.location.assign('/request-access')}>Join waiting list</button>
        </div>
        )}
      >
        {authPanelOpen && (
          <div className="auth-modal-shell" onClick={() => setAuthPanelOpen(false)}>
            <section className="auth-panel auth-panel-modal" onClick={(e) => e.stopPropagation()}>
              <div className="auth-panel-head">
                <p className="eyebrow">{authMode === 'login' ? 'Sign In' : 'Create Account'}</p>
                <button className="ghost small" type="button" onClick={() => setAuthPanelOpen(false)}>Close</button>
              </div>
              <form className="auth-form" onSubmit={handleAuthSubmit}>
                {authMode === 'signup' && (
                  <label>
                    <span>Display name</span>
                    <input value={authName} onChange={(e) => setAuthName(e.target.value)} placeholder="Avery" />
                  </label>
                )}
                <label>
                  <span>Email</span>
                  <input type="email" value={authEmail} onChange={(e) => setAuthEmail(e.target.value)} placeholder="you@example.com" />
                </label>
                <label>
                  <span>Password</span>
                  <span className="password-input-wrap">
                    <input
                      type={showAuthPassword ? 'text' : 'password'}
                      value={authPassword}
                      onChange={(e) => setAuthPassword(e.target.value)}
                      placeholder="••••••••"
                      minLength={authMode === 'signup' ? PASSWORD_MIN_LENGTH : undefined}
                      pattern={authMode === 'signup' ? '(?=.*[A-Za-z])(?=.*[A-Z])(?=.*\\d).{8,}' : undefined}
                    />
                    <button className="password-visibility-toggle" type="button" onClick={() => setShowAuthPassword((value) => !value)}>
                      {showAuthPassword ? 'Hide' : 'Show'}
                    </button>
                  </span>
                </label>
                {authMode === 'signup' ? (
                  <label>
                    <span>Confirm Password</span>
                    <span className="password-input-wrap">
                      <input
                        type={showAuthPassword ? 'text' : 'password'}
                        value={authConfirmPassword}
                        onChange={(e) => setAuthConfirmPassword(e.target.value)}
                        placeholder="••••••••"
                        minLength={PASSWORD_MIN_LENGTH}
                        pattern="(?=.*[A-Za-z])(?=.*[A-Z])(?=.*\\d).{8,}"
                      />
                      <button className="password-visibility-toggle" type="button" onClick={() => setShowAuthPassword((value) => !value)}>
                        {showAuthPassword ? 'Hide' : 'Show'}
                      </button>
                    </span>
                  </label>
                ) : null}
                {authMode === 'signup' ? <PasswordRequirements password={authPassword} /> : null}
                {authError && <p className="error-text">{authError}</p>}
                <button className="primary" type="submit">{authMode === 'signup' ? 'Create account' : 'Continue'}</button>
              </form>
              <p className="tiny-note">MVP auth is local-browser demo storage. Add `VITE_CLERK_PUBLISHABLE_KEY` to use Clerk.</p>
            </section>
          </div>
        )}
      </AuthShell>
    )
  }

  return <MarketplaceWorkspace session={session} onLogout={handleLogout} />
}

function AuthShell({ children, actions = null }) {
  const authImages = {
    hero: 'https://images.unsplash.com/photo-1617038220319-276d3cfab638?auto=format&fit=crop&w=1800&q=80',
    bags: 'https://images.unsplash.com/photo-1594223274512-ad4803739b7c?auto=format&fit=crop&w=900&q=80',
    apparel: 'https://images.unsplash.com/photo-1487222477894-8943e31ef7b2?auto=format&fit=crop&w=900&q=80',
    shoes: 'https://images.unsplash.com/photo-1543163521-1bf539c55dd2?auto=format&fit=crop&w=900&q=80',
    accessories: 'https://images.unsplash.com/photo-1524592094714-0f0654e20314?auto=format&fit=crop&w=900&q=80',
    jewelry: 'https://images.unsplash.com/photo-1617038220319-276d3cfab638?auto=format&fit=crop&w=900&q=80',
    designer: 'https://images.unsplash.com/photo-1511499767150-a48a237f0083?auto=format&fit=crop&w=900&q=80',
  }
  return (
    <div className="shell auth-shell">
      <div className="ambient ambient-a" />
      <div className="ambient ambient-b" />
      <section className="auth-hero">
        <div className="auth-announce-bar">INVITE ONLY COMMUNITY • CURATED MEMBERSHIP ACCESS</div>
        <div className="auth-hero-topbar">
          <div className="auth-brandmark" aria-label="Jouft brand">
            <div className="brand-logo-lockup">
              <span className="brand-logo-caption">TRADE · ELEVATE · BELONG.</span>
              <span className="auth-brand-wordmark">
                <img className="auth-brand-logo" src={jouftLogo} alt="JOUFT" />
                <sup className="auth-brand-trademark" aria-label="trademark">™</sup>
              </span>
            </div>
          </div>
          <div className="auth-marquee" aria-label="Site sections">
            <span>TRADING</span>
            <a href="#closet">CLOSET</a>
            <span>DISCOVER</span>
            <a href="#how-it-works">HOW IT WORKS</a>
            <a href="#contact">CONTACT US</a>
          </div>
          {actions}
        </div>
        <div className="auth-hero-feature">
          <div className="auth-hero-copy">
            <p className="auth-kicker">TRADE. ELEVATE. BELONG.</p>
            <h1 className="auth-hero-title">
              <span>Luxury Deserves a Second Story</span>
            </h1>
            <p className="lede">
              Trade authentic, new and like-new fashion with our curated community. No listing fees. No marketplace clutter. Just the right match.
            </p>
            <div className="auth-hero-actions">
              <button className="primary waitlist-logo-font" type="button" onClick={() => window.location.assign('/request-access')}>Join waiting list</button>
              <a className="ghost arrow" href="#how-it-works">How It Works</a>
            </div>
          </div>
          <div className="auth-hero-image-wall">
            <div className="auth-hero-main-image">
              <img src={authImages.hero} alt="Jouft curated hero editorial" />
            </div>
            <div className="auth-members-card">
              <p className="auth-members-kicker">CURATED COMMUNITY</p>
              <h3>Members Only</h3>
              <p>Exclusivity. Trust. Quality.</p>
            </div>
          </div>
        </div>
        <div className="auth-hero-meta auth-value-strip">
          <span><strong>EXCLUSIVE ACCESS</strong>Invitation-only community of verified fashion lovers.</span>
          <span><strong>CURATED QUALITY</strong>Every item is authenticated and quality-checked.</span>
          <span><strong>SMART MATCHING</strong>We match you by style, value, and preferences.</span>
          <span><strong>SUSTAINABLE IMPACT</strong>Extend item life, reduce waste, elevate style.</span>
        </div>
        <section className="auth-closet-section" id="closet">
          <div className="auth-section-head">
            <h2>BROWSE THE CLOSET</h2>
            <button className="ghost arrow" type="button">View All Categories</button>
          </div>
          <div className="auth-closet-grid">
            <article className="auth-closet-card">
              <img src={authImages.bags} alt="Bags" />
              <div><h3>BAGS</h3><p>312 items</p></div>
            </article>
            <article className="auth-closet-card">
              <img src={authImages.apparel} alt="Apparel" />
              <div><h3>APPAREL</h3><p>892 items</p></div>
            </article>
            <article className="auth-closet-card">
              <img src={authImages.shoes} alt="Shoes" />
              <div><h3>SHOES</h3><p>532 items</p></div>
            </article>
            <article className="auth-closet-card">
              <img src={authImages.accessories} alt="Accessories" />
              <div><h3>ACCESSORIES</h3><p>241 items</p></div>
            </article>
            <article className="auth-closet-card">
              <img src={authImages.jewelry} alt="Jewelry" />
              <div><h3>JEWELRY</h3><p>189 items</p></div>
            </article>
            <article className="auth-closet-card">
              <img src={authImages.designer} alt="Designer collections" />
              <div><h3>DESIGNER COLLECTIONS</h3><p>126 items</p></div>
            </article>
          </div>
          <div className="auth-new-banner">
            <span>NEW TO JOUFT</span>
            <p>Not sure how it works? Watch our short walkthrough video.</p>
            <button className="ghost arrow" type="button">Watch Now</button>
          </div>
        </section>
        <section className="auth-how-section" id="how-it-works">
          <div className="auth-section-head">
            <h2>HOW JOUFT WORKS</h2>
            <button className="ghost arrow" type="button">Learn More</button>
          </div>
          <div className="hero-cards">
            <div className="hero-card">
              <div className="hero-card-content"><span>01</span><h3>Share Your Items</h3><p>Add pieces from your closet. We evaluate them for you.</p></div>
            </div>
            <div className="hero-card">
              <div className="hero-card-content"><span>02</span><h3>Unlock Your Custom Marketplace</h3><p>Our algorithm finds the best matches based on style and value.</p></div>
            </div>
            <div className="hero-card">
              <div className="hero-card-content"><span>03</span><h3>Trade Securely</h3><p>Approve the trade and we handle authentication and shipping.</p></div>
            </div>
            <div className="hero-card">
              <div className="hero-card-content"><span>04</span><h3>Elevate Together</h3><p>Enjoy new pieces, build your style, and join the community.</p></div>
            </div>
          </div>
        </section>
        <section className="auth-contact-section" id="contact">
          <div className="auth-section-head">
            <h2>CONTACT US</h2>
          </div>
          <div className="auth-contact-grid">
            <div className="auth-contact-details">
              {CONTACT_DETAILS.map((section) => (
                <div className="auth-contact-block" key={section.title}>
                  <h3>{section.title}</h3>
                  {section.body?.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                  {section.contact ? <a href={`mailto:${section.contact}`}>{section.contact}</a> : null}
                  {section.phone ? <a href={section.phoneHref}>{section.phone}</a> : null}
                </div>
              ))}
            </div>
          </div>
        </section>

      </section>
      {children}
    </div>
  )
}

function LoadingShell({ message }) {
  return (
    <div className="shell auth-shell">
      <section className="auth-hero"><h1>Jouft</h1><p className="lede">{message}</p></section>
      <section className="auth-panel"><p className="tiny-note">Please wait...</p></section>
    </div>
  )
}

function MarketplaceWorkspace({ session, profileData = null, onLogout, clerkEnabled = false, getBearerToken, getAdminBearerToken = null, impersonation = null, onStartImpersonation = null, onExitImpersonation = null, accountActions = null }) {
  const [routeRevision, setRouteRevision] = useState(0)
  const detailListingsByIdRef = useRef(new Map())
  const accountMenuRef = useRef(null)
  const [accountMenuOpen, setAccountMenuOpen] = useState(false)
  useEffect(() => {
    if (!accountMenuOpen) return
    function dismiss(event) {
      if (event.type === 'keydown') {
        if (event.key !== 'Escape') return
        accountMenuRef.current?.querySelector('button')?.focus()
      } else if (accountMenuRef.current?.contains(event.target)) return
      setAccountMenuOpen(false)
    }
    document.addEventListener('pointerdown', dismiss)
    document.addEventListener('keydown', dismiss)
    return () => {
      document.removeEventListener('pointerdown', dismiss)
      document.removeEventListener('keydown', dismiss)
    }
  }, [accountMenuOpen])
  const signupFullName = resolveSignupFullName(session, profileData)
  const hasAdminRole = useMemo(
    () => hasAdminRoleFromObject(session) || hasAdminRoleFromObject(profileData),
    [session, profileData],
  )
  const shouldAutoOpenProfileSetupRef = useRef(TEMP_SHOW_PROFILE_QUESTIONNAIRE_ON_LOGIN && !hasExplicitTabInLocation())
  const [apiBaseUrl] = useState(API_DEFAULT)
  const [apiKey, setApiKey] = useState('local-dev-key')
  const [myListings, setMyListings] = useState([])
  const [marketListings, setMarketListings] = useState([])
  const [marketGuidance, setMarketGuidance] = useState(null)
  const [myListingsLoading, setMyListingsLoading] = useState(false)
  const [marketListingsLoading, setMarketListingsLoading] = useState(false)
  const [myListingsHasMore, setMyListingsHasMore] = useState(false)
  const [marketListingsHasMore, setMarketListingsHasMore] = useState(false)
  const [myListingsNextOffset, setMyListingsNextOffset] = useState(0)
  const [marketListingsNextOffset, setMarketListingsNextOffset] = useState(0)
  const [myListingsPageLoading, setMyListingsPageLoading] = useState(false)
  const [marketListingsPageLoading, setMarketListingsPageLoading] = useState(false)
  const myListingsPageRequestRef = useRef(false)
  const marketListingsPageRequestRef = useRef(false)
  const closetAnalysisPollRequestRef = useRef(false)
  const closetLoadMoreRef = useRef(null)
  const marketplaceLoadMoreRef = useRef(null)
  const [activeTab, setActiveTab] = useState(() => (shouldAutoOpenProfileSetupRef.current ? 'profile_setup' : tabFromLocation()))
  const [marketSearch, setMarketSearch] = useState('')
  const [marketFilter, setMarketFilter] = useState('all')
  const [itemTitle, setItemTitle] = useState('')
  const [itemBrand, setItemBrand] = useState('')
  const [category, setCategory] = useState('')
  const [subcategory, setSubcategory] = useState('')
  const [userCondition, setUserCondition] = useState('')
  const [itemDescription, setItemDescription] = useState('')
  const [itemSize, setItemSize] = useState('')
  const [itemSizeDetails, setItemSizeDetails] = useState(null)
  const [tradeNotes, setTradeNotes] = useState('')
  const [images, setImages] = useState([])
  const [previewUrls, setPreviewUrls] = useState([])
  const [editPreviewUrls, setEditPreviewUrls] = useState([])
  const [editImageCount, setEditImageCount] = useState(0)
  const [debugMode, setDebugMode] = useState(true)
  const [adminAnalyses, setAdminAnalyses] = useState([])
  const [adminDashboard, setAdminDashboard] = useState(null)
  const [adminExperienceReport, setAdminExperienceReport] = useState(null)
  const [adminMarketplaceReport, setAdminMarketplaceReport] = useState(null)
  const [adminQueue, setAdminQueue] = useState('failed')
  const [adminActionBusy, setAdminActionBusy] = useState('')
  const [adminLoading, setAdminLoading] = useState(false)
  const [adminError, setAdminError] = useState('')
  const [adminSearch, setAdminSearch] = useState('')
  const [adminUsers, setAdminUsers] = useState([])
  const experienceSessionIdRef = useRef(
    typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `web-${Date.now()}`,
  )
  const [analysisLoading, setAnalysisLoading] = useState(false)
  const [createListingBusy, setCreateListingBusy] = useState(false)
  const [analysisError, setAnalysisError] = useState('')
  const [analysisResult, setAnalysisResult] = useState(null)
  useEffect(() => {
    setSubcategory(current => validListingSubcategory(category, current)
      || validListingSubcategory(category, analysisResult?.item_profile?.subcategory) || '')
  }, [category, analysisResult])

  const [receiptPromptPending, setReceiptPromptPending] = useState(false)
  const [receiptPromptDismissed, setReceiptPromptDismissed] = useState(false)
  const [editingListingId, setEditingListingId] = useState(null)
  const [reviewListingId, setReviewListingId] = useState(null)
  const [selectedReviewListing, setSelectedReviewListing] = useState(null)
  const [reviewPublishBusy, setReviewPublishBusy] = useState(false)
  const [useMannequinImage, setUseMannequinImage] = useState(true)
  useEffect(() => { setUseMannequinImage(true) }, [reviewListingId])
  const [showCreateListingModal, setShowCreateListingModal] = useState(false)
  const [createListingStep, setCreateListingStep] = useState(1)
  const [createListingMode, setCreateListingMode] = useState('standard')
  const [listingChatStage, setListingChatStage] = useState('collect')
  const [listingChatListing, setListingChatListing] = useState(null)
  const [listingChatMatches, setListingChatMatches] = useState([])
  const [listingChatTradeTarget, setListingChatTradeTarget] = useState(null)
  const [listingAssistantMessages, setListingAssistantMessages] = useState([])
  const [listingAssistantConversationId, setListingAssistantConversationId] = useState(null)
  const [listingAssistantInput, setListingAssistantInput] = useState('')
  const [listingAssistantBusy, setListingAssistantBusy] = useState(false)
  const [listingAssistantError, setListingAssistantError] = useState('')
  const listingAssistantMessagesRef = useRef(null)
  const [appAssistantOpen, setAppAssistantOpen] = useState(false)
  const [appAssistantListingFlow, setAppAssistantListingFlow] = useState(false)
  const [appAssistantReviewListingId, setAppAssistantReviewListingId] = useState(null)
  const [appAssistantNewSessionRequestId, setAppAssistantNewSessionRequestId] = useState(null)
  const [appAssistantMessages, setAppAssistantMessages] = useState([])
  const conversationClient = useMemo(() => createWebApiClient({ apiBaseUrl, apiKey }), [apiBaseUrl, apiKey])
  const [appAssistantInput, setAppAssistantInput] = useState('')
  const [appAssistantContext, setAppAssistantContext] = useState({ result_listing_ids: [], pending_action: null, active_screen: 'marketplace' })
  const [appAssistantBusy, setAppAssistantBusy] = useState(false)
  const [appAssistantError, setAppAssistantError] = useState('')
  const [listingModalMode, setListingModalMode] = useState('create')
  const [modalEditingListing, setModalEditingListing] = useState(null)
  const [photoEditTarget, setPhotoEditTarget] = useState(null)
  const [savedListingNotice, setSavedListingNotice] = useState('')
  const [transientNotice, setTransientNotice] = useState(null)
  const [appAlert, setAppAlert] = useState(null)
  const [shippingPurchaseDialog, setShippingPurchaseDialog] = useState(null)
  const shippingPurchasePendingRef = useRef(false)
  const [shippingPurchaseBusyOffer, setShippingPurchaseBusyOffer] = useState(null)
  const [supportListing, setSupportListing] = useState(null)
  const [supportReason, setSupportReason] = useState('incorrect_brand_or_title')
  const [supportMessage, setSupportMessage] = useState('')
  const [supportBusy, setSupportBusy] = useState(false)
  const [supportError, setSupportError] = useState('')
  const [offerActionBusyById, setOfferActionBusyById] = useState({})
  const [proposalCandidatesByOffer, setProposalCandidatesByOffer] = useState({})
  const [proposalBrowserOfferId, setProposalBrowserOfferId] = useState(null)
  const [proposalBrowserError, setProposalBrowserError] = useState('')
  const [proposalSelectionByOffer, setProposalSelectionByOffer] = useState({})
  const [offerAcceptedListingById, setOfferAcceptedListingById] = useState({})
  const [selectedShippingLabel, setSelectedShippingLabel] = useState(null)
  const [profileQuiz, setProfileQuiz] = useState({
    username: '',
    first_name: profileData?.firstName || '', last_name: profileData?.lastName || '', email: profileData?.email || session?.email || '',
    gender: '', birthday: '', tops_size: [], dresses_size: [], bottoms_size: [], shoes_size: [], category_preferences: [],
    style_descriptors: [], jouft_goals: [],
    shipping_full_name: '', shipping_address_line1: '', shipping_address_line2: '', shipping_city: '', shipping_state: '', shipping_postal_code: '', shipping_country: '',
    shipping_email: profileData?.email || session?.email || '', shipping_phone: profileData?.phone || '',
    shipping_addresses: [emptyShippingAddress()],
    subscription_plan: 'free', subscription_billing_cycle: 'monthly', subscription_status: '', subscription_renewal_date: '', payment_methods: [],
  })
  const [profileSetupStep, setProfileSetupStep] = useState(1)
  const [profileSetupRequired, setProfileSetupRequired] = useState(false)
  const [activeShippingAddressIdx, setActiveShippingAddressIdx] = useState(0)
  const [addressSuggestions, setAddressSuggestions] = useState([])
  const [addressAutocompleteActive, setAddressAutocompleteActive] = useState(false)
  const [profileSaveMsg, setProfileSaveMsg] = useState('')
  const [profileSaving, setProfileSaving] = useState(false)
  const [shippingEditOpen, setShippingEditOpen] = useState(false)
  const shippingEditBackupRef = useRef(null)
  const profilePaymentBeforeEditRef = useRef(null)
  const profileSetupAlertRef = useRef(null)
  useEffect(() => {
    if (activeTab !== 'profile_setup' || !profileSaveMsg) return
    profileSetupAlertRef.current?.focus({ preventScroll: true })
    profileSetupAlertRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [activeTab, profileSaveMsg])
  const [securityCurrentPassword, setSecurityCurrentPassword] = useState('')
  const [securityNewPassword, setSecurityNewPassword] = useState('')
  const [securityConfirmPassword, setSecurityConfirmPassword] = useState('')
  const [securityBusy, setSecurityBusy] = useState(false)
  const [profileTabReloading, setProfileTabReloading] = useState(false)
  const [profileTabReloadKey, setProfileTabReloadKey] = useState(0)
  const [profileHydrationRetry, setProfileHydrationRetry] = useState(0)
  const [paymentMethods, setPaymentMethods] = useState([])
  const [profileHydrationError, setProfileHydrationError] = useState('')
  const [paymentBusy, setPaymentBusy] = useState(false)
  const [paymentSyncBusy, setPaymentSyncBusy] = useState(false)
  const [paymentLoadError, setPaymentLoadError] = useState('')
  const [paymentMethodsLoaded, setPaymentMethodsLoaded] = useState(false)
  const [paymentsView, setPaymentsView] = useState('methods')
  function applyPaymentMethods(methods) {
    setPaymentMethods(Array.isArray(methods) ? methods : [])
    setPaymentMethodsLoaded(true)
  }
  async function retryPaymentMethods() {
    setPaymentSyncBusy(true)
    setPaymentLoadError('')
    try {
      await refreshSavedPaymentMethods('Payment methods refreshed.')
      setSubscriptionStripeAutoSynced(true)
    } catch (error) {
      setPaymentLoadError(error?.message || 'Saved payment methods could not be loaded.')
    } finally {
      setPaymentSyncBusy(false)
    }
  }

  const [subscriptionError, setSubscriptionError] = useState('')
  const subscriptionErrorRef = useRef(null)

  const [paymentActionMsg, setPaymentActionMsg] = useState('')
  const [paymentDeleteBusyId, setPaymentDeleteBusyId] = useState('')
  const [selectedSubscriptionPaymentMethodId, setSelectedSubscriptionPaymentMethodId] = useState('')
  const [subscriptionSelectionDirty, setSubscriptionSelectionDirty] = useState(false)
  const [showStripePaymentModal, setShowStripePaymentModal] = useState(false)
  const [subscriptionConfirmRequest, setSubscriptionConfirmRequest] = useState(null)
  const [subscriptionConsentChecked, setSubscriptionConsentChecked] = useState(false)
  const [stripeUiBusy, setStripeUiBusy] = useState(false)
  const [stripeUiError, setStripeUiError] = useState('')
  const [stripeUiReady, setStripeUiReady] = useState(false)
  const [subscriptionStripeAutoSynced, setSubscriptionStripeAutoSynced] = useState(false)
  const stripeRef = useRef(null)
  const stripeElementsRef = useRef(null)
  const stripePaymentElementRef = useRef(null)
  const subscriptionConfirmResolverRef = useRef(null)
  const [incomingOffers, setIncomingOffers] = useState([])
  const [offersActorSubject, setOffersActorSubject] = useState('')
  const [activityBanners, setActivityBanners] = useState([])
  function showActivityBanner(banner) { setActivityBanners(queue => enqueueActivityBanner(queue, banner)) }
  useEffect(() => { setActivityBanners([]) }, [session?.id, session?.email, apiBaseUrl, apiKey])
  const [notifications, setNotifications] = useState([])
  const [notificationsHydrated, setNotificationsHydrated] = useState(false)
  const [notificationPanelOpen, setNotificationPanelOpen] = useState(false)
  const [tradeComposerTarget, setTradeComposerTarget] = useState(null)
  const [activeTradeRequestListingIds, setActiveTradeRequestListingIds] = useState([])
  const [suggestedTradeListingId, setSuggestedTradeListingId] = useState(null)
  const [marketMatchesTargetId, setMarketMatchesTargetId] = useState(null)
  const [closetMarketplaceMatches, setClosetMarketplaceMatches] = useState([])
  const [closetMarketplaceMatchesLoading, setClosetMarketplaceMatchesLoading] = useState(false)
  const [selectedMarketImageIndex, setSelectedMarketImageIndex] = useState(0)
  const [createImageSlots, setCreateImageSlots] = useState(() => Array(6).fill(null))
  const [createSlotPreviewUrls, setCreateSlotPreviewUrls] = useState(() => Array(6).fill(null))
  const [createImageRoleCheck, setCreateImageRoleCheck] = useState(null)
  const [createImageRoleBusy, setCreateImageRoleBusy] = useState(false)
  const [createImageRoleError, setCreateImageRoleError] = useState('')
  const listingChatPhotoGateOpen = createImageSlots.filter(Boolean).length > 0
    && !createImageRoleBusy
    && (Boolean(createImageRoleCheck) || Boolean(createImageRoleError && category))
    && (createImageRoleCheck?.missing_required || []).length === 0
  const [createImageRoleRetry, setCreateImageRoleRetry] = useState(0)
  const [selectedEditImageIndex, setSelectedEditImageIndex] = useState(0)
  const [selectedReviewImageIndex, setSelectedReviewImageIndex] = useState(0)
  const [tradeOfferCandidates, setTradeOfferCandidates] = useState([])
  const [tradeOfferListingIds, setTradeOfferListingIds] = useState([])
  const [tradeOfferError, setTradeOfferError] = useState('')
  const [tradeOfferBusy, setTradeOfferBusy] = useState(false)
  const [tradeDetailListing, setTradeDetailListing] = useState(null)
  const [tradeDetails, setTradeDetails] = useState({loading:true})
  const [tradeDetailsRetry, setTradeDetailsRetry] = useState(0)
  const [tradeDetailImageIndex, setTradeDetailImageIndex] = useState(0)
  const [zoomedListingImage, setZoomedListingImage] = useState(null)
  const [zoomedListingImageScale, setZoomedListingImageScale] = useState(1)
  const zoomSwipeStart = useRef(null)
  const linkedTradeScrollRef = useRef('')
  const [offerStatusFilter, setOfferStatusFilter] = useState(() => new URLSearchParams(window.location.search).get('offer') ? 'all' : 'active')
  const [closetFilter, setClosetFilter] = useState('all')
  const [closetSearch, setClosetSearch] = useState('')
  const [closetSearchResults, setClosetSearchResults] = useState([])
  const [closetSearchLoading, setClosetSearchLoading] = useState(false)
  const [closetSearchError, setClosetSearchError] = useState('')
  const [profileSection, setProfileSection] = useState(() => { const params = new URLSearchParams(window.location.search); return ['invitation', 'trial_session_id', 'trial_canceled'].some(key => params.has(key)) ? 'subscription' : TEMP_SHOW_PROFILE_QUESTIONNAIRE_ON_LOGIN ? 'style' : 'general' })
  useEffect(() => {
    if (!subscriptionError || profileSection !== 'subscription') return
    subscriptionErrorRef.current?.focus({preventScroll:true})
    subscriptionErrorRef.current?.scrollIntoView({block:'nearest',behavior:'smooth'})
  }, [subscriptionError, profileSection])
  const [shippingLabelsByOffer, setShippingLabelsByOffer] = useState({})
  const [offerReceiveAddressById, setOfferReceiveAddressById] = useState({})
  const [shippingQuoteByOffer, setShippingQuoteByOffer] = useState({})
  const [selectedMarketListingIndex, setSelectedMarketListingIndex] = useState(null)
  const [likedListingIds, setLikedListingIds] = useState([])
  const [clientStateHydrated, setClientStateHydrated] = useState(false)

  function openListingSupport(item) {
    setSupportListing(item)
    setSupportReason('incorrect_brand_or_title')
    setSupportMessage('')
    setSupportError('')
    trackExperience('support_started', { screen: 'listing_support', entityType: 'listing', entityId: listingRecordId(item) })
  }

  async function submitListingSupport(e) {
    e?.preventDefault?.()
    const listingId = listingRecordId(supportListing)
    if (!listingId || supportMessage.trim().length < 10) {
      setSupportError('Describe the issue in at least 10 characters.')
      return
    }
    const email = String(profileQuiz?.email || session?.email || '').trim()
    if (!email) {
      setSupportError('Add an email address to your profile before submitting.')
      return
    }
    setSupportBusy(true)
    setSupportError('')
    try {
      const bearerToken = clerkEnabled && typeof getBearerToken === 'function' ? await getBearerToken() : ''
      const result = await createListingSupportRemote({
        apiBaseUrl,
        apiKey,
        bearerToken,
        listingId,
        payload: {
          reason: supportReason,
          message: supportMessage.trim(),
          contact_email: email,
          contact_name: signupFullName || 'JOUFT member',
          platform: 'web',
          app_version: 'web',
        },
      })
      setSupportListing(null)
      showTransientNotice(`Support request submitted${result?.thread_id ? ` • ${result.thread_id}` : ''}.`)
      trackExperience('support_submitted', { screen: 'listing_support', entityType: 'listing', entityId: listingId, properties: { reason: supportReason } })
    } catch (err) {
      setSupportError(err?.message || 'Could not submit the support request.')
    } finally {
      setSupportBusy(false)
    }
  }
  const forcedLogoutRef = useRef(false)
  const profileSetupAutoOpenedRef = useRef(false)
  const profileQuizHydrationStartedRef = useRef('')
  const [emailPreference, setEmailPreference] = useState({ saved: null, draft: null })
  const profileSaveFailedRef = useRef(false)
  const profileDraftChangedRef = useRef(false)
  const lastLoadedProfileQuizRef = useRef(null)
  const profileQuizLoadPromiseRef = useRef(null)
  const profileSetupDirtyRef = useRef(false)
  const activeTabRef = useRef(activeTab)
  const notificationStorageKey = useMemo(() => {
    const subject = String(session?.id || session?.email || 'guest').trim() || 'guest'
    return `jouft.notifications.${subject}`
  }, [session?.email, session?.id])

  const trackExperience = useCallback(async (eventName, details = {}) => {
    try {
      const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
      await sendExperienceEvent({
        apiBaseUrl,
        apiKey: clerkEnabled ? '' : apiKey.trim(),
        bearerToken,
        event: {
          event_name: eventName,
          session_id: experienceSessionIdRef.current,
          platform: 'web',
          screen: details.screen || activeTabRef.current,
          entity_type: details.entityType || null,
          entity_id: details.entityId || null,
          properties: details.properties || {},
        },
      })
    } catch (err) {
      console.debug('Experience event was not recorded.', err)
    }
  }, [apiBaseUrl, apiKey, clerkEnabled, getBearerToken])

  useEffect(() => {
    activeTabRef.current = activeTab
    trackExperience('screen_viewed', { screen: activeTab })
  }, [activeTab, trackExperience])

  useEffect(() => {
    if (!showCreateListingModal || listingModalMode !== 'create' || images.length === 0) return
    trackExperience('listing_photos_added', { screen: 'create_listing', properties: { image_count: images.length } })
  }, [images.length, listingModalMode, showCreateListingModal, trackExperience])

  useEffect(() => {
    if (typeof window === 'undefined') return
    const message = window.sessionStorage.getItem('jouft.transientNotice')
    if (!message) return
    window.sessionStorage.removeItem('jouft.transientNotice')
    setTransientNotice({ id: Date.now(), message })
  }, [])

  useEffect(() => {
    if (!transientNotice) return undefined
    const timer = window.setTimeout(() => setTransientNotice(null), 3000)
    return () => window.clearTimeout(timer)
  }, [transientNotice])

  function showTransientNotice(message, { afterReload = false } = {}) {
    if (!message || typeof window === 'undefined') return
    if (afterReload) {
      window.sessionStorage.setItem('jouft.transientNotice', message)
      return
    }
    setTransientNotice({ id: Date.now(), message })
  }

  function showClosetSuccess(message) {
    setSavedListingNotice('')
    showTransientNotice(message)
  }

  useEffect(() => {
    if (!['admin', 'style_recommendations'].includes(activeTab)) return
    if (hasAdminRole) return
    navigateToRoute('market', tabHref('market'), { replace: true })
  }, [activeTab, hasAdminRole])

  useEffect(() => {
    if (typeof window === 'undefined' || typeof onLogout !== 'function') return undefined
    function handleUnauthorized() {
      if (forcedLogoutRef.current) return
      forcedLogoutRef.current = true
      if (impersonation && typeof onExitImpersonation === 'function') {
        onExitImpersonation()
        return
      }
      setSavedListingNotice('Your session expired. Please sign in again.')
      Promise.resolve(onLogout()).catch(() => {})
    }
    window.addEventListener('valueai:unauthorized', handleUnauthorized)
    return () => window.removeEventListener('valueai:unauthorized', handleUnauthorized)
  }, [impersonation, onExitImpersonation, onLogout])

  function resolveOfferActorSubject(offer) {
    const participants = [String(offer?.from_subject || ''), String(offer?.to_subject || '')]
      .map((value) => value.trim())
      .filter(Boolean)
    const candidates = [String(session?.id || ''), String(offersActorSubject || '')]
      .map((value) => value.trim())
      .filter(Boolean)
      .filter((value) => value.toLowerCase() !== 'api-key')
    for (const candidate of candidates) {
      if (participants.includes(candidate)) return candidate
    }
    return candidates[0] || participants[0] || ''
  }

  function isOfferReceivedByCurrentUser(offer, actorSubject = '') {
    const actor = String(actorSubject || resolveOfferActorSubject(offer) || '').trim()
    const recipient = String(offer?.to_subject || '').trim()
    return Boolean(actor && recipient && actor === recipient)
  }

  function isOwnedByCurrentUser(listing) {
    const ownerSubject = String(listing?.ownerSubject || listing?.owner_subject || '').trim()
    const currentSubject = String(session?.id || '').trim()
    if (ownerSubject && currentSubject) return ownerSubject === currentSubject
    const ownerName = String(listing?.owner || '').trim().toLowerCase()
    const currentName = String(session?.name || '').trim().toLowerCase()
    return Boolean(ownerName && currentName && ownerName === currentName)
  }

  function syncRouteFromLocation(profileSetupComplete = false, profileLeaveConfirmed = false) {
    const requestedTab = tabFromLocation()
    if(!profileLeaveConfirmed && activeTabRef.current==='profile' && requestedTab!=='profile' && !confirmLeaveProfile()){writeAppHistory(window,tabHref('profile'),{replace:true});return}
    const nextTab = profileSetupRequired && !profileSetupComplete && requestedTab !== 'profile_setup' ? 'profile_setup' : requestedTab
    if (nextTab !== 'edit_listing') {
      setEditingListingId(null)
      setModalEditingListing(null)
      setImages([])
      setEditPreviewUrls([])

      setAnalysisError('')
    }
    setReviewListingId(nextTab === 'review_listing' ? listingIdFromLocation() : null)
    const matchesId = new URLSearchParams(window.location.search).get('matches') || null
    setMarketMatchesTargetId(nextTab === 'closet_matches' ? listingIdFromLocation() : nextTab === 'market' ? matchesId : null)
    const detailId = new URLSearchParams(window.location.search).get('detail')
    setTradeDetailListing(detailId ? detailListingsByIdRef.current.get(detailId) || null : null)
    setZoomedListingImage(null)
    setPhotoEditTarget(null)
    setShowCreateListingModal(false)
    setNotificationPanelOpen(false)
    setAccountMenuOpen(false)
    setSupportListing(null)
    if (!(nextTab === 'market' && listingIdFromLocation())) {
      setSelectedMarketListingIndex(null)
      setSelectedMarketImageIndex(0)
    }
    setActiveTab(nextTab)
    setRouteRevision((revision) => revision + 1)
    if (nextTab !== requestedTab) {
      writeAppHistory(window, tabHref(nextTab), { replace: true })
    }
  }

  function profileHasChanges() {
    const saved=lastLoadedProfileQuizRef.current
    if (profileSection === 'general' && emailPreference.saved !== emailPreference.draft) return true
    if (!saved || profileSection==='security') return false
    if(profileSection==='subscription') return subscriptionPlanAction({savedPlan:normalizeSelectableSubscriptionPlanId(saved.subscription_plan),selectedPlan:normalizeSelectableSubscriptionPlanId(profileQuiz.subscription_plan),savedCycle:normalizeBillingCycle(saved.subscription_billing_cycle),selectedCycle:normalizeBillingCycle(profileQuiz.subscription_billing_cycle),paymentChanged:profilePaymentBeforeEditRef.current!==null&&profilePaymentBeforeEditRef.current!==selectedSubscriptionPaymentMethodId}).changed
    return sectionSnapshot(profileQuiz, normalizeShippingAddresses(profileQuiz.shipping_addresses,profileQuiz),profileSection) !== sectionSnapshot(saved,normalizeShippingAddresses(saved.shipping_addresses,saved),profileSection)
  }
  function confirmLeaveProfile() {
    if(profileSaving || securityBusy){setProfileSaveMsg('Please wait for saving to finish.');return false}
    const dirty=profileHasChanges() || (profileSection==='security' && (securityCurrentPassword||securityNewPassword||securityConfirmPassword))
    if(dirty && !window.confirm('Discard unsaved changes?')) return false
    if(dirty) setEmailPreference(p => ({ ...p, draft: p.saved }))
    if(dirty && lastLoadedProfileQuizRef.current) applySavedProfileQuiz(lastLoadedProfileQuizRef.current)
    if(dirty && profilePaymentBeforeEditRef.current!==null){setSelectedSubscriptionPaymentMethodId(profilePaymentBeforeEditRef.current);profilePaymentBeforeEditRef.current=null}
    setSecurityCurrentPassword('');setSecurityNewPassword('');setSecurityConfirmPassword('')
    return true
  }
  useEffect(()=>{profileDraftChangedRef.current=profileHasChanges();if(activeTab==='profile' && profileDraftChangedRef.current && !profileSaving && !profileSaveFailedRef.current)setProfileSaveMsg('')},[profileQuiz, emailPreference, profileSection])
  function changeProfileSection(section) {if(section===profileSection)return;if(!confirmLeaveProfile())return;profileSaveFailedRef.current=false;setProfileSaveMsg('');setProfileSection(section);setShippingEditOpen(false)}
  useEffect(()=>{
    const handler=event=>{if(activeTab==='profile' && (profileHasChanges() || securityCurrentPassword || securityNewPassword || securityConfirmPassword)){event.preventDefault();event.returnValue=''}}
    window.addEventListener('beforeunload',handler);return()=>window.removeEventListener('beforeunload',handler)
  },[activeTab,profileSection,profileQuiz,emailPreference,subscriptionSelectionDirty,securityCurrentPassword,securityNewPassword,securityConfirmPassword])
  function navigateToRoute(tab, href = tabHref(tab), { replace = false, profileSetupComplete = false } = {}) {
    if (!VALID_TABS.has(tab)) return
    if(activeTabRef.current==='profile' && tab!=='profile' && !confirmLeaveProfile())return
    const nextTab = profileSetupRequired && !profileSetupComplete && tab !== 'profile_setup' ? 'profile_setup' : tab
    if (typeof window === 'undefined') { setActiveTab(nextTab); return }
    writeAppHistory(window, nextTab === tab ? href : tabHref(nextTab), { replace })
    syncRouteFromLocation(profileSetupComplete, true)
  }

  function navigateToTab(tab) { navigateToRoute(tab) }

  function navigateBack(fallbackTab, fallbackHref = tabHref(fallbackTab)) {
    if (typeof window === 'undefined') { navigateToTab(fallbackTab); return }
    backInApp(window, fallbackHref, () => syncRouteFromLocation())
  }

  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    initializeAppHistory(window)
    syncRouteFromLocation()
    function handlePopState() {
      syncRouteFromLocation()
    }
    window.addEventListener('popstate', handlePopState)
    return () => window.removeEventListener('popstate', handlePopState)
  }, [profileSetupRequired])

  const unreadNotificationCount = notifications.filter((entry) => !entry.read).length

  function addAppNotification({ type, title, body, actionTab = 'inbox', entityId = '', serverId = null, createdAt = null, read = false, notify = false }) {
    const notification = {
      id: serverId || `${type || 'notification'}-${entityId || Date.now()}-${Date.now()}`,
      serverId,
      type: type || 'notification',
      title: title || 'Notification',
      body: body || '',
      actionTab,
      entityId,
      createdAt: createdAt || new Date().toISOString(),
      read,
    }
    setNotifications((prev) => [notification, ...prev.filter(old => old.id !== notification.id)].slice(0, 50))
    if (notify && !read) showActivityBanner({ title: notification.title, message: notification.body, action: actionTab, label: actionTab === 'inbox' ? 'View trades' : 'View activity', notification })
    return notification
  }

  function openNotificationCenter() {
    if (notificationPanelOpen) {
      setNotificationPanelOpen(false)
      return
    }
    setNotificationPanelOpen(true)
  }

  function openNotificationAction(notification) {
    setNotificationPanelOpen(false)
    setNotifications((prev) => prev.map(entry => entry.id === notification?.id ? { ...entry, read: true } : entry))
    if (notification?.serverId) void markHistoryNotificationRead(notification.serverId).catch(() => {})
    if (notification?.actionTab) {
      navigateToTab(notification.actionTab)
      if (notification.actionTab === 'inbox') setOfferStatusFilter('active')
    }
  }

  function showShippingAddressRequiredAlert(message = 'Add a shipping address to your profile before accepting a trade.') {
    setAppAlert({
      title: 'Shipping Address Required',
      message,
      primaryLabel: 'Go to Profile',
      onPrimary: () => {
        setAppAlert(null)
        setProfileSection('shipping')
        navigateToTab('profile')
      },
      secondaryLabel: 'Cancel',
    })
  }

  function confirmTradeAcceptance(offer, quoteOverride = null, selectedOfferedListing = null) {
    const offeredTitle = selectedOfferedListing?.title || offer?.offered_listing?.title || 'the offered item'
    const targetTitle = offer?.target_listing?.title || 'your item'
    const quote = quoteOverride || shippingQuoteByOffer[offer?.offer_id]
    const shippingCost = quote?.status === 'quoted' && quote?.amount
      ? `${quote.currency || 'USD'} ${quote.amount}`
      : 'unavailable'
    return new Promise((resolve) => {
      setAppAlert({
        title: 'Accept Trade?',
        message: `Accept this trade for ${targetTitle} in exchange for ${offeredTitle}? Estimated shipping: ${shippingCost}. You purchase your label separately when ready to ship; accepting does not purchase postage.`,
        primaryLabel: 'Accept Trade',
        onPrimary: () => {
          setAppAlert(null)
          resolve(true)
        },
        secondaryLabel: 'Cancel',
        onSecondary: () => resolve(false),
      })
    })
  }

  function confirmTradeOfferShippingCharge(selectedListings) {
    const charge = estimatedSenderShippingChargeForListings(selectedListings)
    const shippingCost = charge?.display || 'the carrier-calculated shipping fee'
    const selectedCount = selectedListings.length
    return new Promise((resolve) => {
      setAppAlert({
        title: 'Send Trade Offer?',
        message: `If this trade is accepted, you will be charged ${shippingCost} to ship ${selectedCount === 1 ? 'your offered item' : 'the accepted item chosen from your offer'}.`,
        primaryLabel: 'Send Trade Offer',
        onPrimary: () => {
          setAppAlert(null)
          resolve(true)
        },
        secondaryLabel: 'Cancel',
        onSecondary: () => resolve(false),
      })
    })
  }

  function confirmListingDelete(listing) {
    return new Promise((resolve) => {
      setAppAlert({
        title: 'Delete Listing?',
        message: `Delete "${listing?.title || 'this listing'}" from your closet? This cannot be undone.`,
        primaryLabel: 'Delete Listing',
        onPrimary: () => {
          setAppAlert(null)
          resolve(true)
        },
        secondaryLabel: 'Cancel',
        onSecondary: () => resolve(false),
      })
    })
  }

  function isSameListingOwner(left, right) {
    const leftSubject = String(left?.ownerSubject || left?.owner_subject || '').trim().toLowerCase()
    const rightSubject = String(right?.ownerSubject || right?.owner_subject || '').trim().toLowerCase()
    if (leftSubject && rightSubject) return leftSubject === rightSubject
    if (isOwnedByCurrentUser(left) && isOwnedByCurrentUser(right)) return true
    const leftOwner = String(left?.owner || left?.owner_name || '').trim().toLowerCase()
    const rightOwner = String(right?.owner || right?.owner_name || '').trim().toLowerCase()
    const currentName = String(session?.name || '').trim().toLowerCase()
    if (!rightSubject && currentName && isOwnedByCurrentUser(left) && rightOwner === currentName) return true
    if (!leftSubject && currentName && isOwnedByCurrentUser(right) && leftOwner === currentName) return true
    return Boolean((!leftSubject || !rightSubject) && leftOwner && rightOwner && leftOwner === rightOwner)
  }

  function getCrossOwnerMatches(listing) {
    const matches = Array.isArray(listing?.matches) ? listing.matches : []
    return matches.filter((candidate) => !isSameListingOwner(listing, candidate))
  }

  function getMarketplaceMatchesForClosetListing(listing, marketplaceItems = marketListings) {
    if (!listing) return []
    const targetId = String(listing.id || listing.listing_id || '').trim()
    if (!targetId) return []
    const matchesById = new Map()

    for (const candidate of getCrossOwnerMatches(listing)) {
      const candidateId = String(candidate?.id || candidate?.listing_id || '').trim()
      if (candidateId) matchesById.set(candidateId, candidate)
    }

    for (const marketplaceListing of marketplaceItems) {
      if (String(marketplaceListing?.status || '').toLowerCase() !== 'active') continue
      if (isSameListingOwner(listing, marketplaceListing)) continue
      const marketplaceMatches = Array.isArray(marketplaceListing?.matches) ? marketplaceListing.matches : []
      const includesClosetTarget = marketplaceMatches.some((match) => (
        String(match?.id || match?.listing_id || '').trim() === targetId
      ))
      if (!includesClosetTarget) continue
      const marketplaceId = String(marketplaceListing?.id || marketplaceListing?.listing_id || '').trim()
      if (marketplaceId) matchesById.set(marketplaceId, marketplaceListing)
    }

    return Array.from(matchesById.values())
  }

  useEffect(() => {
    let cancelled = false
    setClientStateHydrated(false)
    ;(async () => {
      try {
        const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
        const data = await fetchClientStateRemote({ apiBaseUrl, apiKey: clerkEnabled ? '' : apiKey.trim(), bearerToken })
        if (!cancelled) {
          const likedIds = Array.isArray(data?.liked_listing_ids) ? data.liked_listing_ids : []
          setLikedListingIds(likedIds.map((id) => String(id)).filter(Boolean))
        }
      } catch {
        if (!cancelled) setLikedListingIds([])
      } finally {
        if (!cancelled) setClientStateHydrated(true)
      }
    })()
    return () => { cancelled = true }
  }, [apiBaseUrl, apiKey, clerkEnabled, getBearerToken, session?.id])

  useEffect(() => {
    if (!clientStateHydrated) return
    let cancelled = false
    ;(async () => {
      try {
        const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
        if (cancelled) return
        await saveClientStateRemote({
          apiBaseUrl,
          apiKey: clerkEnabled ? '' : apiKey.trim(),
          bearerToken,
          payload: {
            liked_listing_ids: likedListingIds,
          },
        })
      } catch {}
    })()
    return () => { cancelled = true }
  }, [apiBaseUrl, apiKey, clerkEnabled, clientStateHydrated, getBearerToken, likedListingIds])

  useEffect(() => {
    if (typeof window === 'undefined') return
    setNotificationsHydrated(false)
    try {
      const raw = window.localStorage.getItem(notificationStorageKey)
      const parsed = raw ? JSON.parse(raw) : []
      setNotifications(Array.isArray(parsed) ? parsed.slice(0, 50) : [])
    } catch {
      setNotifications([])
    } finally {
      setNotificationsHydrated(true)
    }
  }, [notificationStorageKey])

  useEffect(() => {
    if (!notificationsHydrated || typeof window === 'undefined') return
    try {
      window.localStorage.setItem(notificationStorageKey, JSON.stringify(notifications.slice(0, 50)))
    } catch {}
  }, [notificationStorageKey, notifications, notificationsHydrated])

  useEffect(() => {
    let cancelled = false

    const cursorKey = `${notificationStorageKey}.cursor.${apiBaseUrl}`
    let stored = null
    try { stored = window.localStorage.getItem(cursorKey) } catch {}
    const cursor = notificationCursor(stored)
    let polling = false
    async function pollServerNotifications() {
      if (polling) return
      polling = true
      try {
        const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
        const payload = await fetchNotificationsRemote({ apiBaseUrl, apiKey: clerkEnabled ? '' : apiKey.trim(), bearerToken, limit: 50 })
        if (cancelled) return
        const items = Array.isArray(payload?.items) ? payload.items : []
        const alertIds = new Set(cursor.receive(items).map(item => item.notification_id || item.id))
        // Persist before displaying: a reload cannot replay the same banner.
        try { window.localStorage.setItem(cursorKey, cursor.serialize()) } catch {}
        items.slice().reverse().forEach(item => {
          const id = String(item.notification_id || item.id || '')
          if (!id) return
          addAppNotification({ type: item.type || 'notification', title: item.title || 'Notification',
            body: item.body || '', actionTab: item.action_tab === 'marketplace' ? 'market' : (item.action_tab || 'inbox'),
            entityId: item.entity_id || '', serverId: id, createdAt: item.created_at, read: Boolean(item.read_at),
            notify: alertIds.has(id) })
        })
      } catch {} finally { polling = false }
    }

    pollServerNotifications()
    const timer = window.setInterval(pollServerNotifications, 15000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [apiBaseUrl, apiKey, clerkEnabled, getBearerToken, notificationStorageKey])

  async function loadProfileQuizIntoState({ force = false, preserveDrafts = false } = {}) {
    if (!force && profileQuizLoadPromiseRef.current) return profileQuizLoadPromiseRef.current
    const pending = fetchProfileQuizIntoState({ force, preserveDrafts })
    profileQuizLoadPromiseRef.current = pending
    try {
      return await pending
    } finally {
      if (profileQuizLoadPromiseRef.current === pending) profileQuizLoadPromiseRef.current = null
    }
  }

  async function fetchProfileQuizIntoState({ force = false, preserveDrafts = false } = {}) {
    const hydrationKey = String(session?.id || session?.email || 'anonymous')
    if (!force && profileQuizHydrationStartedRef.current === hydrationKey) {
      return lastLoadedProfileQuizRef.current
    }
    profileQuizHydrationStartedRef.current = hydrationKey
    const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
    if (clerkEnabled && !bearerToken) throw new Error('Authentication token unavailable.')
    const data = await fetchProfileQuizRemote({ apiBaseUrl, apiKey: clerkEnabled ? '' : apiKey.trim(), bearerToken })
    lastLoadedProfileQuizRef.current = data
    const shippingAddresses = normalizeShippingAddresses(data?.shipping_addresses, data)
    const hydratedShippingAddresses = shippingAddresses.map((address, idx) => (
      idx === 0 && !address.full_name && signupFullName
        ? { ...address, full_name: signupFullName }
        : address
    ))
    const primaryShippingAddress = hydratedShippingAddresses[0] || emptyShippingAddress()
    const keepDraft = preserveDrafts && activeTabRef.current === 'profile' && profileDraftChangedRef.current
    if (!keepDraft && !(profileSetupDirtyRef.current && activeTabRef.current === 'profile_setup')) {
      setProfileQuiz({
        username: data?.username || '',
        first_name: data?.first_name || profileData?.firstName || '',
        last_name: data?.last_name || profileData?.lastName || '',
        email: data?.email || profileData?.email || session?.email || '',
        shipping_email: data?.shipping_email || profileData?.email || session?.email || '',
        shipping_phone: data?.shipping_phone || '',
        gender: data?.gender || '',
        birthday: data?.birthday || '',
        tops_size: normalizeMultiSizeValue(data?.tops_size),
        dresses_size: normalizeMultiSizeValue(data?.dresses_size),
        bottoms_size: normalizeMultiSizeValue(data?.bottoms_size),
        shoes_size: normalizeMultiSizeValue(data?.shoes_size),
        category_preferences: Array.isArray(data?.category_preferences) ? data.category_preferences : [],
        style_descriptors: Array.isArray(data?.style_descriptors) ? data.style_descriptors : [],
        jouft_goals: normalizeProfileGoals(data?.jouft_goals),
        shipping_full_name: primaryShippingAddress.full_name || '',
        shipping_address_line1: primaryShippingAddress.address_line1 || '',
        shipping_address_line2: primaryShippingAddress.address_line2 || '',
        shipping_city: primaryShippingAddress.city || '',
        shipping_state: primaryShippingAddress.state || '',
        shipping_postal_code: primaryShippingAddress.postal_code || '',
        shipping_country: primaryShippingAddress.country || '',
        shipping_addresses: hydratedShippingAddresses,
        subscription_plan: normalizeSelectableSubscriptionPlanId(data?.subscription_plan),
        subscription_billing_cycle: normalizeBillingCycle(data?.subscription_billing_cycle),
        subscription_status: data?.subscription_status || '',
        subscription_renewal_date: data?.subscription_renewal_date || '',
        payment_methods: Array.isArray(data?.payment_methods) ? data.payment_methods : [],
      })
      setActiveShippingAddressIdx(0)
    }
    setProfileHydrationError('')
    return data
  }

  async function refreshSavedPaymentMethods(message) {
    const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
    const methods = await fetchPaymentMethodsRemote({apiBaseUrl, apiKey:clerkEnabled?'':apiKey.trim(),bearerToken})
    applyPaymentMethods(methods)
    setPaymentLoadError('')
    setProfileSaveMsg('')
    setPaymentActionMsg(message)
  }

  async function reloadProfileTabAfterSuccess(message = '', { navigateToProfileTab = false } = {}) {
    setProfileTabReloading(true)
    try {
      navigateToTab('profile')
      // Keep users in the section they just saved.
      const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
      await loadProfileQuizIntoState({ force: true })
      const methods = await fetchPaymentMethodsRemote({
        apiBaseUrl,
        apiKey: clerkEnabled ? '' : apiKey.trim(),
        bearerToken,
      })
      applyPaymentMethods(methods)
      setPaymentLoadError('')
      setProfileTabReloadKey((key) => key + 1)
      if (message) {
        setProfileSaveMsg(message)
        showTransientNotice(message, { afterReload: navigateToProfileTab })
      }
      if (navigateToProfileTab) {
        navigateToTab('profile')
      }
    } finally {
      setProfileTabReloading(false)
    }
  }

  useEffect(() => {
    let cancelled = false
    let retryTimer = null
    ;(async () => {
      try {
        const data = await loadProfileQuizIntoState()
        if (!cancelled) {
          if (!data) return
          const profileSetupRequired = isProfileSetupRequired(data)
          setProfileSetupRequired(profileSetupRequired)
          const shouldOpenSetup = (
            profileSetupRequired || (!hasExplicitTabInLocation() && shouldAutoOpenProfileSetupRef.current)
          )
          if (!profileSetupRequired) {
            shouldAutoOpenProfileSetupRef.current = false
            if (activeTabRef.current === 'profile_setup' && !profileSetupDirtyRef.current) {
              navigateToTab('market')
              return
            }
          }
          if (shouldOpenSetup && !profileSetupAutoOpenedRef.current) {
            profileSetupAutoOpenedRef.current = true
            if (needsGoalSelection(data.jouft_goals) && !isProfileSetupRequired({ ...data, jouft_goals: [JOUFT_GOAL_OPTIONS[0]] })) {
              setProfileSetupStep(4)
            }
            navigateToTab('profile_setup')
          }
        }
      } catch {
        profileQuizHydrationStartedRef.current = ''
        if (!cancelled) setProfileHydrationError('Profile data could not be loaded yet.')
        if (!cancelled && profileHydrationRetry < 5) {
          retryTimer = window.setTimeout(() => {
            if (!cancelled) setProfileHydrationRetry((count) => count + 1)
          }, 750)
        }
      }
    })()
    return () => {
      cancelled = true
      if (retryTimer) window.clearTimeout(retryTimer)
    }
  }, [apiBaseUrl, apiKey, clerkEnabled, getBearerToken, session?.email, session?.id, signupFullName, profileData?.firstName, profileData?.lastName, profileData?.email, profileHydrationRetry])

  useEffect(() => {
    if (activeTab !== 'profile' && activeTab !== 'profile_setup') return undefined
    let cancelled = false
    const timer = window.setTimeout(() => {
      loadProfileQuizIntoState({ force: true, preserveDrafts: true }).catch((err) => {
        if (!cancelled) setProfileHydrationError(err.message || 'Profile data could not be loaded.')
      })
    }, 150)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [activeTab, apiBaseUrl, apiKey, clerkEnabled, getBearerToken, session?.email, session?.id, signupFullName, profileData?.firstName, profileData?.lastName, profileData?.email])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      if (!['subscription','transactions'].includes(profileSection)) return
      if (subscriptionStripeAutoSynced) return
      setPaymentSyncBusy(true)
      try {
        const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
        const methods = await syncStripePaymentMethodsRemote({
          apiBaseUrl,
          apiKey: clerkEnabled ? '' : apiKey.trim(),
          bearerToken,
        })
        if (!cancelled) {
          applyPaymentMethods(methods)
          setPaymentLoadError('')
          setSubscriptionStripeAutoSynced(true)
        }
      } catch (err) {
        if (!cancelled) {
          setPaymentLoadError(err?.message || 'Failed to sync payment methods.')
        }
      } finally {
        setPaymentSyncBusy(false)
      }
    })()
    return () => { cancelled = true }
  }, [profileSection, subscriptionStripeAutoSynced, apiBaseUrl, apiKey, clerkEnabled, getBearerToken])

  useEffect(() => {
    if (paymentMethods.length === 0) {
      if (selectedSubscriptionPaymentMethodId) setSelectedSubscriptionPaymentMethodId('')
      return
    }
    const selectedStillExists = paymentMethods.some((method) => method.payment_method_id === selectedSubscriptionPaymentMethodId)
    if (selectedStillExists) return
    const fallback = paymentMethods.find((method) => method.is_default) || paymentMethods[0]
    setSelectedSubscriptionPaymentMethodId(fallback?.payment_method_id || '')
  }, [paymentMethods, selectedSubscriptionPaymentMethodId])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      if (!showStripePaymentModal) return
      setStripeUiError('')
      setStripeUiBusy(true)
      setStripeUiReady(false)
      try {
        const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
        const setup = await createStripeSetupIntentRemote({
          apiBaseUrl,
          apiKey: clerkEnabled ? '' : apiKey.trim(),
          bearerToken,
        })
        if (!setup?.client_secret || !setup?.publishable_key) {
          throw new Error(setup?.message || 'Stripe setup is not configured.')
        }
        const StripeCtor = await loadStripeJs()
        const stripe = StripeCtor(setup.publishable_key)
        const elements = stripe.elements({ clientSecret: setup.client_secret, appearance: { theme: 'stripe' } })
        const payment = elements.create('payment')
        const mountEl = document.getElementById('stripe-payment-element')
        if (!mountEl) throw new Error('Payment UI container unavailable.')
        payment.mount(mountEl)
        if (cancelled) return
        stripeRef.current = stripe
        stripeElementsRef.current = elements
        stripePaymentElementRef.current = payment
        setStripeUiReady(true)
      } catch (err) {
        if (!cancelled) setStripeUiError(err.message || 'Failed to initialize Stripe payment UI.')
      } finally {
        if (!cancelled) setStripeUiBusy(false)
      }
    })()
    return () => {
      cancelled = true
      try { stripePaymentElementRef.current?.unmount?.() } catch {}
      stripePaymentElementRef.current = null
      stripeElementsRef.current = null
      stripeRef.current = null
      setStripeUiReady(false)
    }
  }, [showStripePaymentModal, apiBaseUrl, apiKey, clerkEnabled, getBearerToken])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      if (typeof window === 'undefined') return
      const params = new URLSearchParams(window.location.search)
      const setup = params.get('stripe_setup')
      if (setup !== 'success') return
      try {
        const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
        const methods = await syncStripePaymentMethodsRemote({
          apiBaseUrl,
          apiKey: clerkEnabled ? '' : apiKey.trim(),
          bearerToken,
        })
        if (!cancelled) applyPaymentMethods(methods)
        if (!cancelled) { setProfileSaveMsg(''); setPaymentActionMsg('Payment method saved. No additional save is needed. Your plan has not changed.') }
      } catch (err) {
        if (!cancelled) setProfileSaveMsg(err.message || 'Stripe sync failed.')
      } finally {
        params.delete('stripe_setup')
        const next = params.toString()
        writeAppHistory(window, `${window.location.pathname}${next ? `?${next}` : ''}`, { replace: true })
      }
    })()
    return () => { cancelled = true }
  }, [apiBaseUrl, apiKey, clerkEnabled, getBearerToken])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setPaymentMethodsLoaded(false)
      setPaymentMethods([])
      setPaymentLoadError('')
      try {
        const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
        const methods = await fetchPaymentMethodsRemote({ apiBaseUrl, apiKey: clerkEnabled ? '' : apiKey.trim(), bearerToken })
        if (!cancelled) {
          applyPaymentMethods(methods)
          setPaymentLoadError('')
        }
      } catch (err) {
        if (!cancelled) {
          setPaymentLoadError(err?.message || 'Failed to load payment methods.')
        }
      }
    })()
    return () => { cancelled = true }
  }, [apiBaseUrl, apiKey, clerkEnabled, getBearerToken])

  const normalizedProfileGender = profileQuiz.gender === 'male' || profileQuiz.gender === 'female' || profileQuiz.gender === 'other'
    ? profileQuiz.gender
    : ''
  const profileApparelSizeOptions = PROFILE_APPAREL_SIZES
  const profileShoeSizeOptions = PROFILE_SHOE_SIZES
  const profileCategoryOptions = PROFILE_CATEGORY_OPTIONS
  const selectedSubscriptionPlanId = normalizeSelectableSubscriptionPlanId(profileQuiz.subscription_plan)
  const selectedSubscriptionPlan = SUBSCRIPTION_PLANS.find((plan) => plan.id === selectedSubscriptionPlanId) || SUBSCRIPTION_PLANS[0]
  const selectedSubscriptionPlanIsPaid = Number(selectedSubscriptionPlan?.monthlyPrice || 0) > 0
  const selectedBillingCycle = normalizeBillingCycle(profileQuiz.subscription_billing_cycle)
  const shippingAddresses = normalizeShippingAddresses(profileQuiz.shipping_addresses, profileQuiz)
  const completeProfileShippingAddresses = completeShippingAddresses(shippingAddresses)
  const primaryShippingAddressId = shippingAddresses[0]?.id || ''
  const subscriptionStatus = String(profileQuiz.subscription_status || '').trim().toLowerCase()
  const hasActiveSubscription = ['active', 'trialing'].includes(subscriptionStatus)
  const subscriptionAction = subscriptionPlanAction({
    savedPlan: normalizeSelectableSubscriptionPlanId(lastLoadedProfileQuizRef.current?.subscription_plan),
    selectedPlan: selectedSubscriptionPlanId,
    savedCycle: normalizeBillingCycle(lastLoadedProfileQuizRef.current?.subscription_billing_cycle),
    selectedCycle: selectedBillingCycle, status: subscriptionStatus,
    paymentChanged: profilePaymentBeforeEditRef.current !== null && profilePaymentBeforeEditRef.current !== selectedSubscriptionPaymentMethodId,
  })
  const subscriptionSelectionIsCurrent = subscriptionAction.current

  function currentProfileSetupStepError(step = profileSetupStep) {
    const payload = profilePayloadForSave()
    const primaryAddress = normalizeShippingAddresses(payload.shipping_addresses, payload)[0] || emptyShippingAddress()
    if (step === 1) {
      if (!payload.first_name) return 'First name is required.'
      if (!payload.last_name) return 'Last name is required.'
      if (!payload.email) return 'Email address is required.'
      if (!payload.birthday) return 'Birthday is required.'
      if (!isAdultBirthday(payload.birthday)) return 'You must be at least 18 years old to use Jouft.'
      if (!payload.gender) return 'Gender is required.'
      if (!isCompleteShippingAddress(primaryAddress)) return 'Complete shipping address is required.'
    }
    if (step === 2) {
      const hasSize = ['tops_size', 'dresses_size', 'bottoms_size', 'shoes_size']
        .some((field) => normalizeMultiSizeValue(payload[field]).length > 0)
      if (!hasSize) return 'Select at least one size.'
    }
    if (step === 3 && (!Array.isArray(payload.style_descriptors) || payload.style_descriptors.length === 0)) {
      return 'Choose at least one style.'
    }
    if (step === 4 && (!Array.isArray(payload.jouft_goals) || payload.jouft_goals.length === 0)) {
      return 'Choose at least one reason.'
    }
    if (step === 5) {
      if (!selectedSubscriptionPlan) return 'Select a subscription plan.'
      if (selectedSubscriptionPlanIsPaid && paymentMethods.length === 0) return 'Add a payment method before activating your subscription.'
      if (selectedSubscriptionPlanIsPaid && !selectedSubscriptionPaymentMethodId) return 'Select the payment method for your subscription.'
    }
    return ''
  }

  const loadIncomingOffers = useCallback(async ({ status = offerStatusFilter, updateInbox = true } = {}) => {
    const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
    const payload = await fetchIncomingOffersRemote({
      apiBaseUrl,
      apiKey: clerkEnabled ? '' : apiKey.trim(),
      bearerToken,
      status,
      limit: 50,
    })
    const items = Array.isArray(payload?.items) ? [...payload.items] : []
    const linkedOffer = activeTabRef.current === 'inbox' && status === 'all' ? new URLSearchParams(window.location.search).get('offer') : ''
    if (linkedOffer && !items.some((offer) => offer.offer_id === linkedOffer)) {
      const targeted = await fetchIncomingOffersRemote({ apiBaseUrl, apiKey: clerkEnabled ? '' : apiKey.trim(), bearerToken, status: 'all', offerId: linkedOffer }).catch(() => ({ items: [] }))
      items.unshift(...(targeted?.items || []))
    }
    const actorSubject = typeof payload?.actor?.subject === 'string' ? payload.actor.subject : ''
    if (status === 'active' || status === 'pending' || status === 'all') {
      setActiveTradeRequestListingIds(items
        .filter((offer) => String(offer?.from_subject || '') === actorSubject)
        .filter((offer) => ['requested', 'proposed', 'pending'].includes(String(offer?.status || '').toLowerCase()))
        .map((offer) => String(offer?.target_listing_id || ''))
        .filter(Boolean))
    }
    if (updateInbox) {
      setIncomingOffers(items)
      setOffersActorSubject(actorSubject)
      setOfferReceiveAddressById((prev) => {
        const next = { ...prev }
        items.forEach((offer) => {
          if (!next[offer.offer_id]) {
            next[offer.offer_id] = primaryShippingAddressId
          }
        })
        return next
      })
    }
    return { items, actorSubject }
  }, [apiBaseUrl, apiKey, clerkEnabled, getBearerToken, offerStatusFilter, primaryShippingAddressId])

  function incomingTradeNotificationText(offers) {
    const list = Array.isArray(offers) ? offers : []
    if (list.length === 1) {
      const offer = list[0]
      const targetTitle = offer?.target_listing?.title || 'one of your listings'
      return `New trade request for ${targetTitle}.`
    }
    return `${list.length} new trade requests.`
  }

  function notificationOfferTitle(offer) {
    return offer?.target_listing?.title || offer?.offered_listing?.title || 'a listing'
  }

  function shippingLabelSignature(shipments) {
    return (Array.isArray(shipments) ? shipments : [])
      .map((shipment) => {
        const id = shipment?.shipment_id || shipment?.id || ''
        const labelReady = String(shipment?.label_url || shipment?.label_href || '').trim() ? 'label:yes' : 'label:no'
        const status = shipment?.status || ''
        return `${id}:${status}:${labelReady}`
      })
      .join('|')
  }

  useEffect(() => {
    if (activeTab !== 'inbox') return undefined
    let cancelled = false
    loadIncomingOffers({ status: offerStatusFilter, updateInbox: true }).catch(() => {
      if (!cancelled) {
        setIncomingOffers([])
        setOffersActorSubject('')
      }
    })
    return () => {
      cancelled = true
    }
  }, [activeTab, loadIncomingOffers, offerStatusFilter])

  useEffect(() => {
    let cancelled = false

    async function pollPendingOffers() {
      try {
        const inboxActive = activeTabRef.current === 'inbox'
        const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
        const { items, actorSubject } = await loadIncomingOffers({
          status: 'all',
          updateInbox: false,
        })
        if (cancelled) return
        if (inboxActive) {
          const visibleItems = offerStatusFilter === 'all'
            ? items
            : items.filter((offer) => tradeOfferGroup(offer) === offerStatusFilter)
          setIncomingOffers(visibleItems)
          setOffersActorSubject(actorSubject)
          setOfferReceiveAddressById((prev) => {
            const next = { ...prev }
            visibleItems.forEach((offer) => {
              if (!next[offer.offer_id]) {
                next[offer.offer_id] = primaryShippingAddressId
              }
            })
            return next
          })
        }
        const acceptedForShipping = items.filter((offer) => String(offer?.status || '').toLowerCase() === 'accepted')
        for (const offer of acceptedForShipping) {
          const offerId = String(offer?.offer_id || '')
          if (!offerId) continue
          try {
            const payload = await fetchShippingLabelsRemote({
              apiBaseUrl,
              apiKey: clerkEnabled ? '' : apiKey.trim(),
              bearerToken,
              offerId,
            })
            const shipments = Array.isArray(payload?.shipments) ? payload.shipments : []
            if (cancelled) return
            if (inboxActive) {
              setShippingLabelsByOffer(prev => ({ ...prev, [offerId]: shipments }))
              if (Array.isArray(payload.shipping_progress)) setIncomingOffers(prev => prev.map(item => item.offer_id === offerId ? { ...item, shipping_progress: payload.shipping_progress } : item))
            }

          } catch {}
        }
      } catch {
        // Background notification polling should not interrupt the current screen.
      }
    }

    pollPendingOffers()
    const timer = window.setInterval(pollPendingOffers, 15000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [apiBaseUrl, apiKey, clerkEnabled, getBearerToken, loadIncomingOffers, offerStatusFilter, primaryShippingAddressId])
  const safeActiveShippingAddressIdx = Math.max(0, Math.min(activeShippingAddressIdx, shippingAddresses.length - 1))
  const activeShippingAddress = shippingAddresses[safeActiveShippingAddressIdx] || shippingAddresses[0] || emptyShippingAddress()
  const primaryProfileAddress = shippingAddresses[0] || emptyShippingAddress()

  function updateActiveShippingAddress(patch) {
    setProfileQuiz((prev) => {
      const nextAddresses = normalizeShippingAddresses(prev.shipping_addresses, prev)
      const idx = Math.max(0, Math.min(activeShippingAddressIdx, nextAddresses.length - 1))
      nextAddresses[idx] = { ...nextAddresses[idx], ...patch }
      return { ...prev, shipping_addresses: nextAddresses }
    })
  }

  function updatePrimaryShippingAddress(patch) {
    profileSetupDirtyRef.current = true
    setProfileQuiz((prev) => {
      const nextAddresses = normalizeShippingAddresses(prev.shipping_addresses, prev)
      nextAddresses[0] = { ...nextAddresses[0], ...patch, is_default: true }
      return {
        ...prev,
        shipping_addresses: nextAddresses,
        shipping_full_name: nextAddresses[0].full_name || '',
        shipping_address_line1: nextAddresses[0].address_line1 || '',
        shipping_address_line2: nextAddresses[0].address_line2 || '',
        shipping_city: nextAddresses[0].city || '',
        shipping_state: nextAddresses[0].state || '',
        shipping_postal_code: nextAddresses[0].postal_code || '',
        shipping_country: nextAddresses[0].country || '',
      }
    })
  }

  function toggleProfileArrayField(field, value, max = null) {
    if(max && !(profileQuiz[field]||[]).includes(value) && (profileQuiz[field]||[]).length>=max){setProfileSaveMsg(`Choose up to ${max}. Remove a selection before adding another.`);return}
    profileSetupDirtyRef.current = true
    setProfileQuiz((prev) => {
      const current = field === 'jouft_goals' ? normalizeProfileGoals(prev[field]) : (Array.isArray(prev[field]) ? prev[field] : [])
      const selected = current.includes(value)
      const next = selected
        ? current.filter((x) => x !== value)
        : (max && current.length >= max ? current : [...current, value])
      return { ...prev, [field]: next }
    })
  }

  function profilePayloadForSave() {
    const normalizedAddresses = normalizeShippingAddresses(profileQuiz.shipping_addresses, profileQuiz)
    const primaryAddress = normalizedAddresses[0] || emptyShippingAddress()
    return {
      ...profileQuiz,
      username: profileQuiz.username || null,
      first_name: String(profileQuiz.first_name || profileData?.firstName || '').trim(),
      last_name: String(profileQuiz.last_name || profileData?.lastName || '').trim(),
      email: String(profileQuiz.email || profileData?.email || session?.email || '').trim().toLowerCase(),
      shipping_email: String(profileQuiz.shipping_email || profileQuiz.email || profileData?.email || session?.email || '').trim().toLowerCase() || null,
      shipping_phone: String(profileQuiz.shipping_phone || '').trim() || null,
      birthday: profileQuiz.birthday || null,
      tops_size: serializeMultiSizeValue(profileQuiz.tops_size),
      dresses_size: serializeMultiSizeValue(profileQuiz.dresses_size),
      bottoms_size: serializeMultiSizeValue(profileQuiz.bottoms_size),
      shoes_size: serializeMultiSizeValue(profileQuiz.shoes_size),
      category_preferences: Array.isArray(profileQuiz.category_preferences) ? profileQuiz.category_preferences : [],
      style_descriptors: Array.isArray(profileQuiz.style_descriptors) ? profileQuiz.style_descriptors : [],
      jouft_goals: normalizeProfileGoals(profileQuiz.jouft_goals),
      subscription_plan: selectedSubscriptionPlanId,
      subscription_billing_cycle: selectedBillingCycle,
      shipping_addresses: normalizedAddresses.map((address, idx) => ({
        label: address.label || null,
        full_name: address.full_name || null,
        address_line1: address.address_line1 || null,
        address_line2: address.address_line2 || null,
        city: address.city || null,
        state: address.state || null,
        postal_code: address.postal_code || null,
        country: address.country || null,
        is_default: idx === 0,
      })),
      shipping_full_name: primaryAddress.full_name || null,
      shipping_address_line1: primaryAddress.address_line1 || null,
      shipping_address_line2: primaryAddress.address_line2 || null,
      shipping_city: primaryAddress.city || null,
      shipping_state: primaryAddress.state || null,
      shipping_postal_code: primaryAddress.postal_code || null,
      shipping_country: primaryAddress.country || null,
      payment_methods: paymentMethods
        .map((m) => (typeof m?.label === 'string' ? m.label.trim() : ''))
        .filter(Boolean),
    }
  }

  function applySavedProfileQuiz(saved) {
    lastLoadedProfileQuizRef.current = saved
    profileSetupDirtyRef.current = false
    setSubscriptionSelectionDirty(false)
    const savedShippingAddresses = normalizeShippingAddresses(saved?.shipping_addresses, saved)
    setProfileQuiz({
      username: saved?.username || '',
      first_name: saved?.first_name || profileData?.firstName || '',
      last_name: saved?.last_name || profileData?.lastName || '',
      email: saved?.email || profileData?.email || session?.email || '',
      shipping_email: saved?.shipping_email || profileData?.email || session?.email || '',
      shipping_phone: saved?.shipping_phone || '',
      gender: saved?.gender || '',
      birthday: saved?.birthday || '',
      tops_size: normalizeMultiSizeValue(saved?.tops_size),
      dresses_size: normalizeMultiSizeValue(saved?.dresses_size),
      bottoms_size: normalizeMultiSizeValue(saved?.bottoms_size),
      shoes_size: normalizeMultiSizeValue(saved?.shoes_size),
      category_preferences: Array.isArray(saved?.category_preferences) ? saved.category_preferences : [],
      style_descriptors: Array.isArray(saved?.style_descriptors) ? saved.style_descriptors : [],
      jouft_goals: normalizeProfileGoals(saved?.jouft_goals),
      shipping_full_name: savedShippingAddresses[0]?.full_name || '',
      shipping_address_line1: savedShippingAddresses[0]?.address_line1 || '',
      shipping_address_line2: savedShippingAddresses[0]?.address_line2 || '',
      shipping_city: savedShippingAddresses[0]?.city || '',
      shipping_state: savedShippingAddresses[0]?.state || '',
      shipping_postal_code: savedShippingAddresses[0]?.postal_code || '',
      shipping_country: savedShippingAddresses[0]?.country || '',
      shipping_addresses: savedShippingAddresses,
      subscription_plan: normalizeSelectableSubscriptionPlanId(saved?.subscription_plan),
      subscription_billing_cycle: normalizeBillingCycle(saved?.subscription_billing_cycle),
      subscription_status: saved?.subscription_status || '',
      subscription_renewal_date: saved?.subscription_renewal_date || '',
      payment_methods: Array.isArray(saved?.payment_methods) ? saved.payment_methods : [],
    })
    setActiveShippingAddressIdx(0)
    setAddressSuggestions([])
    setAddressAutocompleteActive(false)
  }

  async function saveProfileQuiz() {
    if (!isAdultBirthday(profileQuiz.birthday)) throw new Error('You must be at least 18 years old to use Jouft.')
    const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
    let payload = profilePayloadForSave()
    if (activeTab === 'profile') {
      const latest = await fetchProfileQuizRemote({ apiBaseUrl, apiKey: clerkEnabled ? '' : apiKey.trim(), bearerToken })
      payload = sectionSavePayload(latest, payload, profileSection)
    }
    const saved = await saveProfileQuizRemote({
      apiBaseUrl,
      apiKey: clerkEnabled ? '' : apiKey.trim(),
      bearerToken,
      payload,
    })
    if (activeTab === 'profile' && profileSection === 'general' && emailPreference.saved !== emailPreference.draft) {
      try {
        const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey: clerkEnabled ? '' : apiKey.trim() })
        const updated = await client.put('/v1/me/email-updates', { subscribed: emailPreference.draft }, authContext(bearerToken))
        setEmailPreference({ saved: updated.subscribed, draft: updated.subscribed })
      } catch {
        throw new Error('Account details saved, but email updates could not be saved. Click Save Account to try again.')
      }
    }
    applySavedProfileQuiz(saved)
    if (saved?.username) {
      const updateOwner = items => items.map(item => item.ownerSubject === saved.owner_subject ? { ...item, owner: saved.username } : item)
      setMyListings(updateOwner)
      setMarketListings(updateOwner)
    }
    trackExperience('profile_saved', { screen: 'profile', entityType: 'profile' })
    return saved
  }

  function requestSubscriptionConfirmation(details) {
    return new Promise((resolve) => {
      setSubscriptionConsentChecked(false)
      subscriptionConfirmResolverRef.current = resolve
      setSubscriptionConfirmRequest(details)
    })
  }

  function resolveSubscriptionConfirmation(confirmed) {
    const resolver = subscriptionConfirmResolverRef.current
    subscriptionConfirmResolverRef.current = null
    setSubscriptionConfirmRequest(null)
    if (resolver) resolver(Boolean(confirmed))
  }

  async function activateSelectedSubscription() {
    setSubscriptionError('')
    const selectedPlan = SUBSCRIPTION_PLANS.find((plan) => plan.id === selectedSubscriptionPlanId) || SUBSCRIPTION_PLANS[0]
    if (!selectedPlan) {
      setProfileSaveMsg('Select a subscription plan.')
      return null
    }
    const billingCycle = selectedBillingCycle
    const annualTotal = Math.round(selectedPlan.monthlyPrice * 12 * 0.9)
    const amount = billingCycle === 'annual' ? annualTotal : selectedPlan.monthlyPrice
    const selectedPaymentMethod = paymentMethods.find((method) => method.payment_method_id === selectedSubscriptionPaymentMethodId)
      || paymentMethods.find((method) => method.is_default)
      || paymentMethods[0]

    if (amount > 0 && !selectedPaymentMethod) {
      setSubscriptionError('Add a payment method before activating your subscription.')
      setProfileSaveMsg('Add a payment method before activating your subscription.')
      return null
    }

    const paymentLabel = selectedPaymentMethod?.label
      || [selectedPaymentMethod?.brand, selectedPaymentMethod?.last4 ? `•••• ${selectedPaymentMethod.last4}` : ''].filter(Boolean).join(' ')
      || 'Selected payment method'
    const amountLabel = `$${amount}${billingCycle === 'annual' ? ' / year' : ' / month'}`
    const authorizationText = `I authorize JOUFT to charge ${amountLabel} for the ${selectedPlan.name} subscription until canceled.`
    if (amount > 0) {
      const confirmed = await requestSubscriptionConfirmation({
        planName: selectedPlan.name,
        amountLabel,
        billingCycle,
        paymentLabel,
      })
      if (!confirmed) {
        setProfileSaveMsg('Subscription activation canceled.')
        return null
      }
    }

    const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
    const activated = await activateSubscriptionRemote({
      apiBaseUrl,
      apiKey: clerkEnabled ? '' : apiKey.trim(),
      bearerToken,
      plan: selectedSubscriptionPlanId,
      billingCycle,
      paymentMethodId: amount > 0 ? selectedPaymentMethod?.payment_method_id || '' : '',
      authorizationText,
    })
    const activatedStatus = String(activated?.status || '').trim().toLowerCase()
    if (amount > 0 && !['active', 'trialing'].includes(activatedStatus)) {
      const statusLabel = activatedStatus ? titleCase(activatedStatus) : 'not active'
      throw new Error(`Payment was not processed. Subscription status is ${statusLabel}. Please update your payment details.`)
    }
    setProfileQuiz((prev) => ({
      ...prev,
      subscription_plan: normalizeSubscriptionPlanId(activated?.plan || selectedSubscriptionPlanId),
      subscription_billing_cycle: normalizeBillingCycle(activated?.billing_cycle || billingCycle),
      subscription_status: activated?.status || prev.subscription_status || '',
      subscription_renewal_date: activated?.renewal_date || '',
    }))
    setSubscriptionSelectionDirty(false)
    setProfileSaveMsg(activated?.message || 'Subscription active.')
    return activated
  }

  function addShippingAddress() {
    const newAddress = { ...emptyShippingAddress(), label: `Address ${shippingAddresses.length + 1}` }
    const updated = [...shippingAddresses, newAddress]
    setProfileQuiz((prev) => ({ ...prev, shipping_addresses: updated }))
    setActiveShippingAddressIdx(updated.length - 1)
    setAddressSuggestions([])
    setAddressAutocompleteActive(false)
  }

  function removeActiveShippingAddress() {
    if (shippingAddresses.length <= 1) {
      setProfileQuiz((prev) => ({ ...prev, shipping_addresses: [emptyShippingAddress()] }))
      setActiveShippingAddressIdx(0)
      setAddressSuggestions([])
      setAddressAutocompleteActive(false)
      return
    }
    const idx = safeActiveShippingAddressIdx
    const updated = shippingAddresses.filter((_, i) => i !== idx)
    setProfileQuiz((prev) => ({ ...prev, shipping_addresses: updated }))
    setActiveShippingAddressIdx(Math.max(0, idx - 1))
    setAddressSuggestions([])
    setAddressAutocompleteActive(false)
  }

  useEffect(() => {
    let cancelled = false
    const line1 = (activeShippingAddress?.address_line1 || '').trim()
    if (!addressAutocompleteActive) {
      setAddressSuggestions([])
      return undefined
    }
    if (line1.length < 3) {
      setAddressSuggestions([])
      return undefined
    }
    const timer = setTimeout(async () => {
      try {
        const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
        const suggestions = await fetchGooglePlacesAddressSuggestionsRemote({
          apiBaseUrl,
          apiKey: clerkEnabled ? '' : apiKey.trim(),
          bearerToken,
          q: line1,
          city: '',
          state: '',
          postalCode: '',
        })
        if (!cancelled) setAddressSuggestions(suggestions.slice(0, 5))
      } catch {
        if (!cancelled) setAddressSuggestions([])
      }
    }, 150)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [
    activeShippingAddress?.address_line1,
    addressAutocompleteActive,
    apiBaseUrl,
    apiKey,
    clerkEnabled,
    getBearerToken,
  ])

  function fromRemoteListing(item) {
    if (!item) return null
    const ownerNameRaw = typeof item.owner_name === 'string' ? item.owner_name.trim() : ''
    const ownerSubjectRaw = typeof item.owner_subject === 'string' ? item.owner_subject.trim() : ''
    const isCurrentUserListing = ownerSubjectRaw && String(session?.id || '').trim() === ownerSubjectRaw
    const ownerNameLooksLikeSubject = ownerNameRaw && (
      ownerNameRaw === ownerSubjectRaw
    )
    const displayOwnerName = !ownerNameRaw || ownerNameLooksLikeSubject
      ? (isCurrentUserListing ? (session.name || 'You') : 'Member')
      : ownerNameRaw
    const resolveUrl = (url) => {
      if (!url || typeof url !== 'string') return null
      const trimmed = url.trim()
      const baseUrl = apiBaseUrl.replace(/\/$/, '')
      if (/^https?:\/\//i.test(trimmed)) {
        try {
          const parsed = new URL(trimmed)
          if (parsed.pathname.startsWith('/v1/images/') && parsed.hostname.endsWith('.elb.amazonaws.com')) {
            return `${baseUrl}${parsed.pathname}`
          }
        } catch (err) {
          return trimmed
        }
        return trimmed
      }
      if (trimmed.startsWith('/')) return `${baseUrl}${trimmed}`
      return null
    }
    const listedImages = Array.isArray(item.images)
      ? item.images.map(resolveUrl).filter(Boolean)
      : []
    const listedCover = resolveUrl(item.image)
	    const fromAnalysisUploads = Array.isArray(item.analysis?.uploaded_images)
	      ? item.analysis.uploaded_images.map((u) => resolveUrl(u?.image_url)).filter(Boolean)
	      : []
	    const generatedImages = Array.isArray(item.analysis?.generated_assets)
	      ? item.analysis.generated_assets.filter((asset) => asset?.synthetic && asset.review_decision !== 'exclude').map((asset) => resolveUrl(asset?.image_url)).filter(Boolean)
	      : []
    const hiddenGeneratedImages = new Set((item.analysis?.generated_assets || [])
      .filter((asset) => asset?.synthetic && (asset.review_decision === 'exclude' || (item.status === 'Active' && asset.review_decision === 'pending')))
      .map((asset) => resolveUrl(asset.image_url)).filter(Boolean))
    const visibleGeneratedImages = generatedImages.filter((url) => !hiddenGeneratedImages.has(url))
	    const normalizedListedImages = Array.isArray(item.listed_images)
	      ? item.listed_images.map((entry, idx) => {
	        if (!entry || typeof entry !== 'object') return null
	        const display = resolveUrl(entry.d_img || entry.display_image || entry.image || entry.p_img)
	        const original = resolveUrl(entry.p_img || entry.original_image || entry.source_image) || display
	        if (!display) return null
	        return { p_img: original, d_img: display, synthetic: Boolean(entry.synthetic), role_hint: entry.role_hint, is_hero: Boolean(entry.is_hero) || display === listedCover || idx === 0 }
	      }).filter(Boolean)
	      : []
	    let normalizedImages = normalizedListedImages.length > 0
	      ? normalizedListedImages.map((entry) => entry.d_img)
	      : listedImages.length > 0
	      ? listedImages
	      : (listedCover ? [listedCover] : [])
    // An older analysis can describe fewer photos than the newly saved gallery.
    // Never truncate explicitly saved photos to that analysis's upload count.
    if (normalizedImages.length === 0 && fromAnalysisUploads.length > 0) {
      normalizedImages = fromAnalysisUploads
    }
    normalizedImages = normalizedImages.filter((url) => !hiddenGeneratedImages.has(url))
    for (const generatedImage of visibleGeneratedImages) {
      if (!normalizedImages.includes(generatedImage)) normalizedImages.push(generatedImage)
    }
    const completeListedImages = normalizedListedImages.filter((entry) => !hiddenGeneratedImages.has(entry.d_img) && !hiddenGeneratedImages.has(entry.p_img))
    for (const generatedImage of visibleGeneratedImages) {
      if (!completeListedImages.some((entry) => entry.d_img === generatedImage)) {
        completeListedImages.push({ p_img: generatedImage, d_img: generatedImage, is_hero: false })
      }
    }
    const normalized = {
      id: item.listing_id || item.id,
      owner: displayOwnerName,
      ownerSubject: ownerSubjectRaw || null,
      title: item.title || 'Untitled listing',
      mode: 'trade',
      category: item.category || 'unknown',
      brand: item.brand || 'unknown',
      condition: item.condition || 'n/a',
      size: typeof item.size === 'string' ? item.size : '',
      subcategory: item.subcategory || null,
      sizeDetails: item.size_details || null,
      estimatedValue: item.estimated_value ?? item.estimatedValue ?? null,
      item_review_required: item.item_review_required === true,
      matchCount: Number.isFinite(Number(item.match_count)) ? Number(item.match_count) : null,
      city: item.city || 'Your area',
	      image: normalizedImages[0] || null,
	      images: normalizedImages,
	      listedImages: completeListedImages.length > 0
	        ? completeListedImages
	        : normalizedImages.map((url, idx) => ({ p_img: url, d_img: url, is_hero: idx === 0 })),
	      generatedImages,
	      description: typeof item.description === 'string' ? item.description : '',
      wants: item.wants || 'Open to similar-value offers',
      tags: Array.isArray(item.tags) ? item.tags : [],
      sourceItemId: item.source_item_id || item.sourceItemId || null,
      analysis: item.analysis || null,
      status: item.status || 'Review',
      createdAt: item.created_at || item.createdAt || null,
    }
    if (Array.isArray(item.matches)) {
      normalized.matches = item.matches.map((m) => fromRemoteListing(m)).filter(Boolean)
    }
    return normalized
  }

	  function toRemoteListingPayload(listing) {
    const allowedCategories = ['clothes', 'shoes', 'handbag', 'accessories']
    const allowedConditions = ['NewWithTags', 'New', 'LikeNew']
	    const uploadedImageUrls = getUploadedImageUrlsFromAnalysis(listing.analysis)
	    const listingImageUrls = persistableImageUrls([...(Array.isArray(listing.images) ? listing.images : []), listing.image])
	    const imageUrls = listingImageUrls.length > 0 ? listingImageUrls : uploadedImageUrls
	    const listedImages = Array.isArray(listing.listedImages)
	      ? listing.listedImages
	        .map((entry, idx) => {
	          if (!entry || typeof entry !== 'object') return null
	          const display = persistableImageUrls([entry.d_img || entry.display_image || entry.image])[0]
	          const original = persistableImageUrls([entry.p_img || entry.original_image || entry.source_image])[0] || display
	          if (!display) return null
	          return { p_img: original, d_img: display, is_hero: Boolean(entry.is_hero) || display === imageUrls[0] || idx === 0 }
	        })
	        .filter(Boolean)
	      : imageUrls.map((url, idx) => ({ p_img: uploadedImageUrls[idx] || url, d_img: url, is_hero: idx === 0 }))
    const normalizedCategory = allowedCategories.includes(listing.category)
      ? listing.category
      : (allowedCategories.includes(listing.analysis?.category) ? listing.analysis.category : 'handbag')
    const normalizedCondition = allowedConditions.includes(listing.condition)
      ? listing.condition
      : 'LikeNew'
    return {
      title: listing.title || 'Untitled listing',
      mode: 'trade',
      category: normalizedCategory,
      ...(Object.hasOwn(listing, 'subcategory') ? {subcategory: validListingSubcategory(normalizedCategory, listing.subcategory) || null} : {}),
      brand: listing.brand || 'unknown',
      condition: normalizedCondition,
      size: listing.size || null,
      ...(Object.hasOwn(listing, 'sizeDetails') ? {size_details: listing.sizeDetails} : {}),
      estimated_value: Number(listing.estimatedValue || 0),
      city: listing.city || 'Your area',
	      image: imageUrls[0] || null,
	      images: imageUrls,
      listed_images: reconcileListingImages(imageUrls, listedImages),
      wants: listing.wants || 'Open to similar-value offers',
      tags: Array.isArray(listing.tags) ? listing.tags : [],
      source_item_id: listing.sourceItemId || null,
      analysis: listing.analysis || null,
      status: listing.status || 'Review',
      description: listing.description || '',
      mannequin_choice: listing.mannequinChoice || null,
      mannequin_feedback: listing.mannequinFeedback || '',
    }
  }

  const loadListings = useCallback(async ({ showLoading = true } = {}) => {
    const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
    if (showLoading) {
      setMyListingsLoading(true)
      setMarketListingsLoading(true)
    }
    try {
      const [myItems, marketItems] = await Promise.all([
        fetchMyListings({
          apiBaseUrl,
          apiKey: clerkEnabled ? '' : apiKey.trim(),
          bearerToken,
          limit: LISTINGS_PAGE_SIZE,
          offset: 0,
        }),
        fetchMarketplaceListings({
          apiBaseUrl,
          apiKey: clerkEnabled ? '' : apiKey.trim(),
          bearerToken,
          limit: LISTINGS_PAGE_SIZE,
          offset: 0,
        }),
      ])
      setMyListings(myItems.items.map(fromRemoteListing).filter(Boolean))
      setMyListingsHasMore(myItems.hasMore)
      setMyListingsNextOffset(myItems.nextOffset || 0)
      setMarketListings(marketItems.items.map(fromRemoteListing).filter(Boolean))
      setMarketListingsHasMore(marketItems.hasMore)
      setMarketListingsNextOffset(marketItems.nextOffset || 0)
    } catch {
      // Keep current listings visible if a background refresh fails.
    } finally {
      if (showLoading) {
        setMyListingsLoading(false)
        setMarketListingsLoading(false)
      }
    }
  }, [apiBaseUrl, apiKey, clerkEnabled, getBearerToken])

  const analyzingClosetListingIds = useMemo(() => myListings
    .filter((listing) => String(listing?.status || '').toLowerCase() === 'analyzing'
      || listing?.analysis?.debug?.pipeline_components?.some((part) => ['queued', 'running', 'retrying'].includes(part.status)))
    .map((listing) => String(listing?.id || ''))
    .filter(Boolean)
    .sort()
    .join('|'), [myListings])

  useEffect(() => {
    if (activeTab !== 'portfolio' || !analyzingClosetListingIds) return undefined
    let cancelled = false
    let timer = null
    let attempts = 0
    const listingIds = new Set(analyzingClosetListingIds.split('|'))

    const poll = async () => {
      if (cancelled) return
      if (closetAnalysisPollRequestRef.current) {
        timer = window.setTimeout(poll, 1000)
        return
      }
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        timer = window.setTimeout(poll, 10000)
        return
      }
      closetAnalysisPollRequestRef.current = true
      attempts += 1
      try {
        const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
        let offset = 0
        let hasMore = true
        const refreshedById = new Map()
        while (hasMore && refreshedById.size < listingIds.size) {
          const page = await fetchMyListings({
            apiBaseUrl,
            apiKey: clerkEnabled ? '' : apiKey.trim(),
            bearerToken,
            limit: 100,
            offset,
          })
          page.items.map(fromRemoteListing).filter(Boolean).forEach((listing) => {
            if (listingIds.has(String(listing.id))) refreshedById.set(String(listing.id), listing)
          })
          hasMore = page.hasMore
          offset = page.nextOffset || 0
          if (!offset) break
        }
        if (!cancelled && refreshedById.size > 0) {
          setMyListings((current) => current.map((listing) => refreshedById.get(String(listing.id)) || listing))
        }
      } catch {
        // Keep the current cards visible and retry while analysis remains active.
      } finally {
        closetAnalysisPollRequestRef.current = false
        if (!cancelled) timer = window.setTimeout(poll, attempts < 30 ? 4000 : 10000)
      }
    }

    void poll()
    return () => {
      cancelled = true
      if (timer) window.clearTimeout(timer)
    }
  }, [activeTab, analyzingClosetListingIds, apiBaseUrl, apiKey, clerkEnabled, getBearerToken])

  const loadMoreMyListings = useCallback(async () => {
    if (myListingsPageLoading || myListingsLoading || myListingsPageRequestRef.current || !myListingsHasMore) return
    myListingsPageRequestRef.current = true
    setMyListingsPageLoading(true)
    try {
      const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
      const page = await fetchMyListings({
        apiBaseUrl,
        apiKey: clerkEnabled ? '' : apiKey.trim(),
        bearerToken,
        limit: LISTINGS_PAGE_SIZE,
        offset: myListingsNextOffset,
      })
      const nextItems = page.items.map(fromRemoteListing).filter(Boolean)
      setMyListings((prev) => {
        const seen = new Set(prev.map((item) => String(item?.id || '')))
        return [...prev, ...nextItems.filter((item) => {
          const id = String(item?.id || '')
          if (!id || seen.has(id)) return false
          seen.add(id)
          return true
        })]
      })
      setMyListingsHasMore(page.hasMore)
      setMyListingsNextOffset(page.nextOffset || 0)
    } catch {
      // Keep existing listings visible when lazy loading fails.
    } finally {
      myListingsPageRequestRef.current = false
      setMyListingsPageLoading(false)
    }
  }, [apiBaseUrl, apiKey, clerkEnabled, getBearerToken, myListingsHasMore, myListingsLoading, myListingsNextOffset, myListingsPageLoading])

  const loadMoreMarketListings = useCallback(async () => {
    if (marketListingsPageLoading || marketListingsLoading || marketListingsPageRequestRef.current || !marketListingsHasMore) return
    marketListingsPageRequestRef.current = true
    setMarketListingsPageLoading(true)
    try {
      const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
      const page = await fetchMarketplaceListings({
        apiBaseUrl,
        apiKey: clerkEnabled ? '' : apiKey.trim(),
        bearerToken,
        limit: LISTINGS_PAGE_SIZE,
        offset: marketListingsNextOffset,
      })
      const nextItems = page.items.map(fromRemoteListing).filter(Boolean)
      setMarketListings((prev) => {
        const seen = new Set(prev.map((item) => String(item?.id || '')))
        return [...prev, ...nextItems.filter((item) => {
          const id = String(item?.id || '')
          if (!id || seen.has(id)) return false
          seen.add(id)
          return true
        })]
      })
      setMarketListingsHasMore(page.hasMore)
      setMarketListingsNextOffset(page.nextOffset || 0)
    } catch {
      // Keep existing listings visible when lazy loading fails.
    } finally {
      marketListingsPageRequestRef.current = false
      setMarketListingsPageLoading(false)
    }
  }, [apiBaseUrl, apiKey, clerkEnabled, getBearerToken, marketListingsHasMore, marketListingsLoading, marketListingsNextOffset, marketListingsPageLoading])

  function scheduleListingRefreshes() {
    if (typeof window === 'undefined') return
    window.setTimeout(() => { void loadListings({ showLoading: false }) }, 4000)
    window.setTimeout(() => { void loadListings({ showLoading: false }) }, 10000)
  }

  useEffect(() => {
    const transcript = listingAssistantMessagesRef.current
    if (transcript) transcript.scrollTo({ top: transcript.scrollHeight, behavior: 'smooth' })
  }, [appAssistantMessages, listingAssistantMessages, listingAssistantBusy, listingChatMatches.length, listingChatStage])

  useEffect(() => {
    if (listingChatStage !== 'analyzing' || !listingChatListing?.id) return undefined
    let cancelled = false
    let attempts = 0
    let timer = null
    const poll = async () => {
      attempts += 1
      try {
        const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
        const page = await fetchMyListings({ apiBaseUrl, apiKey: clerkEnabled ? '' : apiKey.trim(), bearerToken, limit: 100, offset: 0 })
        const refreshed = page.items.map(fromRemoteListing).find((item) => item?.id === listingChatListing.id)
        if (!refreshed || cancelled) return
        setListingChatListing(refreshed)
        setMyListings((current) => current.map((item) => item.id === refreshed.id ? refreshed : item))
        const status = String(refreshed.status || '').toLowerCase()
        if (status === 'analysisfailed') {
          setListingChatStage('failed')
          const content = 'I wasn’t able to finish the analysis this time, but your draft is safely saved. You can retry from My Closet whenever you’re ready.'
          setListingAssistantMessages((current) => [...current, { role: 'assistant', content }].slice(-12))
          if (listingAssistantConversationId) {
            const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
            await client.updateListingAssistantConversation(listingAssistantConversationId, { stage: 'failed', listing_id: refreshed.id, context: { listing_id: refreshed.id }, messages: [{ role: 'assistant', interaction_type: 'workflow', content, metadata: { event: 'analysis_failed' } }] }, authContext(bearerToken || ''))
          }
        } else if (status !== 'analyzing') {
          setListingChatStage('review')
          const content = refreshed?.analysis?.pricing_review?.status === 'pending'
            ? refreshed.analysis.pricing_review.message
            : 'Your analysis is ready! Take a look at the listing details below. Is there anything you’d like to change before publishing?'
          setListingAssistantMessages((current) => [...current, { role: 'assistant', content }].slice(-12))
          if (listingAssistantConversationId) {
            const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
            await client.updateListingAssistantConversation(listingAssistantConversationId, { stage: 'review', listing_id: refreshed.id, context: { listing_id: refreshed.id, category: refreshed.category, condition: refreshed.condition, size: refreshed.size, brand: refreshed.brand, title: refreshed.title, description: refreshed.description }, messages: [{ role: 'assistant', interaction_type: 'workflow', content, metadata: { event: 'analysis_completed' } }] }, authContext(bearerToken || ''))
          }
        } else if (attempts >= 30) {
          if (timer) window.clearInterval(timer)
          setListingAssistantMessages((current) => [...current, { role: 'assistant', content: 'Analysis is still running. Your draft is safe in My Closet, and you can leave this screen while it finishes.' }].slice(-12))
        }
      } catch {
        // A transient polling error should not fail the background analysis.
      }
    }
    void poll()
    timer = window.setInterval(() => { if (attempts < 30) void poll() }, 4000)
    return () => { cancelled = true; window.clearInterval(timer) }
  }, [apiBaseUrl, apiKey, clerkEnabled, getBearerToken, listingAssistantConversationId, listingChatListing?.id, listingChatStage])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setMyListingsLoading(true)
      try {
        const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
        const items = await fetchMyListings({
          apiBaseUrl,
          apiKey: clerkEnabled ? '' : apiKey.trim(),
          bearerToken,
          limit: LISTINGS_PAGE_SIZE,
          offset: 0,
        })
        if (!cancelled) {
          setMyListings(items.items.map(fromRemoteListing).filter(Boolean))
          setMyListingsHasMore(items.hasMore)
          setMyListingsNextOffset(items.nextOffset || 0)
        }
      } catch {
        // Keep local state fallback if API fetch fails.
      } finally {
        if (!cancelled) setMyListingsLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [apiBaseUrl, apiKey, clerkEnabled, getBearerToken])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      setMarketListingsLoading(true)
      try {
        const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
        const items = await fetchMarketplaceListings({
          apiBaseUrl,
          apiKey: clerkEnabled ? '' : apiKey.trim(),
          bearerToken,
          limit: LISTINGS_PAGE_SIZE,
          offset: 0,
        })
        if (!cancelled) {
          setMarketListings(items.items.map(fromRemoteListing).filter(Boolean))
          setMarketListingsHasMore(items.hasMore)
          setMarketListingsNextOffset(items.nextOffset || 0)
        }
      } catch {
        // Keep local state fallback if API fetch fails.
      } finally {
        if (!cancelled) setMarketListingsLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [apiBaseUrl, apiKey, clerkEnabled, getBearerToken])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      if (!images.length) {
        setPreviewUrls([])
        return
      }
      try {
        const urls = await Promise.all(images.map((f) => fileToDataUrl(f)))
        if (!cancelled) setPreviewUrls(urls.filter(Boolean))
      } catch {
        if (!cancelled) setPreviewUrls([])
      }
    })()
    return () => {
      cancelled = true
    }
  }, [images])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const urls = await Promise.all(createImageSlots.map((file) => (file ? fileToDataUrl(file) : Promise.resolve(null))))
        if (!cancelled) setCreateSlotPreviewUrls(urls.slice(0, 6))
      } catch {
        if (!cancelled) setCreateSlotPreviewUrls(Array(6).fill(null))
      }
    })()
    return () => {
      cancelled = true
    }
  }, [createImageSlots])

  useEffect(() => {
    const selectedImages = createImageSlots.filter(Boolean).slice(0, 6)
    const listingPhotoFlowActive = showCreateListingModal || appAssistantListingFlow
    if (!listingPhotoFlowActive || selectedImages.length === 0 || (LISTING_AGENT_ENABLED && (createListingMode === 'chat' || appAssistantListingFlow))) {
      setCreateImageRoleCheck(null)
      setCreateImageRoleBusy(false)
      setCreateImageRoleError('')
      return undefined
    }
    let cancelled = false
    setCreateImageRoleBusy(true)
    setCreateImageRoleError('')
    const timer = window.setTimeout(async () => {
      try {
        const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
        const result = await withPhotoCheckTimeout(async signal => {
          const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : ''
          return client.classifyImageRoles({ images: selectedImages.map((file) => ({ file })), signal }, authContext(bearerToken))
        })
        if (!cancelled) {
          setCreateImageRoleCheck(result)
          if (result?.category) {
            setCategory(result.category)
            if (itemSize && !sizeOptionsForCategory(result.category).includes(itemSize)) setItemSize('')
          }
        }
      } catch (err) {
        if (!cancelled) {
          setCreateImageRoleCheck(null)
          setCreateImageRoleError(err.message || 'Photo checking could not finish. Your photos are safe. Select a category to continue.')
          setCategory('')
          setSubcategory('')
          if (err.code === 'photo_check_timeout' || /timed out/i.test(err.message || '')) trackExperience('photo_check_timeout', { screen: 'create_listing', properties: { timeout_seconds: 30, image_count: selectedImages.length, scope: 'initial_photo_coverage_only' } })
        }
      } finally {
        if (!cancelled) setCreateImageRoleBusy(false)
      }
    }, 500)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [showCreateListingModal, appAssistantListingFlow, createListingMode, createImageSlots, createImageRoleRetry, apiBaseUrl, apiKey, clerkEnabled, getBearerToken])

  const modalPreviewUrls = listingModalMode === 'edit'
    ? [...editPreviewUrls, ...previewUrls].slice(0, 6)
    : previewUrls.slice(0, 6)


  function orderedCreateImagesForSave() {
    return createImageSlots.filter(Boolean).slice(0, 6)
  }

  function handleCreatePhotoFiles(fileList) {
    const selected = Array.from(fileList || []).slice(0, 6)
    if (selected.length < 1) return
    setCreateImageSlots((prev) => {
      const existing = (Array.isArray(prev) ? prev : []).filter(Boolean)
      return [...existing, ...selected].slice(0, 6)
    })

    setEditPreviewUrls([])
    setReceiptPromptPending(false)
    setReceiptPromptDismissed(false)
  }

  function orderedEditExistingImageUrlsForSave() {
    return persistableImageUrls(editPreviewUrls)
  }

  function orderedEditNewImagesForSave() {
    return images
  }

  useEffect(() => {
    if (listingModalMode !== 'edit') return
    setSelectedEditImageIndex((idx) => {
      if (modalPreviewUrls.length <= 0) return 0
      return Math.max(0, Math.min(idx, modalPreviewUrls.length - 1))
    })

  }, [listingModalMode, modalPreviewUrls.length])


  function originalListingImageUrls(listing) {
    return persistableImageUrls(Array.isArray(listing?.images) && listing.images.length > 0
      ? listing.images
      : [listing?.image].filter(Boolean))
  }

  function resolveListingImageUrl(url) {
    const raw = String(url || '').trim()
    if (!raw) return ''
    if (/^https?:\/\//i.test(raw)) return raw
    if (raw.startsWith('/')) return `${apiBaseUrl.replace(/\/$/, '')}${raw}`
    return raw
  }

  function waitForImageUrl(url) {
    const resolved = resolveListingImageUrl(url)
    if (!resolved || typeof window === 'undefined') return Promise.resolve(false)
    return new Promise((resolve) => {
      const img = new window.Image()
      const timer = window.setTimeout(() => resolve(false), 5000)
      img.onload = () => {
        window.clearTimeout(timer)
        resolve(true)
      }
      img.onerror = () => {
        window.clearTimeout(timer)
        resolve(false)
      }
      img.src = resolved
    })
  }

  async function waitForUploadedListingImages(imageUrls) {
    const urls = persistableImageUrls(imageUrls)
    if (urls.length < 1) return false
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const results = await Promise.all(urls.map((url) => waitForImageUrl(url)))
      if (results.every(Boolean)) return true
      await new Promise((resolve) => window.setTimeout(resolve, 350))
    }
    return false
  }

  async function listingImageUrlToFile(url, index) {
    const resolved = resolveListingImageUrl(url)
    const resp = await fetch(resolved)
    if (!resp.ok) throw new Error(`Could not load existing listing image ${index + 1} for analysis.`)
    const blob = await resp.blob()
    const contentType = blob.type || 'image/jpeg'
    const ext = contentType.includes('png') ? 'png' : contentType.includes('webp') ? 'webp' : 'jpg'
    return new File([blob], `listing-image-${index + 1}.${ext}`, { type: contentType })
  }

  function mergedEditImageUrlsForSave(existingImageUrls, uploadedImageUrls) {
    return persistableImageUrls([...existingImageUrls, ...uploadedImageUrls]).slice(0, 6)
  }

  async function analysisFilesForEdit(existingImageUrls, newImages = images) {
    const keptFiles = await Promise.all(existingImageUrls.map((url, index) => listingImageUrlToFile(url, index)))
    return [...keptFiles, ...newImages].slice(0, 6)
  }

  function editPublishRequiresAnalysis(listing) {
    if (!listing) return false
    const originalImages = originalListingImageUrls(listing)
    const keptImages = orderedEditExistingImageUrlsForSave()
    const imagesChanged = images.length > 0 || !sameStringList(keptImages, originalImages)
    const originalCondition = String(listing.condition || 'n/a').trim()
    const nextCondition = String(userCondition || listing.condition || 'n/a').trim()
    const originalBrand = String(listing.brand || '').trim().toLocaleLowerCase()
    const nextBrand = String(itemBrand || listing.brand || '').trim().toLocaleLowerCase()
    return imagesChanged || nextCondition !== originalCondition || nextBrand !== originalBrand
  }

  function buildEditedListingPayload(listing, overrides = {}) {
    if (!listing) return null
    const imageUrls = persistableImageUrls(
      overrides.images || (editPreviewUrls.length > 0 || images.length > 0 ? orderedEditExistingImageUrlsForSave() : originalListingImageUrls(listing)),
    )
    const nextCondition = userCondition || listing.condition || 'n/a'
    const nextBrand = String(overrides.brand || itemBrand || listing.brand || 'unknown').trim()
    const nextMode = 'trade'
    return {
      ...listing,
      ...overrides,
      title: (itemTitle || '').trim() || overrides.title || listing.title,
      description: (itemDescription || '').trim() || meaningfulDescription(overrides.description) || meaningfulDescription(listing.description) || '',
      wants: (tradeNotes || '').trim() || overrides.wants || listing.wants || 'Open to similar-value offers',
      category: category || overrides.category || listing.category || 'unknown',
      subcategory: validListingSubcategory(category || overrides.category || listing.category, subcategory) || null,
      condition: overrides.condition || nextCondition,
      size: itemSize || null,
      sizeDetails: itemSizeDetails,
      estimatedValue: overrides.estimatedValue ?? listing.estimatedValue ?? null,
      image: imageUrls[0] || overrides.image || listing.image || null,
      images: imageUrls.length > 0 ? imageUrls : (Array.isArray(overrides.images) ? overrides.images : listing.images || []),
      brand: nextBrand,
      mode: nextMode,
      tags: overrides.tags || [overrides.condition || nextCondition, nextBrand, String(nextMode || '').replace('_', '/')].filter(Boolean),
    }
  }

  function shouldPromptForReceipt(payload) {
    const expected = payload?.item_profile?.expected_auth_docs?.usually_provided
    const expectedNorm = typeof expected === 'string' ? expected.toLowerCase() : ''
    const receiptPresent = typeof payload?.item_profile?.receipt_present === 'string'
      ? payload.item_profile.receipt_present.toLowerCase()
      : 'unclear'
    const requested = Array.isArray(payload?.requested_photos) ? payload.requested_photos : []
    const askedByBackend = requested.includes('authenticity_receipt')
    const expectsReceipt = expectedNorm === 'yes' || expectedNorm === 'mixed' || askedByBackend
    return expectsReceipt && receiptPresent !== 'yes'
  }

  const hasThreeActiveListings = myListings.filter((item) => String(item.status || '').toLowerCase() === 'active').length >= 3
  useEffect(() => {
    if (activeTab !== 'market' || hasThreeActiveListings || myListingsLoading || myListingsPageLoading || !myListingsHasMore) return
    void loadMoreMyListings()
  }, [activeTab, hasThreeActiveListings, myListingsLoading, myListingsPageLoading, myListingsHasMore, loadMoreMyListings])

  const allListings = marketListings
  const deferredMarketSearch = useDeferredValue(marketSearch)

  const filteredListings = useMemo(() => {
    const q = deferredMarketSearch.trim().toLowerCase()
    return allListings.filter((item) => {
      const status = typeof item.status === 'string' ? item.status.toLowerCase() : ''
      if (status !== 'active') return false
      if (getCrossOwnerMatches(item).length === 0) return false
      if (marketFilter === 'liked' && !likedListingIds.includes(String(item.id))) return false
      if (!q) return true
      return `${item.title} ${item.brand} ${item.category} ${item.city} ${item.wants}`.toLowerCase().includes(q)
    })
  }, [allListings, deferredMarketSearch, likedListingIds, marketFilter])
  useEffect(() => {
    setMarketGuidance(null)
    if (activeTab !== 'market' || marketFilter !== 'all' || deferredMarketSearch.trim() || marketListingsLoading || marketListingsPageLoading || marketListingsHasMore || filteredListings.length >= 6) return
    let cancelled = false
    ;(async () => {
      try {
        const bearer = clerkEnabled && getBearerToken ? await getBearerToken() : null
        const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey: clerkEnabled ? '' : apiKey.trim() })
        const data = await client.marketplaceGuidance(authContext(bearer))
        if (!cancelled) setMarketGuidance(data)
      } catch { /* Keep neutral guidance when diagnostics are unavailable or an older API is deployed. */ }
    })()
    return () => { cancelled = true }
  }, [activeTab, marketFilter, deferredMarketSearch, marketListingsLoading, marketListingsPageLoading, marketListingsHasMore, marketListings, myListings, apiBaseUrl, apiKey, clerkEnabled, getBearerToken, session?.id])

  function marketplaceGuidanceAction(action) {
    if (action === 'search') { setMarketSearch(''); return }
    if (action === 'liked') { setMarketFilter('all'); return }
    if (action === 'preferences') { setProfileSection('style'); navigateToTab('profile'); return }
    if (action === 'inbox') { navigateToTab('inbox'); return }
    setClosetSearch('')
    setClosetFilter(action === 'review' ? 'draft' : 'all')
    navigateToTab('portfolio')
  }
  function renderMarketplaceGuidance() {
    return <MarketplaceGuidance key={session?.id || session?.email || 'member'} reasons={marketGuidance?.reasons || []} hasMatches={filteredListings.length > 0} onAction={marketplaceGuidanceAction} sessionKey={session?.id || session?.email || 'member'} />
  }

  useEffect(() => {
    if (activeTab !== 'market' || deferredMarketSearch.trim()) return
    if (marketListingsLoading || marketListingsPageLoading || !marketListingsHasMore) return
    if (filteredListings.length >= 6) return
    void loadMoreMarketListings()
  }, [activeTab, deferredMarketSearch, filteredListings.length, loadMoreMarketListings, marketListingsHasMore, marketListingsLoading, marketListingsPageLoading])
  const marketplaceNavCount = useMemo(
    () => allListings.filter((item) => (
      String(item?.status || '').toLowerCase() === 'active'
      && getCrossOwnerMatches(item).length > 0
    )).length,
    [allListings],
  )
  const marketMatchesTarget = useMemo(
    () => myListings.find((x) => x.id === marketMatchesTargetId)
      || allListings.find((x) => x.id === marketMatchesTargetId)
      || null,
    [allListings, marketMatchesTargetId, myListings]
  )
  const similarListingsForTarget = useMemo(() => {
    if (!marketMatchesTarget) return []
    return getCrossOwnerMatches(marketMatchesTarget)
  }, [marketMatchesTarget])
  const marketplaceMatchesForClosetTarget = closetMarketplaceMatches
  useEffect(() => {
    let cancelled = false
    const listingId = String(marketMatchesTarget?.id || '').trim()
    if (!listingId || activeTab !== 'closet_matches') {
      setClosetMarketplaceMatches([])
      return () => { cancelled = true }
    }
    setClosetMarketplaceMatchesLoading(true)
    ;(async () => {
      try {
        const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
        const payload = await fetchClosetListingMatches({
          apiBaseUrl,
          apiKey: clerkEnabled ? '' : apiKey.trim(),
          bearerToken,
          listingId,
          limit: 100,
        })
        if (!cancelled) setClosetMarketplaceMatches((payload?.items || []).map(fromRemoteListing).filter(Boolean))
      } catch {
        if (!cancelled) setClosetMarketplaceMatches([])
      } finally {
        if (!cancelled) setClosetMarketplaceMatchesLoading(false)
      }
    })()
    return () => { cancelled = true }
  }, [activeTab, apiBaseUrl, apiKey, clerkEnabled, getBearerToken, marketMatchesTarget?.id])
  useEffect(() => {
    if (!marketMatchesTarget) return
    function onKeyDown(e) {
      if (e.key === 'Escape') navigateBack('market')
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [marketMatchesTarget])

  useEffect(() => {
    if (!zoomedListingImage) return
    function onKeyDown(e) {
      if (e.key === 'Escape') closeZoomedListingImage()
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault()
        moveZoomedListingImage(e.key === 'ArrowLeft' ? -1 : 1)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [zoomedListingImage])

  const latestActiveListings = useMemo(
    () => allListings.filter((item) => String(item?.status || '').toLowerCase() === 'active').slice(0, 6),
    [allListings],
  )
  const showFreshListingsStrip = false

  useEffect(() => {
    if (filteredListings.length === 0) {
      setSelectedMarketListingIndex(null)
      return
    }
    if (selectedMarketListingIndex == null) return
    setSelectedMarketListingIndex((prev) => {
      if (prev == null) return null
      return Math.max(0, Math.min(prev, filteredListings.length - 1))
    })
  }, [filteredListings, selectedMarketListingIndex])

  useEffect(() => {
    if (typeof window === 'undefined') return
    if (activeTab !== 'market') return
    const requestedListingId = listingIdFromLocation()
    if (!requestedListingId) return
    const idx = filteredListings.findIndex((entry) => String(entry?.id || entry?.listing_id || '') === requestedListingId)
    if (idx >= 0 && idx !== selectedMarketListingIndex) {
      setSelectedMarketListingIndex(idx)
      setSelectedMarketImageIndex(0)
    }
  }, [activeTab, filteredListings, selectedMarketListingIndex, routeRevision])

  useEffect(() => {
    if (activeTab !== 'closet_matches') return
    const requestedListingId = listingIdFromLocation()
    if (requestedListingId && requestedListingId !== marketMatchesTargetId) {
      setMarketMatchesTargetId(requestedListingId)
    }
  }, [activeTab, marketMatchesTargetId, routeRevision])

  function openMarketplaceListingDetails(item, preferredOfferedListingId = null) {
    const idx = filteredListings.findIndex((entry) => entry?.id === item?.id)
    if (idx >= 0) {
      setSelectedMarketListingIndex(idx)
      setSelectedMarketImageIndex(0)
      setSuggestedTradeListingId(preferredOfferedListingId)
      trackExperience('marketplace_listing_viewed', { screen: 'market', entityType: 'listing', entityId: item?.id || item?.listing_id })
      navigateToRoute('market', marketListingHref(item?.id || item?.listing_id))
    }
  }

  function toggleMarketplaceLike(listingId) {
    const normalizedId = String(listingId || '').trim()
    if (!normalizedId) return
    const alreadyLiked = likedListingIds.includes(normalizedId)
    setLikedListingIds((prev) => (
      prev.includes(normalizedId)
        ? prev.filter((id) => id !== normalizedId)
        : [...prev, normalizedId]
    ))
    if (!alreadyLiked) {
      ;(async () => {
        try {
          const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
          await likeListingRemote({
            apiBaseUrl,
            apiKey: clerkEnabled ? '' : apiKey.trim(),
            bearerToken,
            listingId: normalizedId,
          })
        } catch {}
      })()
    }
  }

  const suggestedTrades = useMemo(() => {
    const target = Number(analysisResult?.valuation?.estimated_value || 0)
    if (!target) return []
    return allListings
      .map((item) => ({ ...item, valueGap: Math.abs(item.estimatedValue - target) }))
      .sort((a, b) => a.valueGap - b.valueGap)
      .slice(0, 6)
  }, [allListings, analysisResult])

  const adminFiltered = useMemo(() => {
    const q = adminSearch.trim().toLowerCase()
    if (!q) return adminAnalyses
    return adminAnalyses.filter((entry) => {
      const response = entry.response || {}
      return JSON.stringify({
        item_id: entry.item_id,
        owner_name: entry.owner_name,
        owner_subject: entry.owner_subject,
        listing_title: entry.listing_title,
        created_at: entry.created_at,
        brand: response.brand?.name,
        category: response.category,
        valuation: response.valuation?.estimated_value,
        user_condition: response.user_condition,
      }).toLowerCase().includes(q)
    })
  }, [adminAnalyses, adminSearch])

  const closetBreakdown = useMemo(() => {
    let active = 0
    let draft = 0
    let traded = 0
    for (const item of myListings) {
      const status = String(item?.status || '').toLowerCase()
      if (status === 'active') active += 1
      else if (status === 'traded') traded += 1
      else draft += 1
    }
    return {
      active,
      draft,
      traded,
      offers: incomingOffers.filter((o) => String(o?.status || '').toLowerCase() === 'pending').length,
    }
  }, [myListings, incomingOffers])

  useEffect(() => {
    if (activeTab !== 'portfolio' || !closetSearch.trim()) return undefined
    let cancelled = false
    setClosetSearchLoading(true)
    setClosetSearchError('')
    const timer = window.setTimeout(async () => {
      try {
        const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
        const matches = []
        let offset = 0
        while (!cancelled) {
          const page = await fetchMyListings({ apiBaseUrl, apiKey: clerkEnabled ? '' : apiKey.trim(),
            bearerToken, limit: 100, offset, q: closetSearch.trim() })
          if (cancelled) return
          matches.push(...page.items.map(fromRemoteListing).filter(Boolean))
          if (!page.hasMore || page.nextOffset === null || page.nextOffset <= offset) break
          offset = page.nextOffset
        }
        if (!cancelled) setClosetSearchResults(matches)
      } catch {
        if (!cancelled) setClosetSearchError('Could not search your closet. Please try again.')
      } finally {
        if (!cancelled) setClosetSearchLoading(false)
      }
    }, 300)
    return () => { cancelled = true; window.clearTimeout(timer) }
  }, [activeTab, closetSearch, apiBaseUrl, apiKey, clerkEnabled, getBearerToken, myListings])

  const filteredClosetListings = useMemo(() => {
    const listings = closetSearch.trim() ? closetSearchResults : myListings
    if (closetFilter === 'all') return listings
    if (closetFilter === 'offers') {
      const targetIds = new Set(
        incomingOffers
          .filter((o) => String(o?.status || '').toLowerCase() === 'pending')
          .map((o) => o?.target_listing?.listing_id)
          .filter(Boolean)
      )
      return listings.filter((x) => targetIds.has(x.id))
    }
    if (closetFilter === 'active') return listings.filter((x) => String(x?.status || '').toLowerCase() === 'active')
    if (closetFilter === 'traded') return listings.filter((x) => String(x?.status || '').toLowerCase() === 'traded')
    if (closetFilter === 'draft') {
      return listings.filter((x) => {
        const s = String(x?.status || '').toLowerCase()
        return s !== 'active' && s !== 'traded'
      })
    }
    return listings
  }, [myListings, incomingOffers, closetFilter, closetSearch, closetSearchResults])

  useEffect(() => {
    if (activeTab !== 'portfolio' || closetFilter !== 'all') return
    if (myListingsLoading || myListingsPageLoading || !myListingsHasMore || myListings.length >= 6) return
    void loadMoreMyListings()
  }, [activeTab, closetFilter, loadMoreMyListings, myListings.length, myListingsHasMore, myListingsLoading, myListingsPageLoading])

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return undefined
    const target = closetLoadMoreRef.current
    if (!target || activeTab !== 'portfolio' || closetFilter !== 'all' || !myListingsHasMore) return undefined
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) void loadMoreMyListings()
    }, { rootMargin: '600px 0px', threshold: 0.01 })
    observer.observe(target)
    return () => observer.disconnect()
  }, [activeTab, closetFilter, loadMoreMyListings, myListingsHasMore])

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return undefined
    const target = marketplaceLoadMoreRef.current
    if (!target || activeTab !== 'market' || deferredMarketSearch.trim() || !marketListingsHasMore) return undefined
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) void loadMoreMarketListings()
    }, { rootMargin: '600px 0px', threshold: 0.01 })
    observer.observe(target)
    return () => observer.disconnect()
  }, [activeTab, deferredMarketSearch, loadMoreMarketListings, marketListingsHasMore])

  const reviewListing = useMemo(() => {
    const requestedId = reviewListingId || (activeTab === 'review_listing' ? listingIdFromLocation() : '')
    if (!requestedId) return null
    return myListings.find((item) => String(item?.id || '') === String(requestedId))
      || closetSearchResults.find((item) => String(item?.id || '') === String(requestedId))
      || (String(selectedReviewListing?.id || '') === String(requestedId) ? selectedReviewListing : null)
  }, [activeTab, myListings, closetSearchResults, selectedReviewListing, reviewListingId])

  const reviewListingGallery = useMemo(
    () => (reviewListing ? getListingGallery(reviewListing) : []),
    [reviewListing],
  )

  useEffect(() => {
    if (activeTab !== 'review_listing') return
    const requestedId = listingIdFromLocation()
    if (requestedId && requestedId !== reviewListingId) {
      setReviewListingId(requestedId)
    }
  }, [activeTab, reviewListingId, routeRevision])

  useEffect(() => {
    setSelectedReviewImageIndex(0)
  }, [reviewListing?.id])

  useEffect(() => {
    setSelectedReviewImageIndex((idx) => {
      if (reviewListingGallery.length <= 0) return 0
      return Math.max(0, Math.min(idx, reviewListingGallery.length - 1))
    })
  }, [reviewListingGallery.length])

  async function loadAdminAnalyses() {
    if (!clerkEnabled && !apiKey.trim()) {
      setAdminError('API key is required.')
      return
    }
    setAdminError('')
    setAdminLoading(true)
    try {
      const bearerToken = clerkEnabled && getAdminBearerToken ? await getAdminBearerToken() : (clerkEnabled && getBearerToken ? await getBearerToken() : null)
      const payload = await fetchAdminAnalyses({
        apiBaseUrl,
        apiKey: clerkEnabled ? '' : apiKey.trim(),
        bearerToken,
        limit: 50,
      })
      const dashboard = await fetchAdminDashboard({
        apiBaseUrl,
        apiKey: clerkEnabled ? '' : apiKey.trim(),
        bearerToken,
        limit: 50,
      })
      const experienceReport = await fetchAdminExperienceReport({
        apiBaseUrl,
        apiKey: clerkEnabled ? '' : apiKey.trim(),
        bearerToken,
        days: 30,
      })
      const marketplaceReport = await fetchAdminMarketplaceIntelligence({
        apiBaseUrl,
        apiKey: clerkEnabled ? '' : apiKey.trim(),
        bearerToken,
        days: 30,
      })
      const usersPayload = clerkEnabled ? await fetchAdminUsers({ apiBaseUrl, bearerToken, limit: 200 }) : { items: [] }
      setAdminAnalyses(payload.items || [])
      setAdminDashboard(dashboard)
      setAdminExperienceReport(experienceReport)
      setAdminMarketplaceReport(marketplaceReport)
      setAdminUsers(usersPayload.items || [])
    } catch (err) {
      setAdminError(err.message || String(err))
    } finally {
      setAdminLoading(false)
    }
  }

  async function loginAsAdminUser(userSubject) {
    setAdminActionBusy(`impersonate-${userSubject}`)
    setAdminError('')
    try {
      const bearerToken = await getAdminBearerToken()
      const result = await createAdminImpersonation({ apiBaseUrl, bearerToken, userSubject })
      onStartImpersonation?.(result)
      if (typeof window !== 'undefined') writeAppHistory(window, tabHref('market'), { replace: true })
    } catch (err) {
      setAdminError(err.message || String(err))
    } finally {
      setAdminActionBusy('')
    }
  }

  async function updateIncident(incidentId, update) {
    setAdminActionBusy(`incident-${incidentId}`)
    setAdminError('')
    try {
      const bearerToken = await getAdminBearerToken()
      await updateAdminIncident({ apiBaseUrl, bearerToken, incidentId, update })
      await loadAdminAnalyses()
      return true
    } catch (err) {
      setAdminError(err.message || String(err))
      return false
    } finally {
      setAdminActionBusy('')
    }
  }

  async function runIncidentEvaluation(incidentId, outcome = 'auto', notes = '') {
    setAdminActionBusy(`incident-${incidentId}`)
    setAdminError('')
    try {
      const bearerToken = await getAdminBearerToken()
      await runAdminIncidentEvaluation({ apiBaseUrl, bearerToken, incidentId, outcome, notes })
      await loadAdminAnalyses()
      return true
    } catch (err) {
      setAdminError(err.message || String(err))
      return false
    } finally {
      setAdminActionBusy('')
    }
  }

  async function rerunAdminAnalysis(listingId) {
    if (!listingId) return
    setAdminActionBusy(`rerun-${listingId}`)
    setAdminError('')
    try {
      const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
      await rerunAdminListingAnalysis({
        apiBaseUrl,
        apiKey: clerkEnabled ? '' : apiKey.trim(),
        bearerToken,
        listingId,
      })
      await loadAdminAnalyses()
      return true
    } catch (err) {
      setAdminError(err.message || String(err))
      return false
    } finally {
      setAdminActionBusy('')
    }
  }

  async function reviewAdminAnalysis(analysisId, correction) {
    setAdminActionBusy(`review-${analysisId}`)
    setAdminError('')
    try {
      const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
      await submitAdminAnalysisCorrection({
        apiBaseUrl,
        apiKey: clerkEnabled ? '' : apiKey.trim(),
        bearerToken,
        analysisId,
        correction,
      })
      await loadAdminAnalyses()
      return true
    } catch (err) {
      setAdminError(err.message || String(err))
      return false
    } finally {
      setAdminActionBusy('')
    }
  }

  async function addAdminNote({ entityType, entityId, category, status = 'open', note }) {
    if (!entityId) return
    const noteText = note || window.prompt('Support note') || ''
    if (!noteText.trim()) return
    setAdminActionBusy(`note-${entityType}-${entityId}`)
    setAdminError('')
    try {
      const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
      await createAdminSupportNote({
        apiBaseUrl,
        apiKey: clerkEnabled ? '' : apiKey.trim(),
        bearerToken,
        note: {
          entity_type: entityType,
          entity_id: entityId,
          category,
          status,
          note: noteText.trim(),
        },
      })
      await loadAdminAnalyses()
    } catch (err) {
      setAdminError(err.message || String(err))
    } finally {
      setAdminActionBusy('')
    }
  }

  async function openTradeComposer(targetListing, preferredOfferedListingId = null, { navigate = true } = {}) {
    if (!targetListing?.id) return
    setTradeComposerTarget(targetListing)
    setTradeOfferError('')
    setMarketMatchesTargetId(null)
    if (navigate) navigateToRoute('trade', `/?tab=trade&listing=${encodeURIComponent(targetListing.id)}`)
    trackExperience('trade_composer_started', { screen: 'trade', entityType: 'listing', entityId: targetListing.id })

    try {
      const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
      const items = await fetchOfferCandidates({
        apiBaseUrl,
        apiKey: clerkEnabled ? '' : apiKey.trim(),
        bearerToken,
        targetListingId: targetListing.id,
        limit: 100,
      })
      const normalized = items.map(fromRemoteListing).filter(Boolean)
      setTradeOfferCandidates(normalized)
      const preferredId = preferredOfferedListingId || suggestedTradeListingId
      const preferred = preferredId
        ? normalized.find((x) => x.id === preferredId)
        : null
      setTradeOfferListingIds(preferred?.id ? [preferred.id] : [])
    } catch (err) {
      setTradeOfferError(err.message || 'Failed to load offer candidates.')
      setTradeOfferCandidates([])
      setTradeOfferListingIds([])
    }
  }

  async function requestTrade(targetListing) {
    if (!targetListing?.id || tradeOfferBusy) return
    setTradeOfferBusy(true)
    setTradeOfferError('')
    try {
      const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
      await createOfferRemote({
        apiBaseUrl,
        apiKey: clerkEnabled ? '' : apiKey.trim(),
        bearerToken,
        payload: { target_listing_id: targetListing.id, offered_listing_ids: [], message: '' },
      })
      setSavedListingNotice('Trade request sent. The listing owner will choose an item from your eligible closet listings.')
      setActiveTradeRequestListingIds((prev) => Array.from(new Set([...prev, String(targetListing.id)])))
      await loadIncomingOffers({ status: 'pending' })
      setAppAlert({
        title: 'Trade Request Sent',
        message: `The owner of ${targetListing.title || 'this listing'} can now review your eligible closet items and send you a proposal.`,
        primaryLabel: 'Close',
      })
    } catch (err) {
      if (String(err.message || '').toLowerCase().includes('already have an active trade request')) {
        await loadIncomingOffers({ status: 'pending' })
        setTradeOfferError('')
        setSavedListingNotice('Trade request already sent.')
        setActiveTradeRequestListingIds((prev) => Array.from(new Set([...prev, String(targetListing.id)])))
        setAppAlert({
          title: 'Trade Request Sent',
          message: `Your request for ${targetListing.title || 'this listing'} is already active. The listing owner can review it in their Trades.`,
          primaryLabel: 'Close',
        })
        return
      }
      setTradeOfferError(err.message || 'Failed to send trade request.')
      setAppAlert({
        title: 'Request Not Sent',
        message: err.message || 'The trade request could not be sent. Please try again.',
        primaryLabel: 'Close',
      })
    } finally {
      setTradeOfferBusy(false)
    }
  }

  async function submitTradeOffer() {
    if (!tradeComposerTarget?.id) return
    if (completeProfileShippingAddresses.length === 0) {
      setTradeOfferError('Add a complete shipping address in Profile before sending a trade offer.')
      return
    }
    if (!tradeOfferListingIds.length) {
      setTradeOfferError('Select one or more of your listings to offer for trade.')
      return
    }
    const selectedOfferListings = tradeOfferCandidates.filter((listing) => tradeOfferListingIds.includes(listing.id))
    const confirmed = await confirmTradeOfferShippingCharge(selectedOfferListings)
    if (!confirmed) return
    setTradeOfferBusy(true)
    setTradeOfferError('')
    try {
      const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
      await createOfferRemote({
        apiBaseUrl,
        apiKey: clerkEnabled ? '' : apiKey.trim(),
        bearerToken,
        payload: {
          target_listing_id: tradeComposerTarget.id,
          offered_listing_ids: tradeOfferListingIds,
          message: '',
        },
      })
      trackExperience('trade_offer_submitted', { screen: 'trade', entityType: 'listing', entityId: tradeComposerTarget.id, properties: { offered_item_count: tradeOfferListingIds.length } })
      setTradeComposerTarget(null)
      setTradeOfferCandidates([])
      setTradeOfferListingIds([])
      setSavedListingNotice('Trade offer sent. The listing owner has been notified.')
      navigateToTab('market')
    } catch (err) {
      setTradeOfferError(err.message || 'Failed to send trade offer.')
    } finally {
      setTradeOfferBusy(false)
    }
  }

  function openMarketMatches(targetListing) {
    if (!targetListing?.id) return
    navigateToRoute('market', `/?tab=market&matches=${encodeURIComponent(targetListing.id)}`)
  }

  function openClosetListingMatches(targetListing) {
    const listingId = targetListing?.id || targetListing?.listing_id || ''
    if (!listingId) return
    setMarketMatchesTargetId(listingId)
    setSelectedMarketListingIndex(null)
    setSelectedMarketImageIndex(0)
    navigateToRoute('closet_matches', closetMatchesHref(listingId))
  }

  function openMatchedMarketplaceListing(item) {
    setMarketMatchesTargetId(null)
    openMarketplaceListingDetails(item)
  }

  function openTradeDetailListing(listing) {
    const listingId = String(listing?.id || listing?.listing_id || '')
    if (!listingId) return
    detailListingsByIdRef.current.set(listingId, listing)
    const params = new URLSearchParams(window.location.search)
    params.set('detail', listingId)
    navigateToRoute(activeTab, `${window.location.pathname}?${params}`)
    setTradeDetailImageIndex(0)
  }

  function closeTradeDetailListing() {
    const params = new URLSearchParams(window.location.search)
    params.delete('detail')
    navigateBack(activeTab, `${window.location.pathname}?${params}`)
  }

  useEffect(() => {
    const detailId = new URLSearchParams(window.location.search).get('detail')
    if (!detailId) return
    const candidates = [...allListings, ...myListings,
      ...incomingOffers.flatMap((offer) => [offer.target_listing, offer.offered_listing].filter(Boolean)),
      ...Object.values(proposalCandidatesByOffer).flat()]
    const listing = detailListingsByIdRef.current.get(detailId)
      || candidates.find((entry) => String(entry?.id || entry?.listing_id || '') === detailId)
    if (listing) {
      detailListingsByIdRef.current.set(detailId, listing)
      setTradeDetailListing(listing)
    }
  }, [routeRevision, allListings, myListings, incomingOffers, proposalCandidatesByOffer])

  function openZoomedListingImage(image) {
    setZoomedListingImage(image ? createPhotoCarousel(image) : null)
    setZoomedListingImageScale(0.5)
  }

  function openAssistantListingPhotos(listing) {
    const images = matchPhotoUrls(listing, apiBaseUrl || window.location.origin)
    if (!images.length) return
    setAppAssistantContext(previous => ({ ...previous, selected_listing_id: listing.listing_id }))
    openZoomedListingImage({ src: images[0], images, alt: listing.title, disclosureListing: listing })
  }

  function moveZoomedListingImage(step) {
    setZoomedListingImage(current => movePhotoCarousel(current, step))
    setZoomedListingImageScale(0.5)
  }

  function closeZoomedListingImage() {
    setZoomedListingImage(null)
    setZoomedListingImageScale(0.5)
  }

  function adjustZoomedListingImageScale(delta) {
    setZoomedListingImageScale((current) => {
      const next = Math.round((current + delta) * 100) / 100
      return Math.max(0.5, Math.min(3, next))
    })
  }

  async function respondToOffer(offerId, status, receiveAddress = null, selectedOfferedListingId = null) {
    const currentOffer = incomingOffers.find((offer) => offer.offer_id === offerId) || null
    try {
      if (status === 'accepted' && completeProfileShippingAddresses.length === 0) {
        showShippingAddressRequiredAlert('Add shipping address to profile.')
        return
      }
      if (status === 'accepted' && !receiveAddress) {
        showShippingAddressRequiredAlert('Select a shipping address before accepting trade.')
        return
      }
      if (status === 'accepted') {
        const offeredChoices = Array.isArray(currentOffer?.offered_listings) && currentOffer.offered_listings.length > 0
          ? currentOffer.offered_listings
          : (currentOffer?.offered_listing ? [currentOffer.offered_listing] : [])
        const selectedId = selectedOfferedListingId || (offeredChoices.length === 1 ? listingRecordId(offeredChoices[0]) : '')
        if (!selectedId || !offeredChoices.some((listing) => listingRecordId(listing) === selectedId)) {
          setSavedListingNotice('Select one offered item to accept for this trade.')
          return
        }
        const selectedListing = offeredChoices.find(listing => listingRecordId(listing) === selectedId)
        const unavailable = tradeAcceptanceIssue(currentOffer, selectedListing)
        if (unavailable) {
          setSavedListingNotice(unavailable)
          setAppAlert({ title: 'Trade unavailable', message: unavailable, primaryLabel: 'Got it' })
          return
        }
        selectedOfferedListingId = selectedId
      }
      if (status === 'accepted') {
        const selectedOfferedListing = (Array.isArray(currentOffer?.offered_listings) ? currentOffer.offered_listings : [])
          .find((listing) => listingRecordId(listing) === selectedOfferedListingId) || currentOffer?.offered_listing || null
        let acceptanceQuote = shippingQuoteByOffer[offerId] || null
        if (!shippingQuoteByOffer[offerId]) {
          try {
            acceptanceQuote = await loadShippingQuoteForOffer(offerId)
          } catch (err) {
            acceptanceQuote = {
              status: 'unavailable',
              debug: err.message || 'Shipping quote unavailable',
            }
            setShippingQuoteByOffer((prev) => ({
              ...prev,
              [offerId]: acceptanceQuote,
            }))
          }
        }
        const confirmed = await confirmTradeAcceptance(currentOffer, acceptanceQuote, selectedOfferedListing)
        if (!confirmed) return
      }
      setOfferActionBusyById((prev) => ({ ...prev, [offerId]: status }))
      setSavedListingNotice(status === 'accepted' ? 'Accepting trade...' : 'Updating trade offer...')
      const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
      const updatedOffer = await actionOfferRemote({
        apiBaseUrl,
        apiKey: clerkEnabled ? '' : apiKey.trim(),
        bearerToken,
        offerId,
        status,
        receiveAddress,
        selectedOfferedListingId,
      })
      setIncomingOffers((prev) => prev.map((o) => (o.offer_id === offerId ? { ...o, ...updatedOffer } : o)))
      if (status === 'accepted') {
        const actorSubject = resolveOfferActorSubject(updatedOffer)
        const actorAccepted = actorSubject
          ? (
            (actorSubject === updatedOffer.from_subject && Boolean(updatedOffer.accepted_by_from))
            || (actorSubject === updatedOffer.to_subject && Boolean(updatedOffer.accepted_by_to))
          )
          : false
        const myItems = await fetchMyListings({
          apiBaseUrl,
          apiKey: clerkEnabled ? '' : apiKey.trim(),
          bearerToken,
          limit: LISTINGS_PAGE_SIZE,
          offset: 0,
        })
        const marketItems = await fetchMarketplaceListings({
          apiBaseUrl,
          apiKey: clerkEnabled ? '' : apiKey.trim(),
          bearerToken,
          limit: LISTINGS_PAGE_SIZE,
          offset: 0,
        })
        setMyListings(myItems.items.map(fromRemoteListing).filter(Boolean))
        setMyListingsHasMore(myItems.hasMore)
        setMyListingsNextOffset(myItems.nextOffset || 0)
        setMarketListings(marketItems.items.map(fromRemoteListing).filter(Boolean))
        setMarketListingsHasMore(marketItems.hasMore)
        setMarketListingsNextOffset(marketItems.nextOffset || 0)
        if (updatedOffer?.status === 'accepted') {
          setSavedListingNotice('Trade accepted successfully. This trade is now in Accepted.')
          setOfferStatusFilter('active')
          // Postage is purchased separately when the sender is ready to ship.
        } else if (actorAccepted) {
          setSavedListingNotice('Your acceptance is recorded. Waiting for the other user to accept.')
          setOfferStatusFilter('active')
        }
      }
      if (status === 'declined') {
        setSavedListingNotice('Trade offer declined.')
      }
      const nextOfferStatusFilter = status === 'accepted' ? 'active' : offerStatusFilter
      const refreshed = await fetchIncomingOffersRemote({
        apiBaseUrl,
        apiKey: clerkEnabled ? '' : apiKey.trim(),
        bearerToken,
        status: nextOfferStatusFilter,
        limit: 50,
      })
      setIncomingOffers(Array.isArray(refreshed?.items) ? refreshed.items : [])
      setOffersActorSubject(typeof refreshed?.actor?.subject === 'string' ? refreshed.actor.subject : '')
    } catch (err) {
      setSavedListingNotice(err.message || 'Failed to update trade offer.')
      setAppAlert({ title: status === 'accepted' ? 'Trade could not be accepted' : 'Trade could not be updated', message: err.message || 'Please try again.', primaryLabel: 'Got it' })
    } finally {
      setOfferActionBusyById((prev) => {
        const next = { ...prev }
        delete next[offerId]
        return next
      })
    }
  }

  useEffect(() => {
    if(activeTab!=='trade_details')return
    const offerId=new URLSearchParams(window.location.search).get('offer')||''
    let cancelled=false
    setTradeDetails({id:offerId,loading:true})
    ;(async()=>{
      try{
        const bearerToken=clerkEnabled&&getBearerToken?await getBearerToken():null
        const details=await loadTradeDetails({offerId,
          fetchOffer:id=>fetchIncomingOffersRemote({apiBaseUrl,apiKey:clerkEnabled?'':apiKey.trim(),bearerToken,status:'all',limit:200,offerId:id}),
          fetchShipments:id=>fetchShippingLabelsRemote({apiBaseUrl,apiKey:clerkEnabled?'':apiKey.trim(),bearerToken,offerId:id})})
        if(!cancelled)setTradeDetails({id:offerId,loading:false,...details})
      }catch(error){if(!cancelled)setTradeDetails({id:offerId,loading:false,error:error.message||'Unable to refresh trade information.'})}
    })()
    window.scrollTo(0,0)
    return()=>{cancelled=true}
  },[activeTab,routeRevision,tradeDetailsRetry,apiBaseUrl,apiKey,clerkEnabled,getBearerToken])

  async function loadProposalCandidates(offerId, openPage = true) {
    setProposalBrowserOfferId(offerId)
    setProposalBrowserError('')
    if (openPage) {
      navigateToRoute('sender_items', `${tabHref('sender_items')}&offer=${encodeURIComponent(offerId)}`)
      window.scrollTo(0, 0)
    }
    setOfferActionBusyById((prev) => ({ ...prev, [offerId]: 'loading-options' }))
    try {
      const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
      const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey: clerkEnabled ? '' : apiKey.trim() })
      const payload = await client.proposalCandidates(offerId, 100, authContext(bearerToken))
      setProposalCandidatesByOffer((prev) => ({ ...prev, [offerId]: Array.isArray(payload?.items) ? payload.items : [] }))
    } catch (err) {
      setProposalBrowserError(err.message || 'Unable to load eligible items.')
      setSavedListingNotice(err.message || 'Unable to load the requester’s eligible listings.')
    } finally {
      setOfferActionBusyById((prev) => ({ ...prev, [offerId]: '' }))
    }
  }

  useEffect(() => {
    if (activeTab === 'inbox' && new URLSearchParams(window.location.search).get('offer')) setOfferStatusFilter('all')
  }, [activeTab, routeRevision])

  useEffect(() => {
    if (activeTab !== 'inbox') return
    const offerId = new URLSearchParams(window.location.search).get('offer')
    const key = `${routeRevision}:${offerId}`
    const card = offerId && document.getElementById(`trade-${offerId}`)
    if (card && linkedTradeScrollRef.current !== key) {
      card.scrollIntoView({ block: 'start' })
      linkedTradeScrollRef.current = key
    }
  }, [activeTab, routeRevision, incomingOffers])

  useEffect(() => {
    if (activeTab !== 'sender_items') return
    const offerId = new URLSearchParams(window.location.search).get('offer') || ''
    if (!offerId) {
      setProposalBrowserError('No trade request was specified. Return to the inbox and choose a request.')
      return
    }
    if (offerId === proposalBrowserOfferId && (proposalCandidatesByOffer[offerId] || offerActionBusyById[offerId])) return
    loadIncomingOffers({ status: 'all' }).then(({ items }) => {
      if (!items.some((offer) => offer.offer_id === offerId)) setProposalBrowserError('This request could not be loaded. Return to the inbox and reopen it.')
    }).catch((error) => setProposalBrowserError(error.message || 'Unable to load this request.'))
    loadProposalCandidates(offerId, false)
  }, [activeTab, routeRevision])

  async function proposeTrade(offerId) {
    const listingId = proposalSelectionByOffer[offerId]
    if (!listingId) return
    setOfferActionBusyById((prev) => ({ ...prev, [offerId]: 'proposed' }))
    try {
      const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
      const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey: clerkEnabled ? '' : apiKey.trim() })
      await client.proposeOffer(offerId, [listingId], authContext(bearerToken))
      setSavedListingNotice('Trade proposal sent. Waiting for the requester to accept.')
      setProposalBrowserOfferId(null)
      navigateToTab('inbox')
      await loadIncomingOffers({ status: 'active' })
    } catch (err) {
      setSavedListingNotice(err.message || 'Unable to send the trade proposal.')
    } finally {
      setOfferActionBusyById((prev) => ({ ...prev, [offerId]: '' }))
    }
  }

  async function loadShippingLabelsForOffer(offerId) {
    const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
    const payload = await fetchShippingLabelsRemote({
      apiBaseUrl,
      apiKey: clerkEnabled ? '' : apiKey.trim(),
      bearerToken,
      offerId,
    })
    const shipments = Array.isArray(payload?.shipments) ? payload.shipments : []
    setShippingLabelsByOffer((prev) => ({ ...prev, [offerId]: shipments }))
    if (Array.isArray(payload?.shipping_progress)) {
      setIncomingOffers(previous => previous.map(offer => offer.offer_id === offerId ? { ...offer, shipping_progress: payload.shipping_progress } : offer));
    }
    return shipments
  }

  useEffect(() => {
    if (activeTab !== 'inbox') return
    const acceptedOfferIds = incomingOffers
      .filter((offer) => String(offer?.status || '').toLowerCase() === 'accepted')
      .map((offer) => offer.offer_id)
      .filter((offerId) => offerId && !Array.isArray(shippingLabelsByOffer[offerId]))
    if (!acceptedOfferIds.length) return
    let cancelled = false
    ;(async () => {
      for (const offerId of acceptedOfferIds) {
        if (cancelled) return
        try {
          await loadShippingLabelsForOffer(offerId)
        } catch {}
      }
    })()
    return () => { cancelled = true }
  }, [activeTab, incomingOffers, shippingLabelsByOffer])

  useEffect(() => {
    if (activeTab !== 'inbox') return
    const pendingReceivedOfferIds = incomingOffers
      .filter((offer) => String(offer?.status || '').toLowerCase() === 'pending')
      .filter((offer) => {
        const actorSubject = resolveOfferActorSubject(offer)
        return actorSubject && actorSubject === offer.to_subject
      })
      .map((offer) => offer.offer_id)
      .filter((offerId) => offerId && !shippingQuoteByOffer[offerId])
    if (!pendingReceivedOfferIds.length) return
    let cancelled = false
    ;(async () => {
      for (const offerId of pendingReceivedOfferIds) {
        if (cancelled) return
        try {
          await loadShippingQuoteForOffer(offerId)
        } catch (err) {
          if (cancelled) return
          setShippingQuoteByOffer((prev) => ({
            ...prev,
            [offerId]: {
              status: 'unavailable',
              debug: err.message || 'Shipping quote unavailable',
            },
          }))
        }
      }
    })()
    return () => { cancelled = true }
  }, [activeTab, incomingOffers, shippingQuoteByOffer])

  function confirmShippingPurchase(quote, replacement = false, paymentMethods = []) {
    shippingConfirmationText(quote) // Validate before opening a payment confirmation.
    return new Promise(resolve => setShippingPurchaseDialog({ quote, replacement, paymentMethods, resolve }))
  }

  async function createShippingLabelsForOffer(offerId, refreshPurchaseId = null) {
    if (shippingPurchasePendingRef.current) return []
    shippingPurchasePendingRef.current = true
    setShippingPurchaseBusyOffer(offerId)
    try {
      const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
      let payload;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const quote = await loadShippingQuoteForOffer(offerId)
        const methods=await fetchPaymentMethodsRemote({apiBaseUrl,apiKey:clerkEnabled?'':apiKey.trim(),bearerToken})
        const decision=await confirmShippingPurchase(quote, Boolean(refreshPurchaseId),methods)
        if(decision?.action==='manage_payment'){setPaymentsView('methods');setProfileSection('transactions');navigateToTab('profile');return []}
        if(!decision?.paymentMethodId)return []
        try {
        payload = await createShippingLabelsRemote({
          apiBaseUrl,
          apiKey: clerkEnabled ? '' : apiKey.trim(),
          bearerToken,
          offerId,
          rateId: quote?.rate_id || null,
          refreshPurchaseId,
          paymentMethodId: decision.paymentMethodId,
        })
          break;
        } catch (error) {
          if (attempt === 0 && error.message?.includes('Shipping quote expired or addresses/package changed')) continue;
          throw error;
        }
      }
      const shipments = Array.isArray(payload?.shipments) ? payload.shipments : []
      setShippingLabelsByOffer((prev) => ({ ...prev, [offerId]: shipments }))
      const readyLabel = shipments.find(s => s.label_url)
      if (readyLabel) {
        setShippingPurchaseDialog(current => current ? { ...current, processing: false, success: { message: shippingLabelNotice(shipments), shipment: readyLabel } } : null)
      }
      return shipments
    } catch (err) {
      const message = err.message || 'Unable to get a shipping label. Please try again.'
      setSavedListingNotice(message)
      setAppAlert({ title: 'Shipping label unavailable', message, primaryLabel: 'Got it' })
      return []
    } finally {
      setShippingPurchaseDialog(current => current?.success ? current : null)
      shippingPurchasePendingRef.current = false
      setShippingPurchaseBusyOffer(null)
    }
  }

  async function loadShippingQuoteForOffer(offerId) {
    setShippingQuoteByOffer((prev) => ({ ...prev, [offerId]: prev[offerId] || { status: 'loading' } }))
    const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
    const quote = await fetchShippingQuoteRemote({
      apiBaseUrl,
      apiKey: clerkEnabled ? '' : apiKey.trim(),
      bearerToken,
      offerId,
    })
    setShippingQuoteByOffer((prev) => ({ ...prev, [offerId]: quote }))
    return quote
  }

  async function openShippingLabel(shipment) {
    try {
      const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
      const payload = await fetchShippingLabelDocumentRemote({
        apiBaseUrl,
        apiKey: clerkEnabled ? '' : apiKey.trim(),
        bearerToken,
        shipmentId: shipment?.shipment_id,
      })
      const rawUrl = (payload?.label_url || shipment?.label_url || '').trim()
      const fromAddr = payload?.from || {}
      const toAddr = payload?.to || {}
      const requiredKeys = ['name', 'line1', 'city', 'state', 'postal_code', 'country']
      const missingFrom = requiredKeys.filter((k) => !String(fromAddr?.[k] || '').trim())
      const missingTo = requiredKeys.filter((k) => !String(toAddr?.[k] || '').trim())
      const hasIncompleteProfile = missingFrom.length > 0 || missingTo.length > 0
      const fmt = {
        name: 'name',
        line1: 'address line 1',
        city: 'city',
        state: 'state',
        postal_code: 'postal code',
        country: 'country',
      }
      if (!rawUrl) {
        const status = String(payload?.status || shipment?.status || '').toLowerCase()
        const msg = status === 'awaiting_shippo_config'
          ? 'Shipping labels are not configured on the server yet.'
          : hasIncompleteProfile
            ? `Shipping profile incomplete.${missingFrom.length > 0 ? ` Sender missing: ${missingFrom.map((k) => fmt[k]).join(', ')}.` : ''}${missingTo.length > 0 ? ` Receiver missing: ${missingTo.map((k) => fmt[k]).join(', ')}.` : ''}`
            : 'Carrier label is not available yet. Please retry in a few seconds.'
        setSavedListingNotice(msg)
        window.alert(msg)
        return
      }
      if (/^\/v1\/shipments\/[^/]+\/label$/i.test(rawUrl)) {
        const msg = hasIncompleteProfile
          ? `Shipping profile incomplete.${missingFrom.length > 0 ? ` Sender missing: ${missingFrom.map((k) => fmt[k]).join(', ')}.` : ''}${missingTo.length > 0 ? ` Receiver missing: ${missingTo.map((k) => fmt[k]).join(', ')}.` : ''}`
          : 'Carrier label is still processing. Please retry in a few seconds.'
        setSavedListingNotice(msg)
        window.alert(msg)
        return
      }
      const resolved = /^https?:\/\//i.test(rawUrl)
        ? rawUrl
        : `${apiBaseUrl.replace(/\/$/, '')}${rawUrl}`
      setSelectedShippingLabel({
        url: resolved,
        shipmentId: shipment?.shipment_id || '',
        carrier: shipment?.carrier || payload?.carrier || 'Carrier',
        serviceLevel: shipment?.service_level || payload?.service_level || '',
        trackingNumber: shipment?.tracking_number || payload?.tracking_number || '',
        trackingStatus: shipmentTrackingLabel(payload || shipment),
        trackingDetails: payload?.tracking_status_details || shipment?.tracking_status_details || '',
        trackingEta: payload?.tracking_eta || shipment?.tracking_eta || '',
      })
    } catch (err) {
      const msg = err.message || 'Failed to open label.'
      setSavedListingNotice(msg)
      window.alert(msg)
    }
  }

  const selectedTradeOfferListings = tradeOfferCandidates
    .filter((x) => tradeOfferListingIds.includes(x.id))
  const composerWithinBand = selectedTradeOfferListings.length > 0


  async function analyzeUploadedPhotosForWizard({ analysisImages = images } = {}) {
    if (!clerkEnabled && !apiKey.trim()) {
      setAnalysisError('API key is required.')
      return { ok: false, needsReceiptPrompt: false, payload: null }
    }
    setSavedListingNotice('')
    setAnalysisError('')
    setAnalysisLoading(true)
    try {
      const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
      const payload = await analyzeItem({
        apiBaseUrl,
        apiKey: clerkEnabled ? '' : apiKey.trim(),
        bearerToken,
        images: analysisImages,
        category,
        userCondition,
        itemDescription: itemDescription.trim(),
        itemSize,
        debug: debugMode,
      })
      setAnalysisResult(payload)
      const needsReceiptPrompt = shouldPromptForReceipt(payload)
      setReceiptPromptPending(needsReceiptPrompt)
      if (!category && payload?.category) setCategory(payload.category)
      const gptTitle = payload?.item_profile?.model_identification?.name?.trim?.() || ''
      const suggestedDesc = buildSuggestedDescriptionFromProfile(
        payload?.item_profile,
        payload?.user_condition || userCondition,
        payload?.brand?.name,
      )
      if (!itemTitle.trim() && gptTitle) setItemTitle(gptTitle)
      if (!itemDescription.trim() && suggestedDesc) setItemDescription(suggestedDesc)
      return { ok: true, needsReceiptPrompt, payload }
    } catch (err) {
      setAnalysisError(err.message || String(err))
      return { ok: false, needsReceiptPrompt: false, payload: null }
    } finally {
      setAnalysisLoading(false)
    }
  }

  function resetDraft() {
    setCreateListingStep(1)
    setCreateListingMode('standard')
    setListingChatStage('collect')
    setListingChatListing(null)
    setListingChatMatches([])
    setListingChatTradeTarget(null)
    setItemTitle('')
    setItemBrand('')
    setCategory('')
    setSubcategory('')
    setUserCondition('')
    setItemDescription('')
    setItemSize('')
    setItemSizeDetails(null)
    setTradeNotes('')
    setImages([])
    setCreateImageSlots(Array(6).fill(null))
    setCreateSlotPreviewUrls(Array(6).fill(null))
    setEditPreviewUrls([])
    setEditImageCount(0)

    setSelectedEditImageIndex(0)

    setAnalysisResult(null)
    setEditingListingId(null)
    setReceiptPromptPending(false)
    setReceiptPromptDismissed(false)
    setAnalysisError('')
    setSavedListingNotice('')
    setCreateImageRoleCheck(null)
    setCreateImageRoleBusy(false)
    setCreateImageRoleError('')
    setListingAssistantMessages([])
    setListingAssistantConversationId(null)
    setListingAssistantInput('')
    setListingAssistantBusy(false)
    setListingAssistantError('')
  }

  async function sendListingAssistantMessage(contentOverride = null, interactionType = 'typed') {
    const content = String(contentOverride ?? listingAssistantInput).trim()
    if (!content || listingAssistantBusy) return
    const userMessage = { role: 'user', content, interaction_type: interactionType, message_id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `web-${Date.now()}-${Math.random()}` }
    const nextMessages = [...listingAssistantMessages, userMessage].slice(-12)
    setListingAssistantMessages(nextMessages)
    setListingAssistantInput('')
    setListingAssistantBusy(true)
    setListingAssistantError('')
    try {
      if (listingChatStage === 'published') {
        const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
        const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : ''
        const matchIds = listingChatMatches.map((match) => String(match.id || match.listing_id || '')).filter(Boolean)
        const result = await client.chatWithAppAssistant({
          messages: nextMessages.map(({ role, content: messageContent }) => ({ role, content: messageContent })),
          context: {
            ...appAssistantContext,
            result_listing_ids: matchIds,
            marketplace_result_ids: matchIds,
            closet_result_ids: listingChatListing?.id ? [String(listingChatListing.id)] : [],
            selected_listing_id: null,
            active_screen: 'marketplace',
          },
        }, authContext(bearerToken))
        setAppAssistantContext(result?.context || appAssistantContext)
        setListingAssistantMessages((current) => [...current, {
          role: 'assistant',
          content: result?.reply || 'What would you like to do next?',
          listings: result?.listings || [],
          trades: result?.trades || [],
          shipments: result?.shipments || [],
        }].slice(-12))
        if (result?.intent === 'confirm_action') {
          await Promise.allSettled([
            loadIncomingOffers({ status: 'all' }),
            loadListings({ showLoading: false }),
          ])
          setListingChatTradeTarget(null)
        }
        return
      }
      const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
      const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : ''
      const result = await client.chatWithListingAssistant({
        conversation_id: listingAssistantConversationId,
        messages: listingAssistantConversationId ? [userMessage] : nextMessages,
        context: {
          step: createListingStep,
          category: category || null,
          condition: userCondition || null,
          size: itemSize || null,
          photo_count: createImageSlots.filter(Boolean).length,
          identified_photo_roles: (createImageRoleCheck?.images || []).flatMap((image) => [image.role, ...(image.additional_roles || [])]).filter(Boolean),
          missing_required_photo_roles: createImageRoleCheck?.missing_required || [],
          workflow_stage: ({ collect: 'collecting', confirm: 'ready_for_review' })[listingChatStage] || listingChatStage,
          listing_id: listingChatListing?.id || null,
          brand: listingChatListing?.brand || null,
          title: listingChatListing?.title || itemTitle || null,
          description: listingChatListing?.description || itemDescription || null,
        },
      }, authContext(bearerToken))
      setListingAssistantConversationId(result?.conversation_id || listingAssistantConversationId)
      applyListingAssistantSuggestions(result?.suggestions || {})
      if (result?.stage === 'ready_for_review' && listingChatStage === 'collect') setListingChatStage('confirm')
      if (result?.action === 'create_analyze') {
        await submitCreateListingWithPhotoCheck()
        return
      }
      if (listingChatStage === 'review' && result?.action === 'update' && listingChatListing) {
        const suggestions = result?.suggestions || {}
        const next = {
          ...listingChatListing,
          category: suggestions.category || listingChatListing.category,
          condition: suggestions.condition || listingChatListing.condition,
          size: suggestions.size || listingChatListing.size,
          brand: suggestions.brand || listingChatListing.brand,
          title: suggestions.title || listingChatListing.title,
          description: suggestions.description || listingChatListing.description,
        }
        const updated = await updateListingRemote({
          apiBaseUrl,
          apiKey: clerkEnabled ? '' : apiKey.trim(),
          bearerToken,
          listingId: listingChatListing.id,
          payload: toRemoteListingPayload(next),
        })
        const normalized = fromRemoteListing(updated)
        setListingChatListing(normalized)
        setMyListings((current) => current.map((item) => item.id === normalized.id ? normalized : item))
      }
      if (listingChatStage === 'review' && result?.action === 'publish') {
        await publishChatListing()
        return
      }
      setListingAssistantMessages((current) => [...current, {
        role: 'assistant',
        content: result?.reply || 'I could not prepare a response.',
        suggestions: result?.suggestions || {},
        missing_fields: result?.missing_fields || [],
        quick_replies: result?.quick_replies || [],
      }].slice(-12))
    } catch (err) {
      setListingAssistantError(err?.message ? `I understood your request, but could not save it: ${err.message}` : 'I could not respond right now. Please try again in a moment.')
    } finally {
      setListingAssistantBusy(false)
    }
  }

  async function sendAppAssistantMessage(quickReply) {
    const content = (typeof quickReply === 'string' ? quickReply : appAssistantInput).trim()
    if (!content || appAssistantBusy) return
    const userMessage = { role: 'user', content, message_id: typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `app-${Date.now()}` }
    const nextMessages = [...appAssistantMessages, userMessage].slice(-20)
    setAppAssistantMessages(nextMessages)
    setAppAssistantInput('')
    setAppAssistantBusy(true)
    setAppAssistantError('')
    try {
      const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
      const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : ''
      const result = await client.chatWithAppAssistant({ messages: nextMessages, context: appAssistantContext }, authContext(bearerToken))
      if (result.photo_view?.images?.length) {
        const photos = matchPhotoUrls(result.photo_view, apiBaseUrl || window.location.origin)
        openZoomedListingImage({ src: photos[0], images: photos, alt: result.photo_view.title, disclosureListing: result.photo_view })
      }
      setAppAssistantContext(result.context || appAssistantContext)
      setAppAssistantMessages((current) => [...current, {
        role: 'assistant',
        content: result.navigation === 'create'
          ? "Let's create your listing. Add a few clear photos, and I'll identify the item and guide you through anything else I need."
          : result.reply,
        listings: result.listings || [],
        trades: result.trades || [],
        shipments: result.shipments || [],
        requires_confirmation: !!result.requires_confirmation,
      }].slice(-20))
      const tabMap = { marketplace: 'market', closet: 'portfolio', inbox: 'inbox', profile: 'profile' }
      if (LISTING_AGENT_ENABLED && result.review_listing_id) {
        setAppAssistantNewSessionRequestId(null)
        setAppAssistantReviewListingId(result.review_listing_id)
        setAppAssistantListingFlow(true)
      } else if (result.navigation === 'create') {
        setAppAssistantNewSessionRequestId(`create-${Date.now()}-${Math.random().toString(36).slice(2)}`)
        setAppAssistantReviewListingId(null)
        resetDraft()
        setAppAssistantListingFlow(true)
      } else if (tabMap[result.navigation]) {
        navigateToTab(tabMap[result.navigation])
      }
      if (result.intent === 'confirm_action') {
        await Promise.allSettled([
          loadIncomingOffers({ status: 'all' }),
          loadListings({ showLoading: false }),
        ])
      }
    } catch (err) {
      setAppAssistantError(err?.message || 'I could not complete that request. Please try again.')
    } finally {
      setAppAssistantBusy(false)
    }
  }

  function renderConversationWorkflow(id, onExit, onBusyChange, onTranscript, onPhotoPanel) {
    return <ListingAgentChat key={id} hideComposer onPhotoPanel={onPhotoPanel} onTranscript={onTranscript} initialSessionId={id} apiBaseUrl={apiBaseUrl} apiKey={apiKey} getBearerToken={getBearerToken} clerkEnabled={clerkEnabled} onExit={onExit} onBusyChange={onBusyChange} onOpenPhotos={({ images, title, listing }) => openZoomedListingImage({ src: images[0], images, alt: title, disclosureListing: listing })} />
  }

  function applyListingAssistantSuggestions(suggestions = {}) {
    if (suggestions.category) {
      setCategory(suggestions.category)
      if (itemSize && !sizeOptionsForCategory(suggestions.category).includes(itemSize)) setItemSize('')
    }
    if (suggestions.condition) setUserCondition(suggestions.condition)
    if (suggestions.size) {setItemSize(suggestions.size);setItemSizeDetails(null)}
  }

  function chooseListingAssistantCondition(value) {
    const label = value === 'NewWithTags' ? 'New with tags' : value === 'LikeNew' ? 'Like new' : 'New'
    void sendListingAssistantMessage(label, 'quick_reply')
  }

  function chooseListingAssistantSize(value) {
    void sendListingAssistantMessage(value, 'quick_reply')
  }

  async function reviewChatListing() {
    if (!listingAssistantConversationId) {
      try {
        const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
        const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : ''
        const result = await client.chatWithListingAssistant({
          conversation_id: null,
          messages: [{ role: 'user', content: 'I am ready to review this listing.' }],
          context: { step: 2, category: category || null, condition: userCondition || null, size: itemSize || null, photo_count: createImageSlots.filter(Boolean).length, identified_photo_roles: (createImageRoleCheck?.images || []).flatMap((image) => [image.role, ...(image.additional_roles || [])]).filter(Boolean), missing_required_photo_roles: createImageRoleCheck?.missing_required || [] },
        }, authContext(bearerToken))
        setListingAssistantConversationId(result?.conversation_id || null)
      } catch {
        // Review remains available if the assistant service is temporarily unavailable.
      }
    }
    setListingChatStage('confirm')
    setListingAssistantMessages((current) => [...current, {
      role: 'assistant',
      content: 'Everything looks ready! Please review the summary below. If it looks right, I’ll create your draft and begin the analysis, which can take up to two minutes.',
    }].slice(-12))
  }

  async function publishChatListing() {
    if (!listingChatListing) return
    if (listingChatListing.generatedImages?.length) {
      setShowCreateListingModal(false)
      setAppAssistantListingFlow(false)
      openReviewListing(listingChatListing)
      return
    }
    setCreateListingBusy(true)
    setListingAssistantError('')
    try {
      const next = { ...listingChatListing, status: 'Active', tags: [listingChatListing.condition || 'LikeNew', listingChatListing.brand || 'unknown', 'trade'].filter(Boolean) }
      const updated = await updateListingRemote({
        apiBaseUrl,
        apiKey: clerkEnabled ? '' : apiKey.trim(),
        bearerToken: clerkEnabled && getBearerToken ? await getBearerToken() : null,
        listingId: listingChatListing.id,
        payload: toRemoteListingPayload(next),
      })
      const normalized = fromRemoteListing(updated)
      setListingChatListing(normalized)
      setListingChatStage('published')
      if (listingAssistantConversationId) {
        const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
        const token = clerkEnabled && getBearerToken ? await getBearerToken() : ''
        await client.updateListingAssistantConversation(listingAssistantConversationId, {
          stage: 'published', listing_id: normalized.id,
          context: { listing_id: normalized.id, category: normalized.category, condition: normalized.condition, size: normalized.size, brand: normalized.brand, title: normalized.title, description: normalized.description },
          messages: [{ role: 'assistant', interaction_type: 'workflow', content: 'Your listing is live! I’m checking the marketplace for potential matches now.', metadata: { event: 'listing_published' } }],
        }, authContext(token))
      }
      setListingAssistantMessages((current) => [...current, { role: 'assistant', content: 'Your listing is live! I’m checking the marketplace for potential matches now.' }].slice(-12))
      const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
      let market = await fetchMarketplaceListings({ apiBaseUrl, apiKey: clerkEnabled ? '' : apiKey.trim(), bearerToken, limit: 100, offset: 0 })
      const marketRecords = [...market.items]
      while (market.hasMore && market.nextOffset != null && marketRecords.length < 1000) {
        market = await fetchMarketplaceListings({ apiBaseUrl, apiKey: clerkEnabled ? '' : apiKey.trim(), bearerToken, limit: 100, offset: market.nextOffset })
        marketRecords.push(...market.items)
      }
      const marketItems = marketRecords.map(fromRemoteListing).filter(Boolean)
      setMarketListings(marketItems)
      setMarketListingsHasMore(market.hasMore)
      setMarketListingsNextOffset(market.nextOffset || 0)
      const publishedListing = marketItems.find((item) => item.id === normalized.id)
      const chatMatches = getMarketplaceMatchesForClosetListing(publishedListing || normalized, marketItems)
      setListingChatMatches(chatMatches)
      setListingAssistantMessages((current) => [...current, { role: 'assistant', content: chatMatches.length
        ? `I found ${chatMatches.length} potential ${chatMatches.length === 1 ? 'match' : 'matches'}. Do you like any of them? You can refer to an item by number or title.`
        : 'I did not find a close match yet. Your listing is live, and I’ll keep checking as marketplace inventory changes.' }].slice(-12))
      setMyListings((current) => current.map((item) => item.id === normalized.id ? normalized : item))
    } catch (err) {
      setListingAssistantError(err.message || 'I could not publish the listing. Please try again.')
    } finally {
      setCreateListingBusy(false)
    }
  }

  async function createListingAndRunAsyncAnalysis() {
    if (!clerkEnabled && !apiKey.trim()) {
      setAnalysisError('API key is required.')
      return false
    }
    const imagesForAnalysis = orderedCreateImagesForSave()
    if (imagesForAnalysis.length < 1 || imagesForAnalysis.length > 6) {
      setAnalysisError('Upload 1 to 6 images before continuing.')
      return false
    }
    if (!category) {
      setAnalysisError('Select item category before continuing.')
      return false
    }
    if (!userCondition) {
      setAnalysisError('Select item condition before continuing.')
      return false
    }
    setCreateListingBusy(true)
    setAnalysisError('')
    setSavedListingNotice('')
    try {
      const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
      const uploaded = await uploadListingImages({
        apiBaseUrl,
        apiKey: clerkEnabled ? '' : apiKey.trim(),
        bearerToken,
        images: imagesForAnalysis,
        roleAssignments: createImageRoleCheck?.images || [],
      })
      const uploadedImageUrls = persistableImageUrls((uploaded?.uploaded_images || []).map((entry) => entry?.image_url))
      if (uploadedImageUrls.length < 1) {
        throw new Error('Images were uploaded, but no image URLs were returned.')
      }
      const uploadedImagesReady = await waitForUploadedListingImages(uploadedImageUrls)
      if (!uploadedImagesReady) {
        throw new Error('Images are still processing. Please retry creating the listing in a few seconds.')
      }
      const draftDescription = (itemDescription || '').trim()
      const draftCondition = userCondition || 'LikeNew'
      const draftListing = {
        id: makeId('listing'),
        owner: session.name || 'You',
        title: itemTitle.trim() || draftDescription || 'New listing',
        mode: 'trade',
        category,
        subcategory: validListingSubcategory(category, subcategory) || null,
        brand: 'unknown',
        condition: draftCondition,
        size: itemSize || null,
        sizeDetails: itemSizeDetails,
        estimatedValue: 0,
        city: 'Your area',
        image: uploadedImageUrls[0],
        images: uploadedImageUrls,
        description: draftDescription,
        wants: draftDescription || 'Open to similar-value offers',
        tags: ['Analyzing'],
        sourceItemId: uploaded?.item_id || null,
        analysis: null,
        status: 'Analyzing',
      }
      const created = await createListingRemote({
        apiBaseUrl,
        apiKey: clerkEnabled ? '' : apiKey.trim(),
        bearerToken,
        payload: toRemoteListingPayload(draftListing),
      })
      const normalized = fromRemoteListing(created)
      trackExperience('listing_created', { screen: 'create_listing', entityType: 'listing', entityId: normalized.id, properties: { category, image_count: uploadedImageUrls.length } })
      setMyListings((prev) => [normalized, ...prev])
      if (createListingMode === 'chat' || appAssistantListingFlow) {
        setListingChatListing(normalized)
        setListingChatStage('analyzing')
        if (listingAssistantConversationId) {
          const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey })
          await client.updateListingAssistantConversation(listingAssistantConversationId, {
            stage: 'analyzing', listing_id: normalized.id,
            context: { category, condition: draftCondition, size: itemSize || null, title: normalized.title, listing_id: normalized.id },
            messages: [{ role: 'assistant', interaction_type: 'workflow', content: 'Your draft is saved! I’m now identifying the item, reviewing its condition, researching its market value, and preparing the listing. This can take up to two minutes.', metadata: { event: 'analysis_started', summary: { category, condition: draftCondition, size: itemSize || null, title: normalized.title } } }],
          }, authContext(bearerToken || ''))
        }
        setListingAssistantMessages((current) => [...current, { role: 'assistant', content: 'Your draft is saved! I’m now identifying the item, reviewing its condition, researching its market value, and preparing the listing. This can take up to two minutes.' }].slice(-12))
        scheduleListingRefreshes()
        return normalized
      }
      navigateToTab('portfolio')
      setAnalysisError('')
      showClosetSuccess('Listing created. We’re analyzing your item. You can continue using the app.')
      setShowCreateListingModal(false)
      scheduleListingRefreshes()
      return true
    } catch (err) {
      trackExperience('listing_analysis_failed', { screen: 'create_listing', properties: { error_code: 'listing_creation_failed' } })
      setAnalysisError(err.message || String(err))
      if (createListingMode === 'chat' || appAssistantListingFlow) {
        setListingAssistantError(err.message ? `I couldn't start the listing analysis: ${err.message}` : "I couldn't start the listing analysis. Please try again.")
      }
      setSavedListingNotice('Listing creation failed. Please retry creating the listing.')
      return false
    } finally {
      setCreateListingBusy(false)
    }
  }

  function submitCreateListingWithPhotoCheck() {
    const currentImageCount = createImageSlots.filter(Boolean).length
    if (currentImageCount < 1 || currentImageCount > 6) {
      setAnalysisError('Upload 1 to 6 images before continuing.')
      return
    }
    if (!userCondition) {
      setAnalysisError('Select item condition before continuing.')
      return
    }
    if (createImageRoleBusy) {
      setAppAlert({
        title: 'Photo Check in Progress',
        message: 'We’re still checking your photos. This usually takes only a few seconds.',
        primaryLabel: 'OK',
      })
      return
    }
    const missing = createImageRoleCheck?.missing_required || []
    if (missing.length === 0) {
      createListingAndRunAsyncAnalysis()
      return
    }
    setAppAlert({
      title: 'Required Photos Missing',
      message: `For a stronger analysis, add: ${missing.map((role) => IMAGE_ROLE_LABELS[role] || role).join(', ')}. Continue only if these views are not available for this item.`,
      primaryLabel: 'Continue Anyway',
      onPrimary: () => {
        setAppAlert(null)
        createListingAndRunAsyncAnalysis()
      },
      secondaryLabel: 'Add Photos',
    })
  }

  async function updateListingAndRunAsyncAnalysis(listing, { finalStatus = 'Review', publishAfterAnalysis = false } = {}) {
    if (!listing) return
    const existingImageUrls = persistableImageUrls(editPreviewUrls.length > 0 || images.length > 0
      ? orderedEditExistingImageUrlsForSave()
      : originalListingImageUrls(listing))
    const newImagesForUpload = orderedEditNewImagesForSave()
    if (existingImageUrls.length < 1 && images.length < 1) {
      setAnalysisError('Upload 1 to 6 images before continuing.')
      return
    }

    setAnalysisError('')
    setSavedListingNotice('')
    try {
      const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
      let uploadedImageUrls = []
      if (newImagesForUpload.length > 0) {
        const uploaded = await uploadListingImages({
          apiBaseUrl,
          apiKey: clerkEnabled ? '' : apiKey.trim(),
          bearerToken,
          images: newImagesForUpload,
        })
        uploadedImageUrls = persistableImageUrls((uploaded?.uploaded_images || []).map((entry) => entry?.image_url))
        if (uploadedImageUrls.length !== newImagesForUpload.length) {
          throw new Error('Images were uploaded, but not all image URLs were returned.')
        }
      }
      const imageUrls = mergedEditImageUrlsForSave(existingImageUrls, uploadedImageUrls)
      if (imageUrls.length < 1) throw new Error('Could not resolve listing image URLs.')
      const pending = {
        ...buildEditedListingPayload(listing, {
          image: imageUrls[0],
          images: imageUrls,
          status: 'Analyzing',
          tags: ['Analyzing'],
        }),
        status: 'Analyzing',
        tags: ['Analyzing'],
      }
      const updated = await updateListingRemote({
        apiBaseUrl,
        apiKey: clerkEnabled ? '' : apiKey.trim(),
        bearerToken,
        listingId: listing.id,
        payload: toRemoteListingPayload(pending),
      })
      setMyListings((prev) => prev.map((item) => item.id === listing.id ? fromRemoteListing(updated) : item))
      setEditingListingId(null)
      setModalEditingListing(null)
      setShowCreateListingModal(false)
      navigateToTab('portfolio')
      showClosetSuccess(publishAfterAnalysis
        ? 'Listing changes saved. We’re analyzing your changes before publishing.'
        : 'Listing updated. We’re analyzing your item. You can continue using the app.')
      scheduleListingRefreshes()
    } catch (err) {
      setAnalysisError(err.message || String(err))
      setSavedListingNotice('Listing update failed. Please retry saving the listing.')
    }
  }

  async function loadNotificationHistory(offset) {
    const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey: clerkEnabled ? '' : apiKey.trim() })
    return client.listNotifications(50, authContext(clerkEnabled && getBearerToken ? await getBearerToken() : null), offset)
  }

  async function markHistoryNotificationRead(id) {
    const { client, authContext } = createWebApiClient({ apiBaseUrl, apiKey: clerkEnabled ? '' : apiKey.trim() })
    await client.markNotificationRead(id, authContext(clerkEnabled && getBearerToken ? await getBearerToken() : null))
    setNotifications(previous => previous.map(item => item.id === id ? { ...item, read: true } : item))
  }

  function renderManualPhotoCategory() {
    return <><label>Select item category<select value={category} onChange={e => setCategory(e.target.value)}>
      <option value="">Select category</option><option value="clothes">Clothes</option><option value="shoes">Shoes</option><option value="handbag">Bags</option><option value="accessories">Accessories</option>
    </select></label>{category && (createListingMode === 'chat' || appAssistantListingFlow) && listingAssistantMessages.length === 0 && <div><p>How would you describe the item’s condition?</p>{[['NewWithTags', 'New with tags'], ['New', 'New'], ['LikeNew', 'Like new']].map(([value, label]) => <button key={value} type="button" className="ghost small" onClick={() => chooseListingAssistantCondition(value)}>{label}</button>)}</div>}</>
  }

  async function applyListingPhotoEdit(file) {
    const target = photoEditTarget
    if (target.index < editPreviewUrls.length) {
      const uploaded = await uploadListingImages({ apiBaseUrl, apiKey: clerkEnabled ? '' : apiKey.trim(),
        bearerToken: clerkEnabled && getBearerToken ? await getBearerToken() : null, images: [file] })
      const url = uploaded?.uploaded_images?.[0]?.image_url
      if (!url) throw new Error('Edited image upload failed')
      setEditPreviewUrls(previous => previous.map((value, index) => index === target.index ? url : value))
    } else {
      const pendingIndex = target.index - editPreviewUrls.length
      setImages(previous => previous.map((value, index) => index === pendingIndex ? file : value))
    }
    setAnalysisResult(null)
    setPhotoEditTarget(null)
  }

  async function saveListingEdits(listing) {
    if (!listing) return
    const finalStatus = String(listing.status || 'Review')
    if (editPublishRequiresAnalysis(listing)) {
      updateListingAndRunAsyncAnalysis(listing, { finalStatus, publishAfterAnalysis: false })
      setShowCreateListingModal(false)
      return
    }
    const next = {
      ...buildEditedListingPayload(listing),
      status: finalStatus,
    }
    try {
      const updated = await updateListingRemote({
        apiBaseUrl,
        apiKey: clerkEnabled ? '' : apiKey.trim(),
        bearerToken: clerkEnabled && getBearerToken ? await getBearerToken() : null,
        listingId: listing.id,
        payload: toRemoteListingPayload(next),
      })
      setMyListings((prev) => prev.map((item) => item.id === listing.id ? fromRemoteListing(updated) : item))
      setEditingListingId(null)
      setModalEditingListing(null)
      setShowCreateListingModal(false)
      navigateToTab('portfolio')
      showClosetSuccess('Listing changes saved.')
    } catch (err) {
      setAnalysisError(err.message || String(err))
    }
  }

  async function publishListingToMarketplace(listing, mannequinChoice = null) {
    if (!listing) return
    if (reviewPublishBusy) return
    if (listing.generatedImages?.length && !mannequinChoice) {
      openReviewListing(listing)
      return
    }
    const missingMessage = missingPublishFieldsMessage(listing)
    if (missingMessage) {
      setAnalysisError(missingMessage)
      setSavedListingNotice('')
      return
    }
    setAnalysisError('')
    const next = {
      ...listing,
      mannequinChoice,
      mannequinFeedback: '',
      status: 'Active',
      tags: [
        listing.condition || 'LikeNew',
        listing.brand || 'unknown',
        'trade',
      ].filter(Boolean),
    }
    setReviewPublishBusy(true)
    try {
      const updated = await updateListingRemote({
        apiBaseUrl,
        apiKey: clerkEnabled ? '' : apiKey.trim(),
        bearerToken: clerkEnabled && getBearerToken ? await getBearerToken() : null,
        listingId: listing.id,
        payload: toRemoteListingPayload(next),
      })
      setMyListings((prev) => prev.map((item) => item.id === listing.id ? fromRemoteListing(updated) : item))
      trackExperience('listing_published', { screen: 'review_listing', entityType: 'listing', entityId: listing.id })
      navigateToTab('portfolio')
      showClosetSuccess('Listing published to Marketplace.')
    } catch (err) {
      setAnalysisError(err.message || String(err))
    } finally {
      setReviewPublishBusy(false)
    }
  }

  async function removeListingFromCloset(listing) {
    if (!listing?.id) return
    const confirmed = await confirmListingDelete(listing)
    if (!confirmed) return
    setAnalysisError('')
    setSavedListingNotice('')
    try {
      await deleteListingRemote({
        apiBaseUrl,
        apiKey: clerkEnabled ? '' : apiKey.trim(),
        bearerToken: clerkEnabled && getBearerToken ? await getBearerToken() : null,
        listingId: listing.id,
      })
      setMyListings((prev) => prev.filter((item) => item.id !== listing.id))
      setMarketListings((prev) => prev.filter((item) => item.id !== listing.id))
      showClosetSuccess('Listing removed from your closet.')
    } catch (err) {
      setAnalysisError(err.message || String(err))
    }
  }

  function openCreateListingModal() {
    resetDraft()
    setAppAssistantListingFlow(false)
    setListingModalMode('create')
    setModalEditingListing(null)
    setShowCreateListingModal(true)
    trackExperience('listing_started', { screen: 'create_listing' })
  }

  function openCreateListingFromCloset() {
    navigateToTab('portfolio')
    openCreateListingModal()
  }

  function openEditListingModal(listing, { navigate = true } = {}) {
    const existingImages = Array.isArray(listing.images) && listing.images.length > 0
      ? listing.images
      : [listing.image].filter(Boolean)
    setListingModalMode('edit')
    setModalEditingListing(listing)
    setEditingListingId(listing.id)
    setItemTitle(listing.title || '')
    setItemBrand(listing.brand && listing.brand !== 'unknown' ? listing.brand : '')
    setCategory(listing.category && listing.category !== 'unknown' ? listing.category : '')
    setSubcategory(validListingSubcategory(listing.category, listing.subcategory))
    setUserCondition(listing.condition && listing.condition !== 'n/a' ? listing.condition : '')
    setItemSize(typeof listing.size === 'string' ? listing.size : '')
    setItemSizeDetails(listing.sizeDetails || null)
    setTradeNotes(listing.wants || '')
    setItemDescription(organizeDescriptionParagraphs(
      (meaningfulDescription(listing.description) && !isLegacyGeneratedDescription(listing.description, listing.analysis?.item_profile)
        ? meaningfulDescription(listing.description)
        : '')
        || buildSuggestedDescriptionFromProfile(listing.analysis?.item_profile, listing.condition, listing.brand)
        || '',
    ))
    setAnalysisResult(listing.analysis || null)
    setImages([])
    setEditImageCount(existingImages.length)
    setEditPreviewUrls(existingImages)
    setSelectedEditImageIndex(0)

    setReceiptPromptPending(false)
    setReceiptPromptDismissed(false)
    setAnalysisError('')
    setSavedListingNotice('')
    setShowCreateListingModal(false)
    if (navigate) navigateToRoute('edit_listing', editListingHref(listing.id))
  }

  function openReviewListing(listing) {
    if (!listing?.id) return
    setSelectedReviewListing(listing)
    setReviewListingId(listing.id)
    setAnalysisError('')
    setSavedListingNotice('')
    navigateToRoute('review_listing', reviewListingHref(listing.id))
  }

  useEffect(() => {
    if (activeTab !== 'edit_listing') return
    const listingId = listingIdFromLocation()
    if (!listingId || listingId === editingListingId) return
    const listing = myListings.find((entry) => String(entry.id) === listingId)
    if (listing) openEditListingModal(listing, { navigate: false })
  }, [activeTab, routeRevision, myListings, editingListingId])

  useEffect(() => {
    if (activeTab !== 'trade') return
    const listingId = listingIdFromLocation()
    if (!listingId || listingId === tradeComposerTarget?.id) return
    const listing = allListings.find((entry) => String(entry.id) === listingId)
    if (listing) void openTradeComposer(listing, null, { navigate: false })
  }, [activeTab, routeRevision, allListings, tradeComposerTarget?.id])

  function removeEditListingImageAtIndex(imageIndex) {
    if (imageIndex < editPreviewUrls.length) {
      setEditPreviewUrls((prev) => {
        const next = prev.filter((_, idx) => idx !== imageIndex)
        setEditImageCount(next.length)
        return next
      })
    } else {
      const newImageIndex = imageIndex - editPreviewUrls.length
      setImages((prev) => prev.filter((_, idx) => idx !== newImageIndex))
    }
    setSelectedEditImageIndex((idx) => Math.max(0, idx - (idx >= imageIndex ? 1 : 0)))

  }

  return (
    <div className="shell app-shell">
      {impersonation && (
        <div className="impersonation-banner" role="status">
          <span>Viewing as <strong>{session.name}</strong> ({session.email || session.id})</span>
          <button className="ghost small" type="button" onClick={onExitImpersonation}>Exit user view</button>
        </div>
      )}
      <div className="topbar">
        <div className="topbar-copy">
          <div className="app-brand-row">
            <a className="app-brandmark" href={tabHref('portfolio')} onClick={(event) => navigateTabLink(event, 'portfolio', navigateToTab)} aria-label="Jouft — My Closet">
              <div className="brand-logo-lockup">
                <span className="brand-logo-caption">TRADE · ELEVATE · BELONG.</span>
                <span className="auth-brand-wordmark">
                  <img className="app-brand-logo" src={jouftLogo} alt="JOUFT" />
                  <sup className="auth-brand-trademark" aria-label="trademark">™</sup>
                </span>
              </div>
            </a>
            <div className="app-brand-links" aria-label="Primary app sections">
              <a href={tabHref('market')} onClick={(event) => navigateTabLink(event, 'market', navigateToTab)} className={activeTab === 'market' ? 'app-brand-link active' : 'app-brand-link'}>Marketplace</a>
              <a href={tabHref('portfolio')} onClick={(event) => navigateTabLink(event, 'portfolio', navigateToTab)} className={activeTab === 'portfolio' ? 'app-brand-link active' : 'app-brand-link'}>My Closet</a>
              <a href={tabHref('inbox')} onClick={(event) => navigateTabLink(event, 'inbox', navigateToTab)} className={activeTab === 'inbox' ? 'app-brand-link active' : 'app-brand-link'}>Trades</a>
              <a href={tabHref('profile')} onClick={(event) => navigateTabLink(event, 'profile', navigateToTab)} className={activeTab === 'profile' || activeTab === 'profile_setup' ? 'app-brand-link active' : 'app-brand-link'}>Profile</a>
              {hasAdminRole && !impersonation && <a href={tabHref('style_recommendations')} onClick={event => navigateTabLink(event, 'style_recommendations', navigateToTab)} className={activeTab === 'style_recommendations' ? 'app-brand-link active' : 'app-brand-link'}>Style Recommendations</a>}
            </div>
          </div>
        </div>
        <div className="topbar-actions">
          {!clerkEnabled && <label className="inline-field"><span>API Key</span><input value={apiKey} onChange={(e) => setApiKey(e.target.value)} /></label>}
          {clerkEnabled ? (
            <>
              <div className="notification-center">
                <button
                  className={`notification-bell${unreadNotificationCount > 0 ? ' has-unread' : ''}`}
                  type="button"
                  onClick={openNotificationCenter}
                  aria-label={`Notifications${unreadNotificationCount > 0 ? `, ${unreadNotificationCount} unread` : ''}`}
                >
                  <FiBell aria-hidden="true" />
                  {unreadNotificationCount > 0 && (
                    <span className="notification-count">{unreadNotificationCount > 99 ? '99+' : unreadNotificationCount}</span>
                  )}
                </button>
                {notificationPanelOpen && (
                  <div className="notification-panel" role="dialog" aria-label="Notifications">
                    <div className="notification-panel-head">
                      <strong>Notifications</strong>
                      <button className="ghost small" type="button" onClick={() => navigateToTab('notifications')}>View all</button>
                    </div>
                    {notifications.length === 0 ? (
                      <p className="notification-empty">No notifications yet.</p>
                    ) : (
                      <div className="notification-list">
                        {notifications.map((notification) => (
                          <button
                            key={notification.id}
                            className={`notification-item notification-${notification.type}`}
                            type="button"
                            onClick={() => openNotificationAction(notification)}
                          >
                            <span>{notification.title}</span>
                            {notification.body && <small>{notification.body}</small>}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
              <div className="account-menu" ref={accountMenuRef}>
                <button className="account-menu-button" type="button" onClick={() => {
                  setAccountMenuOpen((open) => !open)
                  setNotificationPanelOpen(false)
                }} aria-label="User account" aria-expanded={accountMenuOpen} aria-controls="user-account-menu">
                  {String(profileData?.firstName || profileData?.name || session?.name || profileData?.email || session?.email || 'J').trim().charAt(0).toUpperCase()}
                </button>
                {accountMenuOpen && <nav id="user-account-menu" className="account-menu-dropdown" aria-label="User account options">
                  <button type="button" onClick={() => { setProfileSection('general'); navigateToTab('profile') }}>My Profile</button>
                  <button type="button" onClick={() => navigateToTab('notifications')}>Notifications</button>
                  <a href="/support" onClick={() => setAccountMenuOpen(false)}>Support</a>
                  <button type="button" className="account-sign-out" onClick={() => { setAccountMenuOpen(false); onLogout?.() }}>Sign Out</button>
                </nav>}
              </div>
            </>
          ) : <button className="ghost" onClick={onLogout}>Log out</button>}
        </div>
      </div>

      {transientNotice && (
        <div key={transientNotice.id} className="transient-notice-bar" role="status" aria-live="polite">
          {transientNotice.message}
        </div>
      )}

      {!appAlert && !shippingPurchaseDialog && <ActivityBanner banner={activityBanners[0]} count={activityBanners.length} onDismiss={() => setActivityBanners(dismissActivityBanner)} onView={() => { const banner = activityBanners[0]; setActivityBanners(dismissActivityBanner); if (banner?.notification) openNotificationAction(banner.notification); else if (banner?.action) navigateToTab(banner.action); }} />}

      {shippingPurchaseDialog && <ShippingPurchaseDialog key={shippingPurchaseDialog.quote?.rate_id} processing={shippingPurchaseDialog.processing} success={shippingPurchaseDialog.success} onDone={() => setShippingPurchaseDialog(null)} onDownload={() => { const shipment = shippingPurchaseDialog.success.shipment; setShippingPurchaseDialog(null); openShippingLabel(shipment) }} quote={shippingPurchaseDialog.quote} replacement={shippingPurchaseDialog.replacement} paymentMethods={shippingPurchaseDialog.paymentMethods} onDecision={confirmed => {
        const resolve = shippingPurchaseDialog.resolve
        if (shippingPurchaseDialog.processing) return
        setShippingPurchaseDialog(confirmed?.paymentMethodId ? { ...shippingPurchaseDialog, processing: true } : null)
        resolve(confirmed)
      }} />}

      {appAlert && (
        <div className="app-alert-overlay" role="presentation" onClick={() => {
          const onSecondary = appAlert.onSecondary
          setAppAlert(null)
          if (typeof onSecondary === 'function') onSecondary()
        }}>
          <section className="app-alert-card" role="dialog" aria-modal="true" aria-labelledby="app-alert-title" onClick={(event) => event.stopPropagation()}>
            <p className="eyebrow">JOUFT</p>
            <h3 id="app-alert-title">{appAlert.title}</h3>
            <p>{appAlert.message}</p>
            <div className="button-row app-alert-actions">
              {appAlert.secondaryLabel && (
                <button className="ghost" type="button" onClick={() => {
                  const onSecondary = appAlert.onSecondary
                  setAppAlert(null)
                  if (typeof onSecondary === 'function') onSecondary()
                }}>{appAlert.secondaryLabel}</button>
              )}
              {appAlert.primaryLabel && (
                <button className="primary" type="button" onClick={() => (typeof appAlert.onPrimary === 'function' ? appAlert.onPrimary() : setAppAlert(null))}>
                  {appAlert.primaryLabel}
                </button>
              )}
            </div>
          </section>
        </div>
      )}

      {selectedShippingLabel && (
        <div className="shipping-label-overlay" role="presentation" onClick={() => setSelectedShippingLabel(null)}>
          <section className="shipping-label-card" role="dialog" aria-modal="true" aria-labelledby="shipping-label-title" onClick={(event) => event.stopPropagation()}>
            <div className="shipping-label-head">
              <div>
                <p className="eyebrow">Shipping Label</p>
                <h3 id="shipping-label-title">{selectedShippingLabel.carrier} {selectedShippingLabel.serviceLevel}</h3>
                {selectedShippingLabel.trackingNumber ? (
                  <p className="tiny-note">Tracking: {selectedShippingLabel.trackingNumber}</p>
                ) : null}
                <p className="tiny-note">Status: {selectedShippingLabel.trackingStatus || 'Tracking pending'}</p>
                {selectedShippingLabel.trackingDetails ? (
                  <p className="tiny-note">{selectedShippingLabel.trackingDetails}</p>
                ) : null}
                {selectedShippingLabel.trackingEta ? (
                  <p className="tiny-note">Estimated delivery: {selectedShippingLabel.trackingEta}</p>
                ) : null}
              </div>
              <button className="ghost small" type="button" onClick={() => setSelectedShippingLabel(null)}>Close</button>
            </div>
            <div className="shipping-label-frame">
              <iframe title="Shipping label preview" src={selectedShippingLabel.url} />
            </div>
            <div className="button-row shipping-label-actions">
              <a className="ghost small" href={selectedShippingLabel.url} target="_blank" rel="noreferrer">Open externally</a>
              <a className="primary small" href={selectedShippingLabel.url} target="_blank" rel="noreferrer">Download</a>
            </div>
          </section>
        </div>
      )}

      {showFreshListingsStrip && activeTab !== 'profile' && activeTab !== 'profile_setup' && latestActiveListings.length > 0 && (
      <section className="panel latest-hero">
        <div className="panel-header" style={{ marginBottom: 8 }}>
          <div>
            <p className="eyebrow">Latest Marketplace</p>
            <h2 style={{ marginTop: 4 }}>Fresh active listings</h2>
          </div>
          <div className="button-row">
            <button className="ghost small" type="button" onClick={() => navigateToTab('market')}>View Marketplace</button>
          </div>
        </div>
        <div className="latest-rail">
          {latestActiveListings.map((item) => {
            const thumb = (Array.isArray(item.images) && item.images.length > 0) ? item.images[0] : item.image
            return (
              <button key={`latest-${item.id}`} type="button" className="latest-card" onClick={() => navigateToTab('market')}>
                <div className="latest-thumb" aria-hidden="true">
                  {thumb ? (
                    <img src={thumb} alt="" />
                  ) : (
                    <div className="listing-image-fallback">Image unavailable</div>
                  )}
                </div>
                <div className="latest-meta">
                  <h3 className="editorial-title latest-title">{item.title || 'Untitled listing'}</h3>
                  <p className="editorial-byline">BY {ownerFirstName(item.owner, 'Member')}</p>
                  {item.estimatedValue != null && <p className="editorial-meta">{itemMoney(item.estimatedValue)}</p>}
                </div>
              </button>
            )
          })}
        </div>
      </section>
      )}

      {activeTab === 'profile_setup' && (
        <main className="content profile-setup-page" style={{ marginTop: 12 }}>
          <section className="profile-setup-shell">
            <div className="profile-setup-head">
              <div>
                <p className="eyebrow">Profile setup</p>
                <h3 id="profile-setup-title">
                  {profileSetupStep === 1 && 'Step 1 - Address'}
                  {profileSetupStep === 2 && 'Your Browse Profile'}
                  {profileSetupStep === 3 && 'Describe Your Style'}
                  {profileSetupStep === 4 && 'What Brings You to JOUFT?'}
                  {profileSetupStep === 5 && 'Subscription & Payment'}
                </h3>
              </div>
              <div className="profile-setup-progress">
                {Array.from({ length: PROFILE_SETUP_TOTAL_STEPS }, (_, idx) => (
                  <span key={`profile-setup-step-${idx + 1}`} className={profileSetupStep >= idx + 1 ? 'active' : ''} />
                ))}
              </div>
            </div>

            {profileSetupStep === 1 && (
              <div className="profile-setup-body">
                <div className="profile-setup-field-group">
                  <p className="eyebrow">Account</p>
                  <div className="field-grid two">
                    <label>
                      <span>First Name</span>
                      <input
                        value={profileQuiz.first_name || ''}
                        onChange={(e) => {
                          profileSetupDirtyRef.current = true
                          setProfileQuiz((p) => ({ ...p, first_name: e.target.value }))
                        }}
                        required
                      />
                    </label>
                    <label>
                      <span>Last Name</span>
                      <input
                        value={profileQuiz.last_name || ''}
                        onChange={(e) => {
                          profileSetupDirtyRef.current = true
                          setProfileQuiz((p) => ({ ...p, last_name: e.target.value }))
                        }}
                        required
                      />
                    </label>
                    <label>
                      <span>Username</span>
                      <input value={profileQuiz.username || defaultUsername(profileQuiz.first_name, profileQuiz.last_name)}
                        onChange={(e) => { profileSetupDirtyRef.current = true; setProfileQuiz(p => ({ ...p, username: e.target.value.replace(/^@/, '').toLowerCase() })) }}
                        placeholder="first_name_last_name" maxLength={40} pattern="[a-z0-9_]+" autoCapitalize="none" autoComplete="nickname" />
                      <small>Your public @handle on listings. Letters, numbers, and underscores only.</small>
                    </label>
                    <label>
                      <span>Email Address</span>
                      <input
                        type="email"
                        value={profileQuiz.email || ''}
                        onChange={(e) => {
                          profileSetupDirtyRef.current = true
                          setProfileQuiz((p) => ({ ...p, email: e.target.value }))
                        }}
                        required
                      />
                    </label>
                    <BirthdaySelect
                      value={profileQuiz.birthday || ''}
                      invalid={Boolean(profileSaveMsg && !isAdultBirthday(profileQuiz.birthday))}
                      onChange={(birthday) => {
                        profileSetupDirtyRef.current = true
                        setProfileQuiz((p) => ({ ...p, birthday }))
                      }}
                    />
                    <label>
                      <span>Gender</span>
                      <select
                        value={profileQuiz.gender || ''}
                        onChange={(e) => {
                          profileSetupDirtyRef.current = true
                          const nextGender = e.target.value
                          setProfileQuiz(p => withProfileGender(p, nextGender))
                        }}
                      >
                        <option value="">Select gender</option>
                        <option value="female">Female</option>
                        <option value="male">Male</option>
                        <option value="other">Other</option>
                      </select>
                    </label>
                  </div>
                </div>

                <div className="profile-setup-field-group">
                  <p className="eyebrow">Shipping Address</p><p>{SHIPPING_REGION_NOTICE}</p>
                  <div className="field-grid two">
                    <label className="profile-setup-address-wide">
                      <span>Shipping Full Name</span>
                      <input value={primaryProfileAddress.full_name || ''} onChange={(e) => updatePrimaryShippingAddress({ full_name: e.target.value })} />
                    </label>
                    <label className="profile-setup-address-wide">
                      <span>Address Line 1</span>
                      <input value={primaryProfileAddress.address_line1 || ''} onChange={(e) => updatePrimaryShippingAddress({ address_line1: e.target.value })} />
                    </label>
                    <label className="profile-setup-address-wide">
                      <span>Address Line 2 (Optional)</span>
                      <input value={primaryProfileAddress.address_line2 || ''} onChange={(e) => updatePrimaryShippingAddress({ address_line2: e.target.value })} />
                    </label>
                    <label>
                      <span>City</span>
                      <input value={primaryProfileAddress.city || ''} onChange={(e) => updatePrimaryShippingAddress({ city: e.target.value })} />
                    </label>
                    <label>
                      <span>State</span>
                      <select value={primaryProfileAddress.state || ''} onChange={(e) => updatePrimaryShippingAddress({ state: e.target.value })}><option value="">Select state</option>{CONTIGUOUS_US_STATES.map(state => <option key={state} value={state}>{state}</option>)}</select>
                    </label>
                    <label>
                      <span>Postal Code</span>
                      <input value={primaryProfileAddress.postal_code || ''} onChange={(e) => updatePrimaryShippingAddress({ postal_code: e.target.value })} />
                    </label>
                    <label>
                      <span>Country</span>
                      <select value={primaryProfileAddress.country || 'US'} onChange={(e) => updatePrimaryShippingAddress({ country: e.target.value })}>{primaryProfileAddress.country && primaryProfileAddress.country !== 'US' && <option value={primaryProfileAddress.country} disabled>Unsupported country — select United States</option>}<option value="US">United States</option></select>
                    </label>
                  </div>
                </div>
              </div>
            )}

            {profileSetupStep === 2 && (
              <div className="profile-setup-body">
                <div className="profile-setup-guidance">
                  <strong>Discover more in your Marketplace</strong>
                  <p>Select all sizes you comfortably wear and multiple categories you enjoy. Sizing varies by brand and fit—broader preferences can help you discover more items.</p>
                </div>
                <div className="profile-setup-size-grid">
                  <div>
                    <span className="tiny-note">Tops Size</span>
                    <div className="tag-row">
                      {profileApparelSizeOptions.map((s) => {
                        const selected = Array.isArray(profileQuiz.tops_size) && profileQuiz.tops_size.includes(s)
                        return <button key={`setup-tops-${s}`} type="button" className={selected ? 'pill' : 'ghost small'} onClick={() => toggleProfileArrayField('tops_size', s)}>{s}</button>
                      })}
                    </div>
                  </div>
                  {(
                    <div>
                      <span className="tiny-note">Dresses Size</span>
                      <div className="tag-row">
                        {profileApparelSizeOptions.map((s) => {
                          const selected = Array.isArray(profileQuiz.dresses_size) && profileQuiz.dresses_size.includes(s)
                          return <button key={`setup-dresses-${s}`} type="button" className={selected ? 'pill' : 'ghost small'} onClick={() => toggleProfileArrayField('dresses_size', s)}>{s}</button>
                        })}
                      </div>
                    </div>
                  )}
                  <div>
                    <span className="tiny-note">Bottoms Size</span>
                    <div className="tag-row">
                      {profileApparelSizeOptions.map((s) => {
                        const selected = Array.isArray(profileQuiz.bottoms_size) && profileQuiz.bottoms_size.includes(s)
                        return <button key={`setup-bottoms-${s}`} type="button" className={selected ? 'pill' : 'ghost small'} onClick={() => toggleProfileArrayField('bottoms_size', s)}>{s}</button>
                      })}
                    </div>
                  </div>
                  <ProfileSizeSelect label="Shoe sizes" options={profileShoeSizeOptions} value={profileQuiz.shoes_size} onChange={value=>setProfileQuiz(p=>({...p,shoes_size:value}))} />
                  <div>
                    <span className="tiny-note">Browse Categories</span>
                    <div className="tag-row">
                      {profileCategoryOptions.map((c) => {
                        const selected = profileQuiz.category_preferences.includes(c)
                        return <button key={`setup-category-${c}`} type="button" className={selected ? 'pill' : 'ghost small'} onClick={() => toggleProfileArrayField('category_preferences', c)}>{c}</button>
                      })}
                    </div>
                  </div>
                </div>
              </div>
            )}

            {profileSetupStep === 3 && (
              <div className="profile-setup-body">
                <div className="profile-style-card-grid">
                  {STYLE_DESCRIPTOR_OPTIONS.map((style) => {
                    const selected = profileQuiz.style_descriptors.includes(style.value)
                    return (
                      <button
                        key={style.value}
                        type="button"
                        className={selected ? 'profile-style-card active' : 'profile-style-card'}
                        onClick={() => toggleProfileArrayField('style_descriptors', style.value, 3)}
                      >
                        <span className={`profile-style-visual ${style.className}`} aria-hidden="true" />
                        <strong>{style.value}</strong>
                        <span>{style.description}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {profileSetupStep === 4 && (
              <div className="profile-setup-body">
                <p className="tiny-note">Choose one or two reasons from the updated options below.</p>
                <div className="profile-goal-grid">
                  {JOUFT_GOAL_OPTIONS.map((goal) => {
                    const selected = profileQuiz.jouft_goals.includes(goal)
                    return (
                      <button
                        key={goal}
                        type="button"
                        className={selected ? 'pill' : 'ghost small'}
                        onClick={() => toggleProfileArrayField('jouft_goals', goal, 2)}
                      >
                        {goal}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            {profileSetupStep === 5 && (
              <div className="profile-setup-body">
                <p className="tiny-note">Choose a plan to start using JOUFT. Payment details are only required for paid plans.</p>
                <div className="billing-cycle-toggle">
                  <button
                    className={selectedBillingCycle === 'monthly' ? 'nav-item active' : 'nav-item'}
                    type="button"
                    onClick={() => {
                      profileSetupDirtyRef.current = true
                      setProfileQuiz((p) => ({ ...p, subscription_billing_cycle: 'monthly' }))
                    }}
                  >
                    Monthly Billing
                  </button>
                  <button
                    className={selectedBillingCycle === 'annual' ? 'nav-item active' : 'nav-item'}
                    type="button"
                    onClick={() => {
                      profileSetupDirtyRef.current = true
                      setProfileQuiz((p) => ({ ...p, subscription_billing_cycle: 'annual' }))
                    }}
                  >
                    Annual Billing (10% Off)
                  </button>
                </div>
                <div className="subscription-plan-grid">
                  {SUBSCRIPTION_PLANS.map((plan) => {
                    const isSelected = selectedSubscriptionPlanId === plan.id
                    const annualTotal = Math.round(plan.monthlyPrice * 12 * 0.9)
                    const annualMonthlyEquivalent = annualTotal / 12
                    const priceLabel = plan.monthlyPrice <= 0
                      ? 'Free'
                      : selectedBillingCycle === 'annual'
                      ? `$${annualTotal}/year ($${annualMonthlyEquivalent.toFixed(2)}/month)`
                      : `$${plan.monthlyPrice}/month`
                    return (
                      <button
                        key={`setup-plan-${plan.id}`}
                        type="button"
                        className={isSelected ? 'subscription-plan-card active' : 'subscription-plan-card'}
                        onClick={() => {
                          profileSetupDirtyRef.current = true
                          setProfileQuiz((p) => ({ ...p, subscription_plan: plan.id, subscription_status: '' }))
                        }}
                      >
                        <span className="subscription-plan-name">{plan.name}</span>
                        <strong className="subscription-plan-price">{priceLabel}</strong>
                        <span className="subscription-plan-limit">{plan.description}</span>
                      </button>
                    )
                  })}
                </div>
                <div style={{ marginTop: 16 }}>
                  {selectedSubscriptionPlanIsPaid ? (
                    <>
                      <p className="eyebrow" style={{ marginBottom: 8 }}>Payment Method</p>
                      <span className="tiny-note">Payments are managed by Stripe. JOUFT does not store raw card numbers.</span>
                      <div className="button-row" style={{ marginBottom: 8 }}>
                        <button className="ghost small" type="button" onClick={() => setShowStripePaymentModal(true)}>
                          + Add Payment Method
                        </button>
                        <button
                          className="ghost small"
                          type="button"
                          disabled={paymentSyncBusy}
                          onClick={async () => {
                            setPaymentSyncBusy(true)
                            try {
                              const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
                              const synced = await syncStripePaymentMethodsRemote({
                                apiBaseUrl,
                                apiKey: clerkEnabled ? '' : apiKey.trim(),
                                bearerToken,
                              })
                              applyPaymentMethods(synced)
                              setPaymentActionMsg('Payment methods synced.')
                              setPaymentLoadError('')
                            } catch (err) {
                              setPaymentLoadError(err?.message || 'Failed to sync payment methods.')
                            } finally {
                              setPaymentSyncBusy(false)
                            }
                          }}
                        >
                          {paymentSyncBusy ? 'Syncing...' : 'Sync From Stripe'}
                        </button>
                      </div>
                      {paymentActionMsg && <span role="status" aria-live="polite" className="tiny-note" style={{ color: '#067647' }}>{paymentActionMsg}</span>}
                      {paymentLoadError && <span className="tiny-note" style={{ color: '#b42318' }}>{paymentLoadError}</span>}
                      {paymentMethods.length === 0 ? (
                        <p className="tiny-note">Add a payment method before activating your subscription.</p>
                      ) : (
                        <div style={{ display: 'grid', gap: 8 }}>
                          {paymentMethods.map((method) => {
                            const selectedForSubscription = selectedSubscriptionPlanIsPaid && method.payment_method_id === selectedSubscriptionPaymentMethodId
                            return (
                              <button
                                key={`setup-payment-${method.payment_method_id}`}
                                type="button"
                                className={selectedForSubscription ? 'subscription-plan-card active' : 'subscription-plan-card'}
                                disabled={method.is_valid === false}
                                onClick={() => setSelectedSubscriptionPaymentMethodId(method.payment_method_id)}
                                style={{ textAlign: 'left' }}
                              >
                                <span className="subscription-plan-name">{method.label || method.method_type || 'Payment method'}{method.is_valid === false ? ' — Unavailable. Add another card.' : ''}</span>
                                <span className="tiny-note">
                                  {method.provider}{method.is_default ? ' • Default' : ''}{selectedForSubscription ? ' • Selected for subscription' : ''}
                                </span>
                                {(method.last4 || method.email) && (
                                  <span className="tiny-note">{method.last4 ? `•••• ${method.last4}` : method.email}</span>
                                )}
                              </button>
                            )
                          })}
                        </div>
                      )}
                    </>
                  ) : (
                    <p className="tiny-note">Your Free plan does not require a card. Saved cards can be used for shipping.</p>
                  )}
                </div>
              </div>
            )}

            <div className="profile-setup-actions">
              <div className="button-row" style={{ margin: 0 }}>
                <button className="ghost small" type="button" disabled={profileSetupStep === 1} onClick={() => setProfileSetupStep((step) => Math.max(1, step - 1))}>Back</button>
                {profileSetupStep < PROFILE_SETUP_TOTAL_STEPS ? (
                  <button
                    className="primary"
                    type="button"
                    onClick={() => {
                      const error = currentProfileSetupStepError(profileSetupStep)
                      if (error) {
                        setProfileSaveMsg(error)
                        return
                      }
                      setProfileSaveMsg('')
                      setProfileSetupStep((step) => Math.min(PROFILE_SETUP_TOTAL_STEPS, step + 1))
                    }}
                  >
                    Next
                  </button>
                ) : (
                  <button
                    className="primary"
                    type="button"
                    onClick={async () => {
                      try {
                        const error = currentProfileSetupStepError(PROFILE_SETUP_TOTAL_STEPS)
                        if (error) {
                          setProfileSaveMsg(error)
                          return
                        }
                        await saveProfileQuiz()
                        const activated = await activateSelectedSubscription()
                        if (!activated) return
                        profileSetupDirtyRef.current = false
                        setProfileSetupRequired(false)
                        setAppAlert({
                          title: selectedSubscriptionPlanIsPaid ? 'Subscription Active' : 'Free Plan Active',
                          message: selectedSubscriptionPlanIsPaid
                            ? 'Payment processed successfully. Your JOUFT subscription is active.'
                            : 'Your free JOUFT plan is active.',
                          primaryLabel: 'Continue',
                        })
                        navigateToRoute('market', tabHref('market'), { profileSetupComplete: true })
                      } catch (err) {
                        setProfileSetupStep(PROFILE_SETUP_TOTAL_STEPS)
                        setProfileSaveMsg(err.message || 'Payment was not processed. Please update your payment details.')
                      }
                    }}
                  >
                    Finish
                  </button>
                )}
              </div>
            </div>
            {profileSaveMsg && (
              <div className="profile-setup-error" role="alert" tabIndex={-1} ref={profileSetupAlertRef}>
                <strong>Please check your details</strong>
                <p>{profileSaveMsg}</p>
              </div>
            )}
          </section>
        </main>
      )}

      {activeTab === 'profile' ? (
        <main className="content" style={{ marginTop: 12 }}>
          <section className="panel" key={`profile-tab-${profileTabReloadKey}`}>
            <div style={{ maxWidth: 980 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
		                <h3 className="profile-tab-heading">Profile</h3>
              </div>
              {profileTabReloading ? (
                <div className="loading-panel" role="status" aria-live="polite">
                  <span className="spinner" aria-hidden="true" />
                  <h3>Reloading profile...</h3>
                  <p>We are refreshing your saved profile details.</p>
                </div>
              ) : (
              <>
              <div className="profile-settings-layout">
                <aside className="profile-nav" style={{ border: '1px solid var(--line)', borderRadius: 12, padding: 10, alignSelf: 'start' }}>
                  <button className={profileSection === 'general' ? 'nav-item active' : 'nav-item'} type="button" onClick={() => changeProfileSection('general')}>Account</button>
                  {clerkEnabled && <button className={profileSection === 'security' ? 'nav-item active' : 'nav-item'} type="button" onClick={() => changeProfileSection('security')}>Security</button>}
                  <button className={profileSection === 'style' ? 'nav-item active' : 'nav-item'} type="button" onClick={() => changeProfileSection('style')}>Style</button>
                  <button className={profileSection === 'subscription' ? 'nav-item active' : 'nav-item'} type="button" onClick={() => changeProfileSection('subscription')}>Subscription</button>
                  <button className={profileSection === 'transactions' ? 'nav-item active' : 'nav-item'} type="button" onClick={() => {setPaymentsView('methods');changeProfileSection('transactions')}}>Payments</button>
                  <button className={profileSection === 'shipping' ? 'nav-item active' : 'nav-item'} type="button" onClick={() => changeProfileSection('shipping')}>Shipping</button>
                </aside>
	                <div>
                  <h4>{PROFILE_SECTION_INFO[profileSection]?.[0]}</h4><p className="tiny-note">{PROFILE_SECTION_INFO[profileSection]?.[1]}</p>
                  {profileHydrationError && <p className="error-text">{profileHydrationError}</p>}
                  {profileSection === 'general' && (
                    <div className="field-grid two">
                      <label>
                        <span>First Name</span>
                        <input
                          value={profileQuiz.first_name || ''}
                          onChange={(e) => setProfileQuiz((p) => ({ ...p, first_name: e.target.value }))}
                          placeholder="First name"
                        />
                      </label>
                      <label>
                        <span>Last Name</span>
                        <input
                          value={profileQuiz.last_name || ''}
                          onChange={(e) => setProfileQuiz((p) => ({ ...p, last_name: e.target.value }))}
                          placeholder="Last name"
                        />
                      </label>
                      <label>
                      <span>Username</span>
                      <input value={profileQuiz.username || defaultUsername(profileQuiz.first_name, profileQuiz.last_name)}
                        onChange={(e) => { profileSetupDirtyRef.current = true; setProfileQuiz(p => ({ ...p, username: e.target.value.replace(/^@/, '').toLowerCase() })) }}
                        placeholder="first_name_last_name" maxLength={40} pattern="[a-z0-9_]+" autoCapitalize="none" autoComplete="nickname" />
                      <small>Your public @handle on listings. Letters, numbers, and underscores only.</small>
                    </label>
                      <label>
                        <span>Contact email</span>
                        <input
                          type="email"
                          value={profileQuiz.email || ''}
                          onChange={(e) => setProfileQuiz((p) => ({ ...p, email: e.target.value }))}
                          placeholder="email@example.com"
                        /><small>For account communications. Your verified sign-in email is managed separately in Security.</small>
                      </label>
                      <label>
                        <span>Phone (optional)</span>
                        <input
                          type="tel"
                          value={profileQuiz.shipping_phone || ''}
                          onChange={(e) => setProfileQuiz((p) => ({ ...p, shipping_phone: e.target.value }))}
                          placeholder="Phone number"
                        /><small>Used to contact you about shipping.</small>
                      </label>
                      <label><span>Birthday</span><input type="date" value={profileQuiz.birthday||''} onChange={e=>setProfileQuiz(p=>({...p,birthday:e.target.value}))}/><small>Used to confirm you are at least 18. Not shown on listings.</small></label>
                    </div>
                  )}
                  {profileSection === 'general' && <EmailUpdatesPreference key={session?.id || session?.email || 'anonymous'} apiBaseUrl={apiBaseUrl}
                    apiKey={apiKey} clerkEnabled={clerkEnabled} getBearerToken={getBearerToken}
                    preference={emailPreference} onPreferenceChange={setEmailPreference} disabled={profileSaving} />}
                  {profileSection === 'security' && clerkEnabled && (
                    <div className="account-security">
                      <p className="eyebrow">Login & Security</p>
                      <div className="identity-summary">
                        <div>
                          <span className="tiny-note">Verified sign-in email</span>
                          <strong>{profileData?.email || 'Not available'}</strong>
                        </div>
                        <span className={profileData?.emailVerified ? 'identity-status' : 'identity-status pending'}>{profileData?.emailVerified ? 'Verified' : 'Verification required'}</span>
                      </div>
                      <form className="security-form" onSubmit={async (event) => {
                        event.preventDefault()
                        setProfileSaveMsg('')
                        const validationError = passwordValidationError(securityNewPassword)
                        if (validationError) return setProfileSaveMsg(validationError)
                        if (securityNewPassword !== securityConfirmPassword) return setProfileSaveMsg('New passwords do not match.')
                        setSecurityBusy(true)
                        try {
                          await accountActions?.changePassword({ currentPassword: securityCurrentPassword, newPassword: securityNewPassword })
                          setSecurityCurrentPassword('')
                          setSecurityNewPassword('')
                          setSecurityConfirmPassword('')
                          setProfileSaveMsg('Password updated. Other sessions have been signed out.')
                        } catch (err) {
                          setProfileSaveMsg(err?.errors?.[0]?.longMessage || err?.errors?.[0]?.message || err.message || 'Password could not be updated.')
                        } finally {
                          setSecurityBusy(false)
                        }
                      }}>
                        <h4>Change password</h4>
                        <label><span>Current Password</span><input type="password" autoComplete="current-password" value={securityCurrentPassword} onChange={(event) => setSecurityCurrentPassword(event.target.value)} required /></label>
                        <label><span>New Password</span><input type="password" autoComplete="new-password" value={securityNewPassword} onChange={(event) => setSecurityNewPassword(event.target.value)} required /></label>
                        <label><span>Confirm New Password</span><input type="password" autoComplete="new-password" value={securityConfirmPassword} onChange={(event) => setSecurityConfirmPassword(event.target.value)} required /></label>
                        <button className="primary" type="submit" disabled={securityBusy}>{securityBusy ? 'Updating...' : 'Update Password'}</button>
                      </form>
                      {profileSaveMsg && <p className="tiny-note" role="status">{profileSaveMsg}</p>}
                    </div>
                  )}
                  {profileSection === 'style' && (
                    <div style={{ marginTop: 4 }}>
                      <p className="eyebrow" style={{ marginBottom: 8 }}>Style Preferences</p>
                      <p className="tiny-note">Select all sizes you comfortably wear. Sizing varies by brand and fit, so choosing multiple sizes can help you discover more Marketplace items.</p>
                      <div className="field-grid">
                        <label>
                          <span>Gender</span>
                          <select
                            value={profileQuiz.gender || ''}
                            onChange={(e) => {
                              const nextGender = e.target.value
                              setProfileQuiz(p => withProfileGender(p, nextGender))
                            }}
                          >
                            <option value="">Select gender</option>
                            <option value="female">Female</option>
                            <option value="male">Male</option>
                            <option value="other">Other</option>
                          </select>
                        </label>
                        <ProfileSizeSelect label="Tops sizes" options={profileApparelSizeOptions} value={profileQuiz.tops_size} onChange={value=>setProfileQuiz(p=>({...p,tops_size:value}))} />
                        <ProfileSizeSelect label="Dress sizes" options={profileApparelSizeOptions} value={profileQuiz.dresses_size} onChange={value=>setProfileQuiz(p=>({...p,dresses_size:value}))} />
                        <ProfileSizeSelect label="Bottoms sizes" options={profileApparelSizeOptions} value={profileQuiz.bottoms_size} onChange={value=>setProfileQuiz(p=>({...p,bottoms_size:value}))} />
                        <ProfileSizeSelect label="Shoe sizes" options={profileShoeSizeOptions} value={profileQuiz.shoes_size} onChange={value=>setProfileQuiz(p=>({...p,shoes_size:value}))} />
                      </div>
                      <div style={{ marginTop: 10 }}>
                        <span className="tiny-note">Category Preferences</span>
                        <div className="tag-row" style={{ marginTop: 6 }}>
                          {profileCategoryOptions.map((c) => {
                            const selected = profileQuiz.category_preferences.includes(c)
                            return (
                              <button
                                key={c}
                                type="button"
                                className={selected ? 'pill' : 'ghost small'}
                                onClick={() => setProfileQuiz((p) => ({
                                  ...p,
                                  category_preferences: selected
                                    ? p.category_preferences.filter((x) => x !== c)
                                    : [...p.category_preferences, c],
                                }))}
                              >
                                {c}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                      {[['style_descriptors','Describe your style — choose up to 3',STYLE_DESCRIPTOR_OPTIONS,3],['jouft_goals','Your goals — choose up to 2',JOUFT_GOAL_OPTIONS,2]].map(([field,label,options,max])=><fieldset key={field}><legend>{label}</legend><div className="tag-row">{options.map(option=>{const value=typeof option==='string'?option:option.value;return <button key={value} type="button" aria-pressed={(profileQuiz[field]||[]).includes(value)} className={(profileQuiz[field]||[]).includes(value)?'pill':'ghost small'} onClick={()=>toggleProfileArrayField(field,value,max)}>{value}</button>})}</div></fieldset>)}
                    </div>
                  )}
                  {profileSection === 'transactions' && <div className="payments-settings">
                    <div className="payments-tabs" role="tablist" aria-label="Payments views">
                      {[['methods','Payment Methods'],['transactions','Transactions']].map(([value,label],index) => <button key={value} id={`payments-tab-${value}`} type="button" role="tab" aria-selected={paymentsView===value} aria-controls={`payments-panel-${value}`} tabIndex={paymentsView===value?0:-1} className={paymentsView===value?'primary':'ghost'} onClick={() => setPaymentsView(value)} onKeyDown={event => {
                        if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return
                        event.preventDefault()
                        const next=event.key==='Home'?0:event.key==='End'?1:1-index
                        setPaymentsView(next===0?'methods':'transactions')
                        event.currentTarget.parentElement.querySelectorAll('[role="tab"]')[next]?.focus()
                      }}>{label}</button>)}
                    </div>
                    <div hidden={paymentsView!=='methods'} role="tabpanel" id="payments-panel-methods" aria-labelledby="payments-tab-methods">

                      <div style={{ marginTop: 14 }}>
                        <p className="eyebrow" style={{ marginBottom: 8 }}>Saved Payment Methods{paymentMethodsLoaded && !paymentLoadError && !paymentSyncBusy ? ` (${paymentMethods.length})` : ''}</p>
                        <span className="tiny-note">Cards are saved immediately after confirmation. Adding or removing a card does not change your plan. Payments are securely managed by Stripe.</span>
                        <div className="button-row" style={{ marginBottom: 8 }}>
                          <button className="ghost small" type="button" onClick={() => setShowStripePaymentModal(true)}>
                            + Add Payment Method
                          </button>
                        </div>
                        <div style={{ display: 'grid', gap: 8 }}>
                          {paymentActionMsg && <span role="status" aria-live="polite" className="tiny-note" style={{ color: '#067647' }}>{paymentActionMsg}</span>}
                          {paymentLoadError && <div role="alert" className="error-text"><p>Saved payment methods could not be loaded. { /^(load failed|failed to fetch|network)/i.test(paymentLoadError) ? 'Check your connection and try again.' : paymentLoadError }</p><button type="button" className="ghost small" disabled={paymentSyncBusy} onClick={retryPaymentMethods}>Retry payment methods</button></div>}
                          {(!paymentMethodsLoaded || paymentSyncBusy) && !paymentLoadError && <span role="status" className="tiny-note">Loading saved payment methods…</span>}
                          {paymentMethodsLoaded && !paymentLoadError && !paymentSyncBusy && paymentMethods.length === 0 && <span className="tiny-note">No payment methods added yet.</span>}
                          {!paymentLoadError && paymentMethods.map((method) => {
                            return (
                            <div key={method.payment_method_id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center', border: '1px solid var(--line)', borderRadius: 10, padding: '8px 10px' }}>
                              <div>
                                <strong>{method.label || method.method_type}{method.is_valid === false ? ' — Unavailable. Add another card.' : ''}</strong>
                                <div className="tiny-note">
                                  {method.provider}{method.is_default ? ' • Default' : ''}
                                </div>
                                {(method.last4 || method.email) && (
                                  <div className="tiny-note">{method.last4 ? `•••• ${method.last4}` : method.email}</div>
                                )}
                              </div>
                              <div className="button-row">
                                {method.is_valid !== false && !method.is_default && (
                                  <button
                                    className="ghost small"
                                    type="button"
                                    disabled={paymentBusy}
                                    onClick={async () => {
                                      setPaymentBusy(true)
                                      try {
                                        const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
                                        await setDefaultPaymentMethodRemote({
                                          apiBaseUrl,
                                          apiKey: clerkEnabled ? '' : apiKey.trim(),
                                          bearerToken,
                                          paymentMethodId: method.payment_method_id,
                                        })
                                        await refreshSavedPaymentMethods('Default payment method saved. No additional save is needed. Your plan has not changed.')
                                      } catch (err) {
                                        setPaymentActionMsg('')
                                        setPaymentLoadError(err?.message || 'Failed to set default method.')
                                        setProfileSaveMsg(err.message || 'Failed to set default method.')
                                      } finally {
                                        setPaymentBusy(false)
                                      }
                                    }}
                                  >
                                    Set Default
                                  </button>
                                )}
                                <button
                                  className="ghost small"
                                  type="button"
                                  disabled={paymentDeleteBusyId === method.payment_method_id}
                                  onClick={async () => {
                                    const confirmed = window.confirm('Delete this payment method from both Jouft and Stripe?')
                                    if (!confirmed) return
                                    setPaymentActionMsg('Removing payment method...')
                                    setPaymentDeleteBusyId(method.payment_method_id)
                                    try {
                                      const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
                                      await deletePaymentMethodRemote({
                                        apiBaseUrl,
                                        apiKey: clerkEnabled ? '' : apiKey.trim(),
                                        bearerToken,
                                        paymentMethodId: method.payment_method_id,
                                      })
                                      await refreshSavedPaymentMethods('Payment method removed. Your plan has not changed.')
                                    } catch (err) {
                                      setPaymentActionMsg('')
                                      setPaymentLoadError(err?.message || 'Failed to remove method.')
                                      setProfileSaveMsg(err.message || 'Failed to remove method.')
                                    } finally {
                                      setPaymentDeleteBusyId('')
                                    }
                                  }}
                                >
                                  {paymentDeleteBusyId === method.payment_method_id ? 'Removing...' : 'Remove'}
                                </button>
                              </div>
                            </div>
                            )
                          })}
                        </div>
                      </div>
                    </div>
                    <div hidden={paymentsView!=='transactions'} role="tabpanel" id="payments-panel-transactions" aria-labelledby="payments-tab-transactions">
                  {paymentsView==='transactions' && <TransactionHistory fetchPage={async cursor => {
                    const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
                    const {client,authContext} = createWebApiClient({apiBaseUrl,apiKey:clerkEnabled?'':apiKey.trim()})
                    return client.get(`/v1/me/transactions${cursor?`?starting_after=${encodeURIComponent(cursor)}`:''}`,authContext(bearerToken))
                  }} />}
                    </div>
                  </div>}
                  {profileSection === 'subscription' && (
                    <div style={{ marginTop: 4 }}>
                      <p className="eyebrow" style={{ marginBottom: 8 }}>Subscription</p>
                      <div className="profile-plan-summary"><strong>Current plan: {SUBSCRIPTION_PLANS.find(plan=>plan.id===normalizeSelectableSubscriptionPlanId(lastLoadedProfileQuizRef.current?.subscription_plan))?.name||'Free'}</strong><p>{titleCase(profileQuiz.subscription_status||'free')} · {SUBSCRIPTION_PLANS.find(plan=>plan.id===normalizeSelectableSubscriptionPlanId(lastLoadedProfileQuizRef.current?.subscription_plan))?.description||'3 listings per month'}</p>{profileQuiz.subscription_renewal_date&&<p>Next billing date: {new Date(profileQuiz.subscription_renewal_date).toLocaleDateString()}</p>}</div>
                      {clerkEnabled && <TrialInvitations apiBaseUrl={apiBaseUrl} getToken={getBearerToken} onChanged={() => window.location.reload()} />}
                      <div className="billing-cycle-toggle">
                        <button
                          className={selectedBillingCycle === 'monthly' ? 'nav-item active' : 'nav-item'}
                          type="button"
                          onClick={() => {
                            setSubscriptionSelectionDirty(true)
                            setProfileQuiz((p) => ({ ...p, subscription_billing_cycle: 'monthly' }))
                          }}
                        >
                          Monthly Billing
                        </button>
                        <button
                          className={selectedBillingCycle === 'annual' ? 'nav-item active' : 'nav-item'}
                          type="button"
                          onClick={() => {
                            setSubscriptionSelectionDirty(true)
                            setProfileQuiz((p) => ({ ...p, subscription_billing_cycle: 'annual' }))
                          }}
                        >
                          Annual Billing (10% Off)
                        </button>
                      </div>
                      <div className="subscription-plan-grid">
                        {SUBSCRIPTION_PLANS.map((plan) => {
                          const isSelected = selectedSubscriptionPlanId === plan.id
                          const annualTotal = Math.round(plan.monthlyPrice * 12 * 0.9)
                          const annualMonthlyEquivalent = annualTotal / 12
                          const priceLabel = plan.monthlyPrice <= 0
                            ? 'Free'
                            : selectedBillingCycle === 'annual'
                            ? `$${annualTotal}/year ($${annualMonthlyEquivalent.toFixed(2)}/month)`
                            : `$${plan.monthlyPrice}/month`
                          return (
                            <button
                              key={plan.id}
                              type="button"
                              className={isSelected ? 'subscription-plan-card active' : 'subscription-plan-card'}
                              onClick={() => {
                                setSubscriptionSelectionDirty(true)
                                setProfileQuiz((p) => ({
                                  ...p,
                                  subscription_plan: plan.id,
                                }))
                              }}
                            >
                              <span className="subscription-plan-name">{plan.name}</span>
                              <strong className="subscription-plan-price">{priceLabel}</strong>
                              <span className="subscription-plan-limit">{plan.description}</span>
                            </button>
                          )
                        })}
                      </div>
                      <span className="tiny-note">Current status: {profileQuiz.subscription_status ? titleCase(profileQuiz.subscription_status) : 'Not active'}</span>
                      <div className="button-row" style={{ marginTop: 10 }}>
                        <a className="ghost small" href="/terms" target="_blank" rel="noreferrer">View Terms</a>
                        <button
                          className="ghost small"
                          type="button"
                          onClick={async () => {
                            try {
                              const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
                              const records = await fetchSubscriptionAcknowledgmentsRemote({ apiBaseUrl, apiKey: clerkEnabled ? '' : apiKey.trim(), bearerToken })
                              const latest = records?.items?.[0]
                              setAppAlert({
                                title: 'Subscription Authorization',
                                message: latest
                                  ? `${latest.acceptance_text}\n\nTerms version: ${latest.terms_version}\nAccepted: ${new Date(latest.created_at).toLocaleString()}`
                                  : 'No paid subscription authorization is on file yet.',
                                primaryLabel: 'Close',
                              })
                            } catch (err) {
                              setProfileSaveMsg(err.message || 'Authorization record could not be loaded.')
                            }
                          }}
                        >
                          View Authorization Record
                        </button>
                      </div>
                      {['active', 'trialing'].includes(String(profileQuiz.subscription_status || '').toLowerCase()) && (
                        <div className="button-row" style={{ marginTop: 10 }}>
                          <button
                            className="ghost small"
                            type="button"
                            onClick={async () => {
                              if (!window.confirm('Cancel your subscription at the end of the current billing period?')) return
                              setProfileSaveMsg('')
                              try {
                                const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
                                const canceled = await cancelSubscriptionRemote({ apiBaseUrl, apiKey: clerkEnabled ? '' : apiKey.trim(), bearerToken })
                                setProfileQuiz((previous) => ({
                                  ...previous,
                                  subscription_plan: canceled?.plan || previous.subscription_plan,
                                  subscription_billing_cycle: canceled?.billing_cycle || previous.subscription_billing_cycle,
                                  subscription_status: canceled?.status || 'canceling',
                                  subscription_renewal_date: canceled?.renewal_date || null,
                                }))
                                setProfileSaveMsg(canceled?.message || 'Subscription canceled.')
                              } catch (err) {
                                setProfileSaveMsg(err.message || 'Subscription cancellation failed.')
                              }
                            }}
                          >
                            Cancel Subscription
                          </button>
                        </div>
                      )}
                      {selectedSubscriptionPlanIsPaid ? (
                        <div className="field-grid two" style={{ marginTop: 12 }}>
                          <label>
                            <span>Payment method for this subscription</span>
                            <select
                              aria-invalid={Boolean(subscriptionError)}
                              aria-describedby={subscriptionError ? 'subscription-payment-error' : undefined}
                              value={selectedSubscriptionPaymentMethodId}
                              onChange={(e) => {
                                setSubscriptionSelectionDirty(true)
                                if(profilePaymentBeforeEditRef.current===null)profilePaymentBeforeEditRef.current=selectedSubscriptionPaymentMethodId
                                setSelectedSubscriptionPaymentMethodId(e.target.value)
                              }}
                            >
                              {paymentMethods.length === 0 ? (
                                <option value="">Add a payment method first</option>
                              ) : (
                                paymentMethods.map((method) => (
                                  <option key={method.payment_method_id} value={method.payment_method_id} disabled={method.is_valid === false}>
                                    {method.label || method.method_type || 'Payment method'}{method.is_valid === false ? ' — Unavailable. Add another card.' : ''}{method.is_default ? ' (default)' : ''}
                                  </option>
                                ))
                              )}
                            </select>
                          </label>
                        </div>
                      ) : (
                        <span className="tiny-note">Your Free plan does not require a card. Saved cards can be used for shipping.</span>
                      )}
                        {subscriptionError && <div id="subscription-payment-error" ref={subscriptionErrorRef} role="alert" tabIndex={-1} className="subscription-payment-error"><strong>Subscription could not be activated</strong><p>{subscriptionError}</p><p>Your selections are unchanged. Review your payment details and try again.</p></div>}
                      <p><button className="ghost small" type="button" onClick={() => {setPaymentsView('methods');setProfileSaveMsg('');setProfileSection('transactions')}}>Manage payment methods in Payments</button></p>
                    </div>
                  )}
                  {profileSection === 'shipping' && (
                    <div style={{ marginTop: 4 }}>
                      <p>{SHIPPING_REGION_NOTICE}</p><div className="shipping-address-head">
                        <p className="eyebrow" style={{ marginBottom: 8 }}>Shipping Addresses</p>
                        <div className="button-row" style={{ marginTop: 0 }}>
                          <button className="ghost small" type="button" onClick={() => {shippingEditBackupRef.current=profileQuiz.shipping_addresses;addShippingAddress();setShippingEditOpen(true)}}>Add Address</button>
                          <button className="ghost small" type="button" onClick={removeActiveShippingAddress} disabled={shippingAddresses.length <= 1}>Remove Selected</button>
                        </div>
                      </div>
                      <div className="shipping-address-tabs">
                        {shippingAddresses.map((address, idx) => (
                          <button
                            key={address.id || `shipping-address-${idx}`}
                            type="button"
                            className={safeActiveShippingAddressIdx === idx ? 'nav-item active' : 'nav-item'}
                            onClick={() => {
                              setActiveShippingAddressIdx(idx)
                              setAddressSuggestions([])
                              setAddressAutocompleteActive(false)
                            }}
                          >
                            {address.label?.trim() || `Address ${idx + 1}`}
                          </button>
                        ))}
                      </div>
                      {!shippingEditOpen ? <div className="profile-address-summary"><p>{[activeShippingAddress.full_name,activeShippingAddress.address_line1,activeShippingAddress.address_line2,[activeShippingAddress.city,activeShippingAddress.state,activeShippingAddress.postal_code].filter(Boolean).join(' '),activeShippingAddress.country].filter(Boolean).join(', ') || 'No address added yet'}</p><span>{safeActiveShippingAddressIdx===0?'Default address':''}</span>{safeActiveShippingAddressIdx>0&&<button type="button" className="ghost small" onClick={()=>{setProfileQuiz(p=>{const list=normalizeShippingAddresses(p.shipping_addresses,p);const [selected]=list.splice(safeActiveShippingAddressIdx,1);return {...p,shipping_addresses:[selected,...list].map((address,index)=>({...address,is_default:index===0}))}});setActiveShippingAddressIdx(0)}}>Set default</button>}<button type="button" className="ghost small" onClick={()=>{shippingEditBackupRef.current=profileQuiz.shipping_addresses;setShippingEditOpen(true)}}>Edit address</button></div> : <>
                      <div className="field-grid">
                        <label>
                          <span>Address Label</span>
                          <input value={activeShippingAddress?.label || ''} onChange={(e) => updateActiveShippingAddress({ label: e.target.value })} placeholder="Home, Office, etc." />
                        </label>
                        <label>
                          <span>Full Name</span>
                          <input value={activeShippingAddress?.full_name || ''} onChange={(e) => updateActiveShippingAddress({ full_name: e.target.value })} />
                        </label>
                        <label>
                          <span>Address Line 1</span>
                          <input
                            value={activeShippingAddress?.address_line1 || ''}
                            onChange={(e) => {
                              setAddressAutocompleteActive(true)
                              updateActiveShippingAddress({ address_line1: e.target.value })
                            }}
                            autoComplete="off"
                          />
                        </label>
                        {addressSuggestions.length > 0 && (
                          <div style={{ gridColumn: '1 / -1', border: '1px solid var(--line)', borderRadius: 10, background: 'var(--panel)' }}>
                            {addressSuggestions.map((s, idx) => (
                              <button
                                key={`${s.formatted || s.street_address || 'addr'}-${idx}`}
                                type="button"
                                className="ghost small"
                                style={{ width: '100%', textAlign: 'left', borderRadius: 0, border: 'none', borderBottom: idx === addressSuggestions.length - 1 ? 'none' : '1px solid var(--line)' }}
                                onClick={() => {
                                  updateActiveShippingAddress({
                                    address_line1: s.street_address || activeShippingAddress?.address_line1 || '',
                                    city: s.city || activeShippingAddress?.city || '',
                                    state: s.state || activeShippingAddress?.state || '',
                                    postal_code: s.postal_code || activeShippingAddress?.postal_code || '',
                                    country: s.country || activeShippingAddress?.country || 'US',
                                  })
                                  setAddressSuggestions([])
                                  setAddressAutocompleteActive(false)
                                }}
                              >
                                {s.formatted || s.street_address}
                              </button>
                            ))}
                          </div>
                        )}
                        <label>
                          <span>Address Line 2 (Optional)</span>
                          <input value={activeShippingAddress?.address_line2 || ''} onChange={(e) => updateActiveShippingAddress({ address_line2: e.target.value })} />
                        </label>
                        <label>
                          <span>City</span>
                          <input value={activeShippingAddress?.city || ''} onChange={(e) => updateActiveShippingAddress({ city: e.target.value })} />
                        </label>
                        <label>
                          <span>State</span>
                          <select value={activeShippingAddress?.state || ''} onChange={(e) => updateActiveShippingAddress({ state: e.target.value })}><option value="">Select state</option>{CONTIGUOUS_US_STATES.map(state => <option key={state} value={state}>{state}</option>)}</select>
                        </label>
                        <label>
                          <span>Postal Code</span>
                          <input value={activeShippingAddress?.postal_code || ''} onChange={(e) => updateActiveShippingAddress({ postal_code: e.target.value })} />
                        </label>
                        <label>
                          <span>Country</span>
                          <select value={activeShippingAddress?.country || 'US'} onChange={(e) => updateActiveShippingAddress({ country: e.target.value })}>{activeShippingAddress?.country && activeShippingAddress?.country !== 'US' && <option value={activeShippingAddress?.country} disabled>Unsupported country — select United States</option>}<option value="US">United States</option></select>
                        </label>
                      </div>
                      <div className="button-row"><button type="button" className="ghost small" onClick={()=>{if(shippingEditBackupRef.current)setProfileQuiz(p=>({...p,shipping_addresses:shippingEditBackupRef.current}));setShippingEditOpen(false);setProfileSaveMsg('')}}>Cancel edit</button></div></>}
                    </div>
                  )}
                </div>
              </div>
              {!['security','transactions'].includes(profileSection) && <div className="button-row" style={{ marginTop: 12 }}>
                {!(profileSection === 'subscription' && subscriptionSelectionIsCurrent) && <>
                <button
                  className="ghost small"
                  type="button"
                  onClick={async () => {
                    profileSaveFailedRef.current=false
                    setEmailPreference(p => ({ ...p, draft: p.saved }))
                    setProfileSaveMsg('')
                    setProfileHydrationError('')
                    setShippingEditOpen(false)
                    setSubscriptionSelectionDirty(false)
                    if(profilePaymentBeforeEditRef.current!==null){setSelectedSubscriptionPaymentMethodId(profilePaymentBeforeEditRef.current);profilePaymentBeforeEditRef.current=null}
                    try {
                      profileSetupDirtyRef.current = false
                      await loadProfileQuizIntoState({ force: true })
                    } catch (err) {
                      setProfileHydrationError(err.message || 'Profile data could not be loaded.')
                    }
                  }}
                >
                  Cancel
                </button>
                <button
                  className={profileSection === 'subscription' && subscriptionSelectionIsCurrent ? 'primary disabled' : 'primary'}
                  type="button"
                  disabled={profileSaving || (profileSection === 'general' && !profileHasChanges()) || (profileSection === 'subscription' && subscriptionSelectionIsCurrent)}
                  onClick={async () => {
                    profileSaveFailedRef.current=false
                    setProfileSaving(true)
                    setProfileSaveMsg('Saving…')
                    try {
                      if (profileSection === 'subscription') {
                        const activated = await activateSelectedSubscription()
                        if (activated) {
                          profilePaymentBeforeEditRef.current=null
                          await reloadProfileTabAfterSuccess('Subscription active.')
                          setAppAlert({
                            title: selectedSubscriptionPlanIsPaid ? 'Subscription Active' : 'Free Plan Active',
                            message: selectedSubscriptionPlanIsPaid
                              ? 'Payment processed successfully. Your JOUFT subscription is active.'
                              : 'Your free JOUFT plan is active.',
                            primaryLabel: 'Continue',
                          })
                        }
                      } else {
                        await saveProfileQuiz()
                        setShippingEditOpen(false)
                        await reloadProfileTabAfterSuccess(profileSection==='style'?'Preferences saved.':profileSection==='shipping'?'Shipping addresses saved.':'Account saved.')
                      }
                    } catch (err) {
                      profileSaveFailedRef.current=true
                      if (profileSection === 'subscription') {
                        setProfileSection('subscription')
                        setSubscriptionError(err.message || 'Payment was not processed. Please update your payment details.')
                      }
                      setProfileSaveMsg(err.message || 'Failed to save profile.')
                    } finally { setProfileSaving(false) }
                  }}
                >
                  {profileSaving ? 'Saving…' : profileSection === 'subscription'
                    ? subscriptionAction.label
                    : profileSection==='style'?'Save preferences':profileSection==='shipping'?'Save addresses':'Save Account'}
                </button>
                </>}
                <span className="tiny-note" role="status">{profileSaveMsg || (profileSection==='subscription' && subscriptionSelectionIsCurrent ? 'No subscription changes to save. Payment methods are saved separately.' : profileSection==='subscription' && subscriptionAction.changed ? 'Subscription change pending. Saved cards do not need another save.' : profileHasChanges()?'Unsaved changes':'Your saved settings')}</span>
              </div>}
              </>
              )}
            </div>
          </section>
        </main>
      ) : (
      <main className="content">
          {activeTab === 'edit_listing' && (
            <section className="panel listing-edit-page">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Edit Listing</p>
                </div>
                <div className="header-actions">
                  <button
                    className="ghost"
                    type="button"
                    onClick={() => navigateBack('portfolio')}
                    disabled={analysisLoading || createListingBusy}
                  >
                    Back to My Closet
                  </button>
                </div>
              </div>

              {!modalEditingListing ? (
                <div className="empty-state">
                  <h3>No listing selected</h3>
                  <p>Select a listing from your closet to edit it.</p>
                  <button className="primary" type="button" onClick={() => navigateToTab('portfolio')}>Go to Closet</button>
                </div>
              ) : (
                <div className="listing-edit-layout">
                  <aside className="listing-edit-gallery-panel">
                    <p className="listing-modal-label"><strong>Images (1-6)</strong></p>
                    <input
                      id="edit-listing-page-image-input"
                      type="file"
                      accept="image/*"
                      multiple
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        const selected = Array.from(e.target.files || [])
                        const maxNew = Math.max(0, 6 - editPreviewUrls.length)
                        setImages((prev) => {
                          const room = Math.max(0, maxNew - prev.length)
                          return room > 0 ? [...prev, ...selected.slice(0, room)] : prev
                        })
                        setReceiptPromptPending(false)
                        setReceiptPromptDismissed(false)
                        e.target.value = ''
                      }}
                    />
                    {modalPreviewUrls.length > 0 && <div className="listing-edit-photo-tools"><button className="ghost" type="button" onClick={() => {
                        const index = Math.min(selectedEditImageIndex, modalPreviewUrls.length - 1)
                        setPhotoEditTarget({ src: resolveListingImageUrl(modalPreviewUrls[index]), index })
                      }}>Zoom / Crop / Rotate photo</button></div>}
                    <div className="listing-edit-gallery market-selected-gallery">
                      <div className="listing-edit-main-image market-selected-main-image">
                        <PhotoNavigation index={Math.min(selectedEditImageIndex, modalPreviewUrls.length - 1)} count={modalPreviewUrls.length} onChange={setSelectedEditImageIndex} />
                        {modalPreviewUrls.length > 0 ? (
                          <>
                            <button type="button" className="listing-image-zoom-trigger"
                              aria-label="Magnify selected closet photo"
                              onClick={() => openZoomedListingImage({ src: modalPreviewUrls[Math.min(selectedEditImageIndex, modalPreviewUrls.length - 1)], images: modalPreviewUrls, disclosureListing: modalEditingListing, alt: modalEditingListing?.title || 'Closet photo' })}>
                            <img
                              src={modalPreviewUrls[Math.min(selectedEditImageIndex, modalPreviewUrls.length - 1)]}
                              alt={`Listing image ${Math.min(selectedEditImageIndex, modalPreviewUrls.length - 1) + 1}`}
                            />
                            <span className="listing-image-zoom-label">Magnify</span>
                            </button>
                            {Math.min(selectedEditImageIndex, modalPreviewUrls.length - 1) >= editPreviewUrls.length && (
                              <span className="listing-modal-new-badge listing-edit-main-badge">New</span>
                            )}
                            <button
                              className="listing-modal-remove-image listing-edit-main-remove"
                              type="button"
                              onClick={() => removeEditListingImageAtIndex(Math.min(selectedEditImageIndex, modalPreviewUrls.length - 1))}
                            >
                              Remove
                            </button>
                          </>
                        ) : (
                          <label htmlFor="edit-listing-page-image-input" className="listing-edit-empty-main">
                            <span>+</span>
                            <strong>Add images</strong>
                          </label>
                        )}
                      </div>

                      {isMannequinImage(modalEditingListing, modalPreviewUrls[selectedEditImageIndex]) && <p className="mannequin-disclaimer">{MANNEQUIN_DISCLAIMER}</p>}
                      <div className="market-selected-thumbnails listing-edit-thumbnails" aria-label="Listing image thumbnails">
                        {modalPreviewUrls.map((url, idx) => (
                          <button
                            key={`edit-page-thumb-${url}-${idx}`}
                            className={idx === Math.min(selectedEditImageIndex, modalPreviewUrls.length - 1) ? 'active' : ''}
                            type="button"
                            onClick={() => setSelectedEditImageIndex(idx)}
                            aria-label={`Show image ${idx + 1}`}
                          >
                            <img src={url} alt="" />
                            {idx >= editPreviewUrls.length && <span className="listing-edit-thumb-badge new">New</span>}
                          </button>
                        ))}
                        {modalPreviewUrls.length < 6 && (
                          <label htmlFor="edit-listing-page-image-input" className="listing-modal-add-image listing-edit-thumb-add" title="Add image">
                            +
                          </label>
                        )}
                      </div>
                    </div>
                  </aside>

                  <div className="listing-edit-details">
                  <form className="listing-edit-form" onSubmit={(e) => e.preventDefault()}>
                    {createListingBusy && <p className="ok-text">Saving listing...</p>}
                    {analysisLoading && <p className="ok-text">Analyzing photos...</p>}
                    {analysisError && <p className="error-text">{analysisError}</p>}
                    {savedListingNotice && !analysisLoading && !createListingBusy && <p className="ok-text">{savedListingNotice}</p>}

                    <div className="field-grid">
                      <label>
                        <span>Brand</span>
                        <input
                          value={itemBrand}
                          onChange={(e) => setItemBrand(e.target.value)}
                          placeholder="e.g. Prada"
                          required
                        />
                      </label>
                      <label>
                        <span>Category</span>
                        <select value={category} onChange={(e) => setCategory(e.target.value)}>
                          <option value="">Select category</option>
                          <option value="clothes">Clothes</option>
                          <option value="shoes">Shoes</option>
                          <option value="handbag">Handbag</option>
                          <option value="accessories">Accessories</option>
                        </select>
                      </label>
                      <ListingSubcategorySelector category={category} value={subcategory} onChange={setSubcategory} />
                      <ListingConditionSelector value={userCondition} onChange={setUserCondition} />
                      <ListingSizeSelector
                        brand={modalEditingListing?.analysis?.brand?.name || modalEditingListing?.brand || analysisResult?.brand?.name || ''}
                        category={category || modalEditingListing?.category || ''} subcategory={subcategory} title={itemTitle}
                        value={itemSize} onChange={setItemSize} sizeDetails={itemSizeDetails} onSizeDetailsChange={setItemSizeDetails} fallbackOptions={sizeOptionsForCategory(category || modalEditingListing?.category)}
                        sourceUrl={brandSizeChartUrl(modalEditingListing?.brand || analysisResult?.brand?.name, category)}
                      />
                    </div>

                    <label>
                      <span>Title</span>
                      <textarea
                        value={itemTitle}
                        onChange={(e) => setItemTitle(e.target.value)}
                        rows={2}
                        placeholder="e.g. Jimmy Choo Rosalia 50 Slingback Pump"
                      />
                    </label>

                    <label>
                      <span>Item description</span>
                      <textarea
                        value={itemDescription}
                        onChange={(e) => setItemDescription(e.target.value)}
                        onBlur={() => setItemDescription((current) => organizeDescriptionParagraphs(current))}
                        rows={8}
                        placeholder="Describe materials, color, hardware, wear, and notable details."
                      />
                    </label>

                    <label>
                      <span>Trade notes</span>
                      <textarea
                        value={tradeNotes}
                        onChange={(e) => setTradeNotes(e.target.value)}
                        rows={3}
                        placeholder="What you want in exchange"
                      />
                    </label>

                    <div className="button-row listing-modal-actions">
                      <button
                        className="ghost"
                        type="button"
                        onClick={() => {
                          navigateToTab('portfolio')
                          setEditingListingId(null)
                          setModalEditingListing(null)
                          setImages([])
                          setEditPreviewUrls([])
                          setAnalysisError('')
                        }}
                        disabled={analysisLoading || createListingBusy}
                      >
                        Cancel
                      </button>
                      <button
                        className="primary"
                        type="button"
                        disabled={analysisLoading || createListingBusy}
                        onClick={() => {
                          const currentImageCount = modalPreviewUrls.length
                          if (currentImageCount < 1 || currentImageCount > 6) {
                            setAnalysisError('Upload 1 to 6 images before continuing.')
                            return
                          }
                          if (!userCondition) {
                            setAnalysisError('Select item condition before continuing.')
                            return
                          }
                          if (!itemBrand.trim()) {
                            setAnalysisError('Enter the item brand before continuing.')
                            return
                          }
                          saveListingEdits(modalEditingListing)
                        }}
                      >
                        Save Changes
                      </button>
                    </div>
                  </form>

                    {modalEditingListing?.analysis && (
                      <section className="listing-edit-analysis">
                      <article className="result-card feature">
                        <p className="eyebrow">Item analysis</p>
                        <h3>{modalEditingListing.analysis.brand?.name === 'unknown' ? 'Brand unknown' : (modalEditingListing.analysis.brand?.name || 'Unknown')}</h3>
                        <div className="metric-grid">
                          <div><span>Category</span><strong>{modalEditingListing.analysis.category || 'unknown'}</strong></div>
                          <div><span>Brand confidence</span><strong>{confidenceLabel(modalEditingListing.analysis.brand?.confidence)}</strong></div>
                          <div><span>Condition</span><strong>{modalEditingListing.analysis.condition?.grade || modalEditingListing.condition || 'n/a'}</strong></div>
                          <div><span>Condition confidence</span><strong>{confidenceLabel(modalEditingListing.analysis.condition?.confidence)}</strong></div>
                        </div>
                        {modalEditingListing.analysis.item_profile?.model_identification?.name && (
                          <div className="request-list">
                            <span>GPT item profile:</span>
                            <code>{modalEditingListing.analysis.item_profile.model_identification.name}</code>
                          </div>
                        )}
                        <VisualConditionDebug assessment={modalEditingListing.analysis.item_profile?.visual_condition_assessment} />
                        {hasAdminRole && (modalEditingListing.analysis.valuation ? (
                          <div className="valuation-band">
                            <div><span>Estimated value</span><strong>{itemMoney(modalEditingListing.analysis.valuation.estimated_value)}</strong></div>
                            <div><span>Range</span><strong>{money(modalEditingListing.analysis.valuation.range_low)} - {money(modalEditingListing.analysis.valuation.range_high)}</strong></div>
                            <div><span>Valuation confidence</span><strong>{confidenceLabel(modalEditingListing.analysis.valuation.confidence)}</strong></div>
                          </div>
                        ) : <p className="muted-text">No valuation returned yet.</p>)}
                      </article>
                      </section>
                    )}
                  </div>
                </div>
              )}
            </section>
          )}

          {activeTab === 'review_listing' && (
            <section className="panel listing-review-page">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Review Listing</p>
                </div>
                <div className="header-actions">
                  <button
                    className="ghost"
                    type="button"
                    onClick={() => navigateBack('portfolio')}
                  >
                    Back to My Closet
                  </button>
                </div>
              </div>

              {!reviewListing ? (
                <div className="empty-state">
                  <h3>No listing selected</h3>
                  <p>Select a listing from your closet to review it.</p>
                  <button className="primary" type="button" onClick={() => navigateToTab('portfolio')}>Go to Closet</button>
                </div>
              ) : (
                <div className="listing-review-layout">
                  {reviewListing?.analysis?.pricing_review?.status === 'pending' && <p role="status">{reviewListing.analysis.pricing_review.message}</p>}
                  <div className={`listing-review-gallery ${reviewListingGallery.length <= 1 ? 'single-image' : ''}`}>
                    {reviewListingGallery.length > 1 && (
                      <div className="listing-review-thumbnails" aria-label="Listing image thumbnails">
                        {reviewListingGallery.map((src, idx) => (
                          <button
                            key={`${reviewListing.id}-review-thumb-${idx}`}
                            type="button"
                            className={idx === selectedReviewImageIndex ? 'active' : ''}
                            onClick={() => setSelectedReviewImageIndex(idx)}
                            aria-label={`Show image ${idx + 1}`}
                            aria-current={idx === selectedReviewImageIndex ? 'true' : undefined}
                          >
                            <img src={src} alt="" />
                          </button>
                        ))}
                      </div>
                    )}
                    <div className="listing-review-main-image">
                    <PhotoNavigation index={selectedReviewImageIndex} count={reviewListingGallery.length} onChange={setSelectedReviewImageIndex} />
                    {reviewListingGallery[selectedReviewImageIndex] ? (
                      <button type="button" className="listing-image-zoom-trigger" aria-label="Magnify selected review photo"
                        onClick={() => openZoomedListingImage({ src: reviewListingGallery[selectedReviewImageIndex], images: reviewListingGallery, disclosureListing: reviewListing, alt: reviewListing.title || 'Closet photo' })}>
                        <img src={reviewListingGallery[selectedReviewImageIndex]} alt={`${reviewListing.title || 'Listing'} image ${selectedReviewImageIndex + 1}`} />
                        <span className="listing-image-zoom-label">Magnify</span>
                      </button>
                    ) : (
                      <div className="listing-image-fallback">Image unavailable</div>
                    )}
                    </div>
                    {isMannequinImage(reviewListing, reviewListingGallery[selectedReviewImageIndex]) && <p className="mannequin-disclaimer">{MANNEQUIN_DISCLAIMER}</p>}
                  </div>
                  <div className="listing-review-details">
                    <p className="listing-review-brand">{reviewListing.brand || 'Unknown brand'}</p>
                    <h2>{reviewListing.title || 'Untitled listing'}</h2>
                    <p className="editorial-byline">By {ownerFirstName(reviewListing.owner, 'Member')}</p>
                    <dl className="listing-review-facts">
                      {hasAdminRole && <div><dt>Estimated value</dt><dd>{itemMoney(reviewListing.estimatedValue)}</dd></div>}
                      <div><dt>Condition</dt><dd>{displayConditionLabel(reviewListing.condition)}</dd></div>
                      <div><dt>Size</dt><dd>{listingDisplaySize(reviewListing)}</dd></div>
                    </dl>
                    <div className="listing-review-description-block">
                      <h3>Description</h3>
                      <p className="listing-review-description">{reviewDescription(getListingDescription(reviewListing), {
                        title: reviewListing.title, brand: reviewListing.brand,
                        condition: displayConditionLabel(reviewListing.condition), size: reviewListing.size,
                        price: itemMoney(reviewListing.estimatedValue), model: reviewListing.analysis?.item_profile?.model_identification?.name,
                      }) || 'No additional description provided.'}</p>
                    </div>
                    {analysisError && <p className="error-text">{analysisError}</p>}
                    {savedListingNotice && <p className="ok-text">{savedListingNotice}</p>}
                    <div className="button-row listing-review-actions">
                      {reviewListing.generatedImages?.length > 0 && (<button type="button" className="mannequin-use-toggle" role="switch" aria-label="Use mannequin image" aria-checked={useMannequinImage} disabled={reviewPublishBusy} onClick={() => setUseMannequinImage(value => !value)}>Use mannequin image <span className="mannequin-toggle-track" aria-hidden="true"><span /></span><span className="mannequin-toggle-state">{useMannequinImage ? 'On' : 'Off'}</span></button>)}
                      <button className="ghost" type="button" onClick={() => openEditListingModal(reviewListing)}>Edit</button>
                      <button className="primary" type="button" disabled={reviewPublishBusy} onClick={() => publishListingToMarketplace(reviewListing, reviewListing.generatedImages?.length ? (useMannequinImage ? 'include' : 'exclude') : null)}>{reviewPublishBusy ? 'Publishing…' : 'Publish'}</button>
                    </div>
                  </div>
                </div>
              )}
            </section>
          )}

          {activeTab === 'portfolio' && (
            <section className="panel">
              <p className="eyebrow closet-toolbar-heading">My Closet</p>
              <div className="closet-toolbar">
                <div className="closet-status-filters" role="group" aria-label="Filter closet by status">
                  {[
                    ['all', 'All', myListings.length],
                    ['active', 'Active', closetBreakdown.active],
                    ['draft', 'Draft', closetBreakdown.draft],
                    ['offers', 'Offers', closetBreakdown.offers],
                    ['traded', 'Traded', closetBreakdown.traded],
                  ].map(([value, label, count]) => (
                    <button key={value} className="closet-filter-tab" type="button"
                      aria-pressed={closetFilter === value} onClick={() => setClosetFilter(value)}>
                      {label}<span className="closet-filter-count">{count}</span>
                    </button>
                  ))}
                </div>
                <div className="closet-search-controls">
                  <input id="closet-search" type="search" aria-label="Search my closet" maxLength={120} value={closetSearch}
                    onChange={(event) => { setClosetSearch(event.target.value); setClosetSearchLoading(Boolean(event.target.value.trim())); setClosetSearchError('') }}
                    placeholder="Search your closet…" />
                  {closetSearch && <button className="ghost small" type="button" onClick={() => setClosetSearch('')}>Clear search</button>}
                </div>
                <button className="primary closet-create-button" type="button" onClick={openCreateListingModal}>Create Listing</button>
              </div>
              {closetSearch.trim() && closetSearchError ? <p className="error-text" role="alert">{closetSearchError}</p> : (closetSearch.trim() ? closetSearchLoading : myListingsLoading) ? (
                <div className="empty-state loading-state" role="status" aria-live="polite">
                  <span className="loading-dot" aria-hidden="true" />
                  <h3>{closetSearch.trim() ? 'Searching your closet...' : 'Loading your closet...'}</h3>
                  <p>We are getting your listings ready.</p>
                </div>
              ) : filteredClosetListings.length === 0 ? (
                closetSearch.trim() ? <div className="empty-state"><h3>No matching listings</h3><p>Try another title, brand, or category, or change the status filter.</p><button className="ghost" type="button" onClick={() => setClosetSearch('')}>Clear search</button></div> : <div className="empty-state"><h3>No listings yet</h3><p>Analyze an item and publish your first listing to start trading.</p><button className="primary" type="button" onClick={openCreateListingModal}>Create first listing</button></div>
              ) : (
                <>
                  {analysisError && <p className="error-text">{analysisError}</p>}
                  {savedListingNotice && <p className="ok-text">{savedListingNotice}</p>}
                  <div className="listing-grid closet-listing-grid">{filteredClosetListings.map((item) => {
                    const isPublished = String(item.status || '').toLowerCase() === 'active'
                    return <ListingCard key={item.id} item={item} own onEditDraft={openEditListingModal} onReviewListing={openReviewListing} onPublishListing={publishListingToMarketplace} onRemoveListing={removeListingFromCloset} onReportIssue={openListingSupport} onOpenDetails={isPublished ? openEditListingModal : null} onOpenMatches={openClosetListingMatches} matchCount={isPublished ? Number(item.matchCount || 0) : null} editorialStyle />
                  })}</div>
                  {!closetSearch.trim() && closetFilter === 'all' && myListingsHasMore ? (
                    <div ref={closetLoadMoreRef} className="load-more-row lazy-load-sentinel" role="status" aria-label="Loading more closet listings">
                      {myListingsPageLoading ? <><span className="loading-dot" aria-hidden="true" /><span>Loading listings...</span></> : null}
                    </div>
                  ) : null}
                </>
              )}
            </section>
          )}

          {activeTab === 'closet_matches' && (
            <section className="panel closet-matches-page">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Marketplace Matches</p>
                  <h2>{marketMatchesTarget ? `Matches for ${marketMatchesTarget.title || 'your listing'}` : 'Listing matches'}</h2>
                </div>
                <button
                  className="ghost"
                  type="button"
                  onClick={() => navigateBack('portfolio')}
                >
                  Back to My Closet
                </button>
              </div>

              {!marketMatchesTarget ? (
                <div className="empty-state">
                  <h3>Listing unavailable</h3>
                  <p>This listing could not be found in your closet.</p>
                </div>
              ) : closetMarketplaceMatchesLoading ? (
                <div className="empty-state"><p>Loading marketplace matches...</p></div>
              ) : marketplaceMatchesForClosetTarget.length === 0 ? (
                <div className="empty-state">
                  <h3>No marketplace matches yet</h3>
                  <p>We will show compatible marketplace items here as new listings are published.</p>
                </div>
              ) : (
                <div className="listing-grid market-listing-grid market-editorial-grid closet-match-results">
                  {marketplaceMatchesForClosetTarget.map((item) => {
                    const baseValue = Number(item.estimatedValue || 0)
                    const myTradeCandidates = getCrossOwnerMatches(item)
                    return (
                      <ListingCard
                        key={item.id}
                        item={item}
                        marketplaceCompact
                        onOpenTrade={openTradeComposer}
                        myTradeCandidates={myTradeCandidates}
                        onOpenDetails={openMatchedMarketplaceListing}
                        isOwnListing={isOwnedByCurrentUser(item)}
                        liked={likedListingIds.includes(String(item.id))}
                        onToggleLike={() => toggleMarketplaceLike(item.id)}
                      />
                    )
                  })}
                </div>
              )}
            </section>
          )}

          {activeTab === 'trade_details' && <TradeDetails details={tradeDetails.id===(new URLSearchParams(window.location.search).get('offer')||'')?tradeDetails:{loading:true}} onBack={()=>navigateBack('inbox')} onRetry={()=>setTradeDetailsRetry(value=>value+1)} onListing={openTradeDetailListing} onLabel={openShippingLabel} shippingBusy={Boolean(shippingPurchaseBusyOffer)} onGetLabel={async()=>{try{await createShippingLabelsForOffer(tradeDetails.offer.offer_id);setTradeDetailsRetry(value=>value+1)}catch(err){setSavedListingNotice(err.message||'Failed to get shipping label.')}}} />}
          {activeTab === 'inbox' && (
            <section className="panel">
	              <div className="panel-header">
	                <div><p className="eyebrow">Trades</p></div>
                <div className="market-controls">
                  <button className={offerStatusFilter === 'active' ? 'primary' : 'ghost small'} type="button" onClick={() => setOfferStatusFilter('active')}>Active</button>
                  <button className={offerStatusFilter === 'done' ? 'primary' : 'ghost small'} type="button" onClick={() => setOfferStatusFilter('done')}>Closed</button>
                </div>
              </div>
              {incomingOffers.length === 0 ? (
                <div className="empty-state"><h3>No offers</h3><p>No incoming trade offers for this filter yet.</p></div>
              ) : (
                <div className="inbox-editorial-list">
                  {savedListingNotice && <p role="status">{savedListingNotice}</p>}
                  {incomingOffers.map((offer) => {
                    const actorSubject = resolveOfferActorSubject(offer)
                    const isSender = actorSubject && actorSubject === offer.from_subject
                    const actorAccepted = isSender ? Boolean(offer.accepted_by_from) : Boolean(offer.accepted_by_to)
                    const bothAccepted = Boolean(offer.accepted_by_from) && Boolean(offer.accepted_by_to)
                    const canReceiverAccept = !isSender
                    const { items: offerShipments, loaded: hasLoadedShipments, hasLabel: hasShippingLabel } = inboxShippingState(shippingLabelsByOffer[offer.offer_id])
                    const selectableAddresses = completeProfileShippingAddresses
                    const selectedAddressId = offerReceiveAddressById[offer.offer_id] || (selectableAddresses.length === 1 ? selectableAddresses[0].id : '')
                    const selectedAddress = selectableAddresses.find((a) => a.id === selectedAddressId) || null
                    const offeredChoices = Array.isArray(offer.offered_listings) && offer.offered_listings.length > 0
                      ? offer.offered_listings
                      : (offer.offered_listing ? [offer.offered_listing] : [])
                    const selectedOfferedListingId = offerAcceptedListingById[offer.offer_id]
                      || offer.selected_offered_listing_id
                      || (offeredChoices.length === 1 ? listingRecordId(offeredChoices[0]) : '')
                    const acceptanceIssue = offer.status === 'proposed' ? tradeAcceptanceIssue(offer, offeredChoices.find(listing => listingRecordId(listing) === selectedOfferedListingId)) : null
                    const quote = shippingQuoteByOffer[offer.offer_id]
                    const offerActionBusy = offerActionBusyById[offer.offer_id] || ''
                    const selectedExchangeListing = offeredChoices.find(item => listingRecordId(item) === selectedOfferedListingId) || offer.offered_listing || null
                    const confirmed = ['accepted', 'completed', 'finished', 'delivered'].includes(String(offer.status || '').toLowerCase()) || bothAccepted
                    const participant = offerParticipantName(offer, isSender ? 'to' : 'from')
                    const eyebrow = ['requested', 'pending'].includes(String(offer.status || '').toLowerCase())
                      ? (isSender ? `You requested ${participant}’s item` : `${participant} requested your item`)
                      : offer.status === 'proposed' ? (isSender ? `${participant} selected an exchange item` : 'You selected an exchange item')
                      : `Trade with ${participant}`
                    return (
                    <TradeTile key={offer.offer_id} offerId={offer.offer_id} status={offer.status}
                      statusLabel={tradeOfferStatusMessage(offer, isSender, participant, offerShipments)}
                      eyebrow={eyebrow} title={offer.target_listing?.title || 'Requested item'}
                      subtitle={<>{offer.target_listing?.brand || 'Unknown brand'} · Size {listingDisplaySize(offer.target_listing)} · {displayConditionLabel(offer.target_listing?.condition)}{offer.target_listing?.estimated_value != null ? ` · ${itemMoney(offer.target_listing.estimated_value)}` : ''}</>}
                      targetListing={offer.target_listing} exchangeListing={selectedExchangeListing}
                      isSender={isSender} confirmed={confirmed} onOpenListing={openTradeDetailListing}>
                          {tradeOfferDetailsAction(offer) && <div className="button-row inbox-editorial-actions"><button type="button" className="ghost small" onClick={()=>navigateToRoute('trade_details',`${tabHref('trade_details')}&offer=${encodeURIComponent(offer.offer_id)}`)}>{tradeOfferDetailsAction(offer)}</button></div>}
                          {['requested', 'pending'].includes(String(offer.status || '').toLowerCase()) && !isSender ? (
                            <div className="button-row inbox-editorial-actions">
                              <button className="primary" type="button" onClick={() => loadProposalCandidates(offer.offer_id)} disabled={Boolean(offerActionBusy)}>
                                {offerActionBusy === 'loading-options' ? 'Loading...' : 'View sender’s items'}
                              </button>
                              <button className="ghost" type="button" onClick={() => respondToOffer(offer.offer_id, 'declined')} disabled={Boolean(offerActionBusy)}>Decline request</button>
                            </div>
                          ) : null}
                          {acceptanceIssue && <p className="error-text" role="alert">{acceptanceIssue}</p>}
                          {offer.status === 'proposed' && isSender ? (
                            <div className="button-row inbox-editorial-actions">
                              <label className="inbox-address-select">
                                <span>Receive At Address</span>
                                <select value={selectedAddressId} onChange={(e) => setOfferReceiveAddressById((prev) => ({ ...prev, [offer.offer_id]: e.target.value }))}>
                                  <option value="">Select shipping address</option>
                                  {selectableAddresses.map((addr, idx) => <option key={addr.id} value={addr.id}>{addr.label?.trim() || `Address ${idx + 1}`} - {addr.city || 'City'} {addr.state || ''}</option>)}
                                </select>
                              </label>
                              <button className="primary" type="button" disabled={Boolean(offerActionBusy) || !selectedAddress || Boolean(acceptanceIssue)} onClick={() => respondToOffer(offer.offer_id, 'accepted', selectedAddress, selectedOfferedListingId)}>
                                {offerActionBusy === 'accepted' ? 'Accepting...' : 'Accept Proposal'}
                              </button>
                              <button className="ghost" type="button" onClick={() => respondToOffer(offer.offer_id, 'declined')} disabled={Boolean(offerActionBusy)}>Decline</button>
                            </div>
                          ) : null}
                          {quote?.amount && offer.status === 'proposed' ? (
                            <p className="tiny-note inbox-flow-note">
                              Quote: {quote.currency || 'USD'} {quote.amount} • {quote.carrier || 'USPS'} {quote.service_level || ''}
                            </p>
                          ) : null}
                          {(offer.status === 'accepted' || bothAccepted) && (
                            <div className="inbox-label-section">
                              {!hasLoadedShipments ? (
                                <p className="tiny-note inbox-flow-note">Loading shipping labels...</p>
                              ) : null}
                              {hasShippingLabel && (
                                <details className="trade-tile-shipping"><summary>Shipping label and tracking</summary><div className="inbox-label-list">
                                  {downloadableShippingLabels(offerShipments).map((s) => {
                                    return (
                                      <div key={s.shipment_id} className="inbox-label-card">
                                        <strong>{s.carrier} • {s.service_level}</strong>
                                        <div className="tiny-note">Tracking: {s.tracking_number || 'pending'}</div>
                                        <div className="tiny-note">Status: {shipmentTrackingLabel(s)}</div>
                                        {s.ship_by && <div className="tiny-note">Please ship within 5 business days of purchase (by {s.ship_by}).</div>}
                                        {s.label_refresh_available && s.from_subject === actorSubject && <button type="button" className="ghost small" onClick={async () => { try { await createShippingLabelsForOffer(offer.offer_id, s.label_purchase_id) } catch (err) { setSavedListingNotice(err.message || 'Label refresh failed') } }}>Refresh label (30+ days old)</button>}

                                        {s.tracking_status_details ? <div className="tiny-note">{s.tracking_status_details}</div> : null}
                                        {s.tracking_eta ? <div className="tiny-note">Estimated delivery: {s.tracking_eta}</div> : null}
                                        <div className="tiny-note">From: {s.from_name || 'n/a'} • {s.from_city || ''} {s.from_state || ''}</div>
                                        <div className="tiny-note">To: {s.to_name || 'n/a'} • {s.to_city || ''} {s.to_state || ''}</div>
                                        <button type="button" className="ghost small" onClick={() => openShippingLabel(s)}>
                                          Download label
                                        </button>
                                      </div>
                                    )
                                  })}
                                </div></details>
                              )}
                              {!hasShippingLabel && <div className="button-row inbox-editorial-actions">
                                <button
                                  className="ghost small"
                                  type="button"
                                  disabled={!hasLoadedShipments || Boolean(shippingPurchaseBusyOffer)}
                                  onClick={async () => {
                                    try {
                                      await createShippingLabelsForOffer(offer.offer_id)
                                    } catch (err) {
                                      setSavedListingNotice(err.message || 'Failed to load shipping labels.')
                                    }
                                  }}
                                >
                                  {shippingPurchaseBusyOffer === offer.offer_id ? 'Preparing shipping label…' : !hasLoadedShipments ? 'Loading shipping labels…' : 'Get shipping label'}
                                </button>
                              </div>}
                            </div>
                          )}
                    </TradeTile>
                  )})}
                </div>
              )}
            </section>
          )}

          {activeTab === 'notifications' && <NotificationsPage load={loadNotificationHistory} markRead={markHistoryNotificationRead}
            localItems={notifications} markLocalRead={id => setNotifications(previous => previous.map(item => item.id === id ? { ...item, read: true } : item))}
            onBack={() => navigateBack('market')} onOpen={item => navigateToTab(item.action_tab === 'marketplace' ? 'market' : item.action_tab === 'closet' ? 'portfolio' : VALID_TABS.has(item.action_tab) ? item.action_tab : 'inbox')} />}
          {activeTab === 'market' && (
            <section className="panel">
              <div className="panel-header marketplace-panel-header">
	                <div className="marketplace-heading-with-help"><p className="eyebrow">Marketplace</p><details className="market-matching-help"><summary>How matching works</summary><p>{MATCHING_EXPLANATION}</p></details></div>
	                <div className="market-controls">
	                  <div className="market-filter" role="group" aria-label="Marketplace listing filter">
	                    <button className={marketFilter === 'all' ? 'primary small' : 'ghost small'} type="button" aria-pressed={marketFilter === 'all'} onClick={() => { setMarketFilter('all'); setSelectedMarketListingIndex(null) }}>All</button>
	                    <button className={marketFilter === 'liked' ? 'primary small' : 'ghost small'} type="button" aria-pressed={marketFilter === 'liked'} onClick={() => { setMarketFilter('liked'); setSelectedMarketListingIndex(null) }}>Liked</button>
	                  </div>
	                  <input value={marketSearch} onChange={(e) => setMarketSearch(e.target.value)} placeholder="Search brand, category, city, style..." />
	                </div>
              </div>
              {!marketSearch.trim() && marketFilter === 'all' && renderMarketplaceGuidance()}
              <div className="market-layout">
                {marketListingsLoading ? (
                  <div className="empty-state loading-state" role="status" aria-live="polite">
                    <span className="loading-dot" aria-hidden="true" />
                    <h3>Loading marketplace listings...</h3>
                    <p>We are finding the latest active listings.</p>
                  </div>
                ) : selectedMarketListingIndex !== null && filteredListings[selectedMarketListingIndex] ? (
                  (() => {
                    const item = filteredListings[selectedMarketListingIndex]
                    const gallery = getListingGallery(item)
                    const own = isOwnedByCurrentUser(item)
                    const isLiked = likedListingIds.includes(String(item.id))
                    const similarMatches = getCrossOwnerMatches(item)
                    const totalMatchCount = Number.isFinite(item.matchCount) ? item.matchCount : similarMatches.length
                    const activeTradeRequest = activeTradeRequestListingIds.includes(String(item.id || ''))
                    const matchPreviewListings = similarMatches
                      .map((candidate) => ({ candidate, thumb: getListingGallery(candidate)[0] }))
                    const selectedImageIdx = gallery.length > 0 ? Math.min(selectedMarketImageIndex, gallery.length - 1) : 0
                    const selectedImage = gallery[selectedImageIdx]
                    return (
                      <article className="market-selected-detail" key={`market-selected-${item.id}`}>
                        <div className="market-selected-viewer">
                          <div className={`market-selected-gallery ${gallery.length <= 1 ? 'single-image' : ''}`} aria-label={`${item.title || 'Listing'} images`}>
                            <div className="market-selected-main-image">
                              <PhotoNavigation index={selectedImageIdx} count={gallery.length} onChange={setSelectedMarketImageIndex} />
                              {selectedImage ? (
                                <button
                                  type="button"
                                  className="listing-image-zoom-trigger"
                                  onClick={() => openZoomedListingImage({
                                    src: selectedImage,
                                    images: gallery,
                                  disclosureListing: item,
                                    alt: `${item.title || 'Listing'} image ${selectedImageIdx + 1}`,
                                  })}
                                  aria-label={`Magnify ${item.title || 'listing'} image ${selectedImageIdx + 1}`}
                                >
                                  <img src={selectedImage} alt={`${item.title || 'Listing'} image ${selectedImageIdx + 1}`} />
                                  <span className="listing-image-zoom-label">Magnify</span>
                                </button>
                              ) : (
                                <div className="listing-image-fallback">Image unavailable</div>
                              )}
                            </div>
                            {isMannequinImage(item, selectedImage) && <p className="mannequin-disclaimer">{MANNEQUIN_DISCLAIMER}</p>}
                            {gallery.length > 1 && (
                              <div className="market-selected-thumbnails" aria-label="Listing image thumbnails">
                                {gallery.map((src, idx) => (
                                  <button
                                    key={`${item.id}-selected-gallery-thumb-${idx}`}
                                    type="button"
                                    className={idx === selectedImageIdx ? 'active' : ''}
                                    onClick={() => setSelectedMarketImageIndex(idx)}
                                    aria-label={`Show image ${idx + 1}`}
                                    aria-current={idx === selectedImageIdx ? 'true' : undefined}
                                  >
                                    <img src={src} alt="" />
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>

                          <div className="market-selected-details">
                            <div className="market-selected-head">
                              <div>
                                <h3>{item.title || 'Untitled listing'}</h3>
                                <p className="editorial-byline">BY {ownerFirstName(item.owner, 'Member')}</p>
                                <p className="editorial-meta">
                                  {itemMoney(item.estimatedValue)} {String(item.brand || 'Unknown').toUpperCase()} · {displayConditionLabel(item.condition).toUpperCase()} · SIZE {String(item.size || 'N/A').toUpperCase()}
                                </p>
                              </div>
                              <div className="market-selected-actions">
                                {!own && (
                                  <button
                                    className={`ghost small listing-like-btn ${isLiked ? 'is-liked' : ''}`}
                                    type="button"
                                    onClick={() => toggleMarketplaceLike(item.id)}
                                    title={isLiked ? 'Unlike listing' : 'Like listing'}
                                    aria-label={isLiked ? 'Unlike listing' : 'Like listing'}
                                  >
                                    <LikeIcon liked={isLiked} />
                                  </button>
                                )}
                                <button
                                  className="ghost small"
                                  type="button"
                                  onClick={() => navigateBack('market')}
                                >
                                  Back
                                </button>
                              </div>
                            </div>

                            <ListingDescriptionParagraphs item={item} className="market-selected-description" />

                            {similarMatches.length > 0 ? (
                              <div className="market-selected-matches">
                                <span className="market-selected-matches-label">
                                  {totalMatchCount} {totalMatchCount === 1 ? 'eligible closet item' : 'eligible closet items'}
                                </span>
                                <span className="match-thumb-strip market-selected-match-thumbs">
                                  {matchPreviewListings.slice(0, 3).map(({ candidate, thumb }, idx) => (
                                    thumb ? (
                                      <button
                                        key={`${item.id}-selected-match-${idx}`}
                                        type="button"
                                        className="match-thumb-button"
                                        onClick={() => {
                                          setSuggestedTradeListingId(candidate?.id || candidate?.listing_id || null)
                                          openTradeDetailListing(candidate)
                                        }}
                                        aria-label={`View matched item ${candidate?.title || idx + 1}`}
                                      >
                                        <img
                                          src={thumb}
                                          alt=""
                                          className="match-thumb"
                                        />
                                      </button>
                                    ) : (
                                      <button
                                        key={`${item.id}-selected-match-${idx}`}
                                        type="button"
                                        className="match-thumb match-thumb-button market-selected-match-placeholder"
                                        onClick={() => {
                                          setSuggestedTradeListingId(candidate?.id || candidate?.listing_id || null)
                                          openTradeDetailListing(candidate)
                                        }}
                                        aria-label={`View matched item ${candidate?.title || idx + 1}`}
                                      >
                                        Match
                                      </button>
                                    )
                                  ))}
                                </span>
                                <button className="ghost small" type="button" onClick={() => openMarketMatches(item)}>View matches</button>
                              </div>
                            ) : null}

                            <div className="button-row">
                              {!own ? (
                                <button className="primary" type="button" disabled={tradeOfferBusy || Boolean(activeTradeRequest)} onClick={() => requestTrade(item)}>
                                  {tradeOfferBusy ? 'Sending...' : (activeTradeRequest ? 'Request Sent' : 'Request Trade')}
                                </button>
                              ) : null}
                            </div>
                          </div>
                        </div>
                      </article>
                    )
                  })()
                ) : filteredListings.length === 0 ? (
                  <div className="empty-state">
                    {marketListingsHasMore && !marketSearch.trim() ? (
                      <>
                        <h3>Looking for matched listings...</h3>
                        <p>More marketplace listings are available to check.</p>
                        <div ref={marketplaceLoadMoreRef} className="load-more-row lazy-load-sentinel" role="status" aria-label="Loading more marketplace listings">
                          {marketListingsPageLoading ? <><span className="loading-dot" aria-hidden="true" /><span>Loading listings...</span></> : null}
                        </div>
                      </>
                    ) : marketFilter === 'liked' && !marketSearch.trim() ? (
                      <>
                        <h3>No liked marketplace listings</h3>
                        <p>Use the heart on a marketplace listing to save it here.</p>
                        <button className="ghost" type="button" onClick={() => setMarketFilter('all')}>Show All Listings</button>
                      </>
                    ) : (
                      <>
                        <h3>{marketplaceEmptyMessage(marketSearch, marketFilter).title}</h3>
                        {marketSearch.trim() ? <><p>{marketplaceEmptyMessage(marketSearch, marketFilter).message}</p><button type="button" className="primary" onClick={() => marketplaceGuidanceAction('search')}>Clear search</button></> : marketGuidance?.reasons?.length ? <p>New matches appear as listings and preferences change.</p> : <><p>{marketplaceEmptyMessage('', 'all').message}</p><button className="primary" type="button" onClick={() => marketplaceGuidanceAction('closet')}>View My Closet</button></>}
                      </>
                    )}
                  </div>
                ) : (
                  <>
                    <div className="listing-grid market-listing-grid market-editorial-grid">
                      {filteredListings.map((item) => {
                        const isOwnListing = isOwnedByCurrentUser(item)
                        const baseValue = Number(item.estimatedValue || 0)
                        const similarMatches = getCrossOwnerMatches(item)
                        const totalMatchCount = Number.isFinite(item.matchCount) ? item.matchCount : similarMatches.length
                        const matchPreviewListings = similarMatches
                          .map((candidate) => ({ candidate, thumb: getListingGallery(candidate)[0] }))
                          .filter((entry) => Boolean(entry.thumb))
                        const myTradeCandidates = getCrossOwnerMatches(item)
                        return (
                          <ListingCard
                            key={item.id}
                            item={item}
                            marketplaceCompact
                            onOpenTrade={openTradeComposer}
                            myTradeCandidates={myTradeCandidates}
                            onOpenMatches={openMarketMatches}
                            matchPreviewImages={matchPreviewListings.map((entry) => entry.thumb)}
                            matchPreviewListings={matchPreviewListings.map((entry) => entry.candidate)}
                            onMatchPreviewSelect={(candidate) => {
                              openMarketplaceListingDetails(item, candidate?.id || candidate?.listing_id || null)
                              openTradeDetailListing(candidate)
                            }}
                            matchCount={totalMatchCount}
                            onOpenDetails={openMarketplaceListingDetails}
                            isOwnListing={isOwnListing}
                            liked={likedListingIds.includes(String(item.id))}
                            onToggleLike={() => toggleMarketplaceLike(item.id)}
                          />
                        )
                      })}
                    </div>
                    {marketListingsHasMore && !marketSearch.trim() ? (
                      <div ref={marketplaceLoadMoreRef} className="load-more-row lazy-load-sentinel" role="status" aria-label="Loading more marketplace listings">
                        {marketListingsPageLoading ? <><span className="loading-dot" aria-hidden="true" /><span>Loading listings...</span></> : null}
                      </div>
                    ) : null}
                  </>
                )}
              </div>
            </section>
          )}

          {activeTab === 'trade' && (
            <section className="panel trade-page trade-editorial">
	              <div className="panel-header">
	                <div>
	                  <p className="eyebrow">Trade Offer</p>
	                </div>
                <div className="header-actions">
                  <button className="ghost" type="button" onClick={() => navigateBack('market')}>Back to Marketplace</button>
                </div>
              </div>
              {!tradeComposerTarget ? (
                <div className="empty-state">
                  <h3>No target selected</h3>
                  <p>Open Marketplace and click Start Trade on a listing to begin.</p>
                  <button className="primary" type="button" onClick={() => navigateToTab('market')}>Go to Marketplace</button>
                </div>
              ) : (
                <>
                <div className="trade-editorial-banner">
                  <div>
                    <p className="eyebrow">Curated Exchange</p>
                    <h3>Compose a value-aligned offer</h3>
                  </div>
                  <p>
                    {tradeComposerTarget.brand || 'Unknown brand'} • {tradeComposerTarget.condition || 'Unknown condition'} • {tradeComposerTarget.city || 'Unknown city'}
                  </p>
                </div>
                <div className="trade-page-grid trade-page-grid-editorial">
                  <article className="trade-page-card trade-target-card">
                    <p className="eyebrow">Target Listing</p>
                    {getListingGallery(tradeComposerTarget)[0] ? (
                      <img
                        src={getListingGallery(tradeComposerTarget)[0]}
                        alt={tradeComposerTarget.title || 'Target listing'}
                        className="trade-target-image"
                      />
                    ) : null}
                    <h3>{tradeComposerTarget.title}</h3>
                    <p className="tiny-note">{tradeComposerTarget.brand || 'Unknown brand'} • {tradeComposerTarget.condition || 'Unknown condition'} • {tradeComposerTarget.city || 'Unknown city'}</p>
                    <div className="value-chip">{itemMoney(tradeComposerTarget.estimatedValue)}</div>
                    <div className="button-row trade-target-actions">
                      <button className="ghost small" type="button" onClick={() => openTradeDetailListing(tradeComposerTarget)}>View details</button>
                    </div>
                  </article>

                  <article className="trade-page-card trade-offer-card">
                    <p className="eyebrow">Your Listings To Offer</p>
                    <div className="trade-offer-list trade-offer-list-editorial">
                      {tradeOfferCandidates.map((x) => {
                        const checked = tradeOfferListingIds.includes(x.id)
                        const thumb = getListingGallery(x)[0] || null
                        return (
                          <div key={x.id} className="trade-offer-row">
                            <input type="checkbox" className="trade-offer-checkbox" checked={checked} onChange={(e) => setTradeOfferListingIds((prev) => (e.target.checked ? [...prev, x.id] : prev.filter((id) => id !== x.id)))} />
                            {thumb ? (
                              <img src={thumb} alt={x.title || 'Listing'} className="trade-offer-thumb" />
                            ) : (
                              <div className="trade-offer-thumb trade-offer-thumb-empty">No image</div>
                            )}
                            <span className="trade-offer-row-text">
                              <strong>{x.title}</strong>
                              <small>{itemMoney(x.estimatedValue)}</small>
                            </span>
                          </div>
                        )
                      })}
                      {tradeOfferCandidates.length === 0 && (
                        <p className="tiny-note trade-empty-note">
                          No eligible listings found. Candidates must meet the trade eligibility rules.
                        </p>
                      )}
                    </div>
                    <div className="trade-offer-metrics">
                      <p className="tiny-note trade-metric-line">
                        Selected choices: {selectedTradeOfferListings.length}
                      </p>
                    <p className={composerWithinBand ? 'ok-text trade-band-line' : 'error-text trade-band-line'}>
                      {composerWithinBand ? 'Selected items are eligible for this trade' : 'Select at least one eligible item'}
                    </p>
                    </div>
                    {tradeOfferError ? <p className="error-text">{tradeOfferError}</p> : null}
                    <div className="button-row trade-offer-actions">
                      <button className="ghost" type="button" onClick={() => navigateBack('market')}>Cancel</button>
                      <button className="primary" type="button" onClick={submitTradeOffer} disabled={tradeOfferBusy || !composerWithinBand}>
                        {tradeOfferBusy ? 'Sending...' : 'Send Trade Offer'}
                      </button>
                    </div>
                  </article>
                </div>
                </>
              )}
            </section>
          )}

          {activeTab === 'style_recommendations' && hasAdminRole && !impersonation && <AdminStyleRecommendations apiBaseUrl={apiBaseUrl} getBearerToken={getAdminBearerToken || getBearerToken} />}
          {activeTab === 'admin' && hasAdminRole && (
            <section className="panel admin-workspace">
              <div className="panel-header">
                <div>
                  <p className="eyebrow">Admin</p>
                  <h2>Support Operations</h2>
                </div>
                <div className="market-controls">
                  <a className="ghost" href="/docs/home" target="_blank" rel="noopener noreferrer">Documentation</a>
                  <input value={adminSearch} onChange={(e) => setAdminSearch(e.target.value)} placeholder="Search item, brand, category..." />
                  <button className="primary" onClick={loadAdminAnalyses} disabled={adminLoading}>{adminLoading ? 'Loading...' : 'Refresh'}</button>
                </div>
              </div>
              {adminError && <p className="error-text">{adminError}</p>}
              {adminDashboard ? (
                <>
                  <div className="admin-queue-tabs">
                    {[
                      ['failed', 'Failed analyses', adminDashboard.counts?.failed_analyses],
                      ['trades', 'Trades', adminDashboard.counts?.trades],
                      ['refunds', 'Refunds', adminDashboard.counts?.refund_reviews],
                      ['valuation', 'Valuation disputes', adminDashboard.counts?.valuation_disputes],
                      ['risk', 'Auth risk', adminDashboard.counts?.suspicious_listings],
                      ['notes', 'Support notes', adminDashboard.counts?.support_notes],
                      ['incidents', 'Incidents', adminDashboard.counts?.production_incidents],
                      ['experience', 'User experience', adminExperienceReport?.findings?.length],
                      ['marketplace_intelligence', 'Marketplace insights', adminMarketplaceReport?.summary?.active_listings],
                      ['users', 'Users', adminUsers.length],
                      ['trial_invitations', 'Trial invitations', 0],
                      ['access_requests', 'Access requests', 0],
                      ['shipping_purchases', 'Shipping purchases', 0],
                      ['shipping_rates', 'Shippo rates', 0],
                      ['analysis', 'Recent debug', adminFiltered.length],
                    ].map(([key, label, count]) => (
                      <button key={key} type="button" className={adminQueue === key ? 'primary small' : 'ghost small'} onClick={() => setAdminQueue(key)}>
                        {label}{key === 'access_requests' ? '' : ` (${Number(count || 0)})`}
                      </button>
                    ))}
                  </div>
                  {adminQueue === 'failed' && (
                    <div className="admin-grid">
                      {(adminDashboard.failed_analyses || []).map((job) => (
                        <AdminFailedAnalysisCard
                          key={job.job_id}
                          job={job}
                          busy={adminActionBusy === `rerun-${job.listing_id}`}
                          onRerun={() => rerunAdminAnalysis(job.listing_id)}
                          onNote={() => addAdminNote({ entityType: 'listing', entityId: job.listing_id, category: 'analysis_support', status: 'investigating' })}
                        />
                      ))}
                    </div>
                  )}
                  {adminQueue === 'trades' && (
                    <div className="admin-grid">
                      {(adminDashboard.trades || []).map((offer) => (
                        <AdminTradeCard
                          key={offer.offer_id}
                          offer={offer}
                          onNote={(category = 'trade_support') => addAdminNote({ entityType: 'trade', entityId: offer.offer_id, category, status: 'investigating' })}
                        />
                      ))}
                    </div>
                  )}
                  {adminQueue === 'refunds' && (
                    <div className="admin-grid">
                      {(adminDashboard.refund_reviews || []).map((profile) => (
                        <AdminBillingCard
                          key={`${profile.owner_subject}-${profile.stripe_subscription_id || 'billing'}`}
                          profile={profile}
                          onNote={() => addAdminNote({ entityType: 'billing', entityId: profile.owner_subject, category: 'refund', status: 'investigating' })}
                        />
                      ))}
                    </div>
                  )}
                  {adminQueue === 'valuation' && (
                    <div className="admin-grid">
                      {(adminDashboard.valuation_disputes || []).map((listing) => (
                        <AdminListingReviewCard
                          key={listing.listing_id}
                          listing={listing}
                          mode="valuation"
                          busy={adminActionBusy === `rerun-${listing.listing_id}`}
                          onRerun={() => rerunAdminAnalysis(listing.listing_id)}
                          onNote={() => addAdminNote({ entityType: 'listing', entityId: listing.listing_id, category: 'valuation_dispute', status: 'investigating' })}
                        />
                      ))}
                    </div>
                  )}
                  {adminQueue === 'risk' && (
                    <div className="admin-grid">
                      {(adminDashboard.suspicious_listings || []).map((listing) => (
                        <AdminListingReviewCard
                          key={listing.listing_id}
                          listing={listing}
                          mode="risk"
                          busy={adminActionBusy === `rerun-${listing.listing_id}`}
                          onRerun={() => rerunAdminAnalysis(listing.listing_id)}
                          onNote={() => addAdminNote({ entityType: 'listing', entityId: listing.listing_id, category: 'auth_risk', status: 'investigating' })}
                        />
                      ))}
                    </div>
                  )}
                  {adminQueue === 'notes' && (
                    <div className="admin-grid">
                      {(adminDashboard.support_notes || []).map((note) => <AdminSupportNoteCard key={note.note_id} note={note} />)}
                    </div>
                  )}
                  {adminQueue === 'incidents' && (
                    <div className="admin-grid">
                      {(adminDashboard.production_incidents || []).map((incident) => (
                        <AdminIncidentCard
                          key={incident.incident_id}
                          incident={incident}
                          busy={adminActionBusy === `incident-${incident.incident_id}`}
                          onUpdate={(update) => updateIncident(incident.incident_id, update)}
                          onEvaluate={(outcome, notes) => runIncidentEvaluation(incident.incident_id, outcome, notes)}
                          onRerun={incident.listing_id ? () => rerunAdminAnalysis(incident.listing_id) : null}
                        />
                      ))}
                    </div>
                  )}
                  {adminQueue === 'experience' && (
                    <AdminExperienceReport report={adminExperienceReport} />
                  )}
                  {adminQueue === 'marketplace_intelligence' && (
                    <AdminMarketplaceIntelligence report={adminMarketplaceReport} />
                  )}
                  {adminQueue === 'shipping_rates' && <AdminShippingRates apiBaseUrl={apiBaseUrl} getToken={getAdminBearerToken || getBearerToken} />}
                  {adminQueue === 'shipping_purchases' && <AdminShippingPurchases apiBaseUrl={apiBaseUrl} getToken={getAdminBearerToken || getBearerToken} />}
                  {adminQueue === 'access_requests' && <AdminAccessRequests apiBaseUrl={apiBaseUrl} getToken={getAdminBearerToken || getBearerToken} />}
                  {adminQueue === 'trial_invitations' && <TrialInvitations admin apiBaseUrl={apiBaseUrl} apiKey={clerkEnabled ? '' : apiKey} getToken={getAdminBearerToken || getBearerToken} />}
                  {adminQueue === 'users' && (
                    <div className="admin-data-table-wrap"><table className="admin-data-table"><thead><tr><th>User</th><th>Email</th><th>Subscription</th><th /></tr></thead><tbody>
                      {adminUsers.filter((entry) => JSON.stringify(entry).toLowerCase().includes(adminSearch.trim().toLowerCase())).map((entry) => (
                        <tr key={entry.owner_subject}>
                          <td>{[entry.first_name, entry.last_name].filter(Boolean).join(' ') || entry.owner_subject}</td>
                          <td>{entry.email || 'n/a'}</td>
                          <td>{entry.subscription_status || entry.subscription_plan || 'n/a'}</td>
                          <td><button className="ghost small" type="button" disabled={adminActionBusy === `impersonate-${entry.owner_subject}`} onClick={() => loginAsAdminUser(entry.owner_subject)}>{adminActionBusy === `impersonate-${entry.owner_subject}` ? 'Opening...' : 'Login as user'}</button></td>
                        </tr>
                      ))}
                    </tbody></table></div>
                  )}
                  {adminQueue === 'analysis' && (
                    <div className="admin-grid">
                      {adminFiltered.map((entry) => (
                        <AdminAnalysisCard
                          key={entry.analysis_id}
                          entry={entry}
                          busy={adminActionBusy === `review-${entry.analysis_id}`}
                          onReview={(correction) => reviewAdminAnalysis(entry.analysis_id, correction)}
                        />
                      ))}
                    </div>
                  )}
                </>
              ) : adminFiltered.length === 0 ? (
                <div className="empty-state">
                  <h3>No admin data loaded</h3>
                  <p>Refresh to inspect failed analyses, trades, refunds, disputes, and authentication-risk listings.</p>
                </div>
              ) : (
                <div className="admin-grid">
                  {adminFiltered.map((entry) => (
                    <AdminAnalysisCard
                      key={entry.analysis_id}
                      entry={entry}
                      busy={adminActionBusy === `review-${entry.analysis_id}`}
                      onReview={(correction) => reviewAdminAnalysis(entry.analysis_id, correction)}
                    />
                  ))}
                </div>
              )}
            </section>
          )}
        </main>
      )}

      {CONVERSATION_PILOT_ENABLED && activeTab === 'assistant' && <section className="assistant-page"><header><h1>Jouft assistant</h1><button className="ghost small" onClick={() => navigateBack('market')}>Back</button></header><AssistantConversation key={session.id || session.email || 'local'} client={conversationClient.client} getAuth={async () => conversationClient.authContext(clerkEnabled && getBearerToken ? await getBearerToken() : '')} onPhotos={openAssistantListingPhotos} renderWorkflow={LISTING_AGENT_ENABLED ? renderConversationWorkflow : null} /></section>}
      {activeTab !== 'assistant' && <button className="app-assistant-launcher" type="button" aria-label={appAssistantOpen ? 'Close Jouft assistant' : 'Open Jouft assistant'} title="Jouft assistant" onClick={() => CONVERSATION_PILOT_ENABLED ? navigateToTab('assistant') : setAppAssistantOpen((open) => !open)}><span className="app-assistant-logo-j" aria-hidden="true"><img src={jouftLogo} alt="" /></span></button>}
      {appAssistantOpen && !CONVERSATION_PILOT_ENABLED && (
        <aside className="app-assistant-panel" aria-label="Jouft assistant">
          <header><div><small>JOUFT ASSISTANT</small><strong>{LISTING_AGENT_ENABLED && appAssistantListingFlow ? (appAssistantReviewListingId ? 'Review your listing' : 'Create your listing') : 'What would you like to do?'}</strong></div><button type="button" aria-label="Close assistant" onClick={() => setAppAssistantOpen(false)}>×</button></header>
          {CONVERSATION_PILOT_ENABLED ? <AssistantConversation key={session.id || session.email || 'local'} client={conversationClient.client} getAuth={async () => conversationClient.authContext(clerkEnabled && getBearerToken ? await getBearerToken() : '')} onPhotos={openAssistantListingPhotos} /> : <>
          <div ref={listingAssistantMessagesRef} className="app-assistant-transcript" aria-live="polite">
            {appAssistantMessages.length === 0 && <div className="app-assistant-turn assistant"><span aria-hidden="true"><LogoJ small /></span><p>I can help create a listing, find matches, start a trade, or check shipping. Just tell me what you need.</p></div>}
            {!(LISTING_AGENT_ENABLED && appAssistantListingFlow) && appAssistantMessages.map((message, index) => <div className={`app-assistant-turn ${message.role}`} key={message.message_id || `${message.role}-${index}`}>
              {message.role === 'assistant' && <span aria-hidden="true"><LogoJ small /></span>}
              <div><p>{message.content}</p>
                {message.listings?.length > 0 && <div className="app-assistant-results">{message.listings.map((listing, listingIndex) => <Fragment key={`${listing.match_source_listing_id || ''}-${listing.listing_id}`}>
                  {listing.match_source_title && listing.match_source_listing_id !== message.listings[listingIndex - 1]?.match_source_listing_id && <h4>Matches for {listing.match_source_title}</h4>}
                  <article>{listing.image && <button type="button" className="app-assistant-photo-button" aria-label={`View photos of ${listing.title}`} onClick={() => openAssistantListingPhotos(listing)}><img src={listing.image} alt={listing.title || 'Listing'} /></button>}<div><small>{listingIndex + 1} · {listing.brand || 'Unknown brand'}</small><strong>{listing.title}</strong><span>{listing.size || 'Size not provided'} · {displayConditionLabel(listing.condition)}</span></div></article></Fragment>)}</div>}
                {message.trades?.length > 0 && <div className="app-assistant-status-list">{message.trades.map((trade) => <article key={trade.offer_id}><strong>{trade.target_listing?.title || 'Trade offer'}</strong><span>Status: {trade.status}</span></article>)}</div>}
                {message.shipments?.length > 0 && <div className="app-assistant-status-list">{message.shipments.map((shipment) => <article key={shipment.shipment_id}><strong>{shipment.carrier || 'Shipment'} · {shipment.tracking_number || 'Tracking pending'}</strong><span>{shipment.tracking_status_details || shipment.tracking_status || shipment.status}</span></article>)}</div>}
                {message.requires_confirmation && index === appAssistantMessages.length - 1 && appAssistantContext.pending_action && <div className="listing-chat-quick-replies" role="group" aria-label="Confirm action"><button type="button" className="primary small" disabled={appAssistantBusy} onClick={() => sendAppAssistantMessage('Yes')}>Yes</button><button type="button" className="ghost small" disabled={appAssistantBusy} onClick={() => sendAppAssistantMessage('No')}>No</button></div>}
              </div>
            </div>)}
            {LISTING_AGENT_ENABLED && appAssistantListingFlow && <ListingAgentChat onContext={context => setAppAssistantContext(previous => ({ ...previous, ...context, pending_action: null }))} onOpenPhotos={({ images, title, listing }) => openZoomedListingImage({ src: images[0], images, alt: title, disclosureListing: listing })} initialListingId={appAssistantReviewListingId} newSessionRequestId={appAssistantNewSessionRequestId} onStartNew={() => { setAppAssistantReviewListingId(null); setAppAssistantNewSessionRequestId(null) }} onExit={() => { setAppAssistantListingFlow(false); setAppAssistantReviewListingId(null); setAppAssistantNewSessionRequestId(null) }} apiBaseUrl={apiBaseUrl} apiKey={apiKey} getBearerToken={getBearerToken} clerkEnabled={clerkEnabled} />}
            {appAssistantListingFlow && !LISTING_AGENT_ENABLED && <div className="app-assistant-listing-flow">
              <div className="app-assistant-turn assistant"><span aria-hidden="true"><LogoJ small /></span><div><p>{createImageSlots.filter(Boolean).length ? `${createImageSlots.filter(Boolean).length}/6 photos added.` : 'Add clear photos of the item to begin.'}</p><label className="ghost small listing-chat-upload"><span>{createImageSlots.filter(Boolean).length ? 'Add more photos' : 'Choose photos'}</span><input type="file" accept="image/*" multiple onChange={(event) => { handleCreatePhotoFiles(event.target.files); event.target.value = '' }} /></label></div></div>
              {createSlotPreviewUrls.filter(Boolean).length > 0 && <div className="app-assistant-photo-row">{createSlotPreviewUrls.filter(Boolean).map((url, index) => {
                const assignment = createImageRoleCheck?.images?.[index]
                const roles = assignment ? [assignment.role, ...(assignment.additional_roles || [])].filter(Boolean) : []
                return <figure key={`${url}-${index}`}><img src={url} alt={`Item photo ${index + 1}`} />{roles.length > 0 && <figcaption>{roles.map((role) => IMAGE_ROLE_LABELS[role] || role).join(' + ')}</figcaption>}</figure>
              })}</div>}
              {createImageRoleBusy && <div className="app-assistant-turn assistant"><span aria-hidden="true"><LogoJ small /></span><p>I'm reviewing the photos and identifying each view...</p></div>}
              {createImageRoleError && <div className="app-assistant-turn assistant"><span aria-hidden="true"><LogoJ small /></span><div><p>{createImageRoleError}</p>{renderManualPhotoCategory()}</div></div>}
              {!createImageRoleBusy && <PhotoAnalysisSummary result={createImageRoleCheck} />}
              {createImageRoleCheck?.missing_required?.length > 0 && <div className="app-assistant-turn assistant"><span aria-hidden="true"><LogoJ small /></span><div><p>Please add {createImageRoleCheck.missing_required.map((role) => IMAGE_ROLE_LABELS[role] || role).join(', ')} before we continue.</p></div></div>}
              {listingChatPhotoGateOpen && listingAssistantMessages.length === 0 && !createImageRoleBusy && createImageRoleCheck?.missing_required?.length === 0 && <div className="app-assistant-turn assistant"><span aria-hidden="true"><LogoJ small /></span><div><p>How would you describe the item’s condition?</p><div className="listing-chat-quick-replies"><button type="button" onClick={() => chooseListingAssistantCondition('NewWithTags')}>New with tags</button><button type="button" onClick={() => chooseListingAssistantCondition('New')}>New</button><button type="button" onClick={() => chooseListingAssistantCondition('LikeNew')}>Like new</button></div></div></div>}
              {listingAssistantMessages.map((message, index) => {
                const showSizeChoices = message.role === 'assistant'
                  && index === listingAssistantMessages.length - 1
                  && !itemSize
                  && Array.isArray(message.missing_fields)
                  && message.missing_fields.includes('size')
                return <div className={`app-assistant-turn ${message.role}`} key={`listing-${message.role}-${index}`}>
                  {message.role === 'assistant' && <span aria-hidden="true"><LogoJ small /></span>}
                  <div>
                    <p>{message.content}</p>
                    {showSizeChoices && <div className="listing-chat-quick-replies">{sizeOptionsForCategory(category).map((size) => <button key={size} type="button" onClick={() => chooseListingAssistantSize(size)}>{size}</button>)}</div>}
                    {message.listings?.length > 0 && <div className="app-assistant-results">{message.listings.map((listing, listingIndex) => <article key={listing.listing_id}><div><small>{listingIndex + 1} · {listing.brand || 'Unknown brand'}</small><strong>{listing.title}</strong><span>{listing.size || 'Size not provided'} · {displayConditionLabel(listing.condition)}</span></div></article>)}</div>}
                  </div>
                </div>
              })}
              {listingChatStage === 'confirm' && <div className="app-assistant-turn assistant"><span aria-hidden="true"><LogoJ small /></span><div className="app-assistant-workflow-summary"><strong>Review before analysis</strong><p>Category: {category ? category.charAt(0).toUpperCase() + category.slice(1) : 'Not provided'}</p><p>Condition: {displayConditionLabel(userCondition) || 'Not provided'}</p><p>Size: {itemSize || 'Not provided'}</p><p>Tell me what to change, or say “go ahead” to create the private draft and begin analysis.</p></div></div>}
              {listingChatStage === 'analyzing' && <div className="app-assistant-turn assistant"><span aria-hidden="true"><LogoJ small /></span><div className="app-assistant-analysis-status" role="status"><span className="image-processing-spinner" aria-hidden="true" /><div><strong>Analyzing your listing</strong><p>I'm identifying the item, researching its value, and preparing the details. This can take up to two minutes.</p></div></div></div>}
              {listingChatStage === 'review' && listingChatListing && <div className="app-assistant-turn assistant"><span aria-hidden="true"><LogoJ small /></span><div className="app-assistant-listing-result">
                {getListingGallery(listingChatListing)[0] && <img src={getListingGallery(listingChatListing)[0]} alt={listingChatListing.title || 'Analyzed listing'} />}
                <small>{listingChatListing.brand || 'Unknown brand'}</small>
                <strong>{listingChatListing.title || 'Listing draft'}</strong>
                <span>{listingChatListing.category || category} · {listingChatListing.size || itemSize || 'Size not provided'} · {displayConditionLabel(listingChatListing.condition || userCondition)}</span>
                {Number(listingChatListing.estimatedValue || 0) > 0 && <span>Estimated trade value: {itemMoney(listingChatListing.estimatedValue)}</span>}
                {listingChatListing.description && <p>{listingChatListing.description}</p>}
                {listingChatListing.generatedImages?.[0] && <figure className="app-assistant-generated-preview"><img src={listingChatListing.generatedImages[0]} alt={`AI-generated mannequin preview for ${listingChatListing.title || 'listing'}`} /><figcaption>{MANNEQUIN_DISCLAIMER}</figcaption></figure>}
                <p>Tell me what you'd like to change, or say “publish it” when everything looks right.</p>
              </div></div>}
              {listingChatStage === 'published' && listingChatListing && <div className="app-assistant-turn assistant"><span aria-hidden="true"><LogoJ small /></span><div className="app-assistant-published-result"><strong>Your listing is live</strong><p>{listingChatMatches.length ? `I found ${listingChatMatches.length} potential ${listingChatMatches.length === 1 ? 'match' : 'matches'}. Tell me which one you want by number or title, and I'll help prepare the trade.` : 'No close matches are available yet. I’ll keep matching it as marketplace inventory changes.'}</p>{listingChatMatches.length > 0 && <div className="app-assistant-results">{listingChatMatches.map((match, matchIndex) => <article key={match.id || match.listing_id}>{getListingGallery(match)[0] && <img src={getListingGallery(match)[0]} alt={match.title || 'Matched listing'} />}<div><small>{matchIndex + 1} · {match.brand || 'Unknown brand'}</small><strong>{match.title || 'Matched listing'}</strong><span>{match.size || 'Size not provided'} · {displayConditionLabel(match.condition)}</span></div></article>)}</div>}</div></div>}
              {listingAssistantBusy && <div className="app-assistant-turn assistant"><span aria-hidden="true"><LogoJ small /></span><p>Thinking…</p></div>}
              {listingAssistantError && <p className="app-assistant-error">{listingAssistantError}</p>}
            </div>}
            {appAssistantBusy && <div className="app-assistant-turn assistant"><span aria-hidden="true"><LogoJ small /></span><p>Thinking…</p></div>}
            {appAssistantError && <p className="app-assistant-error">{appAssistantError}</p>}
          </div>
          {!(LISTING_AGENT_ENABLED && appAssistantListingFlow) && <>
          <form className="app-assistant-compose" onSubmit={(event) => { event.preventDefault(); if (appAssistantListingFlow) { const value = appAssistantInput; setAppAssistantInput(''); void sendListingAssistantMessage(value) } else { void sendAppAssistantMessage() } }}><textarea value={appAssistantInput} onChange={(event) => setAppAssistantInput(event.target.value)} placeholder={appAssistantListingFlow ? (listingChatStage === 'review' ? 'Describe a change or say “publish it”' : listingChatStage === 'published' ? 'Choose a match or ask what to do next' : 'Reply about your listing') : 'Ask Jouft anything'} rows={2} disabled={appAssistantBusy || listingAssistantBusy || createImageRoleBusy || listingChatStage === 'analyzing'} /><button className="primary small" type="submit" disabled={!appAssistantInput.trim() || appAssistantBusy || listingAssistantBusy || createImageRoleBusy || listingChatStage === 'analyzing'}>Send</button></form>
          </>}
          </>}
        </aside>
      )}

      {activeTab === 'sender_items' && !incomingOffers.find((offer) => offer.offer_id === proposalBrowserOfferId) && <section className="trade-picker-page"><button className="ghost" onClick={() => navigateBack('inbox')}>Back to Trades</button><p role="status">{proposalBrowserError || 'Loading trade request…'}</p></section>}
      {activeTab === 'sender_items' && proposalBrowserOfferId && incomingOffers.find((offer) => offer.offer_id === proposalBrowserOfferId) && <TradeItemPicker
        offer={incomingOffers.find((offer) => offer.offer_id === proposalBrowserOfferId)}
        items={proposalCandidatesByOffer[proposalBrowserOfferId] || []}
        loading={Boolean(offerActionBusyById[proposalBrowserOfferId])}
        error={proposalBrowserError}
        selectedId={proposalSelectionByOffer[proposalBrowserOfferId] || ''}
        onSelect={(id) => setProposalSelectionByOffer((prev) => ({ ...prev, [proposalBrowserOfferId]: id }))}
        onDetails={openTradeDetailListing}
        onConfirm={() => proposeTrade(proposalBrowserOfferId)}
        onClose={() => navigateBack('inbox')}
      />}
      {tradeDetailListing && (
        <div className="trade-detail-backdrop">
          <div className="trade-detail-shell">
            {(() => {
              const detailGallery = getListingGallery(tradeDetailListing)
              const activeDetailImageIndex = detailGallery.length > 0 ? Math.min(tradeDetailImageIndex, detailGallery.length - 1) : 0
              const activeDetailImage = detailGallery[activeDetailImageIndex]
              const ownerName = tradeDetailListing.owner || tradeDetailListing.owner_name || 'Member'
              const detailValue = tradeDetailListing.estimatedValue ?? tradeDetailListing.estimated_value
              return (
                <article className="market-selected-detail trade-detail-market-view">
                  <div className="market-selected-viewer">
                    <div className={`market-selected-gallery ${detailGallery.length <= 1 ? 'single-image' : ''}`} aria-label={`${tradeDetailListing.title || 'Listing'} images`}>
                      <div className="market-selected-main-image trade-detail-main-image">
                        {activeDetailImage ? (
                          <button
                            type="button"
                            className="listing-image-zoom-trigger"
                            onClick={() => openZoomedListingImage({
                              src: activeDetailImage,
                              images: detailGallery,
                              alt: `${tradeDetailListing.title || 'Listing'} image ${activeDetailImageIndex + 1}`,
                            })}
                            aria-label={`Magnify ${tradeDetailListing.title || 'listing'} image ${activeDetailImageIndex + 1}`}
                          >
                            <img src={activeDetailImage} alt={`${tradeDetailListing.title || 'Listing'} image ${activeDetailImageIndex + 1}`} />
                            <span className="listing-image-zoom-label">Magnify</span>
                          </button>
                        ) : (
                          <div className="listing-image-fallback">Image unavailable</div>
                        )}
                      </div>
                      {detailGallery.length > 1 && (
                        <div className="market-selected-thumbnails" aria-label="Listing image thumbnails">
                          {detailGallery.map((url, idx) => (
                            <button
                              key={`${tradeDetailListing.id || tradeDetailListing.listing_id}-detail-thumb-${idx}`}
                              type="button"
                              className={idx === activeDetailImageIndex ? 'active' : ''}
                              onClick={() => setTradeDetailImageIndex(idx)}
                              aria-label={`Show image ${idx + 1}`}
                              aria-current={idx === activeDetailImageIndex ? 'true' : undefined}
                            >
                              <img src={url} alt="" />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="market-selected-details">
                      <div className="market-selected-head">
                        <div>
                          <h3>{tradeDetailListing.title || 'Untitled listing'}</h3>
                          <p className="editorial-byline">BY {ownerFirstName(ownerName, 'Member')}</p>
                          <p className="editorial-meta">
                            {itemMoney(detailValue)} {String(tradeDetailListing.brand || 'Unknown').toUpperCase()} · {displayConditionLabel(tradeDetailListing.condition).toUpperCase()} · SIZE {String(tradeDetailListing.size || 'N/A').toUpperCase()}
                          </p>
                        </div>
                        <div className="market-selected-actions">
                          <button className="ghost small" type="button" onClick={closeTradeDetailListing}>
                            Back
                          </button>
                        </div>
                      </div>

                      <ListingDescriptionParagraphs item={tradeDetailListing} className="market-selected-description" />
                    </div>
                  </div>
                </article>
              )
            })()}
          </div>
        </div>
      )}

      {photoEditTarget && <ListingPhotoEditor src={photoEditTarget.src} onCancel={() => setPhotoEditTarget(null)} onApply={applyListingPhotoEdit} />}
      {zoomedListingImage && (
        <div
          className="listing-image-zoom-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Magnified listing image"
          onClick={closeZoomedListingImage}
        >
          <div className="listing-image-zoom-toolbar" onClick={(e) => e.stopPropagation()}>
            {isMannequinImage(zoomedListingImage.disclosureListing, zoomedListingImage.src) && <p className="mannequin-disclaimer">{MANNEQUIN_DISCLAIMER}</p>}
            {zoomedListingImage.images.length > 1 && <>
              <button type="button" aria-label="Previous photo" onClick={() => moveZoomedListingImage(-1)}>‹</button>
              <span aria-live="polite">{zoomedListingImage.index + 1} / {zoomedListingImage.images.length}</span>
              <button type="button" aria-label="Next photo" onClick={() => moveZoomedListingImage(1)}>›</button>
            </>}
            <button
              type="button"
              onClick={() => adjustZoomedListingImageScale(-0.25)}
              disabled={zoomedListingImageScale <= 0.5}
              aria-label="Zoom out"
            >
              -
            </button>
            <span>{Math.round(zoomedListingImageScale * 100)}%</span>
            <button
              type="button"
              onClick={() => adjustZoomedListingImageScale(0.25)}
              disabled={zoomedListingImageScale >= 3}
              aria-label="Zoom in"
            >
              +
            </button>
            <button type="button" onClick={() => setZoomedListingImageScale(0.5)}>
              Reset
            </button>
            <button
              type="button"
              onClick={closeZoomedListingImage}
            >
              Close
            </button>
          </div>
          <div key={zoomedListingImage.index} className="listing-image-zoom-stage" onClick={(e) => e.stopPropagation()}
            onTouchStart={e => { zoomSwipeStart.current = e.touches.length === 1 ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null }}
            onTouchEnd={e => {
              const start = zoomSwipeStart.current; zoomSwipeStart.current = null
              if (!start || !e.changedTouches[0] || zoomedListingImageScale > .5) return
              const dx = e.changedTouches[0].clientX - start.x
              const dy = e.changedTouches[0].clientY - start.y
              if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.5) moveZoomedListingImage(dx < 0 ? 1 : -1)
            }}>
            <img
              src={zoomedListingImage.src}
              alt={zoomedListingImage.alt || 'Magnified listing image'}
              style={{ width: `${zoomedListingImageScale * 100}%` }}
              onClick={() => adjustZoomedListingImageScale(0.25)}
            />
          </div>
          {zoomedListingImage.images.length > 1 && <div className="listing-zoom-thumbnails" onClick={e => e.stopPropagation()} aria-label="Photo carousel thumbnails">
            {zoomedListingImage.images.map((src, index) => <button key={`${src}-${index}`} type="button" aria-label={`Show photo ${index + 1}`} aria-current={index === zoomedListingImage.index ? 'true' : undefined}
              onClick={() => { setZoomedListingImage(current => ({ ...current, index, src })); setZoomedListingImageScale(.5) }}><img src={src} alt="" /></button>)}
          </div>}
        </div>
      )}

      {activeTab === 'market' && marketMatchesTarget && (
        <div className="market-matches-backdrop" onClick={() => navigateBack('market')}>
          <aside className={`market-matches-drawer ${similarListingsForTarget.length === 1 ? 'single-match' : ''}`} onClick={(e) => e.stopPropagation()}>
            <div className="market-matches-head">
              <div>
                <p className="eyebrow">Similar Matches</p>
                <h3>Matches for {marketMatchesTarget.title}</h3>
              </div>
              <button className="ghost small" type="button" onClick={() => navigateBack('market')}>Close</button>
            </div>
            {similarListingsForTarget.length === 0 ? (
              <p className="tiny-note">No close value matches found right now.</p>
            ) : (
              <div className={`market-matches-grid ${similarListingsForTarget.length === 1 ? 'single' : ''}`}>
                {similarListingsForTarget.map((sim) => (
                  <article key={sim.id} className="market-match-card">
                    {(Array.isArray(sim.images) && sim.images.length > 0 ? sim.images[0] : sim.image) ? (
                      <img
                        src={(Array.isArray(sim.images) && sim.images.length > 0 ? sim.images[0] : sim.image)}
                        alt={sim.title || 'Matched item'}
                      />
                    ) : (
                      <div className="market-match-empty">No image</div>
                    )}
                    {similarListingsForTarget.length === 1 && Array.isArray(sim.images) && sim.images.length > 1 && (
                      <div className="market-match-gallery-row">
                        {sim.images.slice(1, 5).map((url, idx) => (
                          <img key={`${sim.id}-extra-${idx}`} src={url} alt="" />
                        ))}
                      </div>
                    )}
                    <div className="market-match-body">
                      <strong>{itemMoney(sim.estimatedValue)}</strong>
                      <p>{sim.title || 'Untitled item'}</p>
                      <small>{sim.brand || 'Unknown brand'} • {sim.condition || 'Unknown condition'} • {sim.city || 'Unknown city'}</small>
                      <div className="listing-actions">
                        <button className="ghost small" type="button" onClick={() => openTradeDetailListing(sim)}>View details</button>
                        <button
                          className="ghost small"
                          type="button"
                          onClick={() => {
                            const target = marketMatchesTarget
                            setMarketMatchesTargetId(null)
                            if (target) openTradeComposer(target, sim.id)
                          }}
                        >
                          Start Trade
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </aside>
        </div>
      )}

      {supportListing && (
        <div className="listing-modal-overlay" role="dialog" aria-modal="true" aria-labelledby="support-modal-title">
          <form className="listing-modal-card support-modal-card" onSubmit={submitListingSupport}>
            <div className="listing-modal-head">
              <div>
                <p className="eyebrow">Customer Support</p>
                <h3 id="support-modal-title">Report a Listing Issue</h3>
              </div>
              <button className="ghost small" type="button" onClick={() => setSupportListing(null)} disabled={supportBusy}>Close</button>
            </div>
            <p className="tiny-note">{supportListing.title || 'Listing'}</p>
            <label>
              <span>Issue type</span>
              <select value={supportReason} onChange={(e) => setSupportReason(e.target.value)} disabled={supportBusy}>
                <option value="incorrect_brand_or_title">Incorrect brand or title</option>
                <option value="incorrect_valuation">Incorrect valuation</option>
                <option value="incorrect_condition">Incorrect condition</option>
                <option value="missing_product_information">Missing product information</option>
                <option value="image_processing_problem">Image-processing problem</option>
                <option value="authentication_concern">Authentication concern</option>
                <option value="other">Other</option>
              </select>
            </label>
            <label>
              <span>What is wrong?</span>
              <textarea value={supportMessage} onChange={(e) => setSupportMessage(e.target.value)} placeholder="Describe what you expected and what appears incorrect." rows={6} maxLength={4000} disabled={supportBusy} />
            </label>
            {supportError && <p className="error-text">{supportError}</p>}
            <div className="button-row">
              <button className="primary" type="submit" disabled={supportBusy || supportMessage.trim().length < 10}>{supportBusy ? 'Submitting...' : 'Submit Request'}</button>
            </div>
          </form>
        </div>
      )}

      {showCreateListingModal && (
        <div className="listing-modal-overlay">
          <div className="listing-modal-card">
            {createListingStep === 1 && createImageRoleBusy && (
              <div className="image-processing-overlay" role="status" aria-live="polite" aria-busy="true">
                <span className="image-processing-spinner" aria-hidden="true" />
                <strong>Analyzing your photos</strong>
                <p>Identifying the item category and checking each photo type...</p>
              </div>
            )}
            <div className="listing-modal-head">
              <h3>Create Listing</h3>
              <button className="ghost small" type="button" onClick={() => setShowCreateListingModal(false)} disabled={analysisLoading || createListingBusy || createImageRoleBusy}>Close</button>
            </div>
            <p className="tiny-note listing-modal-note">
              {createListingStep === 1
                ? 'Step 1 of 2: Upload photos. We’ll identify your item and check its photos.'
                : 'Step 2 of 2: Confirm the category, condition, and size.'}
            </p>
            {createListingBusy && <p className="ok-text">Uploading photos and creating listing...</p>}
            {analysisLoading && <p className="ok-text">Analyzing photos...</p>}
            {analysisError && <p className="error-text">{analysisError}</p>}
            {savedListingNotice && !analysisLoading && !createListingBusy && <p className="ok-text">{savedListingNotice}</p>}

            {createListingMode === 'standard' && <div className="listing-modal-fields">
              {createListingStep === 1 && <label>
                <span>Photos (1-6)</span>
                <input
                  id="create-listing-photo-input"
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(e) => {
                    handleCreatePhotoFiles(e.target.files)
                    setReceiptPromptPending(false)
                    setReceiptPromptDismissed(false)
                    e.target.value = ''
                  }}
                />
              </label>}
              {createListingStep === 2 && <>
              <label>
                <span>Category</span>
                <select
                  value={category}
                  onChange={(e) => {
                    const nextCategory = e.target.value
                    setCategory(nextCategory)
                    if (itemSize && !sizeOptionsForCategory(nextCategory).includes(itemSize)) setItemSize('')
                  }}
                >
                  <option value="">Select category</option>
                  <option value="clothes">Clothes</option>
                  <option value="shoes">Shoes</option>
                  <option value="handbag">Handbag</option>
                  <option value="accessories">Accessories</option>
                </select>
              </label>
              <ListingSubcategorySelector category={category} value={subcategory} onChange={setSubcategory} />
              <ListingConditionSelector value={userCondition} onChange={setUserCondition} />
              <ListingSizeSelector brand={analysisResult?.brand?.name || ''} category={category} subcategory={subcategory} title={itemTitle} value={itemSize} onChange={setItemSize} sizeDetails={itemSizeDetails} onSizeDetailsChange={setItemSizeDetails} fallbackOptions={sizeOptionsForCategory(category)} sourceUrl={brandSizeChartUrl(analysisResult?.brand?.name, category)} />
              </>}
            </div>}

            {createListingMode === 'standard' && createListingStep === 1 && <div className="listing-modal-photo-guide">
              <div className="listing-photo-check-head">
                <p className="listing-modal-label"><strong>Your photos</strong></p>
                {createImageRoleBusy && <span className="tiny-note">Checking photo types...</span>}
              </div>
              <div className="listing-modal-image-grid listing-modal-image-grid-top">
                {createSlotPreviewUrls.filter(Boolean).map((url, idx) => {
                  const assignment = createImageRoleCheck?.images?.[idx]
                  return (
                    <div key={`${url}-${idx}`} className="listing-modal-thumb">
                      <img src={url} alt={`Upload ${idx + 1}`} />
                      {assignment?.role && <span className="listing-image-role-badge">{IMAGE_ROLE_LABELS[assignment.role] || 'Other view'}</span>}
                      <button
                        className="listing-modal-remove-photo"
                        type="button"
                        onClick={() => {
                          setCreateImageSlots((prev) => prev.filter(Boolean).filter((_, imageIdx) => imageIdx !== idx))

                        }}
                      >
                        Remove
                      </button>
                    </div>
                  )
                })}
              </div>

              <div className="listing-photo-coverage">
                {!createImageRoleCheck && !createImageRoleBusy && <p className="tiny-note">Upload photos to identify the item category and check coverage.</p>}
                {createImageRoleCheck?.category && (
                  <p className="ok-text">
                    {createImageRoleCheck.category.charAt(0).toUpperCase() + createImageRoleCheck.category.slice(1)}
                  </p>
                )}
                {createImageRoleCheck?.missing_required?.length > 0 && (
                  <div className="listing-photo-missing required">
                    <strong>Required photos to add</strong>
                    <span>{createImageRoleCheck.missing_required.map((role) => IMAGE_ROLE_LABELS[role] || role).join(' · ')}</span>
                  </div>
                )}
                {createImageRoleCheck && createImageRoleCheck.missing_required?.length === 0 && (
                  <p className="ok-text">Required photo coverage is complete.</p>
                )}
                {createImageRoleCheck?.missing_recommended?.length > 0 && (
                  <div className="listing-photo-missing recommended">
                    <strong>Recommended next</strong>
                    <span>{createImageRoleCheck.missing_recommended.map((role) => IMAGE_ROLE_LABELS[role] || role).join(' · ')}</span>
                  </div>
                )}
                {createImageRoleError && (
                  <div className="listing-photo-missing warning">
                    <span>{createImageRoleError}</span>
                    {renderManualPhotoCategory()}
                  </div>
                )}
              </div>

            </div>}

            {createListingMode === 'chat' && LISTING_AGENT_ENABLED && <ListingAgentChat onContext={context => setAppAssistantContext(previous => ({ ...previous, ...context, pending_action: null }))} onOpenPhotos={({ images, title, listing }) => openZoomedListingImage({ src: images[0], images, alt: title, disclosureListing: listing })} apiBaseUrl={apiBaseUrl} apiKey={apiKey} getBearerToken={getBearerToken} clerkEnabled={clerkEnabled} />}
            {createListingMode === 'chat' && !LISTING_AGENT_ENABLED && <section className="listing-assistant is-open listing-chat-create">
              {createImageRoleError && <div role="status"><p>{createImageRoleError}</p>{renderManualPhotoCategory()}</div>}
                <div className="listing-chat-header">
                  <span className="listing-chat-avatar" aria-hidden="true"><LogoJ small /></span>
                  <div><strong>Jouft Listing Assistant</strong><small>Ready to create your listing</small></div>
                </div>
                <div className="listing-chat-photos">
                  <div className="listing-chat-turn assistant">
                    <span className="listing-chat-avatar" aria-hidden="true"><LogoJ small /></span>
                    <div className="listing-chat-bubble">
                      <p>Hi! Let’s create your listing together. Start by sharing a few clear photos, and I’ll guide you through the rest.</p>
                      <div className="listing-chat-photo-action">
                        <span>{createImageSlots.filter(Boolean).length}/6 photos added</span>
                        <label className="ghost small listing-chat-upload">
                          <span>{createImageSlots.filter(Boolean).length ? 'Add more photos' : 'Choose photos'}</span>
                          <input type="file" accept="image/*" multiple onChange={(event) => { handleCreatePhotoFiles(event.target.files); event.target.value = '' }} />
                        </label>
                      </div>
                    </div>
                  </div>
                  <div className="listing-chat-thumb-row user-photos">
                    {createSlotPreviewUrls.filter(Boolean).map((url, index) => (
                      <div className="listing-chat-thumb" key={`${url}-${index}`}>
                        <img src={url} alt={`Item photo ${index + 1}`} />
                        {createImageRoleCheck?.images?.[index]?.role && <span>{[createImageRoleCheck.images[index].role, ...(createImageRoleCheck.images[index].additional_roles || [])].map((role) => IMAGE_ROLE_LABELS[role] || 'Other view').join(' + ')}</span>}
                        <button type="button" aria-label={`Remove photo ${index + 1}`} onClick={() => setCreateImageSlots((current) => current.filter(Boolean).filter((_, photoIndex) => photoIndex !== index))}>×</button>
                      </div>
                    ))}
                  </div>
                  {createImageRoleBusy && <div className="listing-chat-turn assistant"><span className="listing-chat-avatar" aria-hidden="true"><LogoJ small /></span><p className="listing-chat-bubble listing-assistant-thinking">I’m reviewing the photos and identifying each view...</p></div>}
                  {createImageRoleCheck?.missing_required?.length > 0 && (
                    <div className="listing-chat-turn assistant" role="status">
                      <span className="listing-chat-avatar" aria-hidden="true"><LogoJ small /></span>
                      <div className="listing-chat-guidance">
                        <strong>These photos are a great start. Could you add {createImageRoleCheck.missing_required.length === 1 ? 'one more view' : 'a few more views'}?</strong>
                        {createImageRoleCheck.missing_required.map((role) => <p key={role}>{imageRoleGuidance(role)}</p>)}
                      </div>
                    </div>
                  )}
                </div>
                {listingChatPhotoGateOpen && <div className="listing-assistant-body">
                  <div ref={listingAssistantMessagesRef} className="listing-assistant-messages" aria-live="polite">
                    {listingAssistantMessages.length === 0 && (
                      <div className="listing-chat-turn assistant">
                        <span className="listing-chat-avatar" aria-hidden="true"><LogoJ small /></span>
                        <div className="listing-chat-bubble">
                          <p>Thanks for the photos! How would you describe the item’s condition?</p>
                          <div className="listing-chat-quick-replies">
                            <button type="button" onClick={() => chooseListingAssistantCondition('NewWithTags')}>New with tags</button>
                            <button type="button" onClick={() => chooseListingAssistantCondition('New')}>New</button>
                            <button type="button" onClick={() => chooseListingAssistantCondition('LikeNew')}>Like new</button>
                          </div>
                        </div>
                      </div>
                    )}
                    {listingAssistantMessages.map((message, index) => {
                      const showSizeChoices = message.role === 'assistant'
                        && index === listingAssistantMessages.length - 1
                        && !itemSize
                        && Array.isArray(message.missing_fields)
                        && message.missing_fields.includes('size')
                      return (
                        <Fragment key={`${message.role}-${index}`}>
                          <div className={`listing-chat-turn ${message.role}${message.interaction_type === 'quick_reply' ? ' quick-reply-selection' : ''}`}>
                            {message.role === 'assistant' && <span className="listing-chat-avatar" aria-hidden="true"><LogoJ small /></span>}
                            <div className={`listing-assistant-message ${message.role}`}>
                              <p>{message.content}</p>
                              {message.role === 'user' && message.interaction_type === 'quick_reply' && <small className="listing-chat-selected-label">Selected</small>}
                              {showSizeChoices && <div className="listing-chat-quick-replies">{sizeOptionsForCategory(category).map((size) => <button key={size} type="button" onClick={() => chooseListingAssistantSize(size)}>{size}</button>)}</div>}
                            </div>
                          </div>
                          {message.role === 'assistant' && /review (?:the summary|everything)/i.test(message.content) && <div className="listing-chat-turn assistant"><span className="listing-chat-avatar" aria-hidden="true"><LogoJ small /></span><div className="listing-chat-captured"><strong>Here’s what I have so far</strong><span>Category: {category ? category.charAt(0).toUpperCase() + category.slice(1) : 'I still need this'}</span><span>Condition: {displayConditionLabel(userCondition) || 'I still need this'}</span><span>Size: {itemSize || 'I still need this'}</span></div></div>}
                          {message.role === 'assistant' && message.content.startsWith('Your analysis is ready') && listingChatListing && <div className="listing-chat-result">{getListingGallery(listingChatListing)[0] && <img src={getListingGallery(listingChatListing)[0]} alt={listingChatListing.title || 'Analyzed item'} />}<div><small>{listingChatListing.brand || 'Unknown brand'}</small><strong>{listingChatListing.title || 'Listing draft'}</strong><span>{listingChatListing.category || category} · {listingChatListing.size || itemSize || 'Size not provided'} · {displayConditionLabel(listingChatListing.condition || userCondition)}</span>{Number(listingChatListing.estimatedValue || 0) > 0 && <span>Estimated trade value: {itemMoney(listingChatListing.estimatedValue)}</span>}{listingChatListing.description && <p>{listingChatListing.description}</p>}</div></div>}
                          {message.role === 'assistant' && /^(I found|I did not find)/.test(message.content) && listingChatStage === 'published' && <div className="listing-chat-workflow-card"><strong>{listingChatMatches.length ? `${listingChatMatches.length} potential ${listingChatMatches.length === 1 ? 'match' : 'matches'} found` : 'Your listing is live'}</strong><p>{listingChatMatches.length ? 'Tell me which item you like by number or title.' : 'No close matches are available yet. We’ll keep matching it as marketplace inventory changes.'}</p>{listingChatMatches.length > 0 && <div className="listing-chat-match-grid">{listingChatMatches.slice(0, 3).map((match, matchIndex) => <article key={match.id || match.listing_id}>{getListingGallery(match)[0] && <img src={getListingGallery(match)[0]} alt={match.title || 'Matched item'} />}<div><small>Match {matchIndex + 1} · {match.brand || 'Unknown brand'}</small><strong>{match.title || 'Matched listing'}</strong><span>{match.size || 'Size not provided'} · {displayConditionLabel(match.condition)}</span></div></article>)}</div>}<button className="primary small" type="button" onClick={() => { setShowCreateListingModal(false); navigateToTab('portfolio') }}>View in My Closet</button></div>}
                        </Fragment>
                      )
                    })}
                    {listingAssistantBusy && <div className="listing-chat-turn assistant"><span className="listing-chat-avatar" aria-hidden="true"><LogoJ small /></span><p className="listing-assistant-thinking">Thinking...</p></div>}
                  </div>
                  {listingChatStage === 'confirm' && (
                    <div className="listing-chat-workflow-card">
                      <strong>Ready to create and analyze</strong>
                      <p>Tell me what you’d like to change, or say “go ahead” to create the private draft and begin analysis.</p>
                    </div>
                  )}
                  {listingChatStage === 'analyzing' && (
                    <div className="listing-chat-workflow-card analyzing" role="status">
                      <span className="image-processing-spinner" aria-hidden="true" />
                      <div><strong>Analyzing your listing</strong><p>Identifying the item, evaluating condition, researching value, and preparing the draft. This may take up to two minutes.</p></div>
                    </div>
                  )}
                  {listingAssistantError && <p className="error-text listing-chat-error">{listingAssistantError}</p>}
                  {['collect', 'confirm', 'review', 'published'].includes(listingChatStage) && (
                    <div className="listing-assistant-compose">
                      <textarea
                        rows={2}
                        maxLength={2000}
                        value={listingAssistantInput}
                        onChange={(event) => setListingAssistantInput(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' && !event.shiftKey) {
                            event.preventDefault()
                            sendListingAssistantMessage()
                          }
                        }}
                        placeholder={listingChatStage === 'published' ? (listingChatTradeTarget ? 'Say “send the trade offer” or “not now”' : 'Tell me which matched item you like') : listingChatStage === 'review' ? 'Describe a change or say “publish it”' : 'Reply to the assistant'}
                        disabled={listingAssistantBusy}
                      />
                      <button className="primary small" type="button" onClick={() => sendListingAssistantMessage()} disabled={listingAssistantBusy || !listingAssistantInput.trim()}>
                        Send
                      </button>
                    </div>
                  )}
                </div>}
            </section>}

            <div className="button-row listing-modal-actions">
              <button className="ghost" type="button" onClick={() => createListingMode === 'chat' || createListingStep === 1 ? setShowCreateListingModal(false) : setCreateListingStep(1)} disabled={analysisLoading || createListingBusy}>
                {createListingMode === 'chat' || createListingStep === 1 ? 'Cancel' : 'Back'}
              </button>
              {createListingMode === 'chat' ? null : createListingStep === 1 ? <button
                className="primary"
                type="button"
                disabled={createImageRoleBusy || createImageSlots.filter(Boolean).length === 0}
                onClick={() => {
                  if (!createImageRoleCheck && !category) { setCreateImageRoleError('Select a category before continuing. Full item and pricing analysis will still run.'); return }
                  const missing = createImageRoleCheck?.missing_required || []
                  if (missing.length > 0) {
                    setAppAlert({
                      title: 'Required Photos Missing',
                      message: `Add: ${missing.map((role) => IMAGE_ROLE_LABELS[role] || role).join(', ')}. You can continue if these views are unavailable.`,
                      primaryLabel: 'Continue Anyway',
                      onPrimary: () => {
                        setAppAlert(null)
                        setCreateListingStep(2)
                      },
                      secondaryLabel: 'Add Photos',
                    })
                    return
                  }
                  setCreateListingStep(2)
                }}
              >
                {createImageRoleBusy ? 'Checking Photos...' : 'Continue'}
              </button> : <button
                className="primary"
                type="button"
                disabled={analysisLoading || createListingBusy}
                onClick={submitCreateListingWithPhotoCheck}
              >
                {createListingBusy ? 'Creating...' : 'Create Listing'}
              </button>}
            </div>
          </div>
        </div>
      )}

      {showStripePaymentModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', display: 'grid', placeItems: 'center', zIndex: 1100 }}>
          <div style={{ width: 'min(560px, 92vw)', background: '#fff', borderRadius: 14, padding: 18, boxShadow: '0 24px 80px rgba(0,0,0,.25)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
              <h3 style={{ margin: 0 }}>Add Payment Method</h3>
              <button className="ghost small" type="button" onClick={() => setShowStripePaymentModal(false)}>Close</button>
            </div>
            <p className="tiny-note" style={{ marginTop: 0 }}>
              Securely processed by Stripe. Your card data is never stored on this app.
            </p>
            <div id="stripe-payment-element" style={{ border: '1px solid var(--line)', borderRadius: 10, padding: 12, minHeight: 120 }} />
            {stripeUiError && <div className="tiny-note" style={{ color: '#b42318', marginTop: 8 }}>{stripeUiError}</div>}
            <div className="button-row" style={{ marginTop: 12 }}>
              <button
                className="primary"
                type="button"
                disabled={stripeUiBusy || !stripeUiReady}
                onClick={async () => {
                  try {
                    if (!stripeRef.current || !stripeElementsRef.current || !stripeUiReady) {
                      throw new Error(stripeUiError || 'Stripe payment form is still loading. Please wait a moment and try again.')
                    }
                    setStripeUiBusy(true)
                    setStripeUiError('')
                    const result = await stripeRef.current.confirmSetup({
                      elements: stripeElementsRef.current,
                      confirmParams: { return_url: window.location.href },
                      redirect: 'if_required',
                    })
                    if (result?.error) throw new Error(result.error.message || 'Failed to save payment method.')
                    const bearerToken = clerkEnabled && getBearerToken ? await getBearerToken() : null
                    const savedMethods = await syncStripePaymentMethodsRemote({
                      apiBaseUrl,
                      apiKey: clerkEnabled ? '' : apiKey.trim(),
                      bearerToken,
                    })
                    applyPaymentMethods(savedMethods)
                    setPaymentLoadError('')
                    setProfileSaveMsg('')
                    setPaymentActionMsg('Payment method saved. No additional save is needed. Your plan has not changed.')
                    setShowStripePaymentModal(false)
                  } catch (err) {
                    setPaymentActionMsg('')
                    setPaymentLoadError(err?.message || 'Failed to sync payment methods.')
                    setStripeUiError(err.message || 'Failed to save payment method.')
                  } finally {
                    setStripeUiBusy(false)
                  }
                }}
              >
                {stripeUiBusy ? 'Saving…' : 'Save Payment Method'}
              </button>
              <button className="ghost small" type="button" onClick={() => setShowStripePaymentModal(false)} disabled={stripeUiBusy}>
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {subscriptionConfirmRequest && (
        <div className="app-alert-overlay" role="presentation" onClick={() => resolveSubscriptionConfirmation(false)}>
          <section
            className="app-alert-card subscription-confirm-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="subscription-confirm-title"
            onClick={(event) => event.stopPropagation()}
          >
            <p className="eyebrow">JOUFT MEMBERSHIP</p>
            <h3 id="subscription-confirm-title">Confirm Subscription</h3>
            <p>Review your plan and payment method before we process your subscription.</p>
            <dl className="subscription-confirm-details">
              <div>
                <dt>Plan</dt>
                <dd>{subscriptionConfirmRequest.planName}</dd>
              </div>
              <div>
                <dt>Amount</dt>
                <dd>{subscriptionConfirmRequest.amountLabel}</dd>
              </div>
              <div>
                <dt>Payment</dt>
                <dd>{subscriptionConfirmRequest.paymentLabel}</dd>
              </div>
            </dl>
            <label className="subscription-consent"><input type="checkbox" checked={subscriptionConsentChecked} onChange={(event) => setSubscriptionConsentChecked(event.target.checked)} /><span>I authorize this recurring charge and agree to the <a href="/terms" target="_blank" rel="noreferrer">Terms</a>, including renewal and cancellation terms.</span></label>
            <div className="button-row app-alert-actions">
              <button className="ghost" type="button" onClick={() => resolveSubscriptionConfirmation(false)}>
                Cancel
              </button>
              <button className="primary" type="button" disabled={!subscriptionConsentChecked} onClick={() => resolveSubscriptionConfirmation(true)}>
                Process Payment
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}

function LikeIcon({ liked = false }) {
  return (
    <svg className="listing-like-icon" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M12 21s-6.7-4.35-9.23-7.95C.66 10.09 1.5 6.23 4.93 4.97c2.2-.81 4.2.1 5.53 1.73 1.33-1.63 3.33-2.54 5.53-1.73 3.43 1.26 4.27 5.12 2.16 8.08C18.7 16.65 12 21 12 21Z"
        fill={liked ? 'currentColor' : 'none'}
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function ListingImage({ src, alt, onFailed }) {
  const [status, setStatus] = useState('loading')
  const [blobUrl, setBlobUrl] = useState('')

  useEffect(() => {
    if (!src) {
      setStatus('failed')
      setBlobUrl('')
      return undefined
    }
    if (!shouldRenderListingImageAsBlob(src)) {
      setBlobUrl('')
      setStatus('direct')
      return undefined
    }

    const controller = new AbortController()
    let cancelled = false
    let createdBlobUrl = ''
    setStatus('loading')
    setBlobUrl('')
    fetchListingImageBlobUrl(src, controller.signal)
      .then((url) => {
        createdBlobUrl = url
        if (cancelled) {
          URL.revokeObjectURL(url)
          return
        }
        setBlobUrl(url)
        setStatus('loaded')
      })
      .catch((err) => {
        if (cancelled || err?.name === 'AbortError') return
        setBlobUrl('')
        setStatus('direct')
      })

    return () => {
      cancelled = true
      controller.abort()
      if (createdBlobUrl) URL.revokeObjectURL(createdBlobUrl)
    }
  }, [src])

  if (!src || status === 'failed') {
    return (
      <div className="listing-image-fallback" aria-label="No image available">
        Image unavailable
      </div>
    )
  }

  return (
    <>
      {status === 'loading' && (
        <div className="listing-image-fallback listing-image-loading" aria-label="Image loading">
          Loading image...
        </div>
      )}
      {status !== 'loading' && (
        <img
          src={blobUrl || src}
          alt={alt}
          onLoad={() => setStatus('loaded')}
          onError={() => {
            setStatus('failed')
            onFailed?.(src)
          }}
        />
      )}
    </>
  )
}

function ListingCard({ item, own = false, onEditDraft = null, onReviewListing = null, onPublishListing = null, onRemoveListing = null, onReportIssue = null, marketplaceCompact = false, onOpenTrade = null, myTradeCandidates = [], onOpenMatches = null, matchPreviewImages = [], matchPreviewListings = [], onMatchPreviewSelect = null, matchCount = null, editorialStyle = false, onOpenDetails = null, isOwnListing = false, liked = false, onToggleLike = null }) {
  const originalGallery = Array.isArray(item.images) && item.images.length > 0
    ? item.images
    : [item.image].filter(Boolean)
  const rawGallery = own ? closetCardImages(item, originalGallery) : marketplaceCardImages(item, originalGallery)
  const [failedImageSrcs, setFailedImageSrcs] = useState(() => new Set())
  useEffect(() => {
    setFailedImageSrcs(new Set())
  }, [item?.id, rawGallery.join('|')])
  const gallery = rawGallery.filter((src) => !failedImageSrcs.has(src))
  const cardGallery = gallery.slice(0, 1)
  const imageSrc = gallery[0] || null

  const statusLabel = item.status || 'Review'
  const statusClass = `status-${String(statusLabel).toLowerCase().replace(/\s+/g, '')}`
  const normalizedStatus = String(statusLabel).toLowerCase()
  const analysisInProgress = normalizedStatus === 'analyzing'
  const cardDisabled = own && analysisInProgress
  const editDisabled = own && analysisInProgress
  const analysisFailed = normalizedStatus === 'analysisfailed'
  const analysisJob = item.analysis?.debug?.analysis_job || null
  const analysisJobStatus = String(analysisJob?.status || '').toLowerCase()
  const analysisJobAttempts = Number(analysisJob?.attempts || 0)
  const analysisJobMaxAttempts = Number(analysisJob?.max_attempts || 0)
  const analysisProgressLabel = analysisInProgress
    ? analysisJobStatus === 'retrying'
      ? `Analysis retrying${analysisJobMaxAttempts ? ` (${analysisJobAttempts}/${analysisJobMaxAttempts})` : ''}.`
      : analysisJobStatus === 'running'
      ? `Analysis running${analysisJobAttempts ? ` (attempt ${analysisJobAttempts})` : ''}.`
      : 'Analysis queued.'
    : analysisFailed && analysisJob?.error
    ? `Analysis failed: ${analysisJob.error}`
    : ''
  const canReviewAndPublish = own && typeof onReviewListing === 'function' && !['active', 'analyzing', 'analysisfailed'].includes(normalizedStatus)
  const badgeLabel = item.status || 'Active'
  const badgeClass = `status-${String(badgeLabel).toLowerCase().replace(/\s+/g, '')}`
  const brandLabel = String(item.brand || '').trim() || 'Unknown brand'
  const conditionLabel = displayConditionLabel(item.condition)
  const cityLabel = String(item.city || '').trim() || 'Unknown city'
  const sizeLabel = listingDisplaySize(item)
  const isEditorial = editorialStyle || (marketplaceCompact && !own)
  const isDetailClickable = typeof onOpenDetails === 'function' && !cardDisabled
  const showLikeButton = !own && !isOwnListing && typeof onToggleLike === 'function'

  function openDetailPage() {
    if (!isDetailClickable) return
    onOpenDetails(item)
  }

  const markImageFailed = useCallback((src) => {
    if (!src) return
    setFailedImageSrcs((prev) => {
      if (prev.has(src)) return prev
      const next = new Set(prev)
      next.add(src)
      return next
    })
  }, [])

  function shareToFacebook(e) {
    e?.stopPropagation?.()
    if (typeof window === 'undefined') return
    const caption = buildListingShareCaption(item)
    const listingId = String(item?.listing_id || item?.id || '').trim()
    const base = API_DEFAULT.replace(/\/$/, '')
    const fallbackUrl = typeof window.location?.href === 'string' ? window.location.href : 'https://jouft.com'
    const shareUrl = listingId
      ? `${base}/v1/share/listings/${encodeURIComponent(listingId)}`
      : fallbackUrl
    const url = `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}&quote=${encodeURIComponent(caption)}`
    window.open(url, '_blank', 'noopener,noreferrer,width=640,height=640')
  }

  async function shareToPinterest(e) {
    e?.stopPropagation?.()
    if (typeof window === 'undefined') return
    const caption = buildListingShareCaption(item)
    const listingId = String(item?.listing_id || item?.id || '').trim()
    const base = API_DEFAULT.replace(/\/$/, '')
    const fallbackUrl = typeof window.location?.href === 'string' ? window.location.href : 'https://jouft.com'
    const shareUrl = listingId
      ? `${base}/v1/share/listings/${encodeURIComponent(listingId)}`
      : fallbackUrl
    const mediaUrl = typeof imageSrc === 'string' && imageSrc.trim() ? imageSrc.trim() : ''
    const url = `https://www.pinterest.com/pin/create/button/?url=${encodeURIComponent(shareUrl)}&description=${encodeURIComponent(caption)}${mediaUrl ? `&media=${encodeURIComponent(mediaUrl)}` : ''}`
    window.open(url, '_blank', 'noopener,noreferrer,width=900,height=700')
  }

  function renderOwnerMenus(buttonClass) {
    const closeMenu = (event) => {
      event.stopPropagation()
      event.currentTarget.closest('details')?.removeAttribute('open')
    }
    return <>
      <span className="listing-social-actions" onKeyDown={(event) => event.stopPropagation()}>
        <button type="button" className="listing-social-circle" onClick={shareToFacebook} title="Share on Facebook" aria-label="Share on Facebook"><FaFacebookF aria-hidden="true" /></button>
        <button type="button" className="listing-social-circle" onClick={shareToPinterest} title="Share on Pinterest" aria-label="Share on Pinterest"><FaPinterestP aria-hidden="true" /></button>
      </span>
      {typeof onRemoveListing === 'function' && <details className="listing-action-menu" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => {
        event.stopPropagation()
        if (event.key === 'Escape') {
          event.currentTarget.removeAttribute('open')
          event.currentTarget.querySelector('summary')?.focus()
        }
      }}>
        <summary className={buttonClass} aria-label="More listing options">More ⋯</summary>
        <div className="listing-action-menu-options">
          {typeof onRemoveListing === 'function' && <button type="button" className="listing-menu-delete" onClick={(event) => { closeMenu(event); onRemoveListing(item) }}>Delete listing</button>}
        </div>
      </details>}
    </>
  }

  return (
    <>
      <article
        className={`listing-card ${own ? 'closet-listing-card' : ''} ${isEditorial ? 'market-editorial' : ''} ${isDetailClickable ? 'is-clickable' : ''} ${cardDisabled ? 'is-disabled' : ''}`}
        onClick={isDetailClickable ? openDetailPage : undefined}
        role={isDetailClickable ? 'button' : undefined}
        tabIndex={isDetailClickable ? 0 : undefined}
        aria-disabled={cardDisabled || undefined}
        onKeyDown={isDetailClickable ? (e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            openDetailPage()
          }
        } : undefined}
      >
        <div className={`image-wrap ${!own && String(item.category || '').trim().toLowerCase() === 'shoes' ? 'shoe-fit' : ''} ${cardGallery.length > 1 ? 'multi-images' : ''}`}>
        {cardGallery.length > 1 ? (
          <div className="listing-image-grid" role="img" aria-label={`${item.title || 'Listing'} images`}>
            {cardGallery.map((src, idx) => (
              <ListingImage key={`${item.id}-gallery-${idx}`} src={src} alt={`${item.title || 'Listing'} image ${idx + 1}`} onFailed={markImageFailed} />
            ))}
          </div>
        ) : imageSrc ? (
          <ListingImage src={imageSrc} alt={item.title} onFailed={markImageFailed} />
        ) : (
          <div className="listing-image-fallback" aria-label="No image available">
            Image unavailable
          </div>
        )}
        {own && !isEditorial && normalizedStatus !== 'review' && <span className={`status-badge ${badgeClass}`}>{badgeLabel}</span>}
        {own && Number.isFinite(matchCount) && matchCount > 0 && (
          <button type="button" className="closet-match-count" aria-label={`View ${matchCount} matched ${matchCount === 1 ? 'item' : 'items'}`} onClick={(event) => { event.stopPropagation(); onOpenMatches?.(item) }} onKeyDown={(event) => event.stopPropagation()}>
            {matchCount} {matchCount === 1 ? 'MATCH' : 'MATCHES'}
          </button>
        )}
      </div>
      <div className="listing-body">
        {isEditorial ? (
          <>
            <p className="editorial-card-brand">{brandLabel}</p>
            <div className="editorial-title-row">
              <h3 className="editorial-title">{item.title || 'Untitled listing'}</h3>
              {showLikeButton && (
                <button
                  className={`editorial-match-btn listing-like-btn listing-like-title ${liked ? 'is-liked' : ''}`}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    onToggleLike()
                  }}
                  title={liked ? 'Unlike listing' : 'Like listing'}
                  aria-label={liked ? 'Unlike listing' : 'Like listing'}
                >
                  <LikeIcon liked={liked} />
                </button>
              )}
            </div>
            {own ? (
              <p className="editorial-meta closet-card-meta">
                {itemMoney(item.estimatedValue)} · SIZE {sizeLabel.toUpperCase()} · {conditionLabel.toUpperCase()}
              </p>
            ) : (
              <>
                <p className="editorial-byline">BY {ownerFirstName(item.owner, 'Member')}</p>
                <p className="editorial-meta">
                  {itemMoney(item.estimatedValue)} · SIZE {sizeLabel.toUpperCase()} · {conditionLabel.toUpperCase()}
                </p>
              </>
            )}
            {own && analysisFailed && (
              <p className="listing-analysis-failed-message">
                Analysis failed. Please manually update the listing details.
              </p>
            )}
            {own && analysisProgressLabel && (
              <p className="listing-analysis-progress-message">{analysisProgressLabel}</p>
            )}
            <div className="listing-footer editorial-footer">
              <div className="listing-actions">
                {!own && matchPreviewImages.length > 0 && (
                  <div className="editorial-match-btn marketplace-offer-preview" title="View trade-eligible closet items">
                    <button
                      className="marketplace-offer-preview-label"
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onOpenMatches?.(item)
                      }}
                    >
                      {Number(matchCount) > 0 ? `${matchCount} ${matchCount === 1 ? 'ELIGIBLE CLOSET ITEM' : 'ELIGIBLE CLOSET ITEMS'}` : 'ELIGIBLE CLOSET ITEMS'}
                    </button>
                    <span className="match-thumb-strip">
                      {matchPreviewImages.slice(0, 3).map((src, idx) => (
                        <button
                          key={`${item.id}-match-${idx}`}
                          type="button"
                          className="match-thumb-button"
                          aria-label={`Preview ${matchPreviewListings[idx]?.title || `offer item ${idx + 1}`}`}
                          onClick={(e) => {
                            e.stopPropagation()
                            onMatchPreviewSelect?.(matchPreviewListings[idx])
                          }}
                        >
                          <img src={src} alt="" className="match-thumb" />
                        </button>
                      ))}
                      {Number(matchCount) > 3 && <span className="match-thumb-more">+{matchCount - 3}</span>}
                    </span>
                  </div>
                )}
                {own && (
                  <div className="editorial-own-actions">
                    <button
                      className="editorial-match-btn"
                      type="button"
                      disabled={editDisabled}
                      title={editDisabled ? 'Cannot edit while analysis is running' : undefined}
                      onClick={(e) => {
                        e.stopPropagation()
                        if (!editDisabled) onEditDraft?.(item)
                      }}
                    >
                      <span>EDIT LISTING</span>
                    </button>
                    {renderOwnerMenus("editorial-match-btn")}
                  </div>
                )}
              </div>
            </div>
          </>
        ) : (
          <>
            <div className="listing-head">
              <h3>{item.title}</h3>
              <div className="value-chip">{itemMoney(item.estimatedValue)}</div>
            </div>
            <div className="listing-scan-row">
              <span>{brandLabel}</span>
              <span>{conditionLabel}</span>
              <span>{cityLabel}</span>
            </div>
            <p className="listing-notes listing-notes-clamp">{getListingDescription(item) || 'No description provided.'}</p>
          {own && analysisFailed && (
            <p className="listing-analysis-failed-message">
              Analysis failed. Please manually update the listing details.
            </p>
          )}
          {own && analysisProgressLabel && (
            <p className="listing-analysis-progress-message">{analysisProgressLabel}</p>
          )}
            {!marketplaceCompact && <div className="tag-row">{(item.tags || []).slice(0, 4).map((tag) => <span key={tag}>{tag}</span>)}</div>}
            {(!marketplaceCompact || !own) && (
              <div className="listing-footer">
                <div className="listing-footer-meta">
                  <small>{own ? 'Your listing' : `Listed by ${ownerFirstName(item.owner, 'Member')}`}</small>
                </div>
                <div className="listing-actions">
                  {!own && matchPreviewImages.length > 0 && (
                    <button
                      className="ghost small"
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onOpenMatches?.(item)
                      }}
                      title="View matched items from your closet"
                    >
                      <span>{Number(matchCount) > 0 ? `${matchCount} ${matchCount === 1 ? 'match' : 'matches'}` : 'Matches'}</span>
                      <span className="match-thumb-strip" aria-hidden="true">
                        {matchPreviewImages.slice(0, 3).map((src, idx) => (
                          <img key={`${item.id}-match-${idx}`} src={src} alt="" className="match-thumb" />
                        ))}
                        {Number(matchCount) > 3 && <span className="match-thumb-more">+{matchCount - 3}</span>}
                      </span>
                    </button>
                  )}
                  {!own && !isOwnListing && !isEditorial && typeof onToggleLike === 'function' && (
                    <button
                      className={`ghost small listing-like-btn ${liked ? 'is-liked' : ''}`}
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation()
                        onToggleLike()
                      }}
                      title={liked ? 'Unlike listing' : 'Like listing'}
                      aria-label={liked ? 'Unlike listing' : 'Like listing'}
                    >
                      <LikeIcon liked={liked} />
                    </button>
                  )}
                  {own && (
                    <>
                      <button
                        className="ghost small"
                        type="button"
                        disabled={editDisabled}
                        title={editDisabled ? 'Cannot edit while analysis is running' : undefined}
                        onClick={(e) => {
                          e.stopPropagation()
                          if (!editDisabled) onEditDraft?.(item)
                        }}
                      >
                        Edit Listing
                      </button>
                      {renderOwnerMenus("ghost small")}
                    </>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>
      {cardDisabled && (
        <span className="listing-review-overlay" aria-hidden="true">Pending Review</span>
      )}
      {canReviewAndPublish && (
        <button
          className="listing-review-overlay listing-review-overlay-button"
          type="button"
          onClick={(e) => {
            e.stopPropagation()
            onReviewListing?.(item)
          }}
        >
          Review and Publish
        </button>
      )}
      </article>
    </>
  )
}

function AdminMarketplaceIntelligence({ report }) {
  if (!report) return <div className="empty-state"><h3>No marketplace report loaded</h3><p>Refresh to analyze inventory and match availability.</p></div>
  const summary = report.summary || {}
  const inventoryLeader = report.leaders?.inventory_category
  const demandLeader = report.leaders?.demand_category
  return (
    <div className="experience-report marketplace-intelligence">
      <div className="experience-summary marketplace-summary">
        <div><span>Total listings</span><strong>{Number(summary.total_listings || 0)}</strong></div>
        <div><span>Active listings</span><strong>{Number(summary.active_listings || 0)}</strong></div>
        <div><span>Created in {report.window_days} days</span><strong>{Number(summary.recent_listings || 0)}</strong></div>
        <div><span>Match coverage</span><strong>{Number(summary.match_coverage_pct || 0)}%</strong></div>
        <div className="unmatched-summary"><span>Without matches</span><strong>{Number(summary.active_listings_without_matches || 0)}</strong></div>
        <div><span>Median matches</span><strong>{Number(summary.median_available_matches || 0)}</strong></div>
        <div><span>Trade offers</span><strong>{Number(summary.offers || 0)}</strong></div>
      </div>
      <div className="marketplace-leaders">
        <article><span>Largest inventory category</span><strong>{inventoryLeader?.category || 'No data'}</strong><p>{inventoryLeader ? `${inventoryLeader.listings} listings · ${inventoryLeader.inventory_share_pct}% of inventory` : report.definitions?.inventory_popularity}</p></article>
        <article><span>Most demanded category</span><strong>{demandLeader?.category || 'Not enough offer activity'}</strong><p>{demandLeader ? `${demandLeader.offers_received} offers · ${demandLeader.offers_per_active_listing} per active listing` : report.definitions?.demand_popularity}</p></article>
      </div>
      <section className="experience-section unmatched-inventory-section">
        <div><h3>Active listings without matches</h3><p className="admin-evidence">These listings cannot currently be paired under the production value-tolerance and owner rules.</p></div>
        <div className="unmatched-reason-grid">
          {(report.unmatched_inventory?.reason_counts || []).map((reason) => <article key={reason.reason_code}><strong>{reason.listings}</strong><span>{reason.label}</span></article>)}
        </div>
        {(report.unmatched_inventory?.listings || []).length ? <div className="admin-data-table-wrap"><table className="admin-data-table unmatched-table"><thead><tr><th>Listing</th><th>Category</th><th>Value</th><th>Why no match</th></tr></thead><tbody>
          {(report.unmatched_inventory?.listings || []).map((item) => <tr key={item.listing_id}><td><strong>{item.brand}</strong><span>{item.title}</span><small>{item.listing_id}</small></td><td>{item.category}</td><td>{item.estimated_value > 0 ? `$${Number(item.estimated_value).toLocaleString()}` : 'Not valued'}</td><td><strong>{(report.unmatched_inventory?.reason_counts || []).find((reason) => reason.reason_code === item.reason_code)?.label || item.reason_code}</strong><span>{item.reason}</span></td></tr>)}
        </tbody></table></div> : <p className="admin-evidence">Every active listing currently has at least one eligible match.</p>}
        {report.unmatched_inventory?.truncated ? <p className="admin-evidence">Showing the 100 highest-value unmatched listings.</p> : null}
      </section>
      <section className="experience-section">
        <h3>Categories</h3>
        <div className="admin-data-table-wrap"><table className="admin-data-table"><thead><tr><th>Category</th><th>All</th><th>Active</th><th>New</th><th>Inventory</th><th>Offers</th><th>Offers / active</th></tr></thead><tbody>
          {(report.categories || []).map((item) => <tr key={item.category}><td>{item.category}</td><td>{item.listings}</td><td>{item.active_listings}</td><td>{item.recent_listings}</td><td>{item.inventory_share_pct}%</td><td>{item.offers_received}</td><td>{item.offers_per_active_listing}</td></tr>)}
        </tbody></table></div>
      </section>
      <section className="experience-section">
        <h3>Value bands</h3>
        <div className="value-band-grid">
          {(report.value_bands || []).map((band) => <article key={band.key}><span>{band.label}</span><strong>{band.listings}</strong><small>{band.active_listings} active · {band.share_pct}%</small></article>)}
        </div>
      </section>
      <section className="experience-section">
        <h3>Match availability by category</h3>
        <div className="admin-data-table-wrap"><table className="admin-data-table"><thead><tr><th>Category</th><th>Valued active</th><th>With matches</th><th>Coverage</th><th>Median matches</th></tr></thead><tbody>
          {(report.match_coverage_by_category || []).map((item) => <tr key={item.category}><td>{item.category}</td><td>{item.valued_active_listings}</td><td>{item.listings_with_matches}</td><td>{item.coverage_pct}%</td><td>{item.median_available_matches}</td></tr>)}
        </tbody></table></div>
        <p className="admin-evidence">{report.definitions?.available_match}</p>
      </section>
    </div>
  )
}

function AdminExperienceReport({ report }) {
  if (!report) return <div className="empty-state"><h3>No experience report loaded</h3><p>Refresh to analyze the last 30 days.</p></div>
  const sample = report.sample || {}
  return (
    <div className="experience-report">
      <div className="experience-summary">
        <div><span>Users</span><strong>{Number(sample.users || 0)}</strong></div>
        <div><span>Sessions</span><strong>{Number(sample.sessions || 0)}</strong></div>
        <div><span>Events</span><strong>{Number(sample.events || 0)}</strong></div>
        <div><span>Data quality</span><strong>{report.data_quality === 'sufficient' ? 'Ready' : 'Collecting'}</strong></div>
      </div>
      {report.data_quality !== 'sufficient' ? (
        <p className="admin-evidence">Findings are withheld until at least {report.minimum_sample} users are represented.</p>
      ) : null}
      <section className="experience-report-summary">
        <span>Agent report · Last {report.window_days} days</span>
        <p>{report.executive_summary}</p>
        <small>{report.methodology}</small>
      </section>
      <section className="experience-section">
        <h3>Priority findings</h3>
        {(report.findings || []).length ? (report.findings || []).map((finding, index) => (
          <article className="experience-finding" key={`${finding.title}-${index}`}>
            <span className={`experience-severity ${finding.severity}`}>{finding.severity}</span>
            <div><strong>{finding.title}</strong><p>{finding.evidence}</p><p className="admin-evidence">Recommended: {finding.recommendation}</p></div>
          </article>
        )) : <p className="admin-evidence">No statistically meaningful problems detected in this window.</p>}
      </section>
      <section className="experience-section">
        <h3>Recommended next steps</h3>
        {(report.next_steps || []).length ? <div className="experience-next-steps">
          {(report.next_steps || []).map((step) => (
            <article key={`${step.priority}-${step.title}`}>
              <span>{step.priority}</span>
              <div><strong>{step.title}</strong><p>{step.action}</p><small>Success measure: {step.success_metric}</small></div>
            </article>
          ))}
        </div> : <p className="admin-evidence">Continue collecting telemetry and review again after the next reporting window.</p>}
      </section>
      <section className="experience-section">
        <h3>Journey funnels</h3>
        <div className="experience-funnels">
          {(report.funnels || []).map((funnel) => (
            <article className="admin-card" key={funnel.key}>
              <h4>{funnel.label}</h4>
              <div className="experience-steps">
                {(funnel.steps || []).map((step) => (
                  <div key={step.event_name}>
                    <span>{step.label}</span><strong>{step.users}</strong>
                    {step.conversion_from_previous_pct != null ? <small>{step.conversion_from_previous_pct}% continued</small> : <small>Entry</small>}
                  </div>
                ))}
              </div>
            </article>
          ))}
        </div>
      </section>
      <section className="experience-section">
        <h3>Repeated friction</h3>
        {(report.friction_signals || []).length ? (
          <div className="experience-friction-list">
            {(report.friction_signals || []).map((signal, index) => (
              <div key={`${signal.event_name}-${signal.screen}-${index}`}>
                <strong>{signal.screen}: {signal.reason}</strong>
                <span>{signal.occurrences} occurrences · {signal.affected_users} users</span>
              </div>
            ))}
          </div>
        ) : <p className="admin-evidence">No error or failure events recorded.</p>}
      </section>
    </div>
  )
}

function AdminFailedAnalysisCard({ job, busy, onRerun, onNote }) {
  const listing = job.listing || {}
  return (
    <article className="admin-card">
      <div className="admin-card-head">
        <div>
          <p className="eyebrow">Failed Analysis</p>
          <h3>{listing.title || job.listing_id}</h3>
          <p className="listing-meta">{job.job_id} • {job.updated_at}</p>
        </div>
        <span className="value-chip">{job.stage || job.status}</span>
      </div>
      <p className="error-text">{job.error || 'No error captured.'}</p>
      <div className="admin-metrics">
        <div><span>Attempts</span><strong>{job.attempts || 0}/{job.max_attempts || 0}</strong></div>
        <div><span>Owner</span><strong>{job.owner_subject || 'n/a'}</strong></div>
        <div><span>Status</span><strong>{job.status || 'n/a'}</strong></div>
      </div>
      <div className="button-row">
        <button className="primary small" type="button" onClick={onRerun} disabled={busy}>{busy ? 'Queuing...' : 'Rerun Analysis'}</button>
        <button className="ghost small" type="button" onClick={onNote}>Add Note</button>
      </div>
    </article>
  )
}

function adminTradeListingImage(listing) {
  return getListingGallery(listing)[0] || null
}

function AdminTradeListingPreview({ listing, label, selected = false }) {
  const image = adminTradeListingImage(listing)
  const authRisk = Array.isArray(listing?.admin_auth_risk) ? listing.admin_auth_risk : []
  const authFlags = Array.isArray(listing?.admin_auth_flags) ? listing.admin_auth_flags : Array.isArray(listing?.admin_flags) ? listing.admin_flags : []
  return (
    <div className={selected ? 'admin-trade-listing selected' : 'admin-trade-listing'}>
      <div className="admin-trade-listing-image">
        {image ? <img src={image} alt={listing?.title || label || 'Trade item'} /> : <span>No image</span>}
      </div>
      <div>
        <p className="eyebrow">{label}{selected ? ' Accepted' : ''}</p>
        <strong>{listing?.title || 'Listing unavailable'}</strong>
        <small>
          {listing?.brand || 'Unknown brand'} • {displayConditionLabel(listing?.condition)} • {itemMoney(listing?.estimated_value ?? listing?.estimatedValue)}
        </small>
        <AdminAuthRiskSummary risk={authRisk} flags={authFlags} listing={listing} />
      </div>
    </div>
  )
}

function adminAuthRiskDetailsFromFlags(flags, listing = null) {
  const uniqueFlags = Array.from(new Set((Array.isArray(flags) ? flags : []).map((flag) => String(flag || '').trim()).filter(flag=>flag && flag!=='high_value_without_label_ocr')))
  return uniqueFlags.map((flag) => {
    if (flag.startsWith('authenticity_')) {
      const verdict = flag.replace(/^authenticity_/, '')
      return {
        code: flag,
        severity: 'high',
        title: 'Authenticity screen needs review',
        description: `The AI authenticity screen returned '${verdict}'. Admin should inspect label photos, logo/hardware details, and third-party authentication evidence before allowing this item to complete a trade.`,
        evidence: `admin_flag=${flag}`,
      }
    }
    if (flag === 'identity_unclear') {
      return {
        code: flag,
        severity: 'medium',
        title: 'Item identity is unclear',
        description: 'The listing has an unclear brand or title. This can cause incorrect valuation and poor trade matching, so admin should verify the item identity from images, OCR, and user-entered details.',
        evidence: `brand=${listing?.brand || 'blank'}; title=${listing?.title || 'blank'}`,
      }
    }
    if (flag === 'low_brand_confidence') {
      return {
        code: flag,
        severity: 'medium',
        title: 'Low brand confidence',
        description: 'The brand detector confidence is below the admin threshold. Admin should confirm the brand manually, especially if this item is part of a high-value trade.',
        evidence: `admin_flag=${flag}`,
      }
    }
    if (flag === 'condition_discrepancy') {
      return {code:flag,severity:'medium',title:'User condition differs from Gemini’s visual assessment',description:'Compare the user’s selected condition with Gemini’s saved visual findings.',evidence:`User condition: ${listing?.condition||'Not specified'}`}
    }
    return {
      code: flag,
      severity: 'medium',
      title: flag.replace(/_/g, ' '),
      description: 'This listing matched an admin authentication-risk rule. Review the listing images and AI debug details before the trade completes.',
      evidence: `admin_flag=${flag}`,
    }
  })
}

function AdminAuthRiskSummary({ risk, flags = [], listing = null }) {
  const structuredItems = Array.isArray(risk) ? risk.filter(item=>item && item.code!=='high_value_without_label_ocr') : []
  const items = structuredItems.length > 0 ? structuredItems : adminAuthRiskDetailsFromFlags(flags, listing)
  const review=listing?.admin_ai_review
  const verdictLabels={likely_authentic:'Likely authentic',likely_counterfeit:'Likely counterfeit',inconclusive:'Inconclusive',not_assessed:'Not assessed'}
  const assessment=<div className="admin-gemini-review">
    <p><strong>Gemini authenticity: {review?.provider==='gemini'?(verdictLabels[review.verdict]||review.verdict?.replace(/_/g,' ')||'Not assessed'):'Not assessed'}</strong>{review?.confidence!=null && review.provider==='gemini'?` · ${Math.round(review.confidence*100)}% confidence`:''}</p>
    {review?.provider==='gemini' && <><p>AI screening assessment, not definitive authentication.</p>{review.reasons?.length>0&&<ul>{review.reasons.map((text,index)=><li key={index}>{text}</li>)}</ul>}{review.required_checks?.length>0&&<p>Recommended checks: {review.required_checks.join('; ')}</p>}
    <p>User condition: {review.declared_condition||'Not specified'} · Gemini visual wear: {review.wear_level||'unclear'} · Condition tier: {review.pricing_tier?.replace(/_/g,' ')||'unclear'}</p>{review.condition_evidence?.length>0&&<p>Visual evidence: {review.condition_evidence.join('; ')}</p>}</>}
  </div>
  if (items.length === 0) {
    return (
      <div className="admin-auth-risk-summary clear">
        <strong>Authenticity &amp; condition: No active review flags</strong>
        {assessment}
      </div>
    )
  }
  return (
    <div className="admin-auth-risk-summary">
      <strong>Authenticity &amp; condition review</strong>
      {assessment}
      {items.map((item, idx) => (
        <div key={`${item.code || 'risk'}-${idx}`} className={`admin-auth-risk-item severity-${String(item.severity || 'medium').toLowerCase()}`}>
          <span>{item.title || item.code || 'Risk factor'}</span>
          <p>{item.description || 'Review this listing before completing the trade.'}</p>
          {item.evidence ? <small>{item.evidence}</small> : null}
        </div>
      ))}
    </div>
  )
}

function adminValuationReasonDetailsFromFlags(flags, listing = null) {
  const analysis = listing?.analysis && typeof listing.analysis === 'object' ? listing.analysis : {}
  const valuation = analysis.valuation && typeof analysis.valuation === 'object' ? analysis.valuation : {}
  const uniqueFlags = Array.from(new Set((Array.isArray(flags) ? flags : []).map((flag) => String(flag || '').trim()).filter(Boolean)))
  return uniqueFlags.map((flag) => {
    if (flag === 'missing_value') {
      return {
        code: flag,
        severity: 'high',
        title: 'Estimated value is missing',
        description: 'The listing value is missing, null, or zero. It should be reviewed before relying on it for trade matching or dispute resolution.',
        evidence: `estimated_value=${listing?.estimated_value ?? listing?.estimatedValue ?? valuation.estimated_value ?? 'missing'}`,
      }
    }
    if (flag === 'low_valuation_confidence') {
      return {
        code: flag,
        severity: 'medium',
        title: 'Low valuation confidence',
        description: 'The valuation model returned confidence below the admin threshold. This can happen when comps are thin, noisy, inconsistent, or the item identity is uncertain.',
        evidence: `valuation_confidence=${valuation.confidence ?? 'unknown'}; threshold=0.45`,
      }
    }
    if (flag === 'fallback_valuation') {
      return {
        code: flag,
        severity: 'medium',
        title: 'Fallback valuation was used',
        description: 'The analysis appears to rely on fallback valuation logic instead of stronger MSRP, sold-comp, or resale-source evidence. Admin should review the basis before accepting the value.',
        evidence: `basis=${valuation.basis || 'fallback detected'}`,
      }
    }
    if (flag === 'analysis_warnings') {
      const warnings = Array.isArray(analysis.warnings) ? analysis.warnings.join('; ') : String(analysis.warnings || '')
      return {
        code: flag,
        severity: 'medium',
        title: 'Analysis returned warnings',
        description: 'The analysis pipeline reported warnings while producing the valuation. Admin should inspect the debug output before trusting the value.',
        evidence: warnings || 'analysis.warnings present',
      }
    }
    return {
      code: flag,
      severity: 'medium',
      title: flag.replace(/_/g, ' '),
      description: 'This listing matched an admin valuation-review rule. Review the item identity, comps, MSRP evidence, and valuation debug details.',
      evidence: `admin_flag=${flag}`,
    }
  })
}

function AdminValuationReasonSummary({ flags = [], listing = null }) {
  const items = adminValuationReasonDetailsFromFlags(flags, listing)
  if (items.length === 0) {
    return (
      <div className="admin-auth-risk-summary clear">
        <strong>Valuation review: No active flags</strong>
        <p>No current valuation review rules were triggered for this listing.</p>
      </div>
    )
  }
  return (
    <div className="admin-auth-risk-summary">
      <strong>Valuation review reasons</strong>
      {items.map((item, idx) => (
        <div key={`${item.code || 'valuation'}-${idx}`} className={`admin-auth-risk-item severity-${String(item.severity || 'medium').toLowerCase()}`}>
          <span>{item.title || item.code || 'Valuation reason'}</span>
          <p>{item.description || 'Review this listing valuation before completing the trade.'}</p>
          {item.evidence ? <small>{item.evidence}</small> : null}
        </div>
      ))}
    </div>
  )
}

function AdminShipmentCard({ shipment, listingById }) {
  const fromListing = listingById.get(String(shipment?.from_listing_id || ''))
  const toListing = listingById.get(String(shipment?.to_listing_id || ''))
  const image = adminTradeListingImage(fromListing)
  const shipCost = moneyWithCents(shipment?.shipping_cost_amount, shipment?.shipping_cost_currency || 'USD')
  const hasShipCost = shipCost !== 'N/A'
  return (
    <div className="admin-shipment-card">
      <div className="admin-shipment-image">
        {image ? <img src={image} alt={fromListing?.title || 'Shipment item'} /> : <span>No image</span>}
      </div>
      <div className="admin-shipment-body">
        <div className="admin-shipment-title-row">
          <strong>{fromListing?.title || shipment?.from_listing_id || 'Outbound item'}</strong>
          <span className="pill">{shipmentTrackingLabel(shipment)}</span>
        </div>
        <p className="tiny-note">
          {offerParticipantLabel(shipment?.from_subject)} → {offerParticipantLabel(shipment?.to_subject)}
          {toListing?.title ? ` • for ${toListing.title}` : ''}
        </p>
        <div className="admin-shipment-facts">
          <span>{shipment?.carrier || 'Carrier pending'} • {shipment?.service_level || 'Service pending'}</span>
          <span>Cost: {hasShipCost ? shipCost : 'Not captured yet'}</span>
          <span>Tracking: {shipment?.tracking_number || 'Pending'}</span>
          <span>Status: {shipment?.status || 'Pending'}</span>
          {shipment?.tracking_eta ? <span>ETA: {shipment.tracking_eta}</span> : null}
        </div>
        <p className="tiny-note">
          From {shipment?.from_city || 'city pending'} {shipment?.from_state || ''} to {shipment?.to_city || 'city pending'} {shipment?.to_state || ''}
        </p>
      </div>
    </div>
  )
}

function AdminTradeCard({ offer, onNote }) {
  const offeredListings = Array.isArray(offer.offered_listings) && offer.offered_listings.length > 0
    ? offer.offered_listings
    : offer.offered_listing ? [offer.offered_listing] : []
  const selectedOfferedId = String(offer.selected_offered_listing_id || '')
  const listingById = new Map()
  ;[offer.target_listing, offer.offered_listing, ...offeredListings].filter(Boolean).forEach((listing) => {
    const id = String(listing.id || listing.listing_id || '')
    if (id) listingById.set(id, listing)
  })
  const shipments = Array.isArray(offer.shipments) ? offer.shipments : []
  const totalShippingCost = shipments.reduce((sum, shipment) => {
    const amount = Number(shipment?.shipping_cost_amount)
    return Number.isFinite(amount) ? sum + amount : sum
  }, 0)
  const hasAnyShippingCost = shipments.some((shipment) => Number.isFinite(Number(shipment?.shipping_cost_amount)))
  const activeShipmentCount = shipments.filter((shipment) => String(shipment?.status || '').toLowerCase() !== 'cancelled').length
  return (
    <article className="admin-card">
      <div className="admin-card-head">
        <div>
          <p className="eyebrow">Trade</p>
          <h3>{offerParticipantLabel(offer.from_subject)} → {offerParticipantLabel(offer.to_subject)}</h3>
          <p className="listing-meta">{offer.offer_id} • {offer.updated_at || offer.created_at}</p>
        </div>
        <span className="value-chip">{offer.status || 'pending'}</span>
      </div>
      <div className="admin-metrics">
        <div><span>Target</span><strong>{offer.target_listing?.title || offer.target_listing_id}</strong></div>
        <div><span>Offered</span><strong>{offer.offered_listings?.length || 1}</strong></div>
        <div><span>Shipments</span><strong>{activeShipmentCount}</strong></div>
        <div><span>Shippo Cost</span><strong>{hasAnyShippingCost ? moneyWithCents(totalShippingCost) : 'Not captured'}</strong></div>
        <div><span>Accepted</span><strong>{offer.accepted_by_from && offer.accepted_by_to ? 'Both' : offer.accepted_by_from ? 'Sender' : 'No'}</strong></div>
      </div>
      <div className="admin-trade-visuals">
        <AdminTradeListingPreview listing={offer.target_listing} label="Requested Item" />
        <div className="admin-trade-offered-list">
          {offeredListings.map((listing, idx) => {
            const id = String(listing?.id || listing?.listing_id || '')
            return (
              <AdminTradeListingPreview
                key={id || `offered-${idx}`}
                listing={listing}
                label={offeredListings.length > 1 ? `Offered Choice ${idx + 1}` : 'Offered Item'}
                selected={Boolean(selectedOfferedId && id === selectedOfferedId)}
              />
            )
          })}
          {offeredListings.length === 0 ? <p className="tiny-note">Offered listing details are unavailable.</p> : null}
        </div>
      </div>
      <div className="admin-shipment-list">
        <p className="eyebrow">Shipping</p>
        {shipments.length > 0 ? shipments.map((shipment) => (
          <AdminShipmentCard key={shipment.shipment_id || `${shipment.from_listing_id}-${shipment.to_listing_id}`} shipment={shipment} listingById={listingById} />
        )) : <p className="tiny-note">No shipment labels have been created for this trade yet.</p>}
      </div>
      <div className="button-row">
        <button className="ghost small" type="button" onClick={() => onNote('trade_support')}>Trade Note</button>
        <button className="ghost small" type="button" onClick={() => onNote('refund')}>Refund Note</button>
      </div>
      <details className="debug-block">
        <summary>Trade payload</summary>
        <pre>{JSON.stringify(offer, null, 2)}</pre>
      </details>
    </article>
  )
}

function AdminBillingCard({ profile, onNote }) {
  return (
    <article className="admin-card">
      <div className="admin-card-head">
        <div>
          <p className="eyebrow">Billing Review</p>
          <h3>{profile.owner_subject}</h3>
          <p className="listing-meta">{profile.stripe_customer_id || 'no customer'} • {profile.updated_at}</p>
        </div>
        <span className="value-chip">{profile.subscription_status || 'unknown'}</span>
      </div>
      <div className="admin-metrics">
        <div><span>Plan</span><strong>{profile.subscription_plan || 'n/a'}</strong></div>
        <div><span>Cycle</span><strong>{profile.subscription_billing_cycle || 'n/a'}</strong></div>
        <div><span>Renewal</span><strong>{profile.subscription_renewal_date || 'n/a'}</strong></div>
      </div>
      <button className="ghost small" type="button" onClick={onNote}>Add Refund Note</button>
    </article>
  )
}

function AdminListingReviewCard({ listing, mode, busy, onRerun, onNote }) {
  const flags = listing.admin_flags || []
  const authRisk = Array.isArray(listing.admin_auth_risk) ? listing.admin_auth_risk : []
  const gallery = Array.isArray(listing.images) && listing.images.length > 0 ? listing.images : [listing.image].filter(Boolean)
  return (
    <article className="admin-card">
      <div className="admin-card-head">
        <div>
          <p className="eyebrow">{mode === 'risk' ? 'Authentication Risk' : 'Valuation Dispute'}</p>
          <h3>{listing.title || 'Untitled listing'}</h3>
          <p className="listing-meta">{listing.listing_id} • {listing.owner_name || listing.owner_subject}</p>
        </div>
        <span className="value-chip">{itemMoney(listing.estimated_value)}</span>
      </div>
      {gallery[0] ? <img className="admin-review-image" src={gallery[0]} alt={listing.title || 'Listing'} /> : null}
      <div className="tag-row">{flags.map((flag) => <span key={flag}>{flag}</span>)}</div>
      {mode === 'risk' ? <AdminAuthRiskSummary risk={authRisk} flags={flags} listing={listing} /> : null}
      {mode !== 'risk' ? <AdminValuationReasonSummary flags={flags} listing={listing} /> : null}
      <div className="admin-metrics">
        <div><span>Brand</span><strong>{listing.brand || 'unknown'}</strong></div>
        <div><span>Condition</span><strong>{listing.condition || 'n/a'}</strong></div>
        <div><span>Status</span><strong>{listing.status || 'n/a'}</strong></div>
      </div>
      <div className="button-row">
        <button className="primary small" type="button" onClick={onRerun} disabled={busy}>{busy ? 'Queuing...' : 'Rerun Analysis'}</button>
        <button className="ghost small" type="button" onClick={onNote}>Add Note</button>
      </div>
    </article>
  )
}

function AdminSupportNoteCard({ note }) {
  return (
    <article className="admin-card">
      <div className="admin-card-head">
        <div>
          <p className="eyebrow">{note.category}</p>
          <h3>{note.entity_type}: {note.entity_id}</h3>
          <p className="listing-meta">{note.actor_subject || 'admin'} • {note.created_at}</p>
        </div>
        <span className="value-chip">{note.status}</span>
      </div>
      <p className="listing-notes">{note.note || 'No note text.'}</p>
    </article>
  )
}

function AdminIncidentCard({ incident, busy = false, onUpdate, onEvaluate, onRerun }) {
  const details = incident.details || {}
  const [status, setStatus] = useState(incident.status || 'open')
  const [ownerSubject, setOwnerSubject] = useState(details.owner_subject || '')
  const [rootCause, setRootCause] = useState(details.root_cause || '')
  const [expectedText, setExpectedText] = useState(JSON.stringify(details.expected || incident.correction?.expected || {}, null, 2))
  const [fixReference, setFixReference] = useState(details.fix_reference || '')
  const [notes, setNotes] = useState(details.notes || '')
  const latestRun = (details.evaluation_runs || []).at(-1)

  async function saveIncident() {
    let expected = {}
    try {
      expected = expectedText.trim() ? JSON.parse(expectedText) : {}
    } catch {
      return
    }
    await onUpdate?.({ status, owner_subject: ownerSubject, root_cause: rootCause, expected, fix_reference: fixReference, notes })
  }

  return (
    <article className="admin-card">
      <div className="admin-card-head">
        <div>
          <p className="eyebrow">{incident.source || 'Production'}</p>
          <h3>{String(incident.incident_type || 'incident').replaceAll('_', ' ')}</h3>
          <p className="listing-meta">{incident.listing_id || incident.item_id || incident.job_id || incident.incident_id}</p>
        </div>
        <span className="value-chip">{incident.severity}</span>
      </div>
      <p className="listing-notes">{incident.summary}</p>
      {details.source_images?.length > 0 && <div><h4>Original product photos</h4>{details.source_images.map((entry) => <img key={entry.image_id || entry.image_url} src={adminAnalysisImageUrl(entry.image_url)} alt="Original product evidence" style={{ width: 120, height: 160, objectFit: 'contain' }} />)}</div>}
      {details.generated_assets?.length > 0 && <div><h4>Rejected mannequin image</h4>{details.generated_assets.map((entry) => <img key={entry.image_id || entry.image_url} src={adminAnalysisImageUrl(entry.image_url)} alt="Rejected AI mannequin evidence" style={{ width: 180, height: 240, objectFit: 'contain' }} />)}</div>}
      {details.notes && <p className="listing-notes">Owner feedback: {details.notes}</p>}
      <div className="admin-metrics">
        <div><span>Status</span><strong>{incident.status}</strong></div>
        <div><span>Created</span><strong>{new Date(incident.created_at).toLocaleString()}</strong></div>
        <div><span>Evaluation</span><strong>{latestRun?.outcome || incident.evaluation_case?.status || 'not run'}</strong></div>
        <div><span>Owner</span><strong>{details.owner_subject || 'unassigned'}</strong></div>
      </div>
      <div className="admin-correction-form incident-workflow-form">
        <label><span>Workflow status</span><select value={status} onChange={(event) => setStatus(event.target.value)} disabled={busy}>
          <option value="open">Open</option><option value="investigating">Investigating</option><option value="correction_approved">Correction approved</option><option value="fix_ready">Fix ready</option><option value="deployed">Deployed</option><option value="resolved">Resolved</option>
        </select></label>
        <label><span>Owner</span><input value={ownerSubject} onChange={(event) => setOwnerSubject(event.target.value)} placeholder="Admin subject or team" disabled={busy} /></label>
        <label className="admin-correction-notes"><span>Root cause</span><textarea rows="2" value={rootCause} onChange={(event) => setRootCause(event.target.value)} disabled={busy} /></label>
        <label className="admin-correction-notes"><span>Expected result (JSON)</span><textarea rows="3" value={expectedText} onChange={(event) => setExpectedText(event.target.value)} disabled={busy} /></label>
        <label><span>Fix reference</span><input value={fixReference} onChange={(event) => setFixReference(event.target.value)} placeholder="Commit, PR, or deployment" disabled={busy} /></label>
        <label className="admin-correction-notes"><span>Notes</span><textarea rows="2" value={notes} onChange={(event) => setNotes(event.target.value)} disabled={busy} /></label>
        <div className="button-row">
          <button className="primary small" type="button" onClick={saveIncident} disabled={busy}>{busy ? 'Saving...' : 'Save workflow'}</button>
          {incident.evaluation_case && <button className="ghost small" type="button" onClick={() => onEvaluate?.('auto', notes)} disabled={busy}>Run evaluation</button>}
          {incident.evaluation_case?.task === 'mannequin_generation' && <button className="ghost small" type="button" onClick={() => onEvaluate?.('passed', notes)} disabled={busy}>Approve visual result</button>}
          {onRerun && <button className="ghost small" type="button" onClick={onRerun} disabled={busy}>Rerun listing</button>}
        </div>
      </div>
      {details.evaluation_runs?.length > 0 && <details className="debug-block"><summary>Evaluation history</summary><pre>{JSON.stringify(details.evaluation_runs, null, 2)}</pre></details>}
      <details className="debug-block">
        <summary>Incident details</summary>
        <pre>{JSON.stringify(incident.details || {}, null, 2)}</pre>
      </details>
    </article>
  )
}

function offerParticipantLabel(value) {
  const raw = String(value || '')
  if (!raw) return 'unknown'
  if (raw.includes('@')) return raw.split('@')[0]
  return raw.length > 18 ? `${raw.slice(0, 18)}...` : raw
}

function adminAnalysisImageUrl(value) {
  const raw = String(value || '').trim()
  if (!raw) return null
  if (/^https?:\/\//i.test(raw)) return raw
  if (raw.startsWith('/')) return `${API_DEFAULT.replace(/\/$/, '')}${raw}`
  return null
}

function AdminAnalysisCard({ entry, busy = false, onReview }) {
  const [errorCategory, setErrorCategory] = useState('product_type_changed')
  const [expectedProductType, setExpectedProductType] = useState('')
  const [reviewNotes, setReviewNotes] = useState('')
  const [reviewed, setReviewed] = useState(entry.correction?.verdict || '')
  const response = entry.response || {}
  const debug = response.debug || {}
  const profile = response.item_profile || {}
  const imageCandidates = [
    ...(Array.isArray(response.uploaded_images)
      ? response.uploaded_images.map((image) => ({ url: image?.image_url, kind: 'Source' }))
      : []),
    ...(Array.isArray(response.generated_assets)
      ? response.generated_assets.map((image) => ({
          url: image?.image_url,
          kind: String(image?.kind || '').toLowerCase().includes('mannequin') ? 'Mannequin' : 'Generated',
        }))
      : []),
  ]
  const seenImages = new Set()
  const thumbnails = imageCandidates.flatMap((image) => {
    const url = adminAnalysisImageUrl(image.url)
    if (!url || seenImages.has(url)) return []
    seenImages.add(url)
    return [{ ...image, url }]
  })
  async function submitReview(verdict) {
    if (!onReview) return
    const prohibitedByCategory = {
      product_type_changed: ['Do not convert the item into a different product type'],
      attribute_not_preserved: ['Do not alter source garment attributes'],
      mannequin_under_dressed: ['Do not leave uncovered mannequin areas undressed'],
    }
    const saved = await onReview({
      verdict,
      error_category: verdict === 'rejected' ? errorCategory : null,
      expected_product_type: expectedProductType.trim() || null,
      prohibited_outcomes: verdict === 'rejected' ? (prohibitedByCategory[errorCategory] || []) : [],
      notes: reviewNotes.trim(),
    })
    if (saved) setReviewed(verdict)
  }
  return (
    <article className="admin-card">
      <div className="admin-card-head">
        <div>
          <p className="eyebrow">Analysis</p>
          <h3>{response.brand?.name || 'unknown'} • {response.category || 'unknown'}</h3>
          <p className="listing-meta">Owner: {entry.owner_name || entry.owner_subject || 'No linked listing'}</p>
          {entry.owner_name && entry.owner_subject && <p className="listing-meta">User ID: {entry.owner_subject}</p>}
          <p className="listing-meta">{entry.item_id} • {new Date(entry.created_at).toLocaleString()}</p>
        </div>
        <div className="value-chip">{itemMoney(response.valuation?.estimated_value)}</div>
      </div>
      {thumbnails.length > 0 && (
        <div className="admin-analysis-thumbnails" aria-label="Listing image thumbnails">
          {thumbnails.map((image, index) => (
            <figure key={`${image.url}-${index}`}>
              <img src={image.url} alt={`${image.kind} image ${index + 1} for ${response.brand?.name || 'listing'}`} loading="lazy" />
              <figcaption>{image.kind}</figcaption>
            </figure>
          ))}
        </div>
      )}
      <div className="admin-metrics">
        <div><span>Condition</span><strong>{response.condition?.grade || 'n/a'}</strong></div>
        <div><span>User condition</span><strong>{response.user_condition || 'n/a'}</strong></div>
        <div><span>Brand confidence</span><strong>{confidenceLabel(response.brand?.confidence)}</strong></div>
        <div><span>Valuation basis</span><strong>{response.valuation?.basis || 'n/a'}</strong></div>
      </div>
      <div className="tag-row">
        {(response.requested_photos || []).map((tag) => <span key={tag}>{tag}</span>)}
        {(response.warnings || []).map((tag) => <span key={tag}>{tag}</span>)}
      </div>
      <div className="admin-correction-form">
        <label>
          <span>Correction type</span>
          <select value={errorCategory} onChange={(event) => setErrorCategory(event.target.value)} disabled={busy || Boolean(reviewed)}>
            <option value="product_type_changed">Product type changed</option>
            <option value="attribute_not_preserved">Attribute not preserved</option>
            <option value="mannequin_under_dressed">Mannequin under-dressed</option>
            <option value="incorrect_brand">Incorrect brand</option>
            <option value="incorrect_condition">Incorrect condition</option>
            <option value="incorrect_valuation">Incorrect valuation</option>
            <option value="other">Other</option>
          </select>
        </label>
        <label>
          <span>Expected product type</span>
          <input value={expectedProductType} onChange={(event) => setExpectedProductType(event.target.value)} placeholder="top, jacket, jumpsuit..." disabled={busy || Boolean(reviewed)} />
        </label>
        <label className="admin-correction-notes">
          <span>Review notes</span>
          <textarea value={reviewNotes} onChange={(event) => setReviewNotes(event.target.value)} rows="2" placeholder="What should be preserved or corrected?" disabled={busy || Boolean(reviewed)} />
        </label>
        <div className="button-row">
          <button className="primary small" type="button" onClick={() => submitReview('approved')} disabled={busy || Boolean(reviewed)}>{reviewed === 'approved' ? 'Approved' : 'Approve'}</button>
          <button className="ghost small" type="button" onClick={() => submitReview('rejected')} disabled={busy || Boolean(reviewed)}>{reviewed === 'rejected' ? 'Correction saved' : 'Reject & create case'}</button>
        </div>
      </div>
      <VisualConditionDebug assessment={profile.visual_condition_assessment} />
      <details className="debug-block" open={false}>
        <summary>Debug payload</summary>
        <pre>{JSON.stringify(debug, null, 2)}</pre>
      </details>
      <details className="debug-block">
        <summary>Full response</summary>
        <pre>{JSON.stringify(response, null, 2)}</pre>
      </details>
    </article>
  )
}
