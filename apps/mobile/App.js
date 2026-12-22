import TransactionHistory from './src/components/TransactionHistory';
import { jouftUserId } from '../../packages/app-client/src/clerkIdentity.mjs';
import { notificationCursor } from '../../packages/app-client/src/notificationCursor.mjs';
import * as NotificationCursorStore from 'expo-secure-store';
import MarketplaceGuidance from './src/components/MarketplaceGuidance';
import ProfileSizeSelect from './src/components/ProfileSizeSelect';
import { PROFILE_SECTION_INFO, PROFILE_APPAREL_SIZES, PROFILE_SHOE_SIZES, sectionSnapshot, sectionSavePayload, withProfileGender, subscriptionPlanAction } from '../../packages/app-client/src/profileSettings.mjs';
import ActivityBanner from './src/components/ActivityBanner';
import { enqueueActivityBanner, dismissActivityBanner } from '../../packages/app-client/src/activityBanners.mjs';
import { MATCHING_EXPLANATION, marketplaceEmptyMessage } from '../../packages/app-client/src/marketplaceGuidance.mjs';
import { listingDisplaySize } from '../../packages/app-client/src/listingSizes.mjs';
import ListingSubcategorySelector from './src/components/ListingSubcategorySelector';
import { validListingSubcategory } from '../../packages/app-client/src/listingSubcategories.mjs';
import ListingSizeSelector from './src/components/ListingSizeSelector';
import { tradeOfferStatusMessage, tradeOfferDetailsAction } from '../../packages/app-client/src/tradeOffers.js';
import { showShippingPurchaseControls, hasDownloadableShippingLabel, downloadableShippingLabels } from '../../packages/app-client/src/shippingPurchaseControls.mjs';
import { shippingLabelNotice } from '../../packages/app-client/src/shippingLabelNotice.mjs';
import { SHIPPING_REGION_NOTICE } from '../../packages/app-client/src/shippingRegions.mjs';
import { shippingConfirmationText } from '../../packages/app-client/src/shippingConfirmation.mjs';
import BirthdayPicker from './src/components/BirthdayPicker';
import ShippingPurchaseDialog from './src/components/ShippingPurchaseDialog';
import { defaultUsername } from '../../packages/app-client/src/username.mjs';
import TrialInvitation from './src/components/TrialInvitation';
import HelpSupport from './src/components/HelpSupport';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { shareSocialListing, socialWebUrl } from './src/lib/socialSharing.mjs';
import { MANNEQUIN_DISCLAIMER, isMannequinImage, closetCardImages, marketplaceCardImages, hasSyntheticReviewAssets } from '../../packages/app-client/src/mannequinDisclosure';
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  Alert,
  Image,
  Linking,
  Modal,
  Platform,
  KeyboardAvoidingView,
  Keyboard,
  RefreshControl,
  Share,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import * as ImagePicker from 'expo-image-picker';
import { useCameraPermissions } from 'expo-camera';
import ListingCamera from './src/components/ListingCamera';
import InlinePhotoCarousel from './src/components/InlinePhotoCarousel';
import { appendListingPhotos, remainingPhotoSlots } from './src/lib/listingPhotos.mjs';
import * as ImageManipulator from 'expo-image-manipulator';
import NotificationsScreen from './src/components/NotificationsScreen';
import ListingAgentChat from './src/components/ListingAgentChat';
import AssistantConversation from './src/components/AssistantConversation';
import ThreadListingWorkflow from './src/components/ThreadListingWorkflow';
import { matchPhotoUrls } from '../../packages/app-client/src/matchPhotos';
import { nextGalleryIndex } from './src/lib/galleryPaging.mjs';
import { withPhotoCheckTimeout } from '../../packages/app-client/src/photoCheck';
import * as WebBrowser from 'expo-web-browser';
import Constants from 'expo-constants';
import { useFonts } from 'expo-font';
import { StatusBar } from 'expo-status-bar';
import { ClerkProvider, useAuth, useClerk, useSSO, useUser } from '@clerk/expo';
import { useSignIn, useSignUp } from '@clerk/expo/legacy';
import { tokenCache } from '@clerk/expo/token-cache';
import { FontAwesome, Ionicons } from '@expo/vector-icons';
import { createMobileApiClient } from './src/lib/apiClient';
import { PlusJakartaSans_400Regular } from '@expo-google-fonts/plus-jakarta-sans/400Regular';
import { PlusJakartaSans_500Medium } from '@expo-google-fonts/plus-jakarta-sans/500Medium';
import { PlusJakartaSans_600SemiBold } from '@expo-google-fonts/plus-jakarta-sans/600SemiBold';
import { PlusJakartaSans_700Bold } from '@expo-google-fonts/plus-jakarta-sans/700Bold';
import { PlusJakartaSans_800ExtraBold } from '@expo-google-fonts/plus-jakarta-sans/800ExtraBold';
import { BodoniModa_500Medium } from '@expo-google-fonts/bodoni-moda/500Medium';
import { BodoniModa_600SemiBold } from '@expo-google-fonts/bodoni-moda/600SemiBold';
import { BodoniModa_700Bold } from '@expo-google-fonts/bodoni-moda/700Bold';

WebBrowser.maybeCompleteAuthSession();

// Simulator development bundles must honor the local API even if the installed
// native shell still contains an older staging/production Expo configuration.
const API_DEFAULT = (__DEV__ ? process.env.EXPO_PUBLIC_API_BASE_URL : '') || Constants.expoConfig?.extra?.apiBaseUrl || process.env.EXPO_PUBLIC_API_BASE_URL || 'http://127.0.0.1:8000';
const LISTING_AGENT_ENABLED = process.env.EXPO_PUBLIC_LISTING_AGENT_ENABLED === 'true';
const CONVERSATION_PILOT_ENABLED = process.env.EXPO_PUBLIC_ASSISTANT_CONVERSATIONS_ENABLED === 'true';
const CLERK_PUBLISHABLE_KEY = Constants.expoConfig?.extra?.clerkPublishableKey || process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY || '';
const TEMP_SHOW_PROFILE_QUESTIONNAIRE_ON_LOGIN = false;
const ANALYSIS_FAILED_MESSAGE = 'Analysis failed. Please manually update the listing details.';
const PRIVACY_POLICY_URL = 'https://jouft.com/privacy';
const TERMS_URL = 'https://jouft.com/terms';
const CONTACT_EMAIL = 'admin@jouft.com';
const CONTACT_ADDRESS_LINES = ['120 Vantis Dr. Suite 300', 'Aliso Viejo, CA 92656', 'US'];
const CONTACT_MAP_QUERY = '120 Vantis Dr Suite 300, Aliso Viejo, CA 92656, US';
const CONTACT_DIRECTIONS_URL = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(CONTACT_MAP_QUERY)}`;
const AUTH_HOME_IMAGES = {
  hero: 'https://images.unsplash.com/photo-1617038220319-276d3cfab638?auto=format&fit=crop&w=1200&q=80',
  bags: 'https://images.unsplash.com/photo-1594223274512-ad4803739b7c?auto=format&fit=crop&w=700&q=80',
  apparel: 'https://images.unsplash.com/photo-1487222477894-8943e31ef7b2?auto=format&fit=crop&w=700&q=80',
  shoes: 'https://images.unsplash.com/photo-1543163521-1bf539c55dd2?auto=format&fit=crop&w=700&q=80',
  accessories: 'https://images.unsplash.com/photo-1524592094714-0f0654e20314?auto=format&fit=crop&w=700&q=80',
  jewelry: 'https://images.unsplash.com/photo-1617038220319-276d3cfab638?auto=format&fit=crop&w=700&q=80',
  designer: 'https://images.unsplash.com/photo-1511499767150-a48a237f0083?auto=format&fit=crop&w=700&q=80',
};
const AUTH_HOME_CATEGORIES = [
  ['Bags', '312 curated pieces', AUTH_HOME_IMAGES.bags],
  ['Apparel', '892 ready to trade', AUTH_HOME_IMAGES.apparel],
  ['Shoes', '532 designer finds', AUTH_HOME_IMAGES.shoes],
  ['Accessories', '241 finishing pieces', AUTH_HOME_IMAGES.accessories],
  ['Jewelry', '189 statement trades', AUTH_HOME_IMAGES.jewelry],
  ['Designer Collections', '126 rare edits', AUTH_HOME_IMAGES.designer],
];
const JOUFT_LOGO_IMAGE = require('./assets/jouft-logo.png');
const UPLOAD_MAX_DIMENSION = 1600;
const UPLOAD_JPEG_QUALITY = 0.82;
const TABS = ['marketplace', 'closet', 'create', 'inbox', 'profile'];
const PASSWORD_MIN_LENGTH = 8;
const PASSWORD_REQUIREMENTS = [
  `At least ${PASSWORD_MIN_LENGTH} characters`,
  'At least one letter',
  'At least one uppercase letter',
  'At least one number',
];

function valueHasAdminRole(value) {
  if (!value) return false;
  if (typeof value === 'string') return value.trim().toLowerCase() === 'admin';
  if (Array.isArray(value)) return value.some(valueHasAdminRole);
  return false;
}

function hasAdminRoleFromObject(value) {
  if (!value || typeof value !== 'object') return false;
  const candidates = [value.role, value.roles, value.orgRole, value.org_role, value.permissions];
  for (const key of ['publicMetadata', 'privateMetadata', 'metadata']) {
    const metadata = value[key];
    if (metadata && typeof metadata === 'object') candidates.push(metadata.role, metadata.roles, metadata.permissions);
  }
  return candidates.some(valueHasAdminRole);
}
const IMAGE_ROLE_LABELS = {
  full_front: 'Full front', full_back: 'Full back', side_or_profile: 'Side/profile',
  brand_label: 'Brand label', size_or_material_label: 'Size/material label',
  hardware_or_detail: 'Hardware/detail', condition_or_wear: 'Condition/wear',
  shoe_sole: 'Shoe sole', bag_interior: 'Bag interior',
  serial_or_authentication_mark: 'Serial/authentication mark', other: 'Other view',
};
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
};
function imageRoleGuidance(role) {
  return IMAGE_ROLE_GUIDANCE[role] || `For a more complete analysis, add a clear ${String(IMAGE_ROLE_LABELS[role] || role).toLowerCase()} photo.`;
}
const SUPPORT_REASONS = [
  ['incorrect_brand_or_title', 'Brand or title'],
  ['incorrect_valuation', 'Valuation'],
  ['incorrect_condition', 'Condition'],
  ['missing_product_information', 'Missing information'],
  ['image_processing_problem', 'Images'],
  ['authentication_concern', 'Authentication'],
  ['other', 'Other'],
];
const LISTINGS_PAGE_SIZE = 24;
const TAB_LABELS = {
  marketplace: 'Marketplace',
  closet: 'My Closet',
  create: 'Create',
  inbox: 'Trades',
  profile: 'Profile',
};
const TAB_ICONS = {
  marketplace: 'search-outline',
  closet: 'shirt-outline',
  create: 'add-circle-outline',
  inbox: 'chatbubbles-outline',
  profile: 'person-outline',
};

function passwordValidationError(value) {
  const password = String(value || '');
  if (password.length < PASSWORD_MIN_LENGTH) return `Password must be at least ${PASSWORD_MIN_LENGTH} characters.`;
  if (!/[A-Za-z]/.test(password)) return 'Password must include at least one letter.';
  if (!/[A-Z]/.test(password)) return 'Password must include at least one uppercase letter.';
  if (!/\d/.test(password)) return 'Password must include at least one number.';
  return '';
}
const OFFER_FILTERS = ['active', 'done'];
const SUBSCRIPTION_PLANS = [
  { key: 'free', label: 'Free', monthly: 0, annual: 0, limit: '3 listings / month' },
  { key: 'starter_15', label: 'Starter', monthly: 15, annual: 162, limit: '25 listings / month' },
  { key: 'pro_25', label: 'Pro', monthly: 25, annual: 270, limit: 'Unlimited listings' },
];
const US_NUMERIC_APPAREL_SIZE_OPTIONS = ['00', '0', '2', '4', '6', '8', '10', '12', '14', '16', '18', '20', '22', '24'];
const FEMALE_ALPHA_APPAREL_SIZE_OPTIONS = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL'];
const MALE_ALPHA_APPAREL_SIZE_OPTIONS = ['XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'];
const FEMALE_APPAREL_SIZE_OPTIONS = [...FEMALE_ALPHA_APPAREL_SIZE_OPTIONS, ...US_NUMERIC_APPAREL_SIZE_OPTIONS];
const MALE_APPAREL_SIZE_OPTIONS = [...MALE_ALPHA_APPAREL_SIZE_OPTIONS, ...US_NUMERIC_APPAREL_SIZE_OPTIONS];
const APPAREL_SIZE_OPTIONS = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL', ...US_NUMERIC_APPAREL_SIZE_OPTIONS];
const ACCESSORY_SIZE_OPTIONS = ['One Size', 'Mini', 'Small', 'Medium', 'Large', 'Adjustable'];
const FEMALE_SHOE_SIZE_OPTIONS = ['US 5', 'US 5.5', 'US 6', 'US 6.5', 'US 7', 'US 7.5', 'US 8', 'US 8.5', 'US 9', 'US 9.5', 'US 10', 'US 10.5', 'US 11', 'US 12'];
const MALE_SHOE_SIZE_OPTIONS = ['US 6', 'US 6.5', 'US 7', 'US 7.5', 'US 8', 'US 8.5', 'US 9', 'US 9.5', 'US 10', 'US 10.5', 'US 11', 'US 11.5', 'US 12', 'US 13', 'US 14'];
const PROFILE_CATEGORY_OPTIONS = ['Dresses', 'Jackets', 'Shoes', 'Handbags', 'Skirts', 'Accessories'];
const STYLE_DESCRIPTOR_OPTIONS = ['Classic', 'Trendy', 'Unique'];
const JOUFT_GOAL_OPTIONS = [
  'Refresh My Closet',
  'Trade Unworn Pieces',
  'Discover Rare Finds',
  'Access Luxury Fashion',
  'Build My Collection',
  'Sustainable Fashion',
  'Connect With Fashion Enthusiasts',
  'Trade Instead of Sell',
];
const OFFER_POLL_INTERVAL_MS = 45000;

let DeviceModule = null;
let NotificationsModule = null;
try {
  DeviceModule = require('expo-device');
} catch (e) {
  DeviceModule = null;
}
try {
  NotificationsModule = require('expo-notifications');
  NotificationsModule.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: AppState.currentState !== 'active',
      shouldShowList: AppState.currentState !== 'active',
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
} catch (e) {
  NotificationsModule = null;
}

const theme = {
  bg: '#f1f1f1',
  surface: '#fbf8f2',
  text: '#18181b',
  muted: '#4f5560',
  line: 'rgba(18, 26, 36, 0.14)',
  lineStrong: 'rgba(18, 26, 36, 0.28)',
  brand: '#4a161b',
  brandSoft: '#f1e8e1',
  panel: '#f8f8f8',
  success: '#155e4a',
  error: '#a82222',
};
const fonts = {
  body: 'PlusJakartaSans_400Regular',
  bodyMedium: 'PlusJakartaSans_500Medium',
  bodySemibold: 'PlusJakartaSans_600SemiBold',
  bodyBold: 'PlusJakartaSans_700Bold',
  bodyExtraBold: 'PlusJakartaSans_800ExtraBold',
  display: 'BodoniModa_500Medium',
  displaySemibold: 'BodoniModa_600SemiBold',
  displayBold: 'BodoniModa_700Bold',
};
let defaultFontsApplied = false;

function applyDefaultFonts() {
  if (defaultFontsApplied) return;
  Text.defaultProps = Text.defaultProps || {};
  Text.defaultProps.style = [{ fontFamily: fonts.body }, Text.defaultProps.style];
  TextInput.defaultProps = TextInput.defaultProps || {};
  TextInput.defaultProps.style = [{ fontFamily: fonts.body }, TextInput.defaultProps.style];
  defaultFontsApplied = true;
}
const ALERT_CATEGORIES = [
  { key: 'likes', label: 'Likes' },
  { key: 'trades', label: 'Trades' },
  { key: 'shipping', label: 'Shipping' },
];

const DEFAULT_ALERT_PREFS = {
  likes: true,
  trades: true,
  shipping: true,
};

function uploadBaseName(name, index) {
  const fallback = `upload-${index + 1}`;
  const cleanName = String(name || fallback);
  const dotIndex = cleanName.lastIndexOf('.');
  return dotIndex > 0 ? cleanName.slice(0, dotIndex) : cleanName;
}

async function prepareMobileImageForUpload(image, index) {
  const width = Number(image?.width || 0);
  const height = Number(image?.height || 0);
  const resizeAction = width > 0 && height > 0 && Math.max(width, height) > UPLOAD_MAX_DIMENSION
    ? [{
      resize: width >= height
        ? { width: UPLOAD_MAX_DIMENSION }
        : { height: UPLOAD_MAX_DIMENSION },
    }]
    : [];
  const result = await ImageManipulator.manipulateAsync(
    image.uri,
    resizeAction,
    { compress: UPLOAD_JPEG_QUALITY, format: ImageManipulator.SaveFormat.JPEG },
  );
  return {
    ...image,
    uri: result.uri,
    width: result.width || image.width,
    height: result.height || image.height,
    fileName: `${uploadBaseName(image.fileName || image.name, index)}.jpg`,
    mimeType: 'image/jpeg',
    fileSize: result.fileSize || image.fileSize || null,
  };
}

async function uploadImagesWithDirectFallback({ apiClient, images, auth, roleAssignments = [] }) {
  let prepared = [];
  try {
    prepared = await Promise.all((images || []).map((image, index) => prepareMobileImageForUpload(image, index)));
  } catch (e) {
    prepared = images || [];
  }
  try {
    const blobs = await Promise.all(prepared.map(async (image) => {
      const resp = await fetch(image.uri);
      if (!resp.ok) throw new Error('Could not read prepared image for upload.');
      return resp.blob();
    }));
    const presigned = await apiClient.createImageUploadSlots({
      images: prepared.map((image, index) => ({
        fileName: image.fileName || `upload-${index + 1}.jpg`,
        mimeType: image.mimeType || 'image/jpeg',
        contentLength: blobs[index]?.size || image.fileSize || null,
      })),
    }, auth);
    const slots = presigned?.upload_slots || [];
    if (slots.length !== prepared.length) throw new Error('Upload slot count did not match selected images.');
    await Promise.all(slots.map(async (slot, index) => {
      const resp = await fetch(slot.upload_url, {
        method: slot.method || 'PUT',
        headers: slot.headers || { 'Content-Type': prepared[index]?.mimeType || 'image/jpeg' },
        body: blobs[index],
      });
      if (!resp.ok) throw new Error(`Direct image upload failed (${resp.status})`);
    }));
    return apiClient.confirmImageUploads({
      itemId: presigned.item_id,
      uploadedImages: slots.map((slot, index) => ({
        image_id: slot.image_id,
        filename: prepared[index]?.fileName || `upload-${index + 1}.jpg`,
        content_type: prepared[index]?.mimeType || 'image/jpeg',
        storage_uri: slot.storage_uri,
        role_hint: roleAssignments[index]?.role || slot.role_hint,
      })),
    }, auth);
  } catch (e) {
    return apiClient.uploadImages({
      images: prepared,
      roleHints: roleAssignments.map((entry) => entry?.role || 'other'),
    }, auth);
  }
}

function titleCase(input) {
  return String(input || '')
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1).toLowerCase()}`)
    .join(' ');
}

function displayConditionLabel(input) {
  const normalized = String(input || '').replace(/[-_\s]+/g, '').toLowerCase();
  if (normalized === 'newwithtags' || normalized === 'nwt') return 'New with Tags';
  if (normalized === 'likenew') return 'Like New';
  return titleCase(input || 'unknown');
}

function shipmentTrackingLabel(shipment) {
  const raw = String(shipment?.tracking_status || shipment?.status || '').trim().toLowerCase();
  if (!hasDownloadableShippingLabel(shipment) && ['label_created', 'pre_transit', 'awaiting_address', 'awaiting_shippo_config', 'awaiting_label_url', ''].includes(raw)) return 'Carrier label not available';
  const labels = {
    label_created: 'Label created',
    pre_transit: 'Label created',
    shipped: 'In transit',
    transit: 'In transit',
    out_for_delivery: 'Out for delivery',
    delivered: 'Delivered',
    returned: 'Returned',
    exception: 'Delivery exception',
  };
  return labels[raw] || (raw ? titleCase(raw) : 'Tracking pending');
}

function buildSuggestedDescriptionFromProfile(profile) {
  const modelName = profile?.model_identification?.name?.trim?.() || '';
  const attrs = Array.isArray(profile?.model_identification?.attributes)
    ? profile.model_identification.attributes.filter((a) => typeof a === 'string' && a.trim()).slice(0, 6)
    : [];
  if (!modelName && attrs.length === 0) return '';
  if (modelName && attrs.length === 0) return `Pre-owned ${modelName}.`;
  if (!modelName && attrs.length > 0) return `Key details: ${attrs.join(', ')}.`;
  return `${modelName}. Key details: ${attrs.join(', ')}.`;
}

function normalizeImageUrl(url, apiBaseUrl) {
  if (!url || typeof url !== 'string') return null;
  const trimmed = url.trim();
  const baseUrl = String(apiBaseUrl || '').replace(/\/$/, '');
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.pathname.startsWith('/v1/images/') && parsed.hostname.endsWith('.elb.amazonaws.com')) {
        return `${baseUrl}${parsed.pathname}`;
      }
    } catch (e) {
      return trimmed;
    }
    return trimmed;
  }
  if (trimmed.startsWith('/')) return `${baseUrl}${trimmed}`;
  return null;
}

function listingOwnerSubject(item) {
  return String(item?.owner_subject || item?.ownerSubject || '').trim().toLowerCase();
}

function listingOwnerName(item) {
  return String(item?.owner_name || item?.owner || '').trim().toLowerCase();
}

function listingOwnerDisplayName(item, fallback = 'Unknown member') {
  const ownerNameRaw = String(item?.owner_name || item?.owner || '').trim();
  const ownerSubjectRaw = String(item?.owner_subject || item?.ownerSubject || '').trim();
  const ownerNameLooksLikeSubject = ownerNameRaw && (
    ownerNameRaw === ownerSubjectRaw
  );
  if (!ownerNameRaw || ownerNameLooksLikeSubject) return fallback;
  return ownerNameRaw;
}

function ownerFirstName(name, fallback = 'Member') {
  const value = String(name || '').trim();
  if (!value) return fallback;
  return `@${value.replace(/^@/, '').replace(/\s+/g, '_')}`;
}

function isSameListingOwner(left, right, currentSubject = '') {
  const normalizedCurrentSubject = String(currentSubject || '').trim().toLowerCase();
  const leftSubject = String(left?.owner_subject || left?.ownerSubject || '').trim().toLowerCase();
  const rightSubject = String(right?.owner_subject || right?.ownerSubject || '').trim().toLowerCase();
  if (leftSubject && rightSubject) return leftSubject === rightSubject;
  if (normalizedCurrentSubject && leftSubject === normalizedCurrentSubject && rightSubject === normalizedCurrentSubject) return true;
  const leftOwner = listingOwnerName(left);
  const rightOwner = listingOwnerName(right);
  return Boolean((!leftSubject || !rightSubject) && leftOwner && rightOwner && leftOwner === rightOwner);
}

function getCrossOwnerMatches(item, currentSubject = '') {
  const normalizedCurrentSubject = String(currentSubject || '').trim().toLowerCase();
  const itemOwnerSubject = listingOwnerSubject(item);
  const matches = Array.isArray(item?.matches) ? item.matches : [];
  return matches.filter((match) => {
    if (isSameListingOwner(item, match, normalizedCurrentSubject)) return false;
    if (normalizedCurrentSubject && itemOwnerSubject === normalizedCurrentSubject && listingOwnerSubject(match) === normalizedCurrentSubject) return false;
    return true;
  });
}

function getMatchPreviewImages(item, apiBaseUrl, currentSubject = '') {
  const matches = getCrossOwnerMatches(item, currentSubject);
  return matches
    .map((match) => {
      const raw = Array.isArray(match?.images) && match.images.length > 0 ? match.images[0] : match?.image;
      return normalizeImageUrl(raw, apiBaseUrl);
    })
    .filter(Boolean)
    .slice(0, 3);
}

function getMarketplaceMatchesForClosetListing(listing, marketplaceListings, currentSubject = '') {
  const targetId = String(listing?.listing_id || listing?.id || '').trim();
  if (!targetId) return [];
  const matchesById = new Map();

  for (const candidate of getCrossOwnerMatches(listing, currentSubject)) {
    const candidateId = String(candidate?.listing_id || candidate?.id || '').trim();
    if (candidateId) matchesById.set(candidateId, candidate);
  }

  for (const marketplaceListing of Array.isArray(marketplaceListings) ? marketplaceListings : []) {
    if (String(marketplaceListing?.status || '').trim().toLowerCase() !== 'active') continue;
    if (isSameListingOwner(listing, marketplaceListing, currentSubject)) continue;
    const matches = Array.isArray(marketplaceListing?.matches) ? marketplaceListing.matches : [];
    const includesTarget = matches.some((match) => (
      String(match?.listing_id || match?.id || '').trim() === targetId
    ));
    if (!includesTarget) continue;
    const marketplaceId = String(marketplaceListing?.listing_id || marketplaceListing?.id || '').trim();
    if (marketplaceId) matchesById.set(marketplaceId, marketplaceListing);
  }

  return Array.from(matchesById.values());
}

function listingGallery(listing, apiBaseUrl) {
  if (!listing || typeof listing !== 'object') return [];
  const listedImages = Array.isArray(listing.listed_images)
    ? listing.listed_images
    : (Array.isArray(listing.listedImages) ? listing.listedImages : []);
  const raw = listedImages.length > 0
    ? listedImages.map((entry) => entry?.d_img || entry?.display_image || entry?.image)
    : Array.isArray(listing.images) && listing.images.length > 0
    ? listing.images
    : [listing.image].filter(Boolean);
  const seen = new Set();
  return raw
    .map((url) => normalizeImageUrl(url, apiBaseUrl))
    .filter((url) => {
      if (!url || seen.has(url)) return false;
      seen.add(url);
      return true;
    });
}

function missingPublishFields(listing) {
  const missing = [];
  const gallery = Array.isArray(listing?.images) && listing.images.length > 0
    ? listing.images.filter(Boolean)
    : [listing?.image].filter(Boolean);
  const title = String(listing?.title || '').trim();
  const category = String(listing?.category || '').trim().toLowerCase();
  const brand = String(listing?.brand || '').trim();
  const condition = String(listing?.condition || '').trim();
  const value = Number(listing?.estimated_value ?? listing?.estimatedValue ?? 0);
  const size = String(listing?.size || '').trim();
  const validCategories = new Set(['clothes', 'shoes', 'handbag', 'accessories']);
  const validConditions = new Set(['NewWithTags', 'New', 'LikeNew']);

  if (gallery.length < 1) missing.push('photos');
  if (!title || title.toLowerCase() === 'new listing' || title.toLowerCase() === 'untitled listing') missing.push('title');
  if (!validCategories.has(category)) missing.push('category');
  if (!brand || ['unknown', 'analyzing...', 'n/a'].includes(brand.toLowerCase())) missing.push('brand');
  if (!validConditions.has(condition)) missing.push('condition');
  if (listing?.item_review_required) missing.push('manual review');
  if ((category === 'clothes' || category === 'shoes') && !size) missing.push('size');
  return missing;
}

function missingPublishFieldsMessage(listing) {
  const missing = missingPublishFields(listing);
  if (listing?.item_review_required || listing?.analysis?.pricing_review?.status === 'pending') return "This listing needs manual review before publishing.";
  return missing.length > 0
    ? `Listing missing fields: ${missing.join(', ')}. Please edit the listing and add the missing information before publishing.`
    : '';
}

function persistableImageUrl(url) {
  if (!url || typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    return parsed.pathname.startsWith('/v1/images/') ? parsed.pathname : trimmed;
  } catch {
    return trimmed;
  }
}

function persistableImageUrls(values) {
  const seen = new Set();
  return (Array.isArray(values) ? values : [])
    .map(persistableImageUrl)
    .filter((url) => {
      if (!url || seen.has(url)) return false;
      seen.add(url);
      return Boolean(normalizeImageUrl(url, ''));
    });
}

function uploadedImageUrlsFromPayload(payload) {
  const uploaded = Array.isArray(payload?.uploaded_images) ? payload.uploaded_images : [];
  return uploaded
    .map((entry) => (typeof entry?.image_url === 'string' ? entry.image_url.trim() : ''))
    .filter(Boolean);
}

function sameStringList(left, right) {
  const a = (Array.isArray(left) ? left : []).map((value) => String(value || '').trim()).filter(Boolean);
  const b = (Array.isArray(right) ? right : []).map((value) => String(value || '').trim()).filter(Boolean);
  if (a.length !== b.length) return false;
  return a.every((value, index) => value === b[index]);
}

function money(value) {
  const amount = Number(value || 0);
  return `$${Number.isFinite(amount) ? amount.toFixed(0) : '0'}`;
}

function itemMoney(value) { return value != null && Number(value)>0 ? money(value) : '' }

const JOUFT_SENDER_SHIPPING_FLAT_RATE = 6.49;
const JOUFT_SENDER_SHIPPING_FLAT_RATE_MAX_OZ = 32;

function estimatedShippingWeightOzFromListing(listing) {
  const weight = listing?.analysis?.item_profile?.shipping_profile?.estimated_weight_oz;
  if (typeof weight === 'number' && weight >= 1 && weight <= 240) return weight;
  if (typeof weight === 'string') {
    const match = weight.match(/(\d+(?:\.\d+)?)/);
    if (match) {
      let numeric = Number(match[1]);
      if (/\blb|\bpound/i.test(weight)) numeric *= 16;
      if (numeric >= 1 && numeric <= 240) return numeric;
    }
  }
  return JOUFT_SENDER_SHIPPING_FLAT_RATE_MAX_OZ;
}

function estimatedSenderShippingChargeForListings(listings) {
  const selected = Array.isArray(listings) ? listings.filter(Boolean) : [];
  if (selected.length === 0) return null;
  const maxWeightOz = Math.max(...selected.map(estimatedShippingWeightOzFromListing));
  if (maxWeightOz <= JOUFT_SENDER_SHIPPING_FLAT_RATE_MAX_OZ) {
    return { amount: JOUFT_SENDER_SHIPPING_FLAT_RATE, currency: 'USD', display: '$6.49' };
  }
  return null;
}

function makeId(prefix) {
  const cryptoApi = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (cryptoApi && typeof cryptoApi.randomUUID === 'function') {
    return `${prefix}-${cryptoApi.randomUUID()}`;
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function isGenericTradeNote(value) {
  const normalized = String(value || '').trim().toLowerCase().replace(/[.!\s]+$/g, '');
  return normalized === 'open to similar-value offers'
    || normalized === 'open to similar value offers'
    || normalized === 'no description provided';
}

function listingDescription(listing) {
  const candidates = [
    listing?.description,
    listing?.wants,
    listing?.notes,
    listing?.trade_notes,
  ];
  const first = candidates.find((value) => typeof value === 'string' && value.trim() && !isGenericTradeNote(value));
  return first ? first.trim() : '';
}

function offerOfferedListings(offer) {
  return Array.isArray(offer?.offered_listings) && offer.offered_listings.length > 0
    ? offer.offered_listings
    : (offer?.offered_listing ? [offer.offered_listing] : []);
}

function offerParticipantName(offer, role = 'from') {
  const direct = String(role === 'to' ? offer?.to_name || '' : offer?.from_name || '').trim();
  if (direct && !direct.toLowerCase().startsWith('user_')) return direct.split(/\s+/)[0];
  const subject = String(role === 'to' ? offer?.to_subject || '' : offer?.from_subject || '').trim();
  return subject && !subject.toLowerCase().startsWith('user_') ? subject.split(/\s+/)[0] : 'Member';
}

function offerActorSubject(offer, fallbackSubject = '') {
  const fallback = String(fallbackSubject || '').trim();
  const actor = String(offer?.actor_subject || offer?.actorSubject || '').trim();
  if (actor) return actor;
  if (fallback) return fallback;
  return '';
}

function normalizeShippingAddresses(addresses, fallbackProfile = null) {
  const normalized = Array.isArray(addresses)
    ? addresses
      .filter((entry) => entry && typeof entry === 'object')
      .map((entry, idx) => ({
        id: typeof entry.id === 'string' && entry.id.trim() ? entry.id : `addr-${idx + 1}`,
        label: typeof entry.label === 'string' && entry.label.trim() ? entry.label.trim() : `Address ${idx + 1}`,
        full_name: typeof entry.full_name === 'string' ? entry.full_name : '',
        address_line1: typeof entry.address_line1 === 'string' ? entry.address_line1 : '',
        address_line2: typeof entry.address_line2 === 'string' ? entry.address_line2 : '',
        city: typeof entry.city === 'string' ? entry.city : '',
        state: typeof entry.state === 'string' ? entry.state : '',
        postal_code: typeof entry.postal_code === 'string' ? entry.postal_code : '',
        country: typeof entry.country === 'string' && entry.country.trim() ? entry.country : 'US',
      }))
      .filter((entry) => entry.address_line1 && entry.city && entry.state && entry.postal_code)
    : [];
  if (normalized.length > 0) return normalized;
  const legacy = fallbackProfile && typeof fallbackProfile === 'object'
    ? {
      id: 'primary',
      label: 'Primary',
      full_name: fallbackProfile.shipping_full_name || '',
      address_line1: fallbackProfile.shipping_address_line1 || '',
      address_line2: fallbackProfile.shipping_address_line2 || '',
      city: fallbackProfile.shipping_city || '',
      state: fallbackProfile.shipping_state || '',
      postal_code: fallbackProfile.shipping_postal_code || '',
      country: fallbackProfile.shipping_country || 'US',
    }
    : null;
  if (legacy && legacy.address_line1 && legacy.city && legacy.state && legacy.postal_code) return [legacy];
  return [];
}

function isCompleteShippingAddress(address) {
  return Boolean(
    String(address?.full_name || '').trim()
    && String(address?.address_line1 || '').trim()
    && String(address?.city || '').trim()
    && String(address?.state || '').trim()
    && String(address?.postal_code || '').trim()
    && String(address?.country || '').trim()
  );
}

function completeShippingAddresses(addresses) {
  return (Array.isArray(addresses) ? addresses : []).filter(isCompleteShippingAddress);
}

function formatShippingAddress(address) {
  if (!address || typeof address !== 'object') return '';
  const cityStatePostal = [
    String(address.city || '').trim(),
    [String(address.state || '').trim(), String(address.postal_code || '').trim()].filter(Boolean).join(' '),
  ].filter(Boolean).join(', ');
  return [address.full_name, address.address_line1, address.address_line2, cityStatePostal, address.country]
    .map((part) => String(part || '').trim())
    .filter(Boolean)
    .join('\n');
}

function normalizeProfileShippingAddresses(addresses, fallbackProfile = null) {
  const normalized = Array.isArray(addresses)
    ? addresses
      .filter((entry) => entry && typeof entry === 'object')
      .map((entry) => ({
        id: typeof entry.id === 'string' && entry.id.trim() ? entry.id : makeId('ship'),
        label: typeof entry.label === 'string' ? entry.label : '',
        full_name: typeof entry.full_name === 'string' ? entry.full_name : '',
        address_line1: typeof entry.address_line1 === 'string' ? entry.address_line1 : '',
        address_line2: typeof entry.address_line2 === 'string' ? entry.address_line2 : '',
        city: typeof entry.city === 'string' ? entry.city : '',
        state: typeof entry.state === 'string' ? entry.state : '',
        postal_code: typeof entry.postal_code === 'string' ? entry.postal_code : '',
        country: typeof entry.country === 'string' && entry.country.trim() ? entry.country : 'US',
        is_default: Boolean(entry.is_default),
      }))
    : [];
  if (normalized.length > 0) return normalized;
  const fallback = normalizeShippingAddresses([], fallbackProfile);
  if (fallback.length > 0) return fallback.map((entry) => ({ ...entry, id: entry.id || makeId('ship') }));
  return [{
    id: makeId('ship'),
    label: 'Primary',
    full_name: '',
    address_line1: '',
    address_line2: '',
    city: '',
    state: '',
    postal_code: '',
    country: 'US',
    is_default: true,
  }];
}

function normalizeProfileQuiz(profile) {
  if (!profile) return null;
  return {
    ...profile,
    username: profile?.username || '',
    first_name: profile?.first_name || '',
    last_name: profile?.last_name || '',
    email: profile?.email || '',
    shipping_email: profile?.shipping_email || profile?.email || '',
    shipping_phone: profile?.shipping_phone || '',
    birthday: profile?.birthday || '',
    gender: profile?.gender || '',
    tops_size: normalizeMultiSizeValue(profile?.tops_size),
    dresses_size: normalizeMultiSizeValue(profile?.dresses_size),
    bottoms_size: normalizeMultiSizeValue(profile?.bottoms_size),
    shoes_size: normalizeMultiSizeValue(profile?.shoes_size),
    category_preferences: Array.isArray(profile?.category_preferences) ? profile.category_preferences : [],
    style_descriptors: Array.isArray(profile?.style_descriptors) ? profile.style_descriptors : [],
    jouft_goals: Array.isArray(profile?.jouft_goals) ? profile.jouft_goals : [],
  };
}

function isProfileSetupRequired(profile) {
  const firstName = String(profile?.first_name || profile?.firstName || '').trim();
  const lastName = String(profile?.last_name || profile?.lastName || '').trim();
  const email = String(profile?.email || '').trim();
  const gender = String(profile?.gender || '').trim();
  const birthday = String(profile?.birthday || '').trim();
  const addresses = completeShippingAddresses(normalizeProfileShippingAddresses(profile?.shipping_addresses, profile));
  const hasSizes = normalizeMultiSizeValue(profile?.tops_size).length > 0
    || normalizeMultiSizeValue(profile?.dresses_size).length > 0
    || normalizeMultiSizeValue(profile?.bottoms_size).length > 0
    || normalizeMultiSizeValue(profile?.shoes_size).length > 0;
  const hasStyle = Array.isArray(profile?.style_descriptors) && profile.style_descriptors.length > 0;
  const hasGoal = Array.isArray(profile?.jouft_goals) && profile.jouft_goals.length > 0;
  const plan = String(profile?.subscription_plan || '').trim().toLowerCase();
  const status = String(profile?.subscription_status || '').trim().toLowerCase();
  const hasSubscription = plan === 'free' || ['active', 'trialing'].includes(status);
  return !firstName || !lastName || !email || !gender || !birthday || addresses.length === 0 || !hasSizes || !hasStyle || !hasGoal || !hasSubscription;
}

function normalizeSelectableSubscriptionPlan(plan) {
  const raw = String(plan || '').trim();
  return SUBSCRIPTION_PLANS.some((entry) => entry.key === raw) ? raw : 'free';
}

function normalizeMultiSizeValue(value) {
  if (Array.isArray(value)) {
    return value
      .map((entry) => (typeof entry === 'string' ? entry.trim() : ''))
      .filter(Boolean);
  }
  if (typeof value !== 'string') return [];
  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

function serializeMultiSizeValue(values) {
  const normalized = normalizeMultiSizeValue(values);
  if (normalized.length === 0) return null;
  return normalized.join(', ');
}

function sizeOptionsForCategory(category) {
  const normalized = String(category || '').trim().toLowerCase();
  if (normalized === 'shoes') return PROFILE_SHOE_SIZES;
  if (normalized === 'clothes') return APPAREL_SIZE_OPTIONS;
  if (normalized === 'handbag') return ['Mini', 'Small', 'Medium', 'Large'];
  if (normalized === 'accessories') return ACCESSORY_SIZE_OPTIONS;
  return [];
}

function brandSizeChartUrl(brand, category) {
  const name = String(brand || '').trim().toLowerCase();
  if (!name || name === 'unknown') return null;
  const key = `${name}:${String(category || '').trim().toLowerCase()}`;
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
  };
  if (byCategory[key]) return byCategory[key];
  const generic = {
    gucci: 'https://www.gucci.com/us/en/st/stories/article/size-guide',
    burberry: 'https://us.burberry.com/customer-service/size-guide/',
    'jimmy choo': 'https://us.jimmychoo.com/en/customer-services/size-guide/',
    balenciaga: 'https://www.balenciaga.com/en-us/size-guide',
    chanel: 'https://www.chanel.com/us/fashion/size-guide/',
    coach: 'https://www.coach.com/customer-service-size-guide',
    'louis vuitton': 'https://us.louisvuitton.com/eng-us/faq/size-guide',
    prada: 'https://www.prada.com/us/en/customer-service/size-guide.html',
  };
  return generic[name] || null;
}

function SectionHeader({ title, subtitle, rightText, onRightPress, onHelp }) {
  return (
    <View style={styles.sectionHeader}>
      <View style={{ flex: 1 }}>
        <Text style={styles.sectionEyebrow}>{subtitle}</Text>
        <View style={{flexDirection:'row',alignItems:'center',flexWrap:'wrap'}}><Text style={styles.sectionTitle}>{title}</Text>{onHelp?<TouchableOpacity accessibilityRole="button" accessibilityLabel="How matching works" style={{minHeight:44,minWidth:44,justifyContent:'center',alignItems:'center'}} onPress={onHelp}><Ionicons name="information-circle-outline" size={18} color={theme.brand}/></TouchableOpacity>:null}</View>
      </View>
      {rightText ? (
        <TouchableOpacity style={styles.headerAction} onPress={onRightPress}>
          <Text style={styles.headerActionText}>{rightText}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

function LogoJ({ small = false }) {
  return <View style={[styles.appAssistantLogoJ, small && styles.chatLogoJ]} pointerEvents="none" accessible={false}>
    <Image source={JOUFT_LOGO_IMAGE} style={[styles.appAssistantLogoImage, small && styles.chatLogoImage]} resizeMode="stretch" accessible={false} />
  </View>;
}

function AppTabButton({ tab, activeTab, onPress }) {
  const active = tab === activeTab;
  const label = TAB_LABELS[tab] || titleCase(tab);
  const icon = TAB_ICONS[tab] || 'ellipse-outline';
  return (
    <TouchableOpacity accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{selected: active}} style={[styles.tabButton, active && styles.tabButtonActive]} onPress={() => onPress(tab)}>
      <Ionicons
        name={icon}
        size={22}
        color={active ? '#fff' : '#4a4139'}
        style={styles.tabButtonIcon}
      />
      <Text numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8} style={[styles.tabButtonText, active && styles.tabButtonTextActive]}>{label}</Text>
    </TouchableOpacity>
  );
}

function ListingCard({
  item,
  apiBaseUrl,
  showMatches = false,
  onStartTrade = null,
  onMatchPreviewSelect = null,
  startTradeDisabled = false,
  onOpenDetails = null,
  onOpenMatches = null,
  onEditDraft = null,
  onReviewListing = null,
  onPublishListing = null,
  onRemoveListing = null,
  onShareListing = null,
  onShareToPinterest = null,
  onShareToFacebook = null,
  liked = false,
  onToggleLike = null,
  currentOwnerSubject = '',
  currentUserDisplayName = '',
  showStatus = true,
  closet = false,
  matchCount = null,
}) {
  const originalImageUrl = item?.image || item?.images?.[0];
  const cardImages = closet ? closetCardImages(item, [originalImageUrl]) : marketplaceCardImages(item, item?.images?.length ? item.images : [originalImageUrl]);
  const rawImageUrl = cardImages[0];
  const fitShoeImage = !closet && String(item?.category || '').trim().toLowerCase() === 'shoes';
  const moreButtonRef = useRef(null);
  const pendingMenuDelete = useRef(false);
  const [moreMenuAnchor, setMoreMenuAnchor] = useState(null);
  const { width: menuScreenWidth, height: menuScreenHeight } = useWindowDimensions();
  useEffect(() => { setMoreMenuAnchor(null); }, [menuScreenWidth, menuScreenHeight, item?.listing_id]);
  const [imageFailed, setImageFailed] = useState(false);
  const imageUrl = normalizeImageUrl(imageFailed ? cardImages[1] : rawImageUrl, apiBaseUrl);
  useEffect(() => {
    setImageFailed(false);
  }, [rawImageUrl, apiBaseUrl]);
  const matchPreviewEntries = showMatches
    ? getCrossOwnerMatches(item, currentOwnerSubject)
      .map((candidate) => ({
        candidate,
        src: normalizeImageUrl(Array.isArray(candidate?.images) && candidate.images.length > 0 ? candidate.images[0] : candidate?.image, apiBaseUrl),
      }))
      .filter((entry) => Boolean(entry.src))
      .slice(0, 3)
    : [];
  const matchPreviewImages = matchPreviewEntries.map((entry) => entry.src);
  const marketplaceMatchCount = Number.isFinite(Number(item?.match_count))
    ? Number(item.match_count)
    : getCrossOwnerMatches(item, currentOwnerSubject).length;
  const hasMatches = marketplaceMatchCount > 0;
  const statusLabel = String(item?.status || '').trim();
  const analysisFailed = statusLabel.toLowerCase() === 'analysisfailed';
  const analyzing = statusLabel.toLowerCase() === 'analyzing';
  const analysisJob = item?.analysis?.debug?.analysis_job || null;
  const analysisJobStatus = String(analysisJob?.status || '').toLowerCase();
  const analysisJobAttempts = Number(analysisJob?.attempts || 0);
  const analysisJobMaxAttempts = Number(analysisJob?.max_attempts || 0);
  const analysisProgressLabel = analyzing
    ? analysisJobStatus === 'retrying'
      ? `Analysis retrying${analysisJobMaxAttempts ? ` (${analysisJobAttempts}/${analysisJobMaxAttempts})` : ''}.`
      : analysisJobStatus === 'running'
        ? `Analysis running${analysisJobAttempts ? ` (attempt ${analysisJobAttempts})` : ''}.`
        : 'Analysis queued.'
    : analysisFailed && analysisJob?.error
      ? `Analysis failed: ${analysisJob.error}`
      : '';
  const closetCardDisabled = analyzing && Boolean(onEditDraft || onPublishListing || onRemoveListing);
  const canReviewAndPublish = typeof onReviewListing === 'function' && !['active', 'analyzing', 'analysisfailed'].includes(statusLabel.toLowerCase());
  const isCurrentUserListing = Boolean(
    currentOwnerSubject
    && listingOwnerSubject(item)
    && listingOwnerSubject(item) === String(currentOwnerSubject || '').trim().toLowerCase()
  );
  const ownerName = ownerFirstName(
    listingOwnerDisplayName(item, isCurrentUserListing ? (currentUserDisplayName || 'You') : 'Member'),
    isCurrentUserListing ? 'You' : 'Member',
  );
  const brandLabel = item?.brand || 'Unknown';
  const conditionLabel = displayConditionLabel(item?.condition || 'unknown');
  const sizeLabel = listingDisplaySize(item);
  const CardContainer = onOpenDetails && !closet ? TouchableOpacity : View;
  const runCardAction = (event, action) => {
    event?.stopPropagation?.();
    action?.();
  };
  const cardContainerProps = onOpenDetails && !closet ? {
    onPress: () => onOpenDetails(item),
    disabled: closetCardDisabled,
    activeOpacity: 0.88,
    accessibilityRole: 'button',
    accessibilityLabel: `View details for ${item?.title || 'listing'}`,
  } : {};
  return (
    <CardContainer
      style={[styles.listingCard, closetCardDisabled && styles.listingCardDisabled]}
      {...cardContainerProps}
    >
      <View style={styles.listingPhotoArea}>
      <TouchableOpacity disabled={!onOpenDetails || closetCardDisabled} activeOpacity={0.88}
        accessibilityRole="button" accessibilityLabel={`View details for ${item?.title || 'listing'}`}
        onPress={event => runCardAction(event, () => onOpenDetails?.(item))}>
      {imageUrl ? (
        <Image
          source={{ uri: imageUrl }}
          resizeMode={fitShoeImage ? 'contain' : 'cover'}
          style={[styles.listingImage, fitShoeImage && { backgroundColor: theme.surface }, closetCardDisabled && styles.listingCardContentDisabled]}
          onError={() => setImageFailed(true)}
        />
      ) : (
        <View style={[styles.listingImage, styles.listingImageFallback, closetCardDisabled && styles.listingCardContentDisabled]}>
          <Text style={styles.emptyText}>Image unavailable</Text>
        </View>
      )}
      </TouchableOpacity>
      {closetCardDisabled ? (
        <View pointerEvents="none" style={styles.pendingReviewOverlay}>
          <Text style={styles.pendingReviewText}>Pending Review</Text>
        </View>
      ) : null}
      {canReviewAndPublish ? (
        <TouchableOpacity
          style={styles.pendingReviewOverlay}
          onPress={(event) => runCardAction(event, () => onReviewListing(item))}
          accessibilityRole="button"
          accessibilityLabel="Review and publish listing"
        >
          <Text style={styles.pendingReviewText}>Review and Publish</Text>
        </TouchableOpacity>
      ) : null}
      </View>
      {closet && Number.isFinite(matchCount) && matchCount > 0 ? (
        <TouchableOpacity style={styles.closetMatchCount} accessibilityRole="button" accessibilityLabel={`View ${matchCount} matched items`} onPress={(event) => runCardAction(event, () => onOpenMatches?.(item))}>
          <Text style={styles.closetMatchCountText}>{matchCount} {matchCount === 1 ? 'MATCH' : 'MATCHES'}</Text>
        </TouchableOpacity>
      ) : null}
      <View style={[styles.listingBody, closetCardDisabled && styles.listingCardContentDisabled]}>
        <Text numberOfLines={1} style={styles.listingBrand}>{String(brandLabel).toUpperCase()}</Text>
        <View style={styles.listingTitleRow}>
          <View style={{ flex: 1 }}>
            <Text numberOfLines={2} style={styles.listingTitle}>{item?.title || 'Untitled listing'}</Text>
          </View>
          {onToggleLike ? (
            <TouchableOpacity
              style={[styles.likeButton, liked && styles.likeButtonActive]}
              onPress={(event) => runCardAction(event, () => onToggleLike(item))}
              accessibilityRole="button"
              accessibilityLabel={liked ? 'Unlike listing' : 'Like listing'}
            >
              <Text style={[styles.likeButtonText, liked && styles.likeButtonTextActive]}>{liked ? '♥' : '♡'}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
        {!closet ? (
          <Text numberOfLines={1} style={styles.listingByline}>
            BY {ownerName}
          </Text>
        ) : null}
        <Text numberOfLines={2} style={styles.listingMeta}>
          {itemMoney(item?.estimated_value)} · SIZE {String(sizeLabel).toUpperCase()} · {String(conditionLabel).toUpperCase()}
        </Text>
        {analysisFailed ? (
          <Text style={styles.analysisFailedText}>{ANALYSIS_FAILED_MESSAGE}</Text>
        ) : null}
        {analysisProgressLabel ? (
          <Text style={styles.analysisProgressText}>{analysisProgressLabel}</Text>
        ) : null}
        {showMatches ? (
          <View style={styles.matchesRow}>
            <Text style={styles.matchesLabel}>{marketplaceMatchCount} {marketplaceMatchCount === 1 ? 'eligible closet item' : 'eligible closet items'}</Text>
            {matchPreviewImages.length > 0 ? (
              <View style={styles.matchThumbStrip}>
                {matchPreviewImages.map((src, idx) => (
                  <TouchableOpacity
                    key={`${item?.listing_id || item?.id || 'item'}-match-${idx}`}
                    onPress={(event) => runCardAction(event, () => onMatchPreviewSelect?.(matchPreviewEntries[idx]?.candidate))}
                    accessibilityRole="button"
                    accessibilityLabel={`Preview ${matchPreviewEntries[idx]?.candidate?.title || `offer item ${idx + 1}`}`}
                  >
                    <Image source={{ uri: src }} style={styles.matchThumb} />
                  </TouchableOpacity>
                ))}
                {marketplaceMatchCount > 3 ? <Text style={styles.matchThumbMore}>+{marketplaceMatchCount - 3}</Text> : null}
              </View>
            ) : (
              <Text style={styles.matchThumbEmpty}>No matches</Text>
            )}
          </View>
        ) : null}
        {showStatus && statusLabel || onEditDraft || onRemoveListing || onShareListing || onShareToPinterest || onShareToFacebook ? (
          <View style={styles.listingActionRow}>
            {showStatus && statusLabel && statusLabel.toLowerCase() !== 'review' ? (
              <View style={[styles.statusBadge, analysisFailed && styles.statusBadgeFailed]}>
                <Text style={[styles.statusBadgeText, analysisFailed && styles.statusBadgeTextFailed]}>
                  {titleCase(statusLabel)}
                </Text>
              </View>
            ) : null}
            {onEditDraft ? (
              <TouchableOpacity
                style={[styles.secondaryBtnCompact, styles.listingIconButton, analyzing && styles.primaryBtnDisabled]}
                onPress={(event) => runCardAction(event, () => onEditDraft(item))}
                disabled={analyzing}
                accessibilityRole="button"
                accessibilityLabel="Edit listing"
              >
                <FontAwesome name="pencil-square-o" size={19} color="#4b433a" />
              </TouchableOpacity>
            ) : null}
            <View style={styles.listingSocialActions}>
              {[[onShareToFacebook, 'facebook', 'Facebook'], [onShareToPinterest, 'pinterest-p', 'Pinterest']].filter(([action]) => action).map(([action, icon, label]) => (
                <TouchableOpacity key={label} style={[styles.listingSocialCircle, closetCardDisabled && styles.primaryBtnDisabled]}
                  onPress={(event) => runCardAction(event, () => action(item))} disabled={closetCardDisabled}
                  accessibilityRole="button" accessibilityLabel={`Share on ${label}`}>
                  <FontAwesome name={icon} size={18} color="#4a161b" />
                </TouchableOpacity>
              ))}
            </View>
            {onRemoveListing ? (
              <TouchableOpacity
                ref={moreButtonRef}
                style={[styles.secondaryBtnCompact, styles.shareIconButton, closetCardDisabled && styles.primaryBtnDisabled]}
                onPress={(event) => runCardAction(event, () => moreButtonRef.current?.measureInWindow((x, y, width, height) => setMoreMenuAnchor({ x, y, width, height })))}
                disabled={closetCardDisabled}
                accessibilityRole="button"
                accessibilityLabel="More listing options"
                accessibilityState={{ expanded: Boolean(moreMenuAnchor) }}
              >
                <FontAwesome name="ellipsis-h" size={18} color="#4b433a" />
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}
      </View>
      <Modal transparent visible={Boolean(moreMenuAnchor)} animationType="fade" onRequestClose={() => setMoreMenuAnchor(null)} statusBarTranslucent
        onDismiss={() => { if (pendingMenuDelete.current) { pendingMenuDelete.current = false; onRemoveListing?.(item); } }}>
        <View style={{ flex: 1 }}>
          <TouchableOpacity style={StyleSheet.absoluteFill} activeOpacity={1} onPress={() => setMoreMenuAnchor(null)} accessibilityRole="button" accessibilityLabel="Close listing options" />
          <View accessibilityViewIsModal style={[styles.listingMoreDropdown, {
            left: Math.max(16, Math.min(menuScreenWidth - 216, (moreMenuAnchor?.x || 0) + (moreMenuAnchor?.width || 0) - 200)),
            top: (moreMenuAnchor?.y || 0) + (moreMenuAnchor?.height || 0) + 78 < menuScreenHeight
              ? (moreMenuAnchor?.y || 0) + (moreMenuAnchor?.height || 0) + 6 : Math.max(16, (moreMenuAnchor?.y || 0) - 70),
          }]}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Delete listing" style={styles.listingMoreDropdownItem}
              onPress={() => {
                pendingMenuDelete.current = Platform.OS === 'ios';
                setMoreMenuAnchor(null);
                if (Platform.OS !== 'ios') onRemoveListing(item);
              }}>
              <FontAwesome name="trash-o" size={18} color="#a82222" /><Text style={styles.listingMoreDropdownText}>Delete listing</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </CardContainer>
  );
}

function OfferCard({ offer, apiBaseUrl, onPress = null, actorSubject = '', shipments = [] }) {
  const targetListing = offer?.target_listing || null;
  const targetHero = listingGallery(targetListing, apiBaseUrl)[0] || null;
  const status = String(offer?.status || 'pending').toLowerCase();
  const isSender = actorSubject === offer?.from_subject;
  const awaitingSelection = ['requested', 'pending'].includes(status);
  const waitingOnReceiver = awaitingSelection && isSender;
  const canOpen = Boolean(onPress) && !waitingOnReceiver;
  const Container = canOpen ? TouchableOpacity : View;
  return (
    <Container style={styles.offerCard} {...(canOpen ? { onPress, activeOpacity: 0.88, accessibilityRole: 'button' } : {})}>
      <View style={styles.offerCardHeader}>
        <View style={styles.offerCardHeaderCopy}>
          <Text style={styles.offerLaneLabel}>{isSender ? 'Your trade request' : `${offerParticipantName(offer, 'from')} wants your item`}</Text>
        </View>
        <View style={[styles.offerStatusBadge, status === 'accepted' && styles.offerStatusAccepted, status === 'declined' && styles.offerStatusDeclined]}>
          <Text style={styles.offerStatusText}>{tradeOfferStatusMessage(offer, isSender, offerParticipantName(offer, isSender ? 'to' : 'from'), shipments)}</Text>
        </View>
      </View>
      <View style={styles.offerMediaRow}>
        <View style={styles.offerMarketplaceItem}>
          <View style={styles.offerMarketplaceImageWrap}>
          {targetHero ? (
            <Image source={{ uri: targetHero }} style={styles.listingImage} />
          ) : (
            <View style={[styles.listingImage, styles.listingImageFallback]}>
              <Text style={styles.emptyText}>No image</Text>
            </View>
          )}
          <View style={styles.offerItemChip}><Text style={styles.offerLaneLabel}>{isSender ? 'Requested item' : 'Your item'}</Text></View>
          </View>
          <View style={styles.listingBody}>
          <Text style={styles.listingBrand}>{targetListing?.brand || 'Unknown'}</Text>
          <Text style={styles.listingTitle} numberOfLines={3}>{targetListing?.title || 'Target listing'}</Text>
          <Text style={styles.listingByline}>BY {ownerFirstName(listingOwnerDisplayName(targetListing, offerParticipantName(offer, 'to')), 'Member')}</Text>
          <Text style={styles.listingMeta} numberOfLines={2}>
            {itemMoney(targetListing?.estimated_value)} · SIZE {listingDisplaySize(targetListing).toUpperCase()} · {displayConditionLabel(targetListing?.condition || 'unknown').toUpperCase()}
          </Text>
          </View>
        </View>
      </View>
      <View style={styles.offerCardOpenRow}>
        <Text style={waitingOnReceiver ? styles.offerWaitingText : styles.offerCardOpenText}>{waitingOnReceiver ? `Waiting for ${offerParticipantName(offer, 'to')} to choose an item.` : awaitingSelection ? 'View sender’s items' : tradeOfferDetailsAction(offer)}</Text>
        {canOpen && <Ionicons name="chevron-forward" size={18} color={theme.brand} />}
      </View>
    </Container>
  );
}

function MarketplaceMobileApp({ clerkEnabled = false, getBearerToken = null, clerkUserLabel = '', clerkUserProfile = {}, onSignOut = null, onChangePassword = null }) {
  const { width: viewportWidth, fontScale } = useWindowDimensions();
  const stackMobileActions = viewportWidth < 380 || fontScale > 1.2;
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  useEffect(() => {
    const show = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
    const hide = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => { show.remove(); hide.remove(); };
  }, []);
  const hasAdminRole = useMemo(() => hasAdminRoleFromObject(clerkUserProfile), [clerkUserProfile]);
  const [apiBaseUrl, setApiBaseUrl] = useState(API_DEFAULT);
  const [authMode, setAuthMode] = useState('api_key');
  const [apiKey, setApiKey] = useState('local-dev-key');
  const [bearerToken, setBearerToken] = useState('');
  const experienceSessionIdRef = useRef(`mobile-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`);

  const [activeTab, setActiveTab] = useState(TEMP_SHOW_PROFILE_QUESTIONNAIRE_ON_LOGIN ? 'profile' : 'marketplace');
  const [offerFilter, setOfferFilter] = useState('active');

  const [marketplaceListings, setMarketplaceListings] = useState([]);
  const [marketGuidance, setMarketGuidance] = useState(null);
  const [closetReviewOnly, setClosetReviewOnly] = useState(false);
  const [marketplaceActorSubject, setMarketplaceActorSubject] = useState('');
  const [myListings, setMyListings] = useState([]);
  const [incomingOffers, setIncomingOffers] = useState([]);
  const [selectedOfferId, setSelectedOfferId] = useState(null);
  const [offerDetailRefreshState, setOfferDetailRefreshState] = useState('idle');
  const offerDetailRequestRef = useRef(0);
  const [selectedListing, setSelectedListing] = useState(null);
  const [useMannequinImage, setUseMannequinImage] = useState(true);
  useEffect(() => { setUseMannequinImage(true); }, [selectedListing?.listing_id, selectedListing?.id]);
  const [isListingDetailOpen, setIsListingDetailOpen] = useState(false);
  const [selectedListingSource, setSelectedListingSource] = useState(null);
  const [selectedListingIndex, setSelectedListingIndex] = useState(-1);
  const [closetMarketplaceMatches, setClosetMarketplaceMatches] = useState([]);
  const [closetMarketplaceMatchesLoading, setClosetMarketplaceMatchesLoading] = useState(false);
  const [selectedGalleryImage, setSelectedGalleryImage] = useState(null);
  const [selectedGalleryImages, setSelectedGalleryImages] = useState([]);
  const expandedGalleryRef = useRef(null);
  const expandedGalleryNeedsPosition = useRef(false);
  const [expandedGalleryWidth, setExpandedGalleryWidth] = useState(viewportWidth);
  const [expandedGalleryHeight, setExpandedGalleryHeight] = useState(viewportWidth);
  const [galleryRotations, setGalleryRotations] = useState({});
  const [selectedGalleryIndex, setSelectedGalleryIndex] = useState(0);
  const [failedDetailImages, setFailedDetailImages] = useState({});
  const [tradeComposerTarget, setTradeComposerTarget] = useState(null);
  const [activeTradeRequestListingIds, setActiveTradeRequestListingIds] = useState([]);
  const [suggestedTradeListingId, setSuggestedTradeListingId] = useState(null);
  const [tradeComposerReturnTab, setTradeComposerReturnTab] = useState('marketplace');
  const [tradeOfferCandidates, setTradeOfferCandidates] = useState([]);
  const [tradeOfferListingIds, setTradeOfferListingIds] = useState([]);
  const [tradeComposerStep, setTradeComposerStep] = useState('select');
  const [tradeOfferBusy, setTradeOfferBusy] = useState(false);
  const [tradeOfferError, setTradeOfferError] = useState('');
  const [appAlert, setAppAlert] = useState(null);
  const [activityBanners, setActivityBanners] = useState([]);
  useEffect(() => { setActivityBanners([]); }, [clerkUserProfile?.id, apiBaseUrl, apiKey, authMode]);
  function showActivityBanner(banner) {
    if (AppState.currentState === 'active') setActivityBanners(queue => enqueueActivityBanner(queue, banner));
  }

  const [shippingPurchase, setShippingPurchase] = useState(null);
  const shippingPurchaseResolver = useRef(null);
  const [supportListing, setSupportListing] = useState(null);
  const [supportReason, setSupportReason] = useState('incorrect_brand_or_title');
  const [supportMessage, setSupportMessage] = useState('');
  const [supportBusy, setSupportBusy] = useState(false);
  const [supportError, setSupportError] = useState('');
  const [offerActionBusyById, setOfferActionBusyById] = useState({});
  const [proposalCandidatesByOffer, setProposalCandidatesByOffer] = useState({});
  const [proposalSelectionByOffer, setProposalSelectionByOffer] = useState({});
  const [offerAcceptedListingById, setOfferAcceptedListingById] = useState({});
  const [offerImageIndexByListingId, setOfferImageIndexByListingId] = useState({});
  const [createImageRoleCheck, setCreateImageRoleCheck] = useState(null);
  const [createImageRoleBusy, setCreateImageRoleBusy] = useState(false);
  const [createImageRoleError, setCreateImageRoleError] = useState('');
  const [createImageRoleRetry, setCreateImageRoleRetry] = useState(0);
  const [shippingAddresses, setShippingAddresses] = useState([]);
  const [profileShippingAddresses, setProfileShippingAddresses] = useState([]);
  const [expandedProfileAddressId, setExpandedProfileAddressId] = useState('');
  const [profileQuiz, setProfileQuiz] = useState(null);
  const [profileSaveBusy, setProfileSaveBusy] = useState(false);
  const [profileSaveMsg, setProfileSaveMsg] = useState('');
  const [securityCurrentPassword, setSecurityCurrentPassword] = useState('');
  const [securityNewPassword, setSecurityNewPassword] = useState('');
  const [securityConfirmPassword, setSecurityConfirmPassword] = useState('');
  const [securityBusy, setSecurityBusy] = useState(false);
  const [profileHydrationRetry, setProfileHydrationRetry] = useState(0);
  const [paymentMethods, setPaymentMethods] = useState([]);
  const [paymentBusy, setPaymentBusy] = useState(false);
  const [paymentMsg, setPaymentMsg] = useState('');
  const [selectedSubscriptionPaymentMethodId, setSelectedSubscriptionPaymentMethodId] = useState('');
  const [subscriptionDraftDirty, setSubscriptionDraftDirty] = useState(false);
  const [subscriptionPlan, setSubscriptionPlan] = useState('free');
  const [subscriptionCycle, setSubscriptionCycle] = useState('monthly');
  const [selectedAddressByOffer, setSelectedAddressByOffer] = useState({});
  const [shippingLabelsByOffer, setShippingLabelsByOffer] = useState({});
  const [shippingQuoteByOffer, setShippingQuoteByOffer] = useState({});
  const [shippingBusyByOffer, setShippingBusyByOffer] = useState({});
  const [addressSuggestionsById, setAddressSuggestionsById] = useState({});
  const [addressSuggestBusyById, setAddressSuggestBusyById] = useState({});
  const [pushEnabled, setPushEnabled] = useState(true);
  const [alertPrefs, setAlertPrefs] = useState(DEFAULT_ALERT_PREFS);
  const [alertStateHydrated, setAlertStateHydrated] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState('unknown');
  const [pushToken, setPushToken] = useState('');
  const [likedListingIds, setLikedListingIds] = useState([]);
  const [marketplaceFilter, setMarketplaceFilter] = useState('all');
  const [marketplaceSearch, setMarketplaceSearch] = useState('');
  const [closetSearch, setClosetSearch] = useState('');
  const marketplaceSearchRef = useRef('');
  const closetSearchRef = useRef('');
  const marketplaceSearchRequest = useRef(0);
  const closetSearchRequest = useRef(0);

  useEffect(() => {
    if (!authReady()) return;
    const timer = setTimeout(() => {
      if (activeTab === 'marketplace') void loadMarketplace();
      if (activeTab === 'closet') void loadCloset();
    }, 300);
    return () => clearTimeout(timer);
  }, [marketplaceSearch, closetSearch, activeTab]);

  const [wizardStep, setWizardStep] = useState(1);
  const [editingListingId, setEditingListingId] = useState('');
  const [editingListing, setEditingListing] = useState(null);
  const photoPickerBusyRef = useRef(false);
  const [, requestListingCameraPermission] = useCameraPermissions();
  const [listingCameraOpen, setListingCameraOpen] = useState(false);
  const [profileSection, setProfileSection] = useState('account');
  const [paymentsView, setPaymentsView] = useState('methods');
  const [profileToolsOpen, setProfileToolsOpen] = useState(false);
  const profileSavedRef = useRef(null);
  const addressEditBackupRef = useRef(null);
  const profilePaymentBeforeEditRef = useRef(null);
  const [images, setImages] = useState([]);
  const [editImageUrls, setEditImageUrls] = useState([]);
  const [category, setCategory] = useState('');
  const [subcategory, setSubcategory] = useState('');
  const [itemTitle, setItemTitle] = useState('');
  const [itemDescription, setItemDescription] = useState('');
  const [userCondition, setUserCondition] = useState('');
  const [itemSize, setItemSize] = useState('');
  const [itemSizeDetails, setItemSizeDetails] = useState(null);
  const [tradeNotes, setTradeNotes] = useState('');
  const [analysisResult, setAnalysisResult] = useState(null);
  const [createListingMode, setCreateListingMode] = useState('standard');
  const [listingChatStage, setListingChatStage] = useState('collect');
  const [listingChatListing, setListingChatListing] = useState(null);
  const [listingChatMatches, setListingChatMatches] = useState([]);
  const [listingChatTradeTarget, setListingChatTradeTarget] = useState(null);
  const [listingAssistantMessages, setListingAssistantMessages] = useState([]);
  const [listingAssistantConversationId, setListingAssistantConversationId] = useState(null);
  const [listingAssistantInput, setListingAssistantInput] = useState('');
  const [listingAssistantBusy, setListingAssistantBusy] = useState(false);
  const [listingAssistantError, setListingAssistantError] = useState('');
  const [listingAnalysisProgress, setListingAnalysisProgress] = useState('');
  const [appAssistantOpen, setAppAssistantOpen] = useState(false);
  const [appAssistantListingFlow, setAppAssistantListingFlow] = useState(false);
  const [appAssistantReviewListingId, setAppAssistantReviewListingId] = useState(null);
  const [appAssistantNewSessionRequestId, setAppAssistantNewSessionRequestId] = useState(null);
  const [appAssistantMessages, setAppAssistantMessages] = useState([]);
  const [appAssistantInput, setAppAssistantInput] = useState('');
  const [appAssistantContext, setAppAssistantContext] = useState({ result_listing_ids: [], pending_action: null, active_screen: 'marketplace' });
  const [appAssistantBusy, setAppAssistantBusy] = useState(false);
  const [appAssistantError, setAppAssistantError] = useState('');
  const listingChatPhotoGateOpen = images.length > 0
    && !createImageRoleBusy
    && (Boolean(createImageRoleCheck) || Boolean(createImageRoleError && category))
    && (createImageRoleCheck?.missing_required || []).length === 0;

  const [loading, setLoading] = useState(false);
  const [marketplaceLoading, setMarketplaceLoading] = useState(false);
  const [closetLoading, setClosetLoading] = useState(false);
  const [marketplaceHasMore, setMarketplaceHasMore] = useState(false);
  const [closetHasMore, setClosetHasMore] = useState(false);
  const [marketplaceNextOffset, setMarketplaceNextOffset] = useState(0);
  const [closetNextOffset, setClosetNextOffset] = useState(0);
  const [marketplacePageLoading, setMarketplacePageLoading] = useState(false);
  const [closetPageLoading, setClosetPageLoading] = useState(false);
  const marketplacePageRequestRef = useRef(false);
  const closetPageRequestRef = useRef(false);
  const closetAnalysisPollRequestRef = useRef(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (!notice) return undefined;
    const displayedNotice = notice;
    const timer = setTimeout(() => {
      setNotice((current) => (current === displayedNotice ? '' : current));
    }, 3000);
    return () => clearTimeout(timer);
  }, [notice]);

  const apiClient = useMemo(() => createMobileApiClient({ apiBaseUrl }), [apiBaseUrl]);

  async function trackExperience(eventName, details = {}) {
    if (!authReady()) return;
    try {
      await apiClient.trackExperience({
        event_name: eventName,
        session_id: experienceSessionIdRef.current,
        platform: Platform.OS === 'android' ? 'android' : 'ios',
        screen: details.screen || activeTab,
        entity_type: details.entityType || null,
        entity_id: details.entityId || null,
        properties: details.properties || {},
      }, await authContext());
    } catch (err) {
      console.debug('Experience event was not recorded.', err?.message || err);
    }
  }

  async function sendListingAssistantMessage(contentOverride = null, interactionType = 'typed') {
    const content = String(contentOverride ?? listingAssistantInput).trim();
    if (!content || listingAssistantBusy) return;
    const userMessage = { role: 'user', content, interaction_type: interactionType, message_id: `mobile-${Date.now()}-${Math.random().toString(36).slice(2, 10)}` };
    const nextMessages = [...listingAssistantMessages, userMessage].slice(-12);
    setListingAssistantMessages(nextMessages);
    setListingAssistantInput('');
    setListingAssistantBusy(true);
    setListingAssistantError('');
    try {
      if (listingChatStage === 'published') {
        const result = await apiClient.chatWithAppAssistant({
          messages: nextMessages.map(({ role, content: messageContent }) => ({ role, content: messageContent })),
          context: {
            ...appAssistantContext,
            result_listing_ids: listingChatMatches.map((match) => listingIdOf(match)).filter(Boolean),
            active_screen: 'closet',
          },
        }, await authContext());
        setAppAssistantContext(result?.context || appAssistantContext);
        setListingAssistantMessages((current) => [...current, {
          role: 'assistant',
          content: result?.reply || 'What would you like to do next?',
          listings: result?.listings || [],
          trades: result?.trades || [],
          shipments: result?.shipments || [],
        }].slice(-12));
        if (result?.intent === 'confirm_action') {
          await Promise.allSettled([loadInbox(), loadCloset(), loadMarketplace()]);
          setListingChatTradeTarget(null);
        }
        return;
      }
      const result = await apiClient.chatWithListingAssistant({
        conversation_id: listingAssistantConversationId,
        messages: listingAssistantConversationId ? [userMessage] : nextMessages,
        context: {
          step: wizardStep === 2 ? 2 : 1,
          category: category || null,
          condition: userCondition || null,
          size: itemSize || null,
          photo_count: images.length,
          identified_photo_roles: (createImageRoleCheck?.images || []).flatMap((image) => [image.role, ...(image.additional_roles || [])]).filter(Boolean),
          missing_required_photo_roles: createImageRoleCheck?.missing_required || [],
          workflow_stage: ({ collect: 'collecting', confirm: 'ready_for_review' })[listingChatStage] || listingChatStage,
          listing_id: listingIdOf(listingChatListing) || null,
          brand: listingChatListing?.brand || null,
          title: listingChatListing?.title || itemTitle || null,
          description: listingChatListing?.description || itemDescription || null,
        },
      }, await authContext());
      setListingAssistantConversationId(result?.conversation_id || listingAssistantConversationId);
      applyListingAssistantSuggestions(result?.suggestions || {});
      if (result?.stage === 'ready_for_review' && listingChatStage === 'collect') setListingChatStage('confirm');
      if (result?.action === 'create_analyze') {
        await submitCreateListingWithPhotoCheck();
        return;
      }
      if (listingChatStage === 'review' && result?.action === 'update' && listingChatListing) {
        const suggestions = result?.suggestions || {};
        const listingId = listingIdOf(listingChatListing);
        const next = {
          ...listingChatListing,
          category: suggestions.category || listingChatListing.category,
          condition: suggestions.condition || listingChatListing.condition,
          size: suggestions.size || listingChatListing.size,
          brand: suggestions.brand || listingChatListing.brand,
          title: suggestions.title || listingChatListing.title,
          description: suggestions.description || listingChatListing.description,
        };
        const updated = await apiClient.updateListing(listingId, next, await authContext());
        setListingChatListing(updated);
        await loadCloset();
      }
      if (listingChatStage === 'review' && result?.action === 'publish') {
        await publishChatListing();
        return;
      }
      setListingAssistantMessages((current) => [...current, {
        role: 'assistant',
        content: result?.reply || 'I could not prepare a response.',
        suggestions: result?.suggestions || {},
        missing_fields: result?.missing_fields || [],
        quick_replies: result?.quick_replies || [],
      }].slice(-12));
    } catch (err) {
      setListingAssistantError(err?.message ? `I understood your request, but could not save it: ${err.message}` : 'I could not respond right now. Please try again in a moment.');
    } finally {
      setListingAssistantBusy(false);
    }
  }

  async function sendAppAssistantMessage(quickReply) {
    const content = (typeof quickReply === 'string' ? quickReply : appAssistantInput).trim();
    if (!content || appAssistantBusy) return;
    const userMessage = { role: 'user', content, message_id: `app-${Date.now()}-${Math.random().toString(36).slice(2, 10)}` };
    const nextMessages = [...appAssistantMessages, userMessage].slice(-20);
    setAppAssistantMessages(nextMessages);
    setAppAssistantInput('');
    setAppAssistantBusy(true);
    setAppAssistantError('');
    try {
      const result = await apiClient.chatWithAppAssistant({ messages: nextMessages, context: appAssistantContext }, await authContext());
      if (result?.photo_view?.images?.length) openExpandedGallery(matchPhotoUrls(result.photo_view, apiBaseUrl), 0);
      setAppAssistantContext(result?.context || appAssistantContext);
      setAppAssistantMessages((current) => [...current, {
        role: 'assistant',
        content: result?.reply || 'What would you like to do next?',
        listings: result?.listings || [],
        trades: result?.trades || [],
        shipments: result?.shipments || [],
        requires_confirmation: !!result?.requires_confirmation,
      }].slice(-20));
      if (LISTING_AGENT_ENABLED && result?.review_listing_id) {
        setAppAssistantNewSessionRequestId(null);
        setImages([]);
        setAppAssistantReviewListingId(result.review_listing_id);
        setAppAssistantListingFlow(true);
      } else if (result?.navigation === 'create') {
        setAppAssistantNewSessionRequestId(`create-${Date.now()}-${Math.random().toString(36).slice(2)}`);
        setAppAssistantReviewListingId(null);
        resetListingForm();
        setAppAssistantListingFlow(true);
      } else if (['marketplace', 'closet', 'inbox', 'profile'].includes(result?.navigation)) {
        setActiveTab(result.navigation);
      }
      if (result?.intent === 'confirm_action') await Promise.allSettled([loadInbox(), loadCloset(), loadMarketplace()]);
    } catch (err) {
      setAppAssistantError(err?.message || 'I could not complete that request. Please try again.');
    } finally {
      setAppAssistantBusy(false);
    }
  }

  function renderConversationWorkflow(id, onExit, onBusyChange, onTranscript, onPhotoPanel) {
    return <ThreadListingWorkflow key={id} onPhotoPanel={onPhotoPanel} onTranscript={onTranscript} initialSessionId={id} client={apiClient} apiBaseUrl={apiBaseUrl} getAuth={authContext} styles={styles} onExit={onExit} onBusyChange={onBusyChange} onOpenPhotos={({ images: urls }) => openExpandedGallery(urls, 0)} />;
  }

  function applyListingAssistantSuggestions(suggestions = {}) {
    if (suggestions.category) {
      setCategory(suggestions.category);
      if (itemSize && !sizeOptionsForCategory(suggestions.category).includes(itemSize)) setItemSize('');
    }
    if (suggestions.condition) setUserCondition(suggestions.condition);
    if (suggestions.size) {setItemSize(suggestions.size);setItemSizeDetails(null);}
  }

  function chooseListingAssistantCondition(value) {
    const label = value === 'NewWithTags' ? 'New with tags' : value === 'LikeNew' ? 'Like new' : 'New';
    void sendListingAssistantMessage(label, 'quick_reply');
  }

  function chooseListingAssistantSize(value) {
    void sendListingAssistantMessage(value, 'quick_reply');
  }

  async function reviewChatListing() {
    if (!listingAssistantConversationId) {
      try {
        const result = await apiClient.chatWithListingAssistant({
          conversation_id: null,
          messages: [{ role: 'user', content: 'I am ready to review this listing.' }],
          context: { step: 2, category: category || null, condition: userCondition || null, size: itemSize || null, photo_count: images.length, identified_photo_roles: (createImageRoleCheck?.images || []).flatMap((image) => [image.role, ...(image.additional_roles || [])]).filter(Boolean), missing_required_photo_roles: createImageRoleCheck?.missing_required || [] },
        }, await authContext());
        setListingAssistantConversationId(result?.conversation_id || null);
      } catch (err) {
        // Review remains available if the assistant service is temporarily unavailable.
      }
    }
    setListingChatStage('confirm');
    setListingAssistantMessages((current) => [...current, {
      role: 'assistant',
      content: 'Everything looks ready! Please review the summary below. If it looks right, I’ll create your draft and begin the analysis, which can take up to two minutes.',
    }].slice(-12));
  }

  async function publishChatListing() {
    const listingId = listingIdOf(listingChatListing);
    if (!listingId) return;
    setLoading(true);
    setListingAssistantError('');
    try {
      const updated = await apiClient.updateListing(listingId, {
        ...listingChatListing,
        status: 'Active',
        tags: [listingChatListing?.condition || 'LikeNew', listingChatListing?.brand || 'unknown', 'trade'].filter(Boolean),
      }, await authContext());
      setListingChatListing(updated);
      setListingChatStage('published');
      if (listingAssistantConversationId) await apiClient.updateListingAssistantConversation(listingAssistantConversationId, {
        stage: 'published', listing_id: listingId,
        context: { listing_id: listingId, category: updated?.category, condition: updated?.condition, size: updated?.size, brand: updated?.brand, title: updated?.title, description: updated?.description },
        messages: [{ role: 'assistant', interaction_type: 'workflow', content: 'Your listing is live! I’m checking the marketplace for potential matches now.', metadata: { event: 'listing_published' } }],
      }, await authContext());
      setListingAssistantMessages((current) => [...current, { role: 'assistant', content: 'Your listing is live! I’m checking the marketplace for potential matches now.' }].slice(-12));
      const auth = await authContext();
      let market = await apiClient.listMarketplace(100, auth, { offset: 0 });
      const marketItems = [...(Array.isArray(market?.items) ? market.items : [])];
      while (market?.has_more && Number.isFinite(Number(market?.next_offset)) && marketItems.length < 1000) {
        market = await apiClient.listMarketplace(100, auth, { offset: Number(market.next_offset) });
        marketItems.push(...(Array.isArray(market?.items) ? market.items : []));
      }
      setMarketplaceListings(marketItems);
      setMarketplaceHasMore(Boolean(market?.has_more));
      setMarketplaceNextOffset(Number.isFinite(Number(market?.next_offset)) ? Number(market.next_offset) : 0);
      const published = marketItems.find((item) => listingIdOf(item) === listingId);
      const chatMatches = getMarketplaceMatchesForClosetListing(published || updated, marketItems, marketplaceActorSubject);
      setListingChatMatches(chatMatches);
      setListingAssistantMessages((current) => [...current, { role: 'assistant', content: chatMatches.length
        ? `I found ${chatMatches.length} potential ${chatMatches.length === 1 ? 'match' : 'matches'}. Do you like any of them? You can refer to an item by number or title.`
        : 'I did not find a close match yet. Your listing is live, and I’ll keep checking as marketplace inventory changes.' }].slice(-12));
      await loadCloset();
    } catch (err) {
      setListingAssistantError(err?.message || 'I could not publish the listing. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  const selectedOffer = useMemo(
    () => offerDetailRefreshState === 'ready' ? incomingOffers.find((offer) => offer?.offer_id === selectedOfferId) || null : null,
    [incomingOffers, selectedOfferId, offerDetailRefreshState],
  );
	  const registeredPushTokenRef = useRef('');
	  const profileSetupCheckedRef = useRef('');
	  const mainScrollRef = useRef(null);
  const createImageRoleRequestRef = useRef(0);
  const addressSuggestionTimersRef = useRef(new Map());
  const addressSuggestionQueriesRef = useRef(new Map());

  useEffect(() => () => {
    addressSuggestionTimersRef.current.forEach((timer) => clearTimeout(timer));
    addressSuggestionTimersRef.current.clear();
  }, []);
  const normalizedProfileGender = profileQuiz?.gender === 'male' || profileQuiz?.gender === 'female' || profileQuiz?.gender === 'other'
    ? profileQuiz.gender
    : '';
  const profileApparelSizeOptions = PROFILE_APPAREL_SIZES;
  const profileShoeSizeOptions = PROFILE_SHOE_SIZES;
	  const profileCategoryOptions = PROFILE_CATEGORY_OPTIONS;
	
	  useEffect(() => {
	    if (!isListingDetailOpen) return;
	    requestAnimationFrame(() => {
	      mainScrollRef.current?.scrollTo?.({ y: 0, animated: false });
	    });
	  }, [isListingDetailOpen, selectedListingSource, selectedListing?.listing_id]);
	
	  useEffect(() => {
	    if (paymentMethods.length === 0) {
	      if (selectedSubscriptionPaymentMethodId) setSelectedSubscriptionPaymentMethodId('');
      return;
    }
    const selectedStillExists = paymentMethods.some((method) => method?.payment_method_id === selectedSubscriptionPaymentMethodId);
    if (selectedStillExists) return;
    const fallback = paymentMethods.find((method) => method?.is_default) || paymentMethods[0];
    setSelectedSubscriptionPaymentMethodId(fallback?.payment_method_id || '');
  }, [paymentMethods, selectedSubscriptionPaymentMethodId]);

	  function openListingDetails(listing, source) {
	    if (!listing) return;
	    const list = source === 'closet' ? myListings : marketplaceListings;
	    const idx = list.findIndex((entry) => String(entry?.listing_id || '') === String(listing?.listing_id || ''));
    setIsListingDetailOpen(true);
    setSelectedListing(listing);
    setSelectedListingSource(source || 'marketplace');
	    setSelectedListingIndex(idx);
	    if (source !== 'closet') trackExperience('marketplace_listing_viewed', { screen: 'marketplace', entityType: 'listing', entityId: listingIdOf(listing) });
	    setFailedDetailImages({});
	    requestAnimationFrame(() => {
	      mainScrollRef.current?.scrollTo?.({ y: 0, animated: false });
	    });
	  }

  useEffect(() => {
    let cancelled = false;
    const listingId = listingIdOf(selectedListing);
    if (!isListingDetailOpen || selectedListingSource !== 'closet' || !listingId) {
      setClosetMarketplaceMatches([]);
      return () => { cancelled = true; };
    }
    setClosetMarketplaceMatchesLoading(true);
    (async () => {
      try {
        const auth = await authContext();
        const items = [];
        let offset = 0;
        let hasMore = true;
        while (hasMore) {
          const payload = await apiClient.listClosetListingMatches(listingId, 100, auth, { offset });
          items.push(...(Array.isArray(payload?.items) ? payload.items : []));
          hasMore = Boolean(payload?.has_more) && Number.isFinite(Number(payload?.next_offset));
          offset = hasMore ? Number(payload.next_offset) : 0;
        }
        if (!cancelled) setClosetMarketplaceMatches(items);
      } catch {
        if (!cancelled) setClosetMarketplaceMatches([]);
      } finally {
        if (!cancelled) setClosetMarketplaceMatchesLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [isListingDetailOpen, selectedListingSource, selectedListing?.listing_id]);

  function closeListingDetails() {
    setIsListingDetailOpen(false);
    setSelectedListing(null);
    setSelectedListingSource(null);
    setSelectedListingIndex(-1);
    setSelectedGalleryImage(null);
    setSelectedGalleryImages([]);
    setSelectedGalleryIndex(0);
    setFailedDetailImages({});
  }

  function openExpandedGallery(images, index = 0) {
    const gallery = Array.isArray(images) ? images.filter(Boolean) : [];
    if (gallery.length === 0) return;
    const safeIndex = Math.max(0, Math.min(index, gallery.length - 1));
    expandedGalleryNeedsPosition.current = true;
    setGalleryRotations({});
    setSelectedGalleryImages(gallery);
    setSelectedGalleryIndex(safeIndex);
    setSelectedGalleryImage(gallery[safeIndex]);
  }

  function openAssistantListingPhotos(listing) {
    const photos = matchPhotoUrls(listing, apiBaseUrl);
    if (!photos.length) return;
    setAppAssistantContext(previous => ({ ...previous, selected_listing_id: listing.listing_id }));
    openExpandedGallery(photos, 0);
  }

  function closeExpandedGallery() {
    setSelectedGalleryImage(null);
    setSelectedGalleryImages([]);
    setSelectedGalleryIndex(0);
  }

  function moveExpandedGallery(step) {
    const index = nextGalleryIndex(selectedGalleryIndex, step, selectedGalleryImages.length);
    expandedGalleryRef.current?.scrollTo({ x: index * expandedGalleryWidth, y: 0, animated: true });
    setSelectedGalleryIndex(index);
    setSelectedGalleryImage(selectedGalleryImages[index]);
  }

  async function openOfferDetails(offerId) {
    if (!offerId) return;
    const request = ++offerDetailRequestRef.current;
    setOfferDetailRefreshState('loading');
    setSelectedOfferId(offerId);
    setActiveTab('offerDetail');
    setLoading(true);
    setError('');
    try {
      const payload = await apiClient.incomingOffers('all', 1, await authContext(), offerId);
      if (request !== offerDetailRequestRef.current) return;
      const offer = payload?.items?.find((entry) => entry?.offer_id === offerId);
      if (!offer) throw new Error('Unable to retrieve current trade details. Please retry.');
      setIncomingOffers((previous) => previous.map((entry) => entry.offer_id === offerId ? offer : entry));
      if (String(offer?.status || '').toLowerCase() === 'accepted') {
        await loadShippingLabelsForOffer(offerId);
      }
      if (['requested', 'pending'].includes(String(offer?.status || '').toLowerCase())
          && offerActorSubject(offer, marketplaceActorSubject || clerkUserProfile?.id) === offer?.to_subject) {
        await loadProposalCandidates(offerId);
      }
      if (['pending', 'proposed'].includes(String(offer?.status || '').toLowerCase())) {
        await loadShippingQuoteForOffer(offerId);
      }
      if (request === offerDetailRequestRef.current) setOfferDetailRefreshState('ready');
    } catch (error) {
      if (request !== offerDetailRequestRef.current) return;
      setOfferDetailRefreshState('error');
      setError(error.message || 'Unable to refresh trade details. Reopen this trade to try again.');
    } finally {
      if (request === offerDetailRequestRef.current) setLoading(false);
    }
    requestAnimationFrame(() => mainScrollRef.current?.scrollTo?.({ y: 0, animated: false }));
  }

  function closeOfferDetails() {
    offerDetailRequestRef.current += 1;
    setOfferDetailRefreshState('idle');
    setLoading(false);
    setSelectedOfferId(null);
    setActiveTab('inbox');
    requestAnimationFrame(() => mainScrollRef.current?.scrollTo?.({ y: 0, animated: false }));
  }

  function authReady() {
    if (clerkEnabled) return true;
    if (authMode === 'bearer') return Boolean(bearerToken.trim());
    return Boolean(apiKey.trim());
  }

  async function authContext() {
    if (clerkEnabled && typeof getBearerToken === 'function') {
      const token = await getBearerToken();
      if (token && String(token).trim()) return { bearerToken: String(token).trim() };
      return {};
    }
    if (authMode === 'bearer' && bearerToken.trim()) return { bearerToken: bearerToken.trim() };
    return { apiKey: apiKey.trim() };
  }

  function openListingSupport(listing) {
    setSupportListing(listing);
    setSupportReason('incorrect_brand_or_title');
    setSupportMessage('');
    setSupportError('');
    trackExperience('support_started', { screen: 'listing_support', entityType: 'listing', entityId: listingIdOf(listing) });
  }

  async function submitListingSupport() {
    const listingId = String(supportListing?.listing_id || supportListing?.id || '').trim();
    const email = String(profileQuiz?.email || clerkUserProfile?.email || '').trim();
    if (!listingId || supportMessage.trim().length < 10) {
      setSupportError('Describe the issue in at least 10 characters.');
      return;
    }
    if (!email) {
      setSupportError('Add an email address to your profile before submitting.');
      return;
    }
    setSupportBusy(true);
    setSupportError('');
    try {
      const contactName = [profileQuiz?.first_name || clerkUserProfile?.firstName, profileQuiz?.last_name || clerkUserProfile?.lastName]
        .filter(Boolean).join(' ').trim() || clerkUserLabel || 'JOUFT member';
      const result = await apiClient.createListingSupportRequest(listingId, {
        reason: supportReason,
        message: supportMessage.trim(),
        contact_email: email,
        contact_name: contactName,
        platform: Platform.OS === 'android' ? 'android' : 'ios',
        app_version: Constants.expoConfig?.version || null,
      }, await authContext());
      setSupportListing(null);
      setNotice(`Support request submitted${result?.thread_id ? ` • ${result.thread_id}` : ''}.`);
      trackExperience('support_submitted', { screen: 'listing_support', entityType: 'listing', entityId: listingId, properties: { reason: supportReason } });
    } catch (err) {
      setSupportError(err?.message || 'Could not submit the support request.');
    } finally {
      setSupportBusy(false);
    }
  }

  function profileSetupSectionFor(profile = profileQuiz, availablePaymentMethods = paymentMethods) {
    const firstName = String(profile?.first_name || profile?.firstName || '').trim();
    const lastName = String(profile?.last_name || profile?.lastName || '').trim();
    const email = String(profile?.email || '').trim();
    const birthday = String(profile?.birthday || '').trim();
    const gender = String(profile?.gender || '').trim();
    const completeAddresses = completeShippingAddresses(normalizeProfileShippingAddresses(profile?.shipping_addresses, profile));
    const hasSizes = normalizeMultiSizeValue(profile?.tops_size).length > 0
      || normalizeMultiSizeValue(profile?.dresses_size).length > 0
      || normalizeMultiSizeValue(profile?.bottoms_size).length > 0
      || normalizeMultiSizeValue(profile?.shoes_size).length > 0;
    const hasStyle = Array.isArray(profile?.style_descriptors) && profile.style_descriptors.length > 0;
    const hasGoal = Array.isArray(profile?.jouft_goals) && profile.jouft_goals.length > 0;
    const plan = String(profile?.subscription_plan || '').trim().toLowerCase();
    const status = String(profile?.subscription_status || '').trim().toLowerCase();
    const hasSubscription = plan === 'free' || ['active', 'trialing'].includes(status);

    if (!firstName || !lastName || !email || !birthday) return 'account';
    if (!gender || !hasSizes || !hasStyle || !hasGoal) return 'style';
    if (completeAddresses.length === 0) return 'shipping';
    if (!hasSubscription && availablePaymentMethods.length === 0) return 'payments';
    if (!hasSubscription) return 'subscription';
    return '';
  }

  async function loadMarketplace() {
    const request = ++marketplaceSearchRequest.current;
    setLoading(true);
    setMarketplaceLoading(true);
    setError('');
    try {
      const payload = await apiClient.listMarketplace(LISTINGS_PAGE_SIZE, await authContext(), { offset: 0, q: marketplaceSearchRef.current });
      if (request !== marketplaceSearchRequest.current) return;
      setMarketplaceListings(Array.isArray(payload?.items) ? payload.items : []);
      setMarketplaceActorSubject(String(payload?.actor?.subject || ''));
      setMarketplaceHasMore(Boolean(payload?.has_more));
      setMarketplaceNextOffset(Number.isFinite(Number(payload?.next_offset)) ? Number(payload.next_offset) : 0);
      try {
        const activeRequests = await apiClient.incomingOffers('pending', 100, await authContext());
        const actorSubject = String(activeRequests?.actor?.subject || payload?.actor?.subject || '');
        setActiveTradeRequestListingIds((Array.isArray(activeRequests?.items) ? activeRequests.items : [])
          .filter((offer) => String(offer?.from_subject || '') === actorSubject)
          .filter((offer) => ['requested', 'proposed', 'pending'].includes(String(offer?.status || '').toLowerCase()))
          .map((offer) => String(offer?.target_listing_id || ''))
          .filter(Boolean));
      } catch {
        // Marketplace listings should remain available if request-state hydration fails.
      }
    } catch (e) {
      if (request !== marketplaceSearchRequest.current) return;
      setError(e.message || String(e));
    } finally {
      if (request !== marketplaceSearchRequest.current) return;
      setLoading(false);
      setMarketplaceLoading(false);
    }
  }

  function isOwnMarketplaceListing(item) {
    const ownerSubject = String(item?.owner_subject || '');
    return Boolean(ownerSubject && marketplaceActorSubject && ownerSubject === marketplaceActorSubject);
  }

  async function loadCloset() {
    const request = ++closetSearchRequest.current;
    setLoading(true);
    setClosetLoading(true);
    setError('');
    try {
      const payload = await apiClient.listMyListings(LISTINGS_PAGE_SIZE, await authContext(), { offset: 0, q: closetSearchRef.current });
      if (request !== closetSearchRequest.current) return;
      setMyListings(Array.isArray(payload?.items) ? payload.items : []);
      setClosetHasMore(Boolean(payload?.has_more));
      setClosetNextOffset(Number.isFinite(Number(payload?.next_offset)) ? Number(payload.next_offset) : 0);
    } catch (e) {
      if (request !== closetSearchRequest.current) return;
      setError(e.message || String(e));
    } finally {
      if (request !== closetSearchRequest.current) return;
      setLoading(false);
      setClosetLoading(false);
    }
  }

  const analyzingClosetListingIds = useMemo(() => myListings
    .filter((listing) => String(listing?.status || '').toLowerCase() === 'analyzing'
      || listing?.analysis?.debug?.pipeline_components?.some((part) => ['queued', 'running', 'retrying'].includes(part.status)))
    .map((listing) => listingIdOf(listing))
    .filter(Boolean)
    .sort()
    .join('|'), [myListings]);

  useEffect(() => {
    if (activeTab !== 'closet' || !analyzingClosetListingIds) return undefined;
    let cancelled = false;
    let timer = null;
    let attempts = 0;
    const listingIds = new Set(analyzingClosetListingIds.split('|'));

    const poll = async () => {
      if (cancelled) return;
      if (closetAnalysisPollRequestRef.current) {
        timer = setTimeout(poll, 1000);
        return;
      }
      closetAnalysisPollRequestRef.current = true;
      attempts += 1;
      try {
        let offset = 0;
        let hasMore = true;
        const refreshedById = new Map();
        const auth = await authContext();
        while (hasMore && refreshedById.size < listingIds.size) {
          const page = await apiClient.listMyListings(100, auth, { offset });
          const items = Array.isArray(page?.items) ? page.items : [];
          items.forEach((listing) => {
            const listingId = listingIdOf(listing);
            if (listingIds.has(listingId)) refreshedById.set(listingId, listing);
          });
          hasMore = Boolean(page?.has_more);
          offset = Number.isFinite(Number(page?.next_offset)) ? Number(page.next_offset) : 0;
          if (!offset) break;
        }
        if (!cancelled && refreshedById.size > 0) {
          setMyListings((current) => current.map((listing) => refreshedById.get(listingIdOf(listing)) || listing));
        }
      } catch {
        // Keep the current cards visible and retry while analysis remains active.
      } finally {
        closetAnalysisPollRequestRef.current = false;
        if (!cancelled) timer = setTimeout(poll, attempts < 30 ? 4000 : 10000);
      }
    };

    poll();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [activeTab, analyzingClosetListingIds, apiClient]);

  useEffect(() => {
    if (listingChatStage !== 'analyzing' || !listingIdOf(listingChatListing)) return undefined;
    let cancelled = false;
    let attempts = 0;
    let timer = null;
    const listingId = listingIdOf(listingChatListing);
    const poll = async () => {
      if (cancelled) return;
      attempts += 1;
      try {
        const auth = await authContext();
        const job = await apiClient.getLatestListingAnalysisJob(listingId, auth);
        if (cancelled) return;
        const jobStatus = String(job?.status || '').toLowerCase();
        const jobAttempt = Number(job?.attempts || 0);
        const jobMaxAttempts = Number(job?.max_attempts || 0);
        if (jobStatus === 'retrying') {
          setListingAnalysisProgress(`The first attempt did not finish. Retrying${jobMaxAttempts ? ` (${Math.min(jobAttempt + 1, jobMaxAttempts)} of ${jobMaxAttempts})` : ''}...`);
        } else if (jobStatus === 'running') {
          setListingAnalysisProgress(`Analyzing photos${jobAttempt ? ` (attempt ${jobAttempt}${jobMaxAttempts ? ` of ${jobMaxAttempts}` : ''})` : ''}...`);
        } else if (jobStatus === 'queued') {
          setListingAnalysisProgress('Analysis is queued and will begin shortly...');
        }
        if (jobStatus === 'failed') {
          setListingChatStage('failed');
          setListingAnalysisProgress('');
          const detail = String(job?.error || '').trim();
          const content = detail
            ? `I wasn’t able to finish the analysis: ${detail}. Your draft is safely saved, and you can retry from My Closet.`
            : 'I wasn’t able to finish the analysis this time, but your draft is safely saved. You can retry from My Closet whenever you’re ready.';
          setListingAssistantMessages((current) => [...current, { role: 'assistant', content }].slice(-12));
          if (listingAssistantConversationId) await apiClient.updateListingAssistantConversation(listingAssistantConversationId, { stage: 'failed', listing_id: listingId, context: { listing_id: listingId }, messages: [{ role: 'assistant', interaction_type: 'workflow', content, metadata: { event: 'analysis_failed', error: detail || null } }] }, auth);
          return;
        }

        const payload = await apiClient.listMyListings(100, auth, { offset: 0 });
        const refreshed = (Array.isArray(payload?.items) ? payload.items : []).find((item) => listingIdOf(item) === listingId);
        if (!refreshed || cancelled) return;
        setListingChatListing(refreshed);
        setMyListings((current) => current.map((item) => listingIdOf(item) === listingId ? refreshed : item));
        const status = String(refreshed?.status || '').toLowerCase();
        if (status === 'analysisfailed') {
          setListingChatStage('failed');
          setListingAnalysisProgress('');
          const content = 'I wasn’t able to finish the analysis this time, but your draft is safely saved. You can retry from My Closet whenever you’re ready.';
          setListingAssistantMessages((current) => [...current, { role: 'assistant', content }].slice(-12));
          if (listingAssistantConversationId) await apiClient.updateListingAssistantConversation(listingAssistantConversationId, { stage: 'failed', listing_id: listingId, context: { listing_id: listingId }, messages: [{ role: 'assistant', interaction_type: 'workflow', content, metadata: { event: 'analysis_failed' } }] }, await authContext());
        } else if (jobStatus === 'succeeded' || status !== 'analyzing') {
          setListingChatStage('review');
          setListingAnalysisProgress('');
          const content = refreshed?.analysis?.pricing_review?.status === 'pending'
            ? refreshed.analysis.pricing_review.message
            : 'Your analysis is ready! Take a look at the listing details below. Is there anything you’d like to change before publishing?';
          setListingAssistantMessages((current) => [...current, { role: 'assistant', content }].slice(-12));
          if (listingAssistantConversationId) await apiClient.updateListingAssistantConversation(listingAssistantConversationId, { stage: 'review', listing_id: listingId, context: { listing_id: listingId, category: refreshed?.category, condition: refreshed?.condition, size: refreshed?.size, brand: refreshed?.brand, title: refreshed?.title, description: refreshed?.description }, messages: [{ role: 'assistant', interaction_type: 'workflow', content, metadata: { event: 'analysis_completed' } }] }, await authContext());
        }
      } catch (err) {
        if (attempts >= 3) setListingAnalysisProgress('Analysis is still running. Reconnecting to check its progress...');
      } finally {
        if (!cancelled) timer = setTimeout(poll, attempts < 30 ? 4000 : 10000);
      }
    };
    setListingAnalysisProgress('Analysis is queued and will begin shortly...');
    poll();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [apiClient, listingAssistantConversationId, listingChatListing?.listing_id, listingChatStage]);

  async function loadMoreMarketplace() {
    if (marketplaceLoading || marketplacePageLoading || marketplacePageRequestRef.current || !marketplaceHasMore) return;
    marketplacePageRequestRef.current = true;
    setMarketplacePageLoading(true);
    const request = marketplaceSearchRequest.current;
    try {
      const payload = await apiClient.listMarketplace(LISTINGS_PAGE_SIZE, await authContext(), { offset: marketplaceNextOffset, q: marketplaceSearchRef.current });
      if (request !== marketplaceSearchRequest.current) return;
      const nextItems = Array.isArray(payload?.items) ? payload.items : [];
      setMarketplaceListings((prev) => {
        const seen = new Set(prev.map((item) => String(item?.listing_id || item?.id || '')));
        return [...prev, ...nextItems.filter((item) => {
          const id = String(item?.listing_id || item?.id || '');
          if (!id || seen.has(id)) return false;
          seen.add(id);
          return true;
        })];
      });
      setMarketplaceHasMore(Boolean(payload?.has_more));
      setMarketplaceNextOffset(Number.isFinite(Number(payload?.next_offset)) ? Number(payload.next_offset) : 0);
    } catch (e) {
      setError(e.message || String(e));
    } finally {
      marketplacePageRequestRef.current = false;
      setMarketplacePageLoading(false);
    }
  }

  async function loadMoreCloset() {
    if (closetLoading || closetPageLoading || closetPageRequestRef.current || !closetHasMore) return;
    closetPageRequestRef.current = true;
    setClosetPageLoading(true);
    const request = closetSearchRequest.current;
    try {
      const payload = await apiClient.listMyListings(LISTINGS_PAGE_SIZE, await authContext(), { offset: closetNextOffset, q: closetSearchRef.current });
      if (request !== closetSearchRequest.current) return;
      const nextItems = Array.isArray(payload?.items) ? payload.items : [];
      setMyListings((prev) => {
        const seen = new Set(prev.map((item) => String(item?.listing_id || item?.id || '')));
        return [...prev, ...nextItems.filter((item) => {
          const id = String(item?.listing_id || item?.id || '');
          if (!id || seen.has(id)) return false;
          seen.add(id);
          return true;
        })];
      });
      setClosetHasMore(Boolean(payload?.has_more));
      setClosetNextOffset(Number.isFinite(Number(payload?.next_offset)) ? Number(payload.next_offset) : 0);
    } catch (e) {
      setError(e.message || String(e));
    } finally {
      closetPageRequestRef.current = false;
      setClosetPageLoading(false);
    }
  }

  async function loadInbox(status = offerFilter) {
    setLoading(true);
    setError('');
    try {
      const payload = await apiClient.incomingOffers(status, 50, await authContext());
      setIncomingOffers(Array.isArray(payload?.items) ? payload.items : []);
    } catch (e) {
      setError(e.message || String(e));
    } finally {
      setLoading(false);
    }
  }

  async function loadProfileAddresses() {
    try {
      const auth = await authContext();
      if (clerkEnabled && !auth?.bearerToken) throw new Error('Authentication token unavailable.');
      const profile = await apiClient.fetchProfileQuiz(auth);
      profileSavedRef.current = normalizeProfileQuiz(profile);
      setProfileQuiz(normalizeProfileQuiz({
        ...(profile || {}),
        username: profile?.username || '',
        first_name: profile?.first_name || clerkUserProfile?.firstName || '',
        last_name: profile?.last_name || clerkUserProfile?.lastName || '',
        email: profile?.email || clerkUserProfile?.email || '',
        shipping_email: profile?.shipping_email || profile?.email || clerkUserProfile?.email || '',
        shipping_phone: profile?.shipping_phone || '',
      }));
      setSubscriptionPlan(normalizeSelectableSubscriptionPlan(profile?.subscription_plan));
      setSubscriptionCycle(String(profile?.subscription_billing_cycle || 'monthly'));
      const normalized = normalizeShippingAddresses(profile?.shipping_addresses, profile);
      const editable = normalizeProfileShippingAddresses(profile?.shipping_addresses, profile);
      setShippingAddresses(normalized);
      setProfileShippingAddresses(editable);
      setExpandedProfileAddressId('');
      return normalized;
    } catch (e) {
      if (profileHydrationRetry < 5) {
        setTimeout(() => setProfileHydrationRetry((count) => count + 1), 750);
      }
      return [];
    }
  }

  async function loadPaymentMethods() {
    try {
      const payload = await apiClient.paymentMethods(await authContext());
      setPaymentMethods(Array.isArray(payload?.items) ? payload.items : []);
    } catch (e) {
      setPaymentMethods([]);
    }
  }

  async function reloadProfileTabAfterSave(message = '') {
    setActiveTab('profile');
    requestAnimationFrame(() => {
      mainScrollRef.current?.scrollTo?.({ y: 0, animated: false });
    });
    await loadProfileAddresses();
    await loadPaymentMethods();
    if (message) setProfileSaveMsg(message);
  }

  useEffect(() => {
    if (!authReady()) return;
    const profileKey = String(clerkUserProfile?.id || clerkUserProfile?.email || bearerToken || apiKey || 'anonymous');
    if (profileSetupCheckedRef.current === profileKey) return;
    profileSetupCheckedRef.current = profileKey;
    let cancelled = false;
    (async () => {
      const auth = await authContext();
      if (cancelled) return;
      const profile = await apiClient.fetchProfileQuiz(auth);
      if (cancelled) return;
      const normalized = normalizeProfileQuiz({
        ...(profile || {}),
        username: profile?.username || '',
        first_name: profile?.first_name || clerkUserProfile?.firstName || '',
        last_name: profile?.last_name || clerkUserProfile?.lastName || '',
        email: profile?.email || clerkUserProfile?.email || '',
        shipping_email: profile?.shipping_email || profile?.email || clerkUserProfile?.email || '',
        shipping_phone: profile?.shipping_phone || '',
      });
      profileSavedRef.current = normalized;
      setProfileQuiz(normalized);
      let loadedPaymentMethods = paymentMethods;
      try {
        const paymentPayload = await apiClient.paymentMethods(auth);
        if (cancelled) return;
        loadedPaymentMethods = Array.isArray(paymentPayload?.items) ? paymentPayload.items : [];
        setPaymentMethods(loadedPaymentMethods);
      } catch (e) {
        loadedPaymentMethods = [];
        setPaymentMethods([]);
      }
      const requiredProfileSection = profileSetupSectionFor(normalized, loadedPaymentMethods);
      if (requiredProfileSection) {
        setProfileSection(requiredProfileSection);
        setActiveTab('profile');
      }
    })().catch(() => {
      profileSetupCheckedRef.current = '';
    });
    return () => {
      cancelled = true;
    };
  }, [
    apiClient,
    clerkEnabled,
    authMode,
    bearerToken,
    apiKey,
    clerkUserProfile?.id,
    clerkUserProfile?.firstName,
    clerkUserProfile?.lastName,
    clerkUserProfile?.email,
  ]);

  async function loadShippingLabelsForOffer(offerId) {
    const payload = await apiClient.fetchShippingLabels(offerId, await authContext());
    const shipments = Array.isArray(payload?.shipments) ? payload.shipments : [];
    setShippingLabelsByOffer((prev) => ({ ...prev, [offerId]: shipments }));
    if (Array.isArray(payload?.shipping_progress)) {
      setIncomingOffers(previous => previous.map(offer => offer.offer_id === offerId ? { ...offer, shipping_progress: payload.shipping_progress } : offer));
    }
    return shipments;
  }

  async function loadShippingQuoteForOffer(offerId) {
    if (!offerId) return null;
    setShippingBusyByOffer((prev) => ({ ...prev, [offerId]: true }));
    setShippingQuoteByOffer((prev) => ({ ...prev, [offerId]: prev[offerId] || { status: 'loading' } }));
    setError('');
    try {
      const quote = await apiClient.fetchShippingQuote(offerId, await authContext());
      setShippingQuoteByOffer((prev) => ({ ...prev, [offerId]: quote }));
      return quote;
    } catch (e) {
      setError(e.message || 'Failed to load shipping quote.');
      return null;
    } finally {
      setShippingBusyByOffer((prev) => ({ ...prev, [offerId]: false }));
    }
  }

  async function createShippingLabelsForOffer(offerId, refreshPurchaseId = null) {
    if (!offerId || shippingPurchaseResolver.current) return [];
    setShippingBusyByOffer((prev) => ({ ...prev, [offerId]: true }));
    setError('');
    try {
      let payload;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const quote = await apiClient.fetchShippingQuote(offerId, await authContext());
        if (quote) setShippingQuoteByOffer((prev) => ({ ...prev, [offerId]: quote }));
        shippingConfirmationText(quote); // Validate the confirmed quote before showing purchase controls.
        if (shippingPurchaseResolver.current) return [];
        const paymentPayload=await apiClient.paymentMethods(await authContext());
        const availableMethods=Array.isArray(paymentPayload?.items)?paymentPayload.items:[];
        const confirmed = await new Promise(resolve => {
          shippingPurchaseResolver.current = resolve;
          setShippingPurchase({ quote, replacement: Boolean(refreshPurchaseId),paymentMethods:availableMethods });
        });
        if(confirmed?.action==='manage_payment'){setPaymentsView('methods');setProfileSection('transactions');setActiveTab('profile');return [];}
        if(!confirmed?.paymentMethodId)return [];
        try {
        payload = await apiClient.post(`/v1/offers/${offerId}/shipping-labels`, {confirmed: true, rate_id: quote?.rate_id || null, refresh_purchase_id: refreshPurchaseId,payment_method_id:confirmed.paymentMethodId}, await authContext());
          break;
        } catch (error) {
          if (attempt === 0 && error.message?.includes('Shipping quote expired or addresses/package changed')) continue;
          throw error;
        }
      }
      const shipments = Array.isArray(payload?.shipments) ? payload.shipments : [];
      setShippingLabelsByOffer((prev) => ({ ...prev, [offerId]: shipments }));
      const readyLabel = shipments.find(s => s.label_url);
      if (readyLabel) setShippingPurchase(current => current ? {...current,processing:false,success:{message:shippingLabelNotice(shipments),shipment:readyLabel}} : null);
      return shipments;
    } catch (e) {
      setError(e.message || 'Failed to create shipping label.');
      return [];
    } finally {
      setShippingPurchase(current => current?.success ? current : null);
      setShippingBusyByOffer((prev) => ({ ...prev, [offerId]: false }));
    }
  }

  async function registerForPushNotifications() {
    if (!NotificationsModule) {
      setNotificationPermission('unavailable');
      return;
    }
    try {
      if (Platform.OS === 'android') {
        await NotificationsModule.setNotificationChannelAsync('default', {
          name: 'Jouft notifications', importance: NotificationsModule.AndroidImportance.DEFAULT,
        });
      }
      const current = await NotificationsModule.getPermissionsAsync();
      let finalStatus = current.status;
      if (finalStatus !== 'granted') {
        const requested = await NotificationsModule.requestPermissionsAsync();
        finalStatus = requested.status;
      }
      setNotificationPermission(finalStatus);
      if (finalStatus !== 'granted') return;
      if (!DeviceModule?.isDevice) return;
      const projectId = Constants.expoConfig?.extra?.eas?.projectId || Constants.easConfig?.projectId;
      const tokenResp = await NotificationsModule.getExpoPushTokenAsync(projectId ? { projectId } : undefined);
      const token = String(tokenResp?.data || '').trim();
      setPushToken(token);
      if (token && registeredPushTokenRef.current !== token && authReady()) {
        try {
          await apiClient.registerPushToken({
            token,
            platform: Platform.OS,
            device_id: Constants.sessionId || DeviceModule?.modelId || DeviceModule?.modelName || null,
          }, await authContext());
          registeredPushTokenRef.current = token;
        } catch (e) {
          // Keep local notification permission state even if backend registration is temporarily unavailable.
        }
      }
    } catch (e) {
      setNotificationPermission('denied');
    }
  }

  async function sendLocalNotification(title, body) {
    if (!NotificationsModule) return;
    try {
      await NotificationsModule.scheduleNotificationAsync({
        content: { title, body },
        trigger: null,
      });
    } catch (e) {
      // best effort only
    }
  }

  function canSendAlert(category) {
    return Boolean(alertPrefs?.[category]);
  }

  function canSendLocalNotification() {
    return Boolean(pushEnabled && notificationPermission === 'granted');
  }

  async function sendCategoryAlert(category, title, body) {
    if (!canSendAlert(category) || AppState.currentState !== 'active') return;
    const action = category === 'likes' ? 'notifications' : 'inbox';
    showActivityBanner({title, message: body, action, label: action === 'inbox' ? 'View trades' : 'View activity'});
    // Background OS delivery belongs to the server's durable push channel.
  }

  function toggleAlertPreference(category) {
    if (!category) return;
    setAlertPrefs((prev) => ({
      ...prev,
      [category]: !prev?.[category],
    }));
  }

  async function toggleLikedListing(item) {
    const listingId = String(item?.listing_id || item?.id || '');
    if (!listingId) return;
    const isLiked = likedListingIds.includes(listingId);
    setLikedListingIds((prev) => (
      prev.includes(listingId) ? prev.filter((id) => id !== listingId) : [...prev, listingId]
    ));
    if (!isLiked) {
      try {
        await apiClient.likeListing(listingId, await authContext());
      } catch (e) {
        // Liked state is still saved locally; notification delivery is best effort.
      }
    }
  }

  function addProfileShippingAddress() {
    setProfileSaveMsg('');
    addressEditBackupRef.current = profileShippingAddresses;
    const addressId = makeId('ship');
    setExpandedProfileAddressId(addressId);
    setProfileShippingAddresses((prev) => ([
      ...prev,
      {
        id: addressId,
        label: `Address ${prev.length + 1}`,
        full_name: '',
        address_line1: '',
        address_line2: '',
        city: '',
        state: '',
        postal_code: '',
        country: 'US',
        is_default: prev.length === 0,
      },
    ]));
  }

  function updateProfileShippingAddress(addressId, field, value) {
    setProfileSaveMsg('');
    setProfileShippingAddresses((prev) => prev.map((entry) => (
      entry.id === addressId ? { ...entry, [field]: value } : entry
    )));
  }

  function updateAddressLine1WithSuggestions(entry, value) {
    if (!entry?.id) return;
    updateProfileShippingAddress(entry.id, 'address_line1', value);
    const query = String(value || '').trim();
    addressSuggestionQueriesRef.current.set(entry.id, query);
    const existingTimer = addressSuggestionTimersRef.current.get(entry.id);
    if (existingTimer) clearTimeout(existingTimer);
    if (query.length < 3) {
      setAddressSuggestionsById((prev) => ({ ...prev, [entry.id]: [] }));
      setAddressSuggestBusyById((prev) => ({ ...prev, [entry.id]: false }));
      return;
    }
    const timer = setTimeout(() => {
      loadAddressSuggestionsFor({ ...entry, address_line1: value }, query);
    }, 150);
    addressSuggestionTimersRef.current.set(entry.id, timer);
  }

  function removeProfileShippingAddress(addressId) {
    setProfileSaveMsg('');
    setProfileShippingAddresses((prev) => {
      const next = prev.filter((entry) => entry.id !== addressId);
      if (next.length === 0) return [];
      if (!next.some((entry) => entry.is_default)) next[0] = { ...next[0], is_default: true };
      return next;
    });
  }

  function setProfileShippingDefault(addressId) {
    setProfileSaveMsg('');
    setProfileShippingAddresses((prev) => prev.map((entry) => ({
      ...entry,
      is_default: entry.id === addressId,
    })));
  }

  function updateProfileStyleField(field, value) {
    setProfileSaveMsg('');
    setProfileQuiz(prev => field === 'gender' ? withProfileGender(prev, value) : ({ ...(prev || {}), [field]: value }));
  }

  function toggleProfileStyleMulti(field, value) {
    setProfileSaveMsg('');
    setProfileQuiz((prev) => {
      const current = normalizeMultiSizeValue(prev?.[field]);
      const next = current.includes(value)
        ? current.filter((entry) => entry !== value)
        : [...current, value];
      return { ...(prev || {}), [field]: next };
    });
  }

  function toggleProfileCategory(value) {
    setProfileSaveMsg('');
    setProfileQuiz((prev) => {
      const current = Array.isArray(prev?.category_preferences) ? prev.category_preferences : [];
      const next = current.includes(value)
        ? current.filter((entry) => entry !== value)
        : [...current, value];
      return { ...(prev || {}), category_preferences: next };
    });
  }

  function toggleProfileLimitedArray(field, value, max) {
    const selected = profileQuiz?.[field] || [];
    if (!selected.includes(value) && selected.length >= max) { setProfileSaveMsg(`Choose up to ${max}. Remove a selection before adding another.`); return; }
    setProfileSaveMsg('');
    setProfileQuiz((prev) => {
      const current = Array.isArray(prev?.[field]) ? prev[field] : [];
      const next = current.includes(value)
        ? current.filter((entry) => entry !== value)
        : [...current, value].slice(0, max);
      return { ...(prev || {}), [field]: next };
    });
  }

  async function loadAddressSuggestionsFor(entry, queryOverride = null) {
    if (!entry?.id) return;
    const query = String(queryOverride ?? entry.address_line1 ?? '').trim();
    if (!query) {
      setProfileSaveMsg('Enter address line 1 before finding suggestions.');
      return;
    }
    if (queryOverride === null) addressSuggestionQueriesRef.current.set(entry.id, query);
    setAddressSuggestBusyById((prev) => ({ ...prev, [entry.id]: true }));
    setProfileSaveMsg('');
    try {
      const payload = await apiClient.addressSuggestions(
        {
          q: query,
          city: entry.city || '',
          state: entry.state || '',
          postalCode: entry.postal_code || '',
        },
        await authContext(),
      );
      const suggestions = Array.isArray(payload?.suggestions) ? payload.suggestions.slice(0, 5) : [];
      if (addressSuggestionQueriesRef.current.get(entry.id) !== query) return;
      setAddressSuggestionsById((prev) => ({ ...prev, [entry.id]: suggestions }));
      if (suggestions.length === 0) setProfileSaveMsg('No address suggestions found.');
    } catch (e) {
      if (addressSuggestionQueriesRef.current.get(entry.id) === query) {
        setProfileSaveMsg(e.message || 'Failed to load address suggestions.');
      }
    } finally {
      if (addressSuggestionQueriesRef.current.get(entry.id) === query) {
        setAddressSuggestBusyById((prev) => ({ ...prev, [entry.id]: false }));
      }
    }
  }

  function applyAddressSuggestion(addressId, suggestion) {
    if (!addressId || !suggestion) return;
    setProfileSaveMsg('');
    setProfileShippingAddresses((prev) => prev.map((entry) => (
      entry.id === addressId
        ? {
          ...entry,
          address_line1: suggestion.street_address || suggestion.address_line1 || entry.address_line1,
          address_line2: suggestion.address_line2 || entry.address_line2,
          city: suggestion.city || entry.city,
          state: suggestion.state || entry.state,
          postal_code: suggestion.postal_code || entry.postal_code,
          country: suggestion.country || entry.country || 'US',
        }
        : entry
    )));
    setAddressSuggestionsById((prev) => ({ ...prev, [addressId]: [] }));
  }

  function buildProfileQuizPayload({ shippingAddressesOverride = null, subscriptionPlanOverride = null, subscriptionCycleOverride = null } = {}) {
    const workingAddresses = Array.isArray(shippingAddressesOverride) ? shippingAddressesOverride : profileShippingAddresses;
    const nextAddresses = workingAddresses
      .map((entry, idx) => ({
        id: entry.id || makeId('ship'),
        label: String(entry.label || '').trim() || `Address ${idx + 1}`,
        full_name: String(entry.full_name || '').trim(),
        address_line1: String(entry.address_line1 || '').trim(),
        address_line2: String(entry.address_line2 || '').trim(),
        city: String(entry.city || '').trim(),
        state: String(entry.state || '').trim(),
        postal_code: String(entry.postal_code || '').trim(),
        country: String(entry.country || 'US').trim() || 'US',
        is_default: Boolean(entry.is_default),
      }))
      .filter((entry) => entry.full_name && entry.address_line1 && entry.city && entry.state && entry.postal_code);
    const ensuredDefault = nextAddresses.map((entry, idx) => ({
      ...entry,
      is_default: nextAddresses.length > 0 ? (nextAddresses.some((x) => x.is_default) ? entry.is_default : idx === 0) : false,
    }));
    const primary = ensuredDefault[0] || {};
    const firstName = String(profileQuiz?.first_name || clerkUserProfile?.firstName || '').trim();
    const lastName = String(profileQuiz?.last_name || clerkUserProfile?.lastName || '').trim();
    const email = String(profileQuiz?.email || clerkUserProfile?.email || '').trim().toLowerCase();
    return {
      username: profileQuiz?.username || null,
      first_name: firstName,
      last_name: lastName,
      email,
      shipping_email: String(profileQuiz?.shipping_email || email).trim().toLowerCase() || null,
      shipping_phone: String(profileQuiz?.shipping_phone || '').trim() || null,
      birthday: profileQuiz?.birthday || null,
      gender: profileQuiz?.gender ? profileQuiz.gender : null,
      tops_size: serializeMultiSizeValue(profileQuiz?.tops_size),
      dresses_size: serializeMultiSizeValue(profileQuiz?.dresses_size),
      bottoms_size: serializeMultiSizeValue(profileQuiz?.bottoms_size),
      shoes_size: serializeMultiSizeValue(profileQuiz?.shoes_size),
      category_preferences: Array.isArray(profileQuiz?.category_preferences) ? profileQuiz.category_preferences : [],
      style_descriptors: Array.isArray(profileQuiz?.style_descriptors) ? profileQuiz.style_descriptors : [],
      jouft_goals: Array.isArray(profileQuiz?.jouft_goals) ? profileQuiz.jouft_goals : [],
      shipping_full_name: primary.full_name || null,
      shipping_address_line1: primary.address_line1 || null,
      shipping_address_line2: primary.address_line2 || null,
      shipping_city: primary.city || null,
      shipping_state: primary.state || null,
      shipping_postal_code: primary.postal_code || null,
      shipping_country: primary.country || null,
      shipping_addresses: ensuredDefault,
      subscription_plan: normalizeSelectableSubscriptionPlan(subscriptionPlanOverride ?? profileQuiz?.subscription_plan ?? subscriptionPlan),
      subscription_billing_cycle: subscriptionCycleOverride ?? profileQuiz?.subscription_billing_cycle ?? subscriptionCycle ?? 'monthly',
      subscription_status: profileQuiz?.subscription_status ?? null,
      subscription_renewal_date: profileQuiz?.subscription_renewal_date ?? null,
      payment_methods: Array.isArray(profileQuiz?.payment_methods) ? profileQuiz.payment_methods : [],
    };
  }

  async function saveProfileShippingAddresses() {
    if (!authReady()) {
      setError(clerkEnabled ? 'Sign in is required.' : (authMode === 'bearer' ? 'Bearer token required.' : 'API key required.'));
      return;
    }
    setProfileSaveBusy(true);
    setProfileSaveMsg('');
    setError('');
    try {
      if (profileShippingAddresses.some(address=>!['full_name','address_line1','city','state','postal_code'].every(key=>String(address[key]||'').trim()))) throw new Error('Complete every address or cancel the unfinished address before saving.');
      const payload = buildProfileQuizPayload();
      const latest = await apiClient.fetchProfileQuiz(await authContext());
      const saved = await apiClient.saveProfileQuiz(sectionSavePayload(latest, payload, profileSection), await authContext());
      profileSavedRef.current = normalizeProfileQuiz(saved);
      setProfileQuiz(normalizeProfileQuiz(saved));
      setSubscriptionPlan(normalizeSelectableSubscriptionPlan(saved?.subscription_plan));
      setSubscriptionCycle(String(saved?.subscription_billing_cycle || 'monthly'));
      const normalized = normalizeShippingAddresses(saved?.shipping_addresses, saved);
      const editable = normalizeProfileShippingAddresses(saved?.shipping_addresses, saved);
      setShippingAddresses(normalized);
      setProfileShippingAddresses(editable);
      trackExperience('profile_saved', { screen: 'profile', entityType: 'profile', properties: { section: 'shipping' } });
      setExpandedProfileAddressId('');
      await reloadProfileTabAfterSave('Shipping addresses saved.');
    } catch (e) {
      setError(e.message || 'Failed to save shipping addresses.');
    } finally {
      setProfileSaveBusy(false);
    }
  }

  async function saveStylePreferences() {
    if (!authReady()) {
      setError(clerkEnabled ? 'Sign in is required.' : (authMode === 'bearer' ? 'Bearer token required.' : 'API key required.'));
      return;
    }
    setProfileSaveBusy(true);
    setProfileSaveMsg('');
    setError('');
    try {
      const payload = buildProfileQuizPayload({
        shippingAddressesOverride: shippingAddresses,
      });
      const latest = await apiClient.fetchProfileQuiz(await authContext());
      const saved = await apiClient.saveProfileQuiz(sectionSavePayload(latest, payload, profileSection), await authContext());
      profileSavedRef.current = normalizeProfileQuiz(saved);
      setProfileQuiz(normalizeProfileQuiz(saved));
      trackExperience('profile_saved', { screen: 'profile', entityType: 'profile', properties: { section: profileSection } });
      await loadCloset();
      await loadMarketplace();
      await reloadProfileTabAfterSave(profileSection === 'style' ? 'Preferences saved.' : 'Account saved.');
    } catch (e) {
      setError(e.message || 'Failed to save style preferences.');
    } finally {
      setProfileSaveBusy(false);
    }
  }

  async function saveSubscriptionSettings(plan, cycle) {
    if (!authReady()) {
      setError(clerkEnabled ? 'Sign in is required.' : (authMode === 'bearer' ? 'Bearer token required.' : 'API key required.'));
      return;
    }
    const selectedPlan = SUBSCRIPTION_PLANS.find((entry) => entry.key === plan);
    if (!selectedPlan) {
      setProfileSaveMsg('Select a subscription plan to start.');
      setSubscriptionPlan('free');
      return;
    }
    const amount = cycle === 'annual' ? Number(selectedPlan?.annual || 0) : Number(selectedPlan?.monthly || 0);
    const selectedPaymentMethod = paymentMethods.find((method) => method?.payment_method_id === selectedSubscriptionPaymentMethodId)
      || paymentMethods.find((method) => method?.is_default)
      || paymentMethods[0]
      || null;
    if (amount > 0 && paymentMethods.length === 0) {
      setProfileSaveMsg('Add a payment method before activating a paid plan.');
      setProfileSection('subscription');
      setPaymentMsg('Add a payment method before activating a paid plan.');
      return;
    }
    if (amount > 0) {
      const confirmed = await confirmSubscriptionActivation({
        planLabel: selectedPlan?.label || titleCase(plan),
        amount,
        cycle,
        paymentMethod: selectedPaymentMethod,
      });
      if (!confirmed) {
        setProfileSaveMsg('Subscription activation canceled.');
        return;
      }
    }
    setProfileSaveBusy(true);
    setProfileSaveMsg('');
    setError('');
    try {
      const activated = await apiClient.activateSubscription({
        plan,
        billing_cycle: cycle,
        payment_method_id: amount > 0 ? selectedPaymentMethod?.payment_method_id : null,
        consent_confirmed: amount > 0,
        terms_version: amount > 0 ? '2026-09-22' : null,
        authorization_text: amount > 0 ? `I authorize JOUFT to charge $${amount}${cycle === 'annual' ? ' annually' : ' monthly'} for the ${selectedPlan?.label || titleCase(plan)} subscription until canceled.` : null,
        platform: Platform.OS === 'ios' ? 'ios' : 'android',
      }, await authContext());
      setProfileQuiz((prev) => normalizeProfileQuiz({
        ...(prev || {}),
        owner_subject: activated?.owner_subject || prev?.owner_subject || '',
        subscription_plan: activated?.plan || plan || 'free',
        subscription_billing_cycle: activated?.billing_cycle || cycle || 'monthly',
        subscription_status: activated?.status || null,
        subscription_renewal_date: activated?.renewal_date || null,
      }));
      setSubscriptionPlan(normalizeSelectableSubscriptionPlan(activated?.plan || plan));
      setSubscriptionCycle(String(activated?.billing_cycle || cycle || 'monthly'));
      setSubscriptionDraftDirty(false);
      profilePaymentBeforeEditRef.current=null;
      setProfileSaveMsg(activated?.message || 'Subscription active.');
    } catch (e) {
      const message = e.message || 'Failed to activate subscription.';
      if (message.toLowerCase().includes('payment method')) {
        setProfileSection('subscription');
        setPaymentMsg(message);
      } else {
        setError(message);
      }
    } finally {
      setProfileSaveBusy(false);
    }
  }

  async function cancelCurrentSubscription() {
    Alert.alert(
      'Cancel subscription?',
      'Your paid access will continue through the current billing period. You will not be charged again.',
      [
        { text: 'Keep Subscription', style: 'cancel' },
        {
          text: 'Cancel Subscription',
          style: 'destructive',
          onPress: async () => {
            setProfileSaveBusy(true);
            setProfileSaveMsg('');
            try {
              const canceled = await apiClient.cancelSubscription(await authContext());
              setProfileQuiz((prev) => normalizeProfileQuiz({
                ...(prev || {}),
                subscription_plan: canceled?.plan || prev?.subscription_plan,
                subscription_billing_cycle: canceled?.billing_cycle || prev?.subscription_billing_cycle,
                subscription_status: canceled?.status || 'canceling',
                subscription_renewal_date: canceled?.renewal_date || null,
              }));
              setProfileSaveMsg(canceled?.message || 'Subscription canceled.');
            } catch (e) {
              setError(e.message || 'Subscription cancellation failed.');
            } finally {
              setProfileSaveBusy(false);
            }
          },
        },
      ],
    );
  }

  async function showSubscriptionAuthorization() {
    try {
      const records = await apiClient.subscriptionAcknowledgments(await authContext());
      const latest = records?.items?.[0];
      Alert.alert(
        'Subscription Authorization',
        latest
          ? `${latest.acceptance_text}\n\nTerms version: ${latest.terms_version}\nAccepted: ${new Date(latest.created_at).toLocaleString()}`
          : 'No paid subscription authorization is on file yet.',
      );
    } catch (e) {
      setError(e.message || 'Authorization record could not be loaded.');
    }
  }

  function profileHasChanges() {
    return profileSavedRef.current && profileSection !== 'security' && profileSection !== 'subscription' && sectionSnapshot(profileQuiz, profileShippingAddresses, profileSection) !== sectionSnapshot(profileSavedRef.current, normalizeProfileShippingAddresses(profileSavedRef.current.shipping_addresses, profileSavedRef.current), profileSection);
  }
  function leaveProfile(next) {
    if(profileSaveBusy || securityBusy){setProfileSaveMsg('Please wait for saving to finish.');return}
    const passwordDirty = profileSection === 'security' && (securityCurrentPassword || securityNewPassword || securityConfirmPassword);
    const billingDirty = profileSection === 'subscription' && subscriptionPlanAction({savedPlan:normalizeSelectableSubscriptionPlan(profileQuiz?.subscription_plan),selectedPlan:subscriptionPlan,savedCycle:profileQuiz?.subscription_billing_cycle||'monthly',selectedCycle:subscriptionCycle,paymentChanged:profilePaymentBeforeEditRef.current!==null&&profilePaymentBeforeEditRef.current!==selectedSubscriptionPaymentMethodId}).changed;
    if (!profileHasChanges() && !passwordDirty && !billingDirty) { next(); return; }
    setAppAlert({title:'Unsaved changes',message:'Leave this section and discard your unsaved changes?',primaryLabel:'Discard changes',secondaryLabel:'Keep editing',onPrimary:()=>{setAppAlert(null);if(profileSavedRef.current){const saved=profileSavedRef.current;setProfileQuiz(saved);setProfileShippingAddresses(normalizeProfileShippingAddresses(saved.shipping_addresses,saved));}setSecurityCurrentPassword('');setSecurityNewPassword('');setSecurityConfirmPassword('');setSubscriptionPlan(normalizeSelectableSubscriptionPlan(profileQuiz?.subscription_plan));setSubscriptionCycle(profileQuiz?.subscription_billing_cycle||'monthly');setSubscriptionDraftDirty(false);if(profilePaymentBeforeEditRef.current!==null){setSelectedSubscriptionPaymentMethodId(profilePaymentBeforeEditRef.current);profilePaymentBeforeEditRef.current=null}next();}});
  }
  function changeProfileSection(section) { if(section===profileSection)return;leaveProfile(()=>{setProfileSaveMsg('');setError('');setProfileSection(section);mainScrollRef.current?.scrollTo({y:0,animated:false});}); }
  function saveActiveProfileSection() {
    if (profileSection === 'shipping') {
      saveProfileShippingAddresses();
      return;
    }
    if (profileSection === 'subscription') {
      saveSubscriptionSettings(subscriptionPlan, subscriptionCycle);
      return;
    }
    if (profileSection === 'account' || profileSection === 'style') saveStylePreferences();
  }

  function confirmSubscriptionActivation({ planLabel, amount, cycle, paymentMethod }) {
    const paymentLabel = paymentMethod?.label
      || [paymentMethod?.brand, paymentMethod?.last4 ? `•••• ${paymentMethod.last4}` : ''].filter(Boolean).join(' ')
      || 'Default payment method';
    const amountLabel = `$${amount}${cycle === 'annual' ? ' / year' : ' / month'}`;
    return new Promise((resolve) => {
      Alert.alert(
        'Confirm subscription',
        `Plan: ${planLabel}\nAmount: ${amountLabel}\nPayment: ${paymentLabel}\n\nBy tapping Authorize, you authorize this recurring charge and agree to the JOUFT Terms, including renewal and cancellation terms.`,
        [
          { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
          { text: 'Authorize', style: 'default', onPress: () => resolve(true) },
        ],
      );
    });
  }

  async function handleAddPaymentMethod() {
    if (!authReady()) {
      setError(clerkEnabled ? 'Sign in is required.' : (authMode === 'bearer' ? 'Bearer token required.' : 'API key required.'));
      return;
    }
    setPaymentBusy(true);
    setPaymentMsg('');
    setError('');
    try {
      const setup = await apiClient.createSetupIntent(await authContext());
      if (setup?.status === 'disabled') {
        setPaymentMsg(setup?.message || 'Stripe is not configured on server.');
        return;
      }
      const publishableKey = String(setup?.publishable_key || '').trim();
      const setupIntentClientSecret = String(setup?.client_secret || '').trim();
      if (!publishableKey || !setupIntentClientSecret) {
        setPaymentMsg('Unable to start Stripe setup right now.');
        return;
      }
      let stripeNative;
      try {
        stripeNative = require('@stripe/stripe-react-native');
      } catch (stripeLoadError) {
        throw new Error('Stripe native module is not available in this build. Rebuild the mobile app before adding payment methods in-app.');
      }
      const { initStripe, initPaymentSheet, presentPaymentSheet } = stripeNative;
      await initStripe({
        publishableKey,
        merchantIdentifier: 'merchant.com.jouft.app',
        urlScheme: Constants.expoConfig?.scheme || 'com.jouft.app.dev',
      });
      const initResult = await initPaymentSheet({
        merchantDisplayName: 'JOUFT',
        setupIntentClientSecret,
        returnURL: `${Constants.expoConfig?.scheme || 'com.jouft.app.dev'}://stripe-redirect`,
        allowsDelayedPaymentMethods: false,
        primaryButtonLabel: 'Save payment method',
        ...(Platform.OS === 'ios'
          ? {
              applePay: {
                merchantCountryCode: 'US',
              },
            }
          : {
              googlePay: {
                merchantCountryCode: 'US',
                testEnv: publishableKey.startsWith('pk_test_'),
              },
            }),
      });
      if (initResult.error) {
        throw new Error(initResult.error.message || 'Failed to initialize Stripe payment sheet.');
      }
      const presentResult = await presentPaymentSheet();
      if (presentResult.error) {
        if (String(presentResult.error.code || '').toLowerCase() === 'canceled') {
          setPaymentMsg('Payment method setup canceled.');
          return;
        }
        throw new Error(presentResult.error.message || 'Payment method setup failed.');
      }
      const savedMethods = await handleSyncPaymentMethods();
      if (!savedMethods) throw new Error('Card setup completed, but saved cards could not be refreshed. Refresh payment methods to confirm.');
      setProfileSaveMsg('');
      setPaymentMsg('Payment method saved. No additional save is needed. Your plan has not changed.');
    } catch (e) {
      setError(e.message || 'Failed to start payment method setup.');
    } finally {
      setPaymentBusy(false);
    }
  }

  async function handleSyncPaymentMethods() {
    if (!authReady()) {
      setError(clerkEnabled ? 'Sign in is required.' : (authMode === 'bearer' ? 'Bearer token required.' : 'API key required.'));
      return;
    }
    setPaymentBusy(true);
    setPaymentMsg('');
    setError('');
    try {
      const payload = await apiClient.syncStripePaymentMethods(await authContext());
      setPaymentMethods(Array.isArray(payload?.items) ? payload.items : []);
      setPaymentMsg('Payment methods refreshed.');
      return Array.isArray(payload?.items) ? payload.items : [];
    } catch (e) {
      setError(e.message || 'Could not refresh payment methods.');
      return null;
    } finally {
      setPaymentBusy(false);
    }
  }

  async function handleRemovePaymentMethod(paymentMethodId) {
    if (!paymentMethodId) return;
    if (!authReady()) {
      setError(clerkEnabled ? 'Sign in is required.' : (authMode === 'bearer' ? 'Bearer token required.' : 'API key required.'));
      return;
    }
    setPaymentBusy(true);
    setPaymentMsg('');
    setError('');
    try {
      await apiClient.deletePaymentMethod(paymentMethodId, await authContext());
      await loadPaymentMethods();
      setProfileSaveMsg('');
      setPaymentMsg('Payment method removed. Your plan has not changed.');
    } catch (e) {
      setError(e.message || 'Failed to remove payment method.');
    } finally {
      setPaymentBusy(false);
    }
  }

  async function handleSetDefaultPaymentMethod(paymentMethodId) {
    if (!paymentMethodId) return;
    if (!authReady()) {
      setError(clerkEnabled ? 'Sign in is required.' : (authMode === 'bearer' ? 'Bearer token required.' : 'API key required.'));
      return;
    }
    setPaymentBusy(true);
    setPaymentMsg('');
    setError('');
    try {
      await apiClient.setDefaultPaymentMethod(paymentMethodId, await authContext());
      await loadPaymentMethods();
      setProfileSaveMsg('');
      setPaymentMsg('Default payment method saved. No additional save is needed. Your plan has not changed.');
    } catch (e) {
      setError(e.message || 'Failed to set default payment method.');
    } finally {
      setPaymentBusy(false);
    }
  }

  async function openTradeComposer(targetListing, preferredOfferedListingId = null) {
    if (!targetListing?.listing_id) return;
    if (!authReady()) {
      setError(clerkEnabled ? 'Sign in is required.' : (authMode === 'bearer' ? 'Bearer token required.' : 'API key required.'));
      return;
    }
    setLoading(true);
    setError('');
    setTradeOfferError('');
    setTradeComposerReturnTab(activeTab === 'closet' ? 'closet' : 'marketplace');
    setIsListingDetailOpen(false);
    setSelectedListing(null);
    setSelectedListingSource(null);
    setTradeComposerTarget(targetListing);
    setActiveTab('tradeComposer');
    trackExperience('trade_composer_started', { screen: 'tradeComposer', entityType: 'listing', entityId: targetListing.listing_id });
    requestAnimationFrame(() => {
      mainScrollRef.current?.scrollTo?.({ y: 0, animated: false });
    });
    setTradeOfferCandidates([]);
    setTradeOfferListingIds([]);
    setTradeComposerStep('select');
    try {
      const payload = await apiClient.listOfferCandidates(targetListing.listing_id, 100, await authContext());
      const candidates = Array.isArray(payload?.items) ? payload.items : [];
      setTradeOfferCandidates(candidates);
      const preferredId = preferredOfferedListingId || suggestedTradeListingId;
      const preferred = preferredId
        ? candidates.find((candidate) => String(candidate?.listing_id || candidate?.id || '') === String(preferredId))
        : null;
      setTradeOfferListingIds(preferred?.listing_id ? [preferred.listing_id] : []);
    } catch (e) {
      setTradeOfferError(e.message || 'Unable to load eligible listings.');
    } finally {
      setLoading(false);
    }
  }

  async function requestTrade(targetListing) {
    if (!targetListing?.listing_id || tradeOfferBusy) return;
    setTradeOfferBusy(true);
    setTradeOfferError('');
    try {
      await apiClient.createOffer({
        target_listing_id: targetListing.listing_id,
        offered_listing_ids: [],
        message: '',
      }, await authContext());
      setNotice('Trade request sent. The listing owner will choose an item from your eligible closet listings.');
      setActiveTradeRequestListingIds((prev) => Array.from(new Set([...prev, String(targetListing.listing_id)])));
      await loadInbox('pending');
      setAppAlert({
        title: 'Trade Request Sent',
        message: `The owner of ${targetListing?.title || 'this listing'} can now review your eligible closet items and send you a proposal.`,
        primaryLabel: 'Close',
      });
    } catch (e) {
      if (String(e.message || '').toLowerCase().includes('already have an active trade request')) {
        await loadInbox('pending');
        setTradeOfferError('');
        setNotice('Trade request already sent.');
        setActiveTradeRequestListingIds((prev) => Array.from(new Set([...prev, String(targetListing.listing_id)])));
        setAppAlert({
          title: 'Trade Request Sent',
          message: `Your request for ${targetListing?.title || 'this listing'} is already active. The listing owner can review it in their Trades.`,
          primaryLabel: 'Close',
        });
        return;
      }
      setTradeOfferError(e.message || 'Unable to send trade request.');
      setAppAlert({
        title: 'Request Not Sent',
        message: e.message || 'The trade request could not be sent. Please try again.',
        primaryLabel: 'Close',
      });
    } finally {
      setTradeOfferBusy(false);
    }
  }

  function closeTradeComposer() {
    setTradeComposerTarget(null);
    setTradeOfferCandidates([]);
    setTradeOfferListingIds([]);
    setTradeComposerStep('select');
    setTradeOfferError('');
    setActiveTab(tradeComposerReturnTab || 'marketplace');
  }

  function toggleTradeListing(listingId) {
    if (!listingId) return;
    setTradeOfferListingIds((prev) => (
      prev.includes(listingId)
        ? prev.filter((id) => id !== listingId)
        : [...prev, listingId]
    ));
  }

  function reviewTradeOffer() {
    const selectedListings = tradeOfferCandidates.filter((listing) => tradeOfferListingIds.includes(listing?.listing_id));
    const allWithinBand = selectedListings.length > 0;
    if (!allWithinBand) {
      setTradeOfferError(selectedListings.length > 0 ? 'One or more selected listings are not eligible for this trade.' : 'Select at least one listing to offer.');
      return;
    }
    setTradeOfferError('');
    setTradeComposerStep('review');
    requestAnimationFrame(() => mainScrollRef.current?.scrollTo?.({ y: 0, animated: false }));
  }

  async function submitTradeOffer() {
    if (!tradeComposerTarget?.listing_id) return;
    const currentAddresses = completeShippingAddresses(shippingAddresses.length > 0 ? shippingAddresses : await loadProfileAddresses());
    if (currentAddresses.length === 0) {
      setTradeOfferError('Add a complete shipping address in Profile before sending a trade offer.');
      return;
    }
    if (!tradeOfferListingIds.length) {
      setTradeOfferError('Select at least one listing to offer.');
      return;
    }
    const selectedOfferListings = tradeOfferCandidates
      .filter((listing) => tradeOfferListingIds.includes(listing?.listing_id));
    const allWithinBand = selectedOfferListings.length > 0;
    if (!allWithinBand) {
      setTradeOfferError('Select at least one eligible item.');
      return;
    }
    setTradeOfferBusy(true);
    setTradeOfferError('');
    try {
      await apiClient.createOffer(
        {
          target_listing_id: tradeComposerTarget.listing_id,
          offered_listing_ids: tradeOfferListingIds,
          message: '',
        },
        await authContext(),
      );
      trackExperience('trade_offer_submitted', { screen: 'tradeComposer', entityType: 'listing', entityId: tradeComposerTarget.listing_id, properties: { offered_item_count: tradeOfferListingIds.length } });
      closeTradeComposer();
      setNotice('Trade offer sent.');
      setActiveTab('inbox');
      await loadInbox('pending');
    } catch (e) {
      setTradeOfferError(e.message || 'Failed to send trade offer.');
    } finally {
      setTradeOfferBusy(false);
    }
  }

  function showShippingAddressRequiredAlert(message = 'Add a shipping address to your profile before accepting a trade.') {
    setAppAlert({
      title: 'Shipping Address Required',
      message,
      primaryLabel: 'Go to Profile',
      onPrimary: () => {
        setAppAlert(null);
        setProfileSection('shipping');
        setActiveTab('profile');
      },
      secondaryLabel: 'Cancel',
    });
  }

  function confirmTradeOfferShippingCharge(selectedListings) {
    const charge = estimatedSenderShippingChargeForListings(selectedListings);
    const shippingCost = charge?.display || 'the carrier-calculated shipping fee';
    const selectedCount = selectedListings.length;
    return new Promise((resolve) => {
      setAppAlert({
        title: 'Send Trade Offer?',
        message: `If this trade is accepted, you will be charged ${shippingCost} to ship ${selectedCount === 1 ? 'your offered item' : 'the accepted item chosen from your offer'}.`,
        primaryLabel: 'Send Trade Offer',
        onPrimary: () => {
          setAppAlert(null);
          resolve(true);
        },
        secondaryLabel: 'Cancel',
        onSecondary: () => resolve(false),
      });
    });
  }

  function confirmTradeAcceptance(offer, quoteOverride = null, selectedOfferedListing = null) {
    const offeredTitle = selectedOfferedListing?.title || offer?.offered_listing?.title || 'the offered item';
    const targetTitle = offer?.target_listing?.title || 'your item';
    const quote = quoteOverride || shippingQuoteByOffer[offer?.offer_id];
    const shippingCost = quote?.status === 'quoted' && quote?.amount
      ? `${quote.currency || 'USD'} ${quote.amount}`
      : 'unavailable';
    return new Promise((resolve) => {
      setAppAlert({
        title: 'Accept Trade?',
        message: `Accept this trade for ${targetTitle} in exchange for ${offeredTitle}? Shipping cost charged to you: ${shippingCost}.`,
        primaryLabel: 'Accept Trade',
        onPrimary: () => {
          setAppAlert(null);
          resolve(true);
        },
        secondaryLabel: 'Cancel',
        onSecondary: () => resolve(false),
      });
    });
  }

  async function respondToOffer(offerId, status) {
    if (!authReady()) {
      setError(clerkEnabled ? 'Sign in is required.' : (authMode === 'bearer' ? 'Bearer token required.' : 'API key required.'));
      return;
    }
    const currentOffer = incomingOffers.find((offer) => offer.offer_id === offerId) || null;
    setError('');
    try {
      let receiveAddress = null;
      let selectedOfferedListingId = null;
      if (status === 'accepted') {
        const offeredChoices = Array.isArray(currentOffer?.offered_listings) && currentOffer.offered_listings.length > 0
          ? currentOffer.offered_listings
          : (currentOffer?.offered_listing ? [currentOffer.offered_listing] : []);
        selectedOfferedListingId = offerAcceptedListingById[offerId] || currentOffer?.selected_offered_listing_id || (offeredChoices.length === 1 ? listingIdOf(offeredChoices[0]) : '');
        if (!selectedOfferedListingId || !offeredChoices.some((listing) => listingIdOf(listing) === selectedOfferedListingId)) {
          setError('Select one offered item to accept for this trade.');
          return;
        }
        const currentAddresses = completeShippingAddresses(shippingAddresses.length > 0 ? shippingAddresses : await loadProfileAddresses());
        if (currentAddresses.length === 0) {
          showShippingAddressRequiredAlert('Add shipping address to profile.');
          return;
        }
        const selectedId = selectedAddressByOffer[offerId] || (currentAddresses.length === 1 ? currentAddresses[0].id : '');
        const selected = currentAddresses.find((entry) => entry.id === selectedId) || null;
        if (!selected) {
          showShippingAddressRequiredAlert('Select a shipping address before accepting trade.');
          return;
        }
        receiveAddress = {
          label: selected.label || null,
          full_name: selected.full_name || null,
          address_line1: selected.address_line1 || null,
          address_line2: selected.address_line2 || null,
          city: selected.city || null,
          state: selected.state || null,
          postal_code: selected.postal_code || null,
          country: selected.country || null,
          is_default: false,
        };
        let acceptanceQuote = shippingQuoteByOffer[offerId] || null;
        if (!acceptanceQuote) {
          acceptanceQuote = await loadShippingQuoteForOffer(offerId);
        }
        const selectedOfferedListing = offeredChoices.find((listing) => listingIdOf(listing) === selectedOfferedListingId) || currentOffer?.offered_listing || null;
        const confirmed = await confirmTradeAcceptance(currentOffer, acceptanceQuote, selectedOfferedListing);
        if (!confirmed) return;
      }

      setOfferActionBusyById((prev) => ({ ...prev, [offerId]: status }));
      setNotice(status === 'accepted' ? 'Accepting trade...' : 'Updating trade offer...');
      const updated = await apiClient.actionOffer(offerId, status, receiveAddress, selectedOfferedListingId, await authContext());
      setIncomingOffers((prev) => prev.map((offer) => (offer.offer_id === offerId ? { ...offer, ...updated } : offer)));
      if (String(updated?.status || '').toLowerCase() === 'accepted') {
        await loadShippingLabelsForOffer(offerId);
        setOfferFilter('active');
        setNotice('Trade accepted successfully. This trade is now in Accepted.');
      } else if (status === 'accepted') {
        setOfferFilter('active');
        setNotice('Offer accepted. Waiting for finalization.');
      } else {
        setNotice('Offer updated.');
      }
      await loadInbox(status === 'accepted' ? 'active' : offerFilter);
    } catch (e) {
      setError(e.message || String(e));
    } finally {
      setOfferActionBusyById((prev) => {
        const next = { ...prev };
        delete next[offerId];
        return next;
      });
    }
  }

  async function loadProposalCandidates(offerId) {
    setOfferActionBusyById((prev) => ({ ...prev, [offerId]: 'loading-options' }));
    try {
      const payload = await apiClient.proposalCandidates(offerId, 100, await authContext());
      setProposalCandidatesByOffer((prev) => ({ ...prev, [offerId]: Array.isArray(payload?.items) ? payload.items : [] }));
    } catch (e) {
      setError(e.message || 'Unable to load eligible listings.');
    } finally {
      setOfferActionBusyById((prev) => ({ ...prev, [offerId]: '' }));
    }
  }

  async function proposeTrade(offerId) {
    const listingId = proposalSelectionByOffer[offerId];
    if (!listingId) return;
    const offer = incomingOffers.find((entry) => entry.offer_id === offerId);
    const selected = (proposalCandidatesByOffer[offerId] || []).find((entry) => listingIdOf(entry) === listingId);
    const confirmed = await new Promise((resolve) => Alert.alert('Confirm selection',
      `Your ${offer?.target_listing?.title || 'item'} ↔ Their ${selected?.title || 'item'}\n\nThe sender must review and accept this selection before the trade is confirmed.`,
      [{ text: 'Back', style: 'cancel', onPress: () => resolve(false) }, { text: 'Confirm selection', onPress: () => resolve(true) }],
      { cancelable: true, onDismiss: () => resolve(false) }));
    if (!confirmed) return;
    setOfferActionBusyById((prev) => ({ ...prev, [offerId]: 'proposed' }));
    try {
      await apiClient.proposeOffer(offerId, [listingId], await authContext());
      setNotice('Trade proposal sent. Waiting for the requester to accept.');
      await loadInbox('active');
      closeOfferDetails();
    } catch (e) {
      setError(e.message || 'Unable to send trade proposal.');
    } finally {
      setOfferActionBusyById((prev) => ({ ...prev, [offerId]: '' }));
    }
  }

  async function openShippingLabel(shipment) {
    try {
      const payload = await apiClient.fetchShippingLabelDocument(shipment?.shipment_id, await authContext());
      const labelUrl = String(payload?.label_url || shipment?.label_url || '').trim();
      if (!labelUrl) {
        Alert.alert('Label unavailable', 'A carrier label is not available yet. Return to the trade to get a shipping label.');
        return;
      }
      await WebBrowser.openBrowserAsync(labelUrl, {
        presentationStyle: WebBrowser.WebBrowserPresentationStyle.PAGE_SHEET,
      });
    } catch (e) {
      setError(e.message || 'Unable to open shipping label.');
    }
  }

  async function shareListing(item) {
    try {
      const { shareUrl, imageUrl, title, caption } = buildSharePayload(item);
      const payload = shareUrl
        ? { message: `${caption}\n${shareUrl}`, url: shareUrl, title: title || 'Jouft Listing' }
        : imageUrl
          ? { message: `${caption}\n${imageUrl}`, url: imageUrl, title: title || 'Jouft Listing' }
        : { message: caption, title: title || 'Jouft Listing' };
      await Share.share(payload);
    } catch (e) {
      setError(e.message || 'Unable to open share sheet.');
    }
  }

  function buildSharePayload(item) {
    const gallery = listingGallery(item, apiBaseUrl);
    const imageUrl = gallery[0] || '';
    const listingId = String(item?.listing_id || item?.id || '').trim();
    const base = String(apiBaseUrl || API_DEFAULT || '').replace(/\/$/, '');
    const shareUrl = listingId && base ? `${base}/v1/share/listings/${encodeURIComponent(listingId)}` : '';
    const title = String(item?.title || 'Luxury listing').trim();
    const brand = String(item?.brand || 'Jouft').trim();
    const value = Number(item?.estimated_value || 0);
    const description = listingDescription(item);
    const caption = [
      `${title}`,
      brand,
      description || 'Shared from Jouft.',
    ]
      .filter(Boolean)
      .join('\n');
    return { shareUrl, imageUrl, title, caption };
  }

  async function shareListingToSocial(item, target) {
    const payload = buildSharePayload(item);
    let nativeShare = null;
    if (Platform.OS === 'android') {
      try { nativeShare = require('react-native-share').default; } catch {
        // Older installed binaries can still use the OS sharesheet until rebuilt.
      }
    }
    const browserFallback = () => new Promise(resolve => {
      const url = socialWebUrl(target, payload);
      if (!url) { resolve(); return; }
      Alert.alert('Share listing', 'Native sharing is unavailable. Open the website instead?', [
        { text: 'Cancel', style: 'cancel', onPress: resolve },
        { text: 'Open website', onPress: async () => {
          try { await WebBrowser.openBrowserAsync(url); }
          catch (error) { setError(error.message || 'Unable to open sharing website.'); }
          finally { resolve(); }
        } },
      ], { cancelable: true, onDismiss: resolve });
    });
    await shareSocialListing({
      target, payload, platform: Platform.OS, nativeShare,
      systemShare: (content, options) => Share.share(content, options),
      browserFallback,
      openFacebook: async url => {
        try { await WebBrowser.openBrowserAsync(url); }
        catch (error) { setError(error.message || 'Unable to open Facebook sharing. Please try again.'); }
      },
    });
  }

  async function shareListingPinterest(item) {
    await shareListingToSocial(item, 'pinterest');
  }

  async function shareListingFacebook(item) {
    await shareListingToSocial(item, 'facebook');
  }

  async function refreshActiveTab() {
    if (!authReady()) {
      setError(clerkEnabled ? 'Sign in is required.' : (authMode === 'bearer' ? 'Bearer token required.' : 'API key required.'));
      return;
    }
    if (activeTab === 'marketplace') return loadMarketplace();
    if (activeTab === 'closet') return loadCloset();
    if (activeTab === 'inbox') return loadInbox();
  }

  useEffect(() => {
    if (!authReady()) return;
    trackExperience('screen_viewed', { screen: activeTab });
    if (activeTab === 'create') trackExperience('listing_started', { screen: 'create' });
    if (activeTab === 'profile') trackExperience('profile_started', { screen: 'profile', entityType: 'profile' });
  }, [activeTab]);

  useEffect(() => {
    if (activeTab !== 'create' || editingListingId || images.length === 0) return;
    trackExperience('listing_photos_added', { screen: 'create', properties: { image_count: images.length } });
  }, [activeTab, editingListingId, images.length]);

  useEffect(() => {
    if (!authReady()) return;
    if (activeTab === 'marketplace' && marketplaceListings.length === 0) {
      loadMarketplace();
      return;
    }
    if (activeTab === 'closet' && myListings.length === 0) {
      loadCloset();
      return;
    }
    if (activeTab === 'inbox' && incomingOffers.length === 0) {
      loadInbox(offerFilter);
    }
  }, [
    activeTab,
    marketplaceListings.length,
    myListings.length,
    incomingOffers.length,
    offerFilter,
    clerkEnabled,
    clerkUserProfile?.id,
    authMode,
    bearerToken,
    apiKey,
    apiBaseUrl,
  ]);

  useEffect(() => {
    if (!authReady()) return;
    let cancelled = false;
    setAlertStateHydrated(false);
    async function hydrateClientState() {
      try {
        const state = await apiClient.fetchClientState(await authContext());
        if (cancelled) return;
        setAlertPrefs({ ...DEFAULT_ALERT_PREFS, ...(state?.alert_preferences || {}) });
        const likedIds = Array.isArray(state?.liked_listing_ids) ? state.liked_listing_ids : [];
        setLikedListingIds(likedIds.map((id) => String(id)).filter(Boolean));
      } catch (e) {
        if (cancelled) return;
        setAlertPrefs(DEFAULT_ALERT_PREFS);
        setLikedListingIds([]);
      } finally {
        if (!cancelled) setAlertStateHydrated(true);
      }
    }
    hydrateClientState();
    return () => {
      cancelled = true;
    };
  }, [apiClient, clerkEnabled, authMode, bearerToken, apiKey]);

  useEffect(() => {
    if (!alertStateHydrated) return;
    if (!authReady()) return;
    let cancelled = false;
    async function saveClientState() {
      try {
        const auth = await authContext();
        if (cancelled) return;
        await apiClient.saveClientState(
          {
            alert_preferences: alertPrefs,
            liked_listing_ids: likedListingIds,
          },
          auth,
        );
      } catch (e) {
        // best effort only
      }
    }
    saveClientState();
    return () => {
      cancelled = true;
    };
  }, [apiClient, alertPrefs, likedListingIds, alertStateHydrated]);

  useEffect(() => {
    if (!authReady()) return;
    if (pushEnabled) {
      registerForPushNotifications().catch(() => {});
      return;
    }
    const token = registeredPushTokenRef.current || pushToken;
    if (token) {
      (async () => {
        apiClient.unregisterPushToken(token, await authContext()).catch(() => {});
      })();
      registeredPushTokenRef.current = '';
    }
  }, [clerkEnabled, authMode, bearerToken, apiKey, pushEnabled, pushToken]);

  useEffect(() => {
    if (!authReady()) return;
    if (activeTab !== 'create' || editingListingId || images.length === 0 || (LISTING_AGENT_ENABLED && (createListingMode === 'chat' || appAssistantListingFlow))) {
      setCreateImageRoleCheck(null);
      setCreateImageRoleBusy(false);
      setCreateImageRoleError('');
      return;
    }
    const requestId = createImageRoleRequestRef.current + 1;
    createImageRoleRequestRef.current = requestId;
    setCreateImageRoleBusy(true);
    setCreateImageRoleError('');
    const timer = setTimeout(async () => {
      try {
        const result = await withPhotoCheckTimeout(async signal => apiClient.classifyImageRoles({ images, signal }, await authContext()));
        if (createImageRoleRequestRef.current === requestId) {
          setCreateImageRoleCheck(result);
          if (result?.category) {
            setCategory(result.category);
            if (itemSize && !sizeOptionsForCategory(result.category).includes(itemSize)) setItemSize('');
          }
        }
      } catch (e) {
        if (createImageRoleRequestRef.current === requestId) {
          setCreateImageRoleCheck(null);
          setCreateImageRoleError(e.message || 'Photo checking could not finish. Your photos are safe. Select a category to continue.');
          setCategory('');
          setSubcategory('');
          if (e.code === 'photo_check_timeout' || /timed out/i.test(e.message || '')) trackExperience('photo_check_timeout', { screen: 'create_listing', properties: { timeout_seconds: 30, image_count: images.length, scope: 'initial_photo_coverage_only' } });
        }
      } finally {
        if (createImageRoleRequestRef.current === requestId) setCreateImageRoleBusy(false);
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [activeTab, editingListingId, images, apiClient, createImageRoleRetry, createListingMode, appAssistantListingFlow]);

  useEffect(() => {
    if (!authReady()) return;
    if (activeTab !== 'inbox' && activeTab !== 'profile') return;
    loadProfileAddresses();
    if (activeTab === 'profile') loadPaymentMethods();
  }, [
    activeTab,
    profileHydrationRetry,
    clerkEnabled,
    authMode,
    bearerToken,
    apiKey,
    clerkUserProfile?.firstName,
    clerkUserProfile?.lastName,
    clerkUserProfile?.email,
  ]);

  useEffect(() => {
    if (!authReady()) return;
    if (activeTab !== 'inbox') return;
    const acceptedOffers = incomingOffers.filter((offer) => String(offer?.status || '').toLowerCase() === 'accepted');
    acceptedOffers.forEach((offer) => {
      if (!shippingLabelsByOffer[offer.offer_id]) {
        loadShippingLabelsForOffer(offer.offer_id).catch(() => {});
      }
    });
  }, [activeTab, incomingOffers, shippingLabelsByOffer]);

  useEffect(() => {
    if (!authReady()) return;
    if (activeTab !== 'inbox') return;
    const pendingReceivedOfferIds = incomingOffers
      .filter((offer) => String(offer?.status || '').toLowerCase() === 'pending')
      .filter((offer) => {
        const actorSubject = offerActorSubject(offer, marketplaceActorSubject || clerkUserProfile?.id);
        return actorSubject && actorSubject === String(offer?.to_subject || '').trim();
      })
      .map((offer) => offer.offer_id)
      .filter((offerId) => offerId && !shippingQuoteByOffer[offerId]);
    if (pendingReceivedOfferIds.length === 0) return;
    let cancelled = false;
    (async () => {
      for (const offerId of pendingReceivedOfferIds) {
        if (cancelled) return;
        await loadShippingQuoteForOffer(offerId);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeTab, incomingOffers, shippingQuoteByOffer, marketplaceActorSubject, clerkUserProfile?.id]);

  useEffect(() => {
    if (!isListingDetailOpen) return;
    if (!selectedListing) return;
    if (selectedListingSource !== 'marketplace') return;
    if (!Array.isArray(marketplaceListings) || marketplaceListings.length === 0) return;
    if (selectedListingIndex >= 0 && selectedListingIndex < marketplaceListings.length) {
      setSelectedListing(marketplaceListings[selectedListingIndex]);
      return;
    }
    const idx = marketplaceListings.findIndex((entry) => String(entry?.listing_id || '') === String(selectedListing?.listing_id || ''));
    if (idx >= 0) {
      setSelectedListingIndex(idx);
      setSelectedListing(marketplaceListings[idx]);
    }
  }, [isListingDetailOpen, marketplaceListings, selectedListing, selectedListingIndex, selectedListingSource]);

  useEffect(() => {
    if (!authReady()) return;
    let cancelled = false;
    let timer = null;
    async function pollOffersAndNotify() {
      try {
        const payload = await apiClient.incomingOffers('all', 50, await authContext());
        if (cancelled) return;
        const offers = Array.isArray(payload?.items) ? payload.items : [];
        const actorSubject = String(payload?.actor?.subject || marketplaceActorSubject || clerkUserProfile?.id || '').trim();
        const acceptedOffers = offers.filter((offer) => String(offer?.status || '').toLowerCase() === 'accepted');
        for (const offer of acceptedOffers) {
          const offerId = String(offer?.offer_id || '');
          if (!offerId) continue;
          try {
            const labelPayload = await apiClient.fetchShippingLabels(offerId, await authContext());
            if (cancelled) return;
            const shipments = Array.isArray(labelPayload?.shipments) ? labelPayload.shipments : [];
            if (shipments.length > 0) {
              setShippingLabelsByOffer((prev) => ({ ...prev, [offerId]: shipments }));
            }
          } catch (e) {
            // silent polling failure for a single offer
          }
        }
      } catch (e) {
        // silent polling failure
      }
    }
    pollOffersAndNotify();
    timer = setInterval(pollOffersAndNotify, OFFER_POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
    };
  }, [
    apiClient,
    pushEnabled,
    alertPrefs,
    notificationPermission,
    clerkEnabled,
    authMode,
    bearerToken,
    apiKey,
    marketplaceActorSubject,
    clerkUserProfile?.id,
  ]);

  useEffect(() => {
    if (!authReady()) return;
    let cancelled = false;
    let timer = null;
    const cursorKey = `jouft.notification-cursor.${apiBaseUrl}.${marketplaceActorSubject || clerkUserProfile?.id || 'guest'}`.replace(/[^a-zA-Z0-9._-]/g, '_');
    let cursor = null;
    let polling = false;
    async function pollServerNotifications() {
      if (polling) return;
      polling = true;
      try {
        if (!cursor) {
          let saved = null;
          try { saved = await NotificationCursorStore.getItemAsync(cursorKey); } catch {}
          cursor = notificationCursor(saved);
        }
        const payload = await apiClient.listNotifications(50, await authContext());
        if (cancelled) return;
        const items = Array.isArray(payload?.items) ? payload.items : [];
        const alerts = cursor.receive(items);
        try { await NotificationCursorStore.setItemAsync(cursorKey, cursor.serialize()); } catch {}
        for (const notification of alerts) {
          if (cancelled || AppState.currentState !== 'active') break;
          const type = String(notification.type || '');
          const category = type === 'listing-liked' ? 'likes' : type.includes('shipping') ? 'shipping' : 'trades';
          await sendCategoryAlert(category, notification.title || 'Jouft notification', notification.body || '');
        }
      } catch {} finally { polling = false; }
    }
    pollServerNotifications();
    timer = setInterval(pollServerNotifications, OFFER_POLL_INTERVAL_MS);
    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
    };
  }, [
    apiBaseUrl,
    marketplaceActorSubject,
    clerkUserProfile?.id,
    apiClient,
    pushEnabled,
    alertPrefs,
    notificationPermission,
    clerkEnabled,
    authMode,
    bearerToken,
    apiKey,
  ]);

  async function pickImages() {
    const count = images.length + (editingListingId ? editImageUrls.length : 0);
    if (count >= 6) {
      setError('Remove a photo before adding another. Listings support up to 6 images.');
      return;
    }
    Alert.alert('Add listing photos', 'Take a new photo or choose existing photos.', [
      { text: 'Take photos', onPress: () => selectListingPhotos('camera') },
      { text: 'Photo library', onPress: () => selectListingPhotos('library') },
      { text: 'Cancel', style: 'cancel' },
    ]);
  }

  async function selectListingPhotos(source) {
    if (photoPickerBusyRef.current || listingCameraOpen) return;
    photoPickerBusyRef.current = true;
    try {
    const existingImageCount = images.length + (editingListingId ? editImageUrls.length : 0);
    if (existingImageCount >= 6) {
      setError('Remove a photo before adding another. Listings support up to 6 images.');
      return;
    }
    const perm = source === 'camera'
      ? await requestListingCameraPermission()
      : await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      const message = source === 'camera' ? 'Camera access is required to take listing photos. You can still use the photo library.' : 'Photo-library access is required to choose photos.';
      setError(message);
      if (!perm.canAskAgain) Alert.alert('Permission needed', message, [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Open Settings', onPress: () => Linking.openSettings().catch(() => setError('Please enable access in your device settings.')) },
      ]);
      return;
    }
    if (source === 'camera') {
      setError('');
      setListingCameraOpen(true);
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: true,
      quality: 0.9,
      selectionLimit: Math.max(1, 6 - existingImageCount),
    });
    if (!result.canceled) {
      const selectedAssets = Array.isArray(result.assets) ? result.assets : [];
      addListingPhotoAssets(selectedAssets);
    }
    } catch (error) {
      setError(source === 'camera' ? 'Unable to open the camera. Try on a physical device or choose photos from the library.' : error.message || 'Unable to open the photo library.');
    } finally {
      photoPickerBusyRef.current = false;
    }
  }

  function addListingPhotoAssets(assets) {
    if (!assets.length) return;
    setImages((prev) => appendListingPhotos(prev, assets, editingListingId ? editImageUrls.length : 0));
    if (editingListingId) {
      setAnalysisResult(null);
      setWizardStep((step) => Math.min(step, 2));
    } else if (!images.length) {

    }
    setError('');
  }

  async function nextStep() {
    const isEditing = Boolean(editingListingId);
    const canNext = wizardStep === 1
      ? (isEditing ? true : images.length >= 1 && images.length <= 6)
      : wizardStep === 2 ? Boolean(userCondition) : true;
    if (!canNext) {
      setError(wizardStep === 1 ? 'Upload 1 to 6 images before continuing.' : 'Condition is required.');
      return;
    }
    if (!authReady()) {
      setError(clerkEnabled ? 'Sign in is required.' : (authMode === 'bearer' ? 'Bearer token required.' : 'API key required.'));
      return;
    }
    setWizardStep((s) => Math.min(3, s + 1));
  }

  function prevStep() {
    setError('');
    setWizardStep((s) => Math.max(1, s - 1));
  }

  function listingIdOf(item) {
    return String(item?.listing_id || item?.id || '').trim();
  }

  function resetListingForm() {
    setWizardStep(1);
    setEditingListingId('');
    setEditingListing(null);


    setImages([]);
    setEditImageUrls([]);
    setCategory('');
    setSubcategory('');
    setItemTitle('');
    setItemDescription('');
    setUserCondition('');
    setItemSize('');
    setItemSizeDetails(null);
    setTradeNotes('');
    setAnalysisResult(null);
    setCreateListingMode('standard');
    setListingChatStage('collect');
    setListingChatListing(null);
    setListingChatMatches([]);
    setListingChatTradeTarget(null);
    setCreateImageRoleCheck(null);
    setCreateImageRoleBusy(false);
    setCreateImageRoleError('');
    setListingAssistantMessages([]);
    setListingAssistantConversationId(null);
    setListingAssistantInput('');
    setListingAssistantBusy(false);
    setListingAssistantError('');
  }


  useEffect(() => {
    setSubcategory(current => validListingSubcategory(category, current)
      || validListingSubcategory(category, analysisResult?.item_profile?.subcategory) || '');
  }, [category, analysisResult]);

  function orderedCreateImagesForSave() {
    return images.slice(0, 6);
  }

  function orderedEditExistingImagesForSave() {
    return persistableImageUrls(editImageUrls);
  }

  function orderedEditPendingImagesForSave() {
    return images;
  }

  function cancelEditListing() {
    resetListingForm();
    setActiveTab('closet');
    setNotice('');
    setError('');
  }

  function removeEditImageAt(index) {
    setEditImageUrls((prev) => prev.filter((_, entryIndex) => entryIndex !== index));

  }

  function removePendingImageAt(index) {
    setImages((prev) => prev.filter((_, entryIndex) => entryIndex !== index));
    setAnalysisResult(null);
    if (editingListingId) setWizardStep((step) => Math.min(step, 2));
  }

  function openEditListingDraft(item) {
    const listingId = listingIdOf(item);
    if (!listingId || String(item?.status || '').toLowerCase() === 'analyzing') return;
    const existingImageUrls = listingGallery(item, apiBaseUrl).slice(0, 6);
    setEditingListingId(listingId);
    setEditingListing(item);

    setImages([]);
    setEditImageUrls(existingImageUrls);
    setCategory(item?.category || '');
    setSubcategory(validListingSubcategory(item?.category, item?.subcategory));
    setItemTitle(item?.title || '');
    setItemDescription(listingDescription(item) || '');
    setUserCondition(item?.condition || '');
    setItemSize(item?.size || '');
    setItemSizeDetails(item?.size_details || null);
    setTradeNotes(item?.wants || '');
    setAnalysisResult(null);
    setWizardStep(2);
    setError('');
    setNotice('Editing listing draft.');
    setActiveTab('editListing');
  }

  useEffect(() => {
    if (activeTab !== 'editListing' || !editingListingId) return;
    const frame = requestAnimationFrame(() => {
      mainScrollRef.current?.scrollTo?.({ y: 0, animated: false });
    });
    return () => cancelAnimationFrame(frame);
  }, [activeTab, editingListingId]);

  useEffect(() => {
    if (Platform.OS !== 'android') return undefined;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      if (isListingDetailOpen) { closeListingDetails(); return true; }
      if (activeTab === 'offerDetail') { closeOfferDetails(); return true; }
      if (activeTab === 'tradeComposer') { setTradeComposerTarget(null); setActiveTab(tradeComposerReturnTab); return true; }
      if (activeTab === 'profile' && (profileHasChanges() || securityCurrentPassword || securityNewPassword || securityConfirmPassword)) { leaveProfile(()=>setActiveTab('marketplace')); return true; }
      if (activeTab === 'notifications') { setActiveTab('profile'); return true; }
      if (activeTab === 'editListing' || activeTab === 'create') {
        Alert.alert('Leave listing?', 'Unsaved changes will be discarded.', [
          { text: 'Keep editing', style: 'cancel' },
          { text: 'Discard changes', style: 'destructive', onPress: () => { resetListingForm(); setActiveTab('closet'); } },
        ]);
        return true;
      }
      if (activeTab !== 'marketplace') { setActiveTab('marketplace'); return true; }
      return false;
    });
    return () => listener.remove();
  }, [activeTab, isListingDetailOpen, tradeComposerReturnTab, profileQuiz, profileShippingAddresses, profileSection, securityCurrentPassword, securityNewPassword, securityConfirmPassword, subscriptionPlan, subscriptionCycle, subscriptionDraftDirty, profileSaveBusy, securityBusy]);

  function handleTabPress(tab, confirmed = false) {
    if (activeTab === 'profile' && tab !== 'profile' && !confirmed) { leaveProfile(() => handleTabPress(tab, true)); return; }
    closeListingDetails();
    setSelectedOfferId(null);
    if (!supportBusy) setSupportListing(null);
    const requiredProfileSection = profileSetupSectionFor();
    if (requiredProfileSection) {
      setProfileSection(requiredProfileSection);
      setActiveTab('profile');
      if (tab !== 'profile') {
        setNotice('Complete your profile setup and subscription to start.');
      }
      return;
    }
	    if (tab === 'create') {
	      resetListingForm();
	      setNotice('');
	      setError('');
	    }
	    setActiveTab(tab);
	    requestAnimationFrame(() => {
	      mainScrollRef.current?.scrollTo?.({ y: 0, animated: false });
	    });
	  }

  function editSaveRequiresAnalysis() {
    if (!editingListing) return false;
    const originalImages = persistableImageUrls(listingGallery(editingListing, apiBaseUrl));
    const keptImages = orderedEditExistingImagesForSave();
    const imagesChanged = images.length > 0 || !sameStringList(keptImages, originalImages);
    const originalCondition = String(editingListing?.condition || 'n/a').trim();
    const nextCondition = String(userCondition || editingListing?.condition || 'n/a').trim();
    return imagesChanged || nextCondition !== originalCondition;
  }

  function submitCreateListingWithPhotoCheck() {
    if (createImageRoleBusy) {
      setAppAlert({
        title: 'Photo Check in Progress',
        message: 'We’re still checking your photos. This usually takes only a few seconds.',
        primaryLabel: 'OK',
      });
      return;
    }
    const missing = createImageRoleCheck?.missing_required || [];
    if (missing.length === 0) {
      publishListing();
      return;
    }
    setAppAlert({
      title: 'Required Photos Missing',
      message: `For a stronger analysis, add: ${missing.map((role) => IMAGE_ROLE_LABELS[role] || role).join(', ')}. Continue only if these views are not available for this item.`,
      primaryLabel: 'Continue Anyway',
      onPrimary: () => {
        setAppAlert(null);
        publishListing();
      },
      secondaryLabel: 'Add Photos',
    });
  }

  function renderManualPhotoCategory() {
    return <View><Text style={styles.helperText}>Select item category</Text><View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {[['clothes', 'Clothes'], ['shoes', 'Shoes'], ['handbag', 'Bags'], ['accessories', 'Accessories']].map(([value, label]) => <TouchableOpacity key={value} accessibilityRole="button" accessibilityState={{ selected: category === value }} style={category === value ? styles.primaryBtnCompact : styles.secondaryBtnCompact} onPress={() => setCategory(value)}><Text style={category === value ? styles.primaryBtnText : styles.secondaryBtnText}>{label}</Text></TouchableOpacity>)}
    </View>{category && (createListingMode === 'chat' || appAssistantListingFlow) && listingAssistantMessages.length === 0 ? <View><Text style={styles.helperText}>How would you describe the item’s condition?</Text>{[['NewWithTags', 'New with tags'], ['New', 'New'], ['LikeNew', 'Like new']].map(([value, label]) => <TouchableOpacity key={value} style={styles.secondaryBtnCompact} onPress={() => chooseListingAssistantCondition(value)}><Text style={styles.secondaryBtnText}>{label}</Text></TouchableOpacity>)}</View> : null}</View>;
  }

  function continueCreatePhotoStep() {
    if (createImageRoleBusy) {
      setAppAlert({
        title: 'Photo Check in Progress',
        message: 'Wait for us to identify your item and check its photos before continuing.',
        primaryLabel: 'OK',
      });
      return;
    }
    if (!createImageRoleCheck) {
      if (!category) { setCreateImageRoleError('Select a category before continuing. Full item and pricing analysis will still run.'); return; }
      setWizardStep(2);
      return;
    }
    const missing = createImageRoleCheck.missing_required || [];
    if (missing.length > 0) {
      setAppAlert({
        title: 'Required Photos Missing',
        message: `Add: ${missing.map((role) => IMAGE_ROLE_LABELS[role] || role).join(', ')}. You can continue if these views are unavailable.`,
        primaryLabel: 'Continue Anyway',
        onPrimary: () => {
          setAppAlert(null);
          setWizardStep(2);
        },
        secondaryLabel: 'Add Photos',
      });
      return;
    }
    setWizardStep(2);
  }

  async function waitForUploadedListingImages(imageUrls) {
    const urls = persistableImageUrls(imageUrls)
      .map((url) => normalizeImageUrl(url, apiBaseUrl))
      .filter(Boolean);
    if (urls.length < 1) return false;
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const results = await Promise.all(urls.map((url) => Image.prefetch(url).catch(() => false)));
      if (results.every(Boolean)) return true;
      await new Promise((resolve) => setTimeout(resolve, 350));
    }
    return false;
  }

	  function buildListingPayloadForSave({ imageUrls, sourceItemId = null, analysis = null, status = null } = {}) {
	    const resolvedImageUrls = persistableImageUrls(imageUrls || []);
    if (resolvedImageUrls.length < 1) {
      throw new Error(editingListingId ? 'Keep existing images or upload new photos before saving.' : 'Upload 1 to 6 images before creating the listing.');
    }
	    const resolvedAnalysis = analysis || analysisResult || editingListing?.analysis || null;
	    const originalImageUrls = persistableImageUrls(uploadedImageUrlsFromPayload({ uploaded_images: resolvedAnalysis?.uploaded_images || [] }));
	    const existingListedImages = Array.isArray(editingListing?.listed_images)
	      ? editingListing.listed_images
	      : (Array.isArray(editingListing?.listedImages) ? editingListing.listedImages : []);
	    const listedImages = resolvedImageUrls.map((url, idx) => {
	      const existing = existingListedImages.find((entry) => {
	        const display = persistableImageUrls([entry?.d_img || entry?.display_image || entry?.image])[0];
	        return display === url;
	      });
	      if (existing) {
	        const display = persistableImageUrls([existing.d_img || existing.display_image || existing.image])[0] || url;
	        const original = persistableImageUrls([existing.p_img || existing.original_image || existing.source_image])[0] || display;
	        return { p_img: original, d_img: display, is_hero: idx === 0 };
	      }
	      return { p_img: originalImageUrls[idx] || url, d_img: url, is_hero: idx === 0 };
	    });
	    const analysisCategory = resolvedAnalysis?.category || editingListing?.category || category || '';
    const analysisBrand = resolvedAnalysis?.brand?.name || editingListing?.brand || 'unknown';
    const analysisCondition = userCondition || resolvedAnalysis?.user_condition || editingListing?.condition || 'LikeNew';
    const value = Number(resolvedAnalysis?.valuation?.estimated_value ?? editingListing?.estimated_value ?? 0);
    const description = itemDescription.trim();
    return {
      title: itemTitle.trim() || description || (status === 'Analyzing' ? 'New listing' : `${analysisBrand} ${analysisCategory}`.trim()),
      mode: 'trade',
      category: category || analysisCategory,
      subcategory: validListingSubcategory(category || analysisCategory, subcategory) || null,
      brand: analysisBrand,
      condition: analysisCondition,
      size: itemSize || null,
      size_details: itemSizeDetails,
      estimated_value: value,
      city: editingListing?.city || 'Your area',
	      image: resolvedImageUrls[0] || null,
	      images: resolvedImageUrls,
	      listed_images: listedImages,
      description,
      wants: tradeNotes.trim() || editingListing?.wants || 'Open to similar-value offers',
      tags: [analysisCondition, analysisBrand].filter(Boolean),
      source_item_id: sourceItemId || resolvedAnalysis?.item_id || editingListing?.source_item_id || null,
      analysis: resolvedAnalysis,
      status: status || editingListing?.status || 'Review',
    };
  }

  async function publishListingToMarketplace(item, mannequinChoice = null) {
    const listingId = listingIdOf(item);
    if (!listingId) return;
    const missingMessage = missingPublishFieldsMessage(item);
    if (missingMessage) {
      setError(missingMessage);
      setNotice('');
      return;
    }
    if (String(item?.status || '').toLowerCase() === 'analyzing') {
      setError('Cannot publish while analysis is running.');
      setNotice('');
      return;
    }
    setLoading(true);
    setError('');
    setNotice('');
    try {
      const condition = item?.condition || 'LikeNew';
      const brand = item?.brand || 'unknown';
      await apiClient.updateListing(
        listingId,
        {
          ...item,
          status: 'Active',
          mannequin_choice: mannequinChoice,
          tags: [condition, brand, 'trade'].filter(Boolean),
        },
        await authContext(),
      );
      await loadCloset();
      if (selectedListing && listingIdOf(selectedListing) === listingId) {
        closeListingDetails();
      }
      setNotice('Listing published to Marketplace.');
      trackExperience('listing_published', { screen: 'closet', entityType: 'listing', entityId: listingId });
    } catch (e) {
      setError(e.message || String(e));
    } finally {
      setLoading(false);
    }
  }

  function removeListingFromCloset(item) {
    const listingId = listingIdOf(item);
    if (!listingId) return;
    Alert.alert(
      'Delete listing?',
      `Delete "${item?.title || 'this listing'}" from your closet? This cannot be undone.`,
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            setLoading(true);
            setError('');
            setNotice('');
            try {
              await apiClient.deleteListing(listingId, await authContext());
              setMyListings((prev) => prev.filter((listing) => listingIdOf(listing) !== listingId));
              setMarketplaceListings((prev) => prev.filter((listing) => listingIdOf(listing) !== listingId));
              setNotice('Listing removed from your closet.');
            } catch (e) {
              setError(e.message || String(e));
            } finally {
              setLoading(false);
            }
          },
        },
      ],
    );
  }

  async function publishListing() {
    const isEditing = Boolean(editingListingId);
    const imagesForAnalysis = isEditing
      ? orderedEditPendingImagesForSave().slice(0, Math.max(0, 6 - editImageUrls.length))
      : orderedCreateImagesForSave();
    const existingImages = isEditing ? orderedEditExistingImagesForSave() : [];
    if (!isEditing && (imagesForAnalysis.length < 1 || imagesForAnalysis.length > 6)) {
      setError('Upload 1 to 6 images before creating the listing.');
      return;
    }
    if (!category) {
      setError('Category is required.');
      return;
    }
    if (!userCondition) {
      setError('Condition is required.');
      return;
    }
    if (!authReady()) {
      setError(clerkEnabled ? 'Sign in is required.' : (authMode === 'bearer' ? 'Bearer token required.' : 'API key required.'));
      return;
    }

    setLoading(true);
    setError('');
    setNotice('');
    try {
      const auth = await authContext();
      const uploaded = imagesForAnalysis.length > 0
        ? await uploadImagesWithDirectFallback({
          apiClient,
          images: imagesForAnalysis,
          auth,
          roleAssignments: isEditing ? [] : (createImageRoleCheck?.images || []),
        })
        : null;
      const uploadedImageUrls = persistableImageUrls(uploadedImageUrlsFromPayload(uploaded));
      if (imagesForAnalysis.length > 0 && uploadedImageUrls.length < 1) {
        throw new Error('Images were uploaded, but no image URLs were returned.');
      }
      if (uploadedImageUrls.length > 0) {
        const uploadedImagesReady = await waitForUploadedListingImages(uploadedImageUrls);
        if (!uploadedImagesReady) {
          throw new Error('Images are still processing. Please retry creating the listing in a few seconds.');
        }
      }
      const imageUrls = isEditing
        ? [...existingImages, ...uploadedImageUrls].slice(0, 6)
        : uploadedImageUrls;
      const orderedImageUrls = imageUrls;
      if (imageUrls.length < 1) {
        throw new Error(isEditing ? 'Keep existing images or upload new photos before saving.' : 'Upload 1 to 6 images before creating the listing.');
      }
      const shouldRunAnalysis = isEditing ? editSaveRequiresAnalysis() : true;
      const payload = buildListingPayloadForSave({
        imageUrls: orderedImageUrls,
        sourceItemId: uploaded?.item_id || null,
        analysis: shouldRunAnalysis ? null : undefined,
        status: shouldRunAnalysis ? 'Analyzing' : undefined,
      });
      if (isEditing) {
        const updated = await apiClient.updateListing(editingListingId, payload, await authContext());
        setNotice(shouldRunAnalysis ? 'Listing updated. We’re analyzing your item. You can continue using the app.' : `Listing updated (${String(updated.listing_id || editingListingId).slice(0, 8)}...)`);
        if (shouldRunAnalysis) {
          setTimeout(loadCloset, 4000);
          setTimeout(loadCloset, 10000);
        }
      } else {
        const created = await apiClient.createListing(payload, auth);
        trackExperience('listing_created', { screen: 'create', entityType: 'listing', entityId: created?.listing_id, properties: { category, image_count: orderedImageUrls.length } });
        if (createListingMode === 'chat') {
          setListingChatListing(created);
          setListingChatStage('analyzing');
          if (listingAssistantConversationId) await apiClient.updateListingAssistantConversation(listingAssistantConversationId, {
            stage: 'analyzing', listing_id: created?.listing_id,
            context: { category, condition: draftCondition, size: itemSize || null, title: created?.title, listing_id: created?.listing_id },
            messages: [{ role: 'assistant', interaction_type: 'workflow', content: 'Your draft is saved! I’m now identifying the item, reviewing its condition, researching its market value, and preparing the listing. This can take up to two minutes.', metadata: { event: 'analysis_started', summary: { category, condition: draftCondition, size: itemSize || null, title: created?.title } } }],
          }, auth);
          setListingAssistantMessages((current) => [...current, { role: 'assistant', content: 'Your draft is saved! I’m now identifying the item, reviewing its condition, researching its market value, and preparing the listing. This can take up to two minutes.' }].slice(-12));
          setNotice('');
          setTimeout(loadCloset, 4000);
          return;
        }
        setNotice('Listing created. We’re analyzing your item. You can continue using the app.');
        setTimeout(loadCloset, 4000);
        setTimeout(loadCloset, 10000);
      }
      await loadCloset();
      resetListingForm();
      setActiveTab('closet');
    } catch (e) {
      if (!isEditing) trackExperience('listing_analysis_failed', { screen: 'create', properties: { error_code: 'listing_creation_failed' } });
      setError(e.message || String(e));
    } finally {
      setLoading(false);
    }
  }

  function renderListingDetailContent({ asScreen = false, fullScreen = false } = {}) {
    if (!selectedListing) return null;
    const gallery = listingGallery(selectedListing, apiBaseUrl);
    const hasMatches = getCrossOwnerMatches(selectedListing, marketplaceActorSubject).length > 0;
    const selectedListingMatchCount = Number.isFinite(Number(selectedListing?.match_count))
      ? Number(selectedListing.match_count)
      : getCrossOwnerMatches(selectedListing, marketplaceActorSubject).length;
    const activeTradeRequest = activeTradeRequestListingIds.includes(String(selectedListing?.listing_id || selectedListing?.id || ''));
    const matchPreviewImages = hasMatches ? getMatchPreviewImages(selectedListing, apiBaseUrl, marketplaceActorSubject) : [];
    const isOwnListing = selectedListingSource === 'marketplace' && isOwnMarketplaceListing(selectedListing);
    const canStartTrade = selectedListingSource !== 'marketplace' || !isOwnListing;
    const description = listingDescription(selectedListing);
    const selectedListingLiked = likedListingIds.includes(String(selectedListing?.listing_id || selectedListing?.id || ''));
    const selectedListingAnalysisFailed = String(selectedListing?.status || '').toLowerCase() === 'analysisfailed';
    const selectedListingStatus = String(selectedListing?.status || '').trim().toLowerCase();
    const hasReviewImages = hasSyntheticReviewAssets(selectedListing);
    const canReviewClosetListing = selectedListingSource === 'closet' && !['active', 'analyzing', 'analysisfailed'].includes(selectedListingStatus);
    if (selectedListingSource === 'closet' && selectedListingStatus === 'active') {
      const closetMatches = closetMarketplaceMatches;
      return (
        <View style={asScreen ? styles.listingDetailScreen : styles.offerDetailShell}>
          <View style={styles.offerDetailHead}>
            <View style={styles.offerDetailTitleWrap}>
              <Text style={styles.sectionEyebrow}>Marketplace Matches</Text>
              <Text style={styles.offerDetailTitle} numberOfLines={3}>Matches for {selectedListing?.title || 'your listing'}</Text>
            </View>
            <TouchableOpacity style={[styles.secondaryBtnCompact, styles.offerDetailBackButton]} onPress={closeListingDetails} hitSlop={{ top: 10, right: 10, bottom: 10, left: 10 }}>
              <Text style={styles.secondaryBtnText}>Back</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.offerDetailBody}>
            {closetMarketplaceMatchesLoading ? <ActivityIndicator color={theme.brand} /> : closetMatches.length > 0 ? closetMatches.map((item) => {
              const isOwnListing = isOwnMarketplaceListing(item);
              return (
                <ListingCard
                  key={item?.listing_id || item?.id}
                  item={item}
                  apiBaseUrl={apiBaseUrl}
                  showStatus={false}
                  currentOwnerSubject={marketplaceActorSubject}
                  currentUserDisplayName={clerkUserLabel}
                  onOpenDetails={(listing) => openListingDetails(listing, 'marketplace')}
                  liked={likedListingIds.includes(String(item?.listing_id || item?.id || ''))}
                  onToggleLike={isOwnListing ? null : toggleLikedListing}
                />
              );
            }) : (
              <View style={styles.emptyState}>
                <Text style={styles.emptyTitle}>No marketplace matches yet</Text>
                <Text style={styles.emptyText}>Compatible items will appear here as new listings are published.</Text>
              </View>
            )}
          </View>
        </View>
      );
    }
    const body = (
      <>
        <View style={styles.offerDetailPanel}>
          <View style={styles.listingDetailSummaryRow}>
          <View style={styles.listingDetailSummaryCopy}>
          <Text style={styles.offerLaneLabel}>Details</Text>
          <Text style={styles.offerDetailItemMeta}>
            {selectedListing?.brand || 'Unknown'} • {displayConditionLabel(selectedListing?.condition || 'unknown')} • {titleCase(selectedListing?.category || 'listing')}
          </Text>
          <Text style={styles.offerDetailItemMeta}>
            {itemMoney(selectedListing?.estimated_value)}
          </Text>
          </View>
          {selectedListingSource === 'marketplace' && !isOwnListing ? (
            <TouchableOpacity
              style={[styles.secondaryBtnCompact, styles.likeDetailIconButton, selectedListingLiked && styles.likeDetailButtonActive]}
              onPress={() => toggleLikedListing(selectedListing)}
              accessibilityRole="button"
              accessibilityLabel={selectedListingLiked ? 'Unlike listing' : 'Like listing'}
            >
              <FontAwesome
                name={selectedListingLiked ? 'heart' : 'heart-o'}
                size={22}
                color={selectedListingLiked ? theme.brand : '#4b433a'}
              />
            </TouchableOpacity>
          ) : null}
          </View>
          {selectedListingAnalysisFailed ? (
            <Text style={styles.analysisFailedText}>{ANALYSIS_FAILED_MESSAGE}</Text>
          ) : null}
          {canReviewClosetListing ? (
            <View style={styles.listingDetailActionRow}>
              {selectedListing?.analysis?.pricing_review?.status === 'pending' ? <Text accessibilityRole="alert" style={styles.helperText}>{selectedListing.analysis.pricing_review.message}</Text> : null}
              <TouchableOpacity
                style={styles.secondaryBtnCompact}
                onPress={() => {
                  const listing = selectedListing;
                  closeListingDetails();
                  openEditListingDraft(listing);
                }}
              >
                <Text style={styles.secondaryBtnText}>Edit</Text>
              </TouchableOpacity>
              {hasReviewImages ? <View style={styles.mannequinToggleRow}>
                <Text style={styles.mannequinToggleLabel}>Use mannequin image</Text>
                <Switch
                  value={useMannequinImage}
                  onValueChange={setUseMannequinImage}
                  disabled={loading}
                  accessibilityLabel="Use mannequin image"
                  trackColor={{ false: '#b8b6b1', true: '#264c39' }}
                  thumbColor="#ffffff"
                  ios_backgroundColor="#b8b6b1"
                />
                <Text style={styles.mannequinToggleState}>{useMannequinImage ? 'On' : 'Off'}</Text>
              </View> : null}
              <TouchableOpacity
                style={styles.primaryBtnCompact}
                disabled={loading}
                accessibilityRole="button"
                accessibilityLabel="Publish"
                onPress={() => publishListingToMarketplace(selectedListing, hasReviewImages ? (useMannequinImage ? 'include' : 'exclude') : null)}
              >
                <Text style={styles.primaryBtnText}>Publish</Text>
              </TouchableOpacity>

            </View>
          ) : null}
        </View>

        <View style={styles.offerDetailPanel}>
          <Text style={styles.offerLaneLabel}>Description</Text>
          <Text style={styles.offerDetailMessage}>{description || 'No description provided.'}</Text>
        </View>

        {hasMatches ? (
          <View style={styles.offerDetailPanel}>
            <View style={styles.listingDetailMatchRow}>
              <Text style={styles.offerLaneLabel}>
                {selectedListingMatchCount}{' '}
                {selectedListingMatchCount === 1 ? 'eligible closet item' : 'eligible closet items'}
              </Text>
              {matchPreviewImages.length > 0 ? (
                <View style={styles.matchThumbStrip}>
                  {getCrossOwnerMatches(selectedListing, marketplaceActorSubject)
                    .map((candidate) => ({ candidate, src: listingGallery(candidate, apiBaseUrl)[0] }))
                    .filter((entry) => Boolean(entry.src))
                    .slice(0, 3)
                    .map(({ candidate, src }, idx) => {
                    return (
                    <TouchableOpacity
                      key={`${selectedListing?.listing_id || 'listing'}-matched-${idx}`}
                      onPress={() => {
                        setSuggestedTradeListingId(candidate?.listing_id || candidate?.id || null);
                        const candidateGallery = listingGallery(candidate, apiBaseUrl);
                        if (candidateGallery.length > 0) openExpandedGallery(candidateGallery, 0);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Preview ${candidate?.title || `offer item ${idx + 1}`}`}
                    >
                      <Image source={{ uri: src }} style={styles.matchThumb} />
                    </TouchableOpacity>
                  )})}
                </View>
              ) : (
                <Text style={styles.matchThumbEmpty}>No match images</Text>
              )}
            </View>
          </View>
        ) : null}

        {!fullScreen && canStartTrade && hasMatches ? (
          <View style={styles.offerDetailPanel}>
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={() => {
                requestTrade(selectedListing);
              }}
              disabled={tradeOfferBusy || Boolean(activeTradeRequest)}
            >
              <Text style={styles.primaryBtnText}>{tradeOfferBusy ? 'Sending...' : (activeTradeRequest ? 'Request Sent' : 'Request Trade')}</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        <View style={styles.offerDetailPanel}>
          <Text style={styles.offerLaneLabel}>Gallery</Text>
          {gallery.length > 0 ? (
            <InlinePhotoCarousel key={`${listingIdOf(selectedListing)}-${gallery.join('|')}`} images={gallery} listing={selectedListing} onOpen={(idx) => openExpandedGallery(gallery, idx)} />
          ) : (
            <View style={[styles.offerDetailHero, styles.offerImageFallback]}>
              <Text style={styles.emptyText}>No image</Text>
            </View>
          )}
        </View>
      </>
    );

    return (
      <View style={fullScreen ? styles.marketplaceDetailScreen : asScreen ? styles.listingDetailScreen : styles.offerDetailShell}>
        <View style={styles.offerDetailHead}>
          <View style={styles.offerDetailTitleWrap}>
            <Text style={styles.sectionEyebrow}>Listing Details</Text>
            <Text style={styles.offerDetailTitle} numberOfLines={3}>{selectedListing?.title || 'Listing'}</Text>
          </View>
          <TouchableOpacity style={[styles.secondaryBtnCompact, styles.offerDetailBackButton]} onPress={closeListingDetails} hitSlop={{ top: 10, right: 10, bottom: 10, left: 10 }}>
            <Text style={styles.secondaryBtnText}>{asScreen ? 'Back' : 'Close'}</Text>
          </TouchableOpacity>
        </View>
        {fullScreen ? (
          <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.offerDetailBody} keyboardShouldPersistTaps="handled">{body}</ScrollView>
        ) : asScreen ? (
          <View style={styles.offerDetailBody}>{body}</View>
        ) : (
          <ScrollView contentContainerStyle={styles.offerDetailBody} keyboardShouldPersistTaps="handled">
            {body}
          </ScrollView>
        )}
        {fullScreen && <View style={styles.marketplaceDetailFooter}>
          {!canStartTrade ? <Text style={styles.helperText}>This is your listing.</Text> : !hasMatches && !activeTradeRequest ? <Text style={styles.helperText}>Add an eligible item to your closet to request a trade.</Text> : null}
          <TouchableOpacity
            style={[styles.primaryBtn, (tradeOfferBusy || activeTradeRequest || !canStartTrade || !hasMatches) && styles.primaryBtnDisabled]}
            accessibilityRole="button"
            accessibilityState={{ disabled: Boolean(tradeOfferBusy || activeTradeRequest || !canStartTrade || !hasMatches), busy: tradeOfferBusy }}
            onPress={() => requestTrade(selectedListing)}
            disabled={tradeOfferBusy || Boolean(activeTradeRequest) || !canStartTrade || !hasMatches}
          ><Text style={styles.primaryBtnText}>{tradeOfferBusy ? 'Sending...' : activeTradeRequest ? 'Request Sent' : 'Request Trade'}</Text></TouchableOpacity>
        </View>}
      </View>
    );
  }

  const matchedMarketplaceListings = marketplaceListings.filter((item) => (
    String(item?.status || '').trim().toLowerCase() === 'active'
    && getCrossOwnerMatches(item, marketplaceActorSubject).length > 0
    && (marketplaceFilter !== 'liked' || likedListingIds.includes(String(item?.listing_id || item?.id || '')))
  ));
  useEffect(() => {
    setMarketGuidance(null);
    if (activeTab !== 'marketplace' || marketplaceFilter !== 'all' || marketplaceSearch.trim() || marketplaceLoading || marketplacePageLoading || marketplaceHasMore || matchedMarketplaceListings.length >= 6) return;
    let cancelled = false;
    (async () => {
      try {
        const data = await apiClient.marketplaceGuidance(await authContext());
        if (!cancelled) setMarketGuidance(data);
      } catch { /* Neutral fallback for unavailable diagnostics. */ }
    })();
    return () => { cancelled = true; };
  }, [activeTab, marketplaceFilter, marketplaceSearch, marketplaceLoading, marketplacePageLoading, marketplaceHasMore, marketplaceListings, myListings, marketplaceActorSubject]);
  function marketplaceGuidanceAction(action) {
    if (action === 'search') { marketplaceSearchRef.current = ''; marketplaceSearchRequest.current += 1; setMarketplaceSearch(''); return; }
    if (action === 'liked') { setMarketplaceFilter('all'); return; }
    if (action === 'preferences') { setProfileSection('style'); setActiveTab('profile'); return; }
    if (action === 'inbox') { setActiveTab('inbox'); return; }
    setClosetReviewOnly(action === 'review');
    closetSearchRef.current = ''; closetSearchRequest.current += 1; setClosetSearch('');
    void loadCloset();
    setActiveTab('closet');
  }
  function renderMarketplaceGuidance() {
    return <MarketplaceGuidance key={marketplaceActorSubject || clerkUserProfile?.id || 'member'} reasons={marketGuidance?.reasons || []} hasMatches={matchedMarketplaceListings.length > 0} onAction={marketplaceGuidanceAction} sessionKey={marketplaceActorSubject || clerkUserProfile?.id || 'member'} />;
  }

  useEffect(() => {
    if (activeTab !== 'marketplace' || marketplaceLoading || marketplacePageLoading || !marketplaceHasMore) return;
    if (matchedMarketplaceListings.length >= 6) return;
    void loadMoreMarketplace();
  }, [activeTab, marketplaceFilter, marketplaceHasMore, marketplaceLoading, marketplacePageLoading, matchedMarketplaceListings.length]);
  useEffect(() => {
    if (activeTab !== 'closet' || closetLoading || closetPageLoading || !closetHasMore) return;
    if ((closetReviewOnly ? myListings.filter(x => String(x.status).toLowerCase() === 'review').length : myListings.length) >= 6) return;
    void loadMoreCloset();
  }, [activeTab, closetHasMore, closetLoading, closetPageLoading, myListings.length, closetReviewOnly]);
  const tradeComposerSelectedListings = tradeOfferCandidates
    .filter((listing) => tradeOfferListingIds.includes(listing?.listing_id));
  const tradeComposerWithinBand = tradeComposerSelectedListings.length > 0;
  const tradeComposerShippingCharge = estimatedSenderShippingChargeForListings(tradeComposerSelectedListings);
  const selectedOfferStatus = String(selectedOffer?.status || '').toLowerCase();
  const selectedOfferActorSubject = selectedOffer ? offerActorSubject(selectedOffer, marketplaceActorSubject || clerkUserProfile?.id) : '';
  const selectedOfferIsSender = Boolean(selectedOffer && selectedOfferActorSubject === selectedOffer?.from_subject);
  const selectedOfferChoices = selectedOffer ? offerOfferedListings(selectedOffer) : [];
  const selectedOfferChoiceId = selectedOffer
    ? (offerAcceptedListingById[selectedOffer.offer_id]
      || selectedOffer?.selected_offered_listing_id
      || (selectedOfferChoices.length === 1 ? listingIdOf(selectedOfferChoices[0]) : ''))
    : '';
  const selectedOfferChoice = selectedOfferChoices.find((listing) => listingIdOf(listing) === selectedOfferChoiceId) || null;
  const selectedOfferAddresses = completeShippingAddresses(shippingAddresses);
  const selectedOfferAddressId = selectedOffer
    ? (selectedAddressByOffer[selectedOffer.offer_id]
      || (selectedOfferAddresses.length === 1 ? selectedOfferAddresses[0].id : ''))
    : '';
  const selectedOfferQuote = selectedOffer ? shippingQuoteByOffer[selectedOffer.offer_id] || null : null;
  const selectedOfferActionBusy = selectedOffer ? offerActionBusyById[selectedOffer.offer_id] || '' : '';
  const selectedOfferCanAccept = Boolean(
    selectedOffer
    && selectedOfferStatus === 'proposed'
    && selectedOfferIsSender
    && selectedOfferChoiceId
    && selectedOfferAddressId
    && selectedOfferQuote?.status === 'quoted'
    && selectedOfferQuote?.amount
    && !selectedOfferActionBusy,
  );
  const offerCarouselWidth = Math.max(260, viewportWidth - 46);
  const subscriptionAction = subscriptionPlanAction({savedPlan:normalizeSelectableSubscriptionPlan(profileQuiz?.subscription_plan),selectedPlan:subscriptionPlan,savedCycle:profileQuiz?.subscription_billing_cycle||'monthly',selectedCycle:subscriptionCycle,status:profileQuiz?.subscription_status,paymentChanged:profilePaymentBeforeEditRef.current!==null&&profilePaymentBeforeEditRef.current!==selectedSubscriptionPaymentMethodId});
  const profileSubscriptionIsCurrent = subscriptionAction.current;
  const createListingReady = images.length >= 1
    && images.length <= 6
    && Boolean(category)
    && Boolean(userCondition)
    && Boolean(itemSize);

  return (
    <SafeAreaView style={[styles.root, activeTab === 'create' && styles.createScreenRoot]} edges={['top', 'right', 'bottom', 'left']}>
      <StatusBar style="dark" />
      {!appAlert && !shippingPurchase && !keyboardVisible && <ActivityBanner banner={activityBanners[0]} count={activityBanners.length} onDismiss={() => setActivityBanners(dismissActivityBanner)} onView={() => { const action = activityBanners[0]?.action; setActivityBanners(dismissActivityBanner); if (action) handleTabPress(action); }} />}

      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} keyboardVerticalOffset={0}>
	      <ScrollView
	        ref={mainScrollRef}
	        style={styles.mainScroll}
	        contentContainerStyle={[
            styles.content,
            activeTab === 'create' && styles.createScreenContent,
            (tradeComposerTarget || selectedOffer) && styles.tradeComposerContent,
            activeTab === 'profile' && styles.profileContentWithFooter,
          ]}
	        keyboardShouldPersistTaps="handled"
            keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
		        scrollEventThrottle={250}
		        onScroll={({ nativeEvent }) => {
		          if (isListingDetailOpen || (activeTab !== 'marketplace' && activeTab !== 'closet')) return;
		          const { layoutMeasurement, contentOffset, contentSize } = nativeEvent;
		          const distanceFromBottom = contentSize.height - (layoutMeasurement.height + contentOffset.y);
		          if (distanceFromBottom > 600) return;
	          if (activeTab === 'marketplace') {
	            loadMoreMarketplace();
	          } else if (activeTab === 'closet') {
	            loadMoreCloset();
	          }
	        }}
	        refreshControl={
	          activeTab === 'marketplace' || activeTab === 'closet' ? (
	            <RefreshControl
	              refreshing={activeTab === 'marketplace' ? marketplaceLoading : closetLoading}
	              onRefresh={refreshActiveTab}
	              tintColor={theme.brand}
	              colors={[theme.brand]}
	            />
	          ) : null
	        }
	      >
        {!!error && <Text style={styles.error}>{error}</Text>}
        {!!notice && <Text style={styles.notice}>{notice}</Text>}
        {loading && !marketplaceLoading && !closetLoading && <ActivityIndicator style={{ marginTop: 8 }} color={theme.brand} />}

        {activeTab === 'marketplace' && (
          <View style={styles.section}>
            {isListingDetailOpen && selectedListingSource === 'marketplace' && selectedListing ? (
              null
            ) : (
              <>
                <SectionHeader title="Marketplace" subtitle="CURATED MATCHES" rightText="Refresh" onRightPress={refreshActiveTab} onHelp={()=>setAppAlert({title:'How matching works',message:MATCHING_EXPLANATION,primaryLabel:'Got it'})} />
                <TextInput
                  style={styles.input} value={marketplaceSearch} maxLength={120}
                  placeholder="Search title, brand, or category" accessibilityLabel="Search marketplace"
                  autoCapitalize="none" autoCorrect={false} returnKeyType="search" clearButtonMode="while-editing"
                  onChangeText={value => {
                    marketplaceSearchRef.current = value.trim();
                    marketplaceSearchRequest.current += 1;
                    setMarketplaceLoading(true);
                    setMarketplaceSearch(value);
                  }}
                />
                {!!marketplaceSearch && <TouchableOpacity style={styles.secondaryBtnCompact} accessibilityLabel="Clear marketplace search" onPress={() => {
                  marketplaceSearchRef.current = ''; marketplaceSearchRequest.current += 1; setMarketplaceSearch('');
                }}><Text style={styles.secondaryBtnText}>Clear search</Text></TouchableOpacity>}
	                <View style={styles.marketplaceFilterRow} accessibilityRole="tablist">
	                  <TouchableOpacity
	                    accessibilityRole="tab"
	                    accessibilityState={{ selected: marketplaceFilter === 'all' }}
	                    style={[styles.filterButton, marketplaceFilter === 'all' && styles.filterButtonActive]}
	                    onPress={() => setMarketplaceFilter('all')}
	                  >
	                    <Text style={[styles.filterButtonText, marketplaceFilter === 'all' && styles.filterButtonTextActive]}>All</Text>
	                  </TouchableOpacity>
	                  <TouchableOpacity
	                    accessibilityRole="tab"
	                    accessibilityState={{ selected: marketplaceFilter === 'liked' }}
	                    style={[styles.filterButton, marketplaceFilter === 'liked' && styles.filterButtonActive]}
	                    onPress={() => setMarketplaceFilter('liked')}
	                  >
	                    <Text style={[styles.filterButtonText, marketplaceFilter === 'liked' && styles.filterButtonTextActive]}>Liked</Text>
	                  </TouchableOpacity>
	                </View>
                {!marketplaceSearch.trim() && marketplaceFilter === 'all' ? renderMarketplaceGuidance() : null}
	                {marketplaceLoading && matchedMarketplaceListings.length === 0 ? (
                  <View style={styles.loadingState}>
                    <ActivityIndicator color={theme.brand} />
                    <Text style={styles.loadingText}>Loading marketplace listings...</Text>
                  </View>
                ) : matchedMarketplaceListings.length === 0 && !marketplaceHasMore ? (
                  <View style={styles.emptyState}>
                    <Text style={styles.emptyTitle}>{marketplaceEmptyMessage(marketplaceSearch, marketplaceFilter).title}</Text>
                    {!marketplaceSearch.trim() && marketplaceFilter === 'all' && marketGuidance?.reasons?.length ? <Text style={styles.emptyText}>New matches appear as listings and preferences change.</Text> : <><Text style={styles.emptyText}>{marketplaceEmptyMessage(marketplaceSearch, marketplaceFilter).message}</Text><TouchableOpacity accessibilityRole="button" style={styles.primaryBtn} onPress={() => marketplaceGuidanceAction(marketplaceEmptyMessage(marketplaceSearch, marketplaceFilter).action)}><Text style={styles.primaryBtnText}>{marketplaceEmptyMessage(marketplaceSearch, marketplaceFilter).label}</Text></TouchableOpacity></>}
                  </View>
	                ) : matchedMarketplaceListings.length === 0 ? (
	                  <View style={styles.emptyState}>
	                    <Text style={styles.emptyTitle}>Looking for matched listings...</Text>
	                    <Text style={styles.emptyText}>More marketplace listings are available to check.</Text>
	                    <ActivityIndicator style={styles.paginationLoader} color={theme.brand} />
	                  </View>
	                ) : (
	                  <>
	                  {matchedMarketplaceListings.map((item) => {
	                    const isOwnListing = isOwnMarketplaceListing(item);
	                    return (
                      <ListingCard
                        key={item.listing_id}
                        item={item}
                        apiBaseUrl={apiBaseUrl}
                        showMatches
                        showStatus={false}
                        currentOwnerSubject={marketplaceActorSubject}
                        currentUserDisplayName={clerkUserLabel}
                        startTradeDisabled={isOwnListing}
                        onOpenDetails={(listing) => openListingDetails(listing, 'marketplace')}
                        onMatchPreviewSelect={(candidate) => {
                          setSuggestedTradeListingId(candidate?.listing_id || candidate?.id || null);
                          openListingDetails(item, 'marketplace');
                          const candidateGallery = listingGallery(candidate, apiBaseUrl);
                          if (candidateGallery.length > 0) openExpandedGallery(candidateGallery, 0);
                        }}
                        liked={likedListingIds.includes(String(item?.listing_id || item?.id || ''))}
                        onToggleLike={isOwnListing ? null : toggleLikedListing}
	                      />
	                    );
	                  })}
	                  {marketplacePageLoading ? <ActivityIndicator style={styles.paginationLoader} color={theme.brand} /> : null}
	                  </>
	                )}
              </>
            )}
          </View>
        )}

        {activeTab === 'closet' && (
          <View style={styles.section}>
            {isListingDetailOpen && selectedListingSource === 'closet' && selectedListing ? (
              renderListingDetailContent({ asScreen: true })
            ) : (
              <>
                <SectionHeader title="My Closet" subtitle="YOUR LISTINGS" rightText="Refresh" onRightPress={refreshActiveTab} />
                <TextInput
                  style={styles.input} value={closetSearch} maxLength={120}
                  placeholder="Search title, brand, or category" accessibilityLabel="Search my closet"
                  autoCapitalize="none" autoCorrect={false} returnKeyType="search" clearButtonMode="while-editing"
                  onChangeText={value => {
                    closetSearchRef.current = value.trim(); closetSearchRequest.current += 1;
                    setClosetLoading(true); setClosetSearch(value);
                  }}
                />
                {!!closetSearch && <TouchableOpacity style={styles.secondaryBtnCompact} accessibilityLabel="Clear closet search" onPress={() => {
                  closetSearchRef.current = ''; closetSearchRequest.current += 1; setClosetSearch('');
                }}><Text style={styles.secondaryBtnText}>Clear search</Text></TouchableOpacity>}
                {closetReviewOnly ? <View><Text style={styles.helperText}>Showing listings ready to review</Text><TouchableOpacity accessibilityRole="button" style={styles.secondaryBtnCompact} onPress={() => setClosetReviewOnly(false)}><Text style={styles.secondaryBtnText}>Show all listings</Text></TouchableOpacity>{!closetLoading && !closetHasMore && !myListings.some(item => String(item.status).toLowerCase() === 'review') ? <Text style={styles.emptyText}>No listings are currently ready to review.</Text> : null}</View> : null}
	                {closetLoading && myListings.length === 0 ? (
                  <View style={styles.loadingState}>
                    <ActivityIndicator color={theme.brand} />
                    <Text style={styles.loadingText}>Loading your closet...</Text>
                  </View>
                ) : myListings.length === 0 ? (
                  <Text style={styles.emptyText}>{closetSearch.trim() ? 'No matching closet listings. Try another title, brand, or category.' : 'No closet listings yet.'}</Text>
	                ) : (
	                  <>
	                  {myListings.filter(item => !closetReviewOnly || String(item.status).toLowerCase() === 'review').map((item) => {
	                    const isPublished = String(item?.status || '').trim().toLowerCase() === 'active';
                    const matchCount = isPublished ? Number(item?.match_count || 0) : null;
                    return (
                      <ListingCard
                        key={item.listing_id}
                        item={item}
                        apiBaseUrl={apiBaseUrl}
                        closet
                        matchCount={matchCount}
                        onOpenDetails={(listing) => isPublished ? openEditListingDraft(listing) : openListingDetails(listing, 'closet')}
                        onOpenMatches={(listing) => openListingDetails(listing, 'closet')}
                        onEditDraft={openEditListingDraft}
                        onReviewListing={(listing) => openListingDetails(listing, 'closet')}
                        onPublishListing={publishListingToMarketplace}
                        onRemoveListing={removeListingFromCloset}
                        onShareListing={shareListing}
                        onShareToPinterest={shareListingPinterest}
                        onShareToFacebook={shareListingFacebook}
                        currentOwnerSubject={marketplaceActorSubject}
                        currentUserDisplayName={clerkUserLabel}
	                      />
	                    );
	                  })}
	                  {closetPageLoading ? <ActivityIndicator style={styles.paginationLoader} color={theme.brand} /> : null}
	                  </>
	                )}
              </>
            )}
          </View>
        )}

        {(activeTab === 'create' || activeTab === 'editListing') && (
          <View style={[styles.section, activeTab === 'create' && styles.createScreenSection]}>
            <SectionHeader
              title={editingListingId ? 'Edit Listing' : 'Create Listing'}
              subtitle={editingListingId ? 'UPDATE • REVIEW • SAVE' : wizardStep === 1 ? 'UPLOAD • IDENTIFY' : 'CONDITION • SIZE • CREATE'}
              rightText={editingListingId ? 'Cancel Edit' : createListingMode === 'standard' && wizardStep === 2 ? 'Back' : 'Close'}
              onRightPress={editingListingId ? cancelEditListing : createListingMode === 'standard' && wizardStep === 2 ? () => setWizardStep(1) : () => {
                if (images.length || itemTitle || category) {
                  Alert.alert('Leave listing?', 'Your unsaved listing will be discarded.', [
                    { text: 'Keep editing', style: 'cancel' },
                    { text: 'Discard', style: 'destructive', onPress: () => { resetListingForm(); handleTabPress('closet'); } },
                  ]);
                } else { resetListingForm(); handleTabPress('closet'); }
              }}
            />
            {(editingListingId || createListingMode === 'standard') ? <View style={styles.stepRow}>
              {(editingListingId ? [1, 2, 3] : [1, 2]).map((step) => (
                <View key={step} style={[styles.stepPill, wizardStep === step && styles.stepPillActive]}>
                  <Text style={[styles.stepPillText, wizardStep === step && styles.stepPillTextActive]}>{step}</Text>
                </View>
              ))}
            </View> : null}
            {editingListingId ? (
              <View style={styles.editImagePanel}>
                <Text style={styles.label}>Listing Images ({editImageUrls.length + images.length}/6)</Text>
                <View style={styles.editImageGrid}>
                  {editImageUrls.map((imageUrl, index) => (
                    <View key={`${imageUrl}-${index}`} style={styles.editImageTile}>
                      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Open listing photo ${index + 1}`} onPress={() => openExpandedGallery([...editImageUrls, ...images.map(asset => asset.uri)], index)}>
                        <Image source={{ uri: imageUrl }} style={styles.editImageThumb} resizeMode="cover" />
                      </TouchableOpacity>
                      <TouchableOpacity style={styles.editImageRemove} onPress={() => removeEditImageAt(index)}>
                        <Text style={styles.editImageRemoveText}>Remove</Text>
                      </TouchableOpacity>
                    </View>
                  ))}
                  {images.map((asset, index) => (
                    <View key={`${asset?.uri || 'pending'}-${index}`} style={styles.editImageTile}>
                      <TouchableOpacity accessibilityRole="button" accessibilityLabel={`Open new listing photo ${index + 1}`} onPress={() => openExpandedGallery([...editImageUrls, ...images.map(photo => photo.uri)], editImageUrls.length + index)}>
                        <Image source={{ uri: asset.uri }} style={styles.editImageThumb} resizeMode="cover" />
                      </TouchableOpacity>
                      <Text style={styles.editImageBadge}>New</Text>
                      <TouchableOpacity style={styles.editImageRemove} onPress={() => removePendingImageAt(index)}>
                        <Text style={styles.editImageRemoveText}>Remove</Text>
                      </TouchableOpacity>
                    </View>
                  ))}
                </View>
                <TouchableOpacity
                  style={[styles.secondaryBtn, editImageUrls.length + images.length >= 6 && styles.primaryBtnDisabled]}
                  onPress={pickImages}
                  disabled={editImageUrls.length + images.length >= 6}
                >
                  <Text style={styles.secondaryBtnText}>Add Images</Text>
                </TouchableOpacity>
                <Text style={styles.helperText}>Tap a photo to open it. Use Rotate to change the viewing angle; saved photos are unchanged. New photos are analyzed before saving. Keep at least one image on the listing.</Text>
              </View>
            ) : null}

            {!editingListingId && createListingMode === 'standard' && wizardStep === 1 && (
                <View style={styles.createFormGroup}>
                  <View style={styles.createGroupHeader}>
                    <View style={styles.createStepNumber}><Text style={styles.createStepNumberText}>1</Text></View>
                    <View style={styles.tradeTargetCopy}>
                      <Text style={styles.createGroupTitle}>Add Photos</Text>
                      <Text style={styles.helperText}>Use clear views of the full item, label, details, and wear.</Text>
                    </View>
                    <Text style={styles.createPhotoCount}>{images.length}/6</Text>
                  </View>
                  <View style={styles.createPhotoCheckPanel}>
                    <View style={styles.createPhotoCheckHeader}>
                      <Text style={styles.createPhotoCheckTitle}>Photo Coverage</Text>
                      {createImageRoleBusy ? <ActivityIndicator size="small" color={theme.brand} /> : null}
                    </View>
                    {createImageRoleCheck?.category ? (
                      <Text style={styles.createPhotoCheckCategory}>
                        {createImageRoleCheck.category.charAt(0).toUpperCase() + createImageRoleCheck.category.slice(1)}
                      </Text>
                    ) : null}
                    {category && images.length === 0 ? <Text style={styles.helperText}>Add photos so we can identify the item and its different views.</Text> : null}
                    {createImageRoleBusy ? <Text style={styles.helperText}>Checking your photos...</Text> : null}
                    {createImageRoleCheck?.missing_required?.length > 0 ? (
                      <View style={styles.createGuidanceBlock}>
                        <Text style={styles.createGuidanceRequired}>Add these required photos</Text>
                        <Text style={styles.createGuidanceText}>
                          {createImageRoleCheck.missing_required.map((role) => IMAGE_ROLE_LABELS[role] || role).join(' • ')}
                        </Text>
                      </View>
                    ) : null}
                    {createImageRoleCheck && createImageRoleCheck.missing_required?.length === 0 ? (
                      <Text style={styles.createPhotoCheckSuccess}>Required photo coverage is complete.</Text>
                    ) : null}
                    {createImageRoleCheck?.missing_recommended?.length > 0 ? (
                      <View style={styles.createGuidanceBlock}>
                        <Text style={styles.createGuidanceRecommended}>Recommended next</Text>
                        <Text style={styles.createGuidanceText}>
                          {createImageRoleCheck.missing_recommended.map((role) => IMAGE_ROLE_LABELS[role] || role).join(' • ')}
                        </Text>
                      </View>
                    ) : null}
                    {createImageRoleError ? (
                      <View style={styles.createGuidanceBlock}>
                        <Text style={styles.helperText}>{createImageRoleError}</Text>
                        {renderManualPhotoCategory()}
                      </View>
                    ) : null}
                  </View>
                  {images.length > 0 ? (
                    <View style={styles.createImageGrid}>
                      {images.map((asset, index) => (
                        <View key={`${asset?.uri || 'pending'}-${index}`} style={styles.createImageTile}>
                          <Image source={{ uri: asset.uri }} style={styles.createImageThumb} resizeMode="cover" />
                          <Text style={styles.createImageNumber}>{index + 1}</Text>
                          {createImageRoleCheck?.images?.[index]?.role ? (
                            <Text style={styles.createImageRoleBadge} numberOfLines={1}>
                              {[createImageRoleCheck.images[index].role, ...(createImageRoleCheck.images[index].additional_roles || [])].map((role) => IMAGE_ROLE_LABELS[role] || 'Other view').join(' + ')}
                            </Text>
                          ) : null}
                          <View style={styles.createImageActions}>
                            <TouchableOpacity style={styles.createImageRemoveButton} onPress={() => removePendingImageAt(index)} accessibilityLabel={`Remove photo ${index + 1}`}>
                              <Ionicons name="trash-outline" size={18} color="#b42318" />
                            </TouchableOpacity>
                          </View>
                        </View>
                      ))}
                    </View>
                  ) : (
                    <View style={styles.createPhotoEmpty}>
                      <Ionicons name="images-outline" size={34} color={theme.brand} />
                      <Text style={styles.createPhotoEmptyTitle}>Your item photos will appear here</Text>
                      <Text style={styles.helperText}>Add between 1 and 6 images.</Text>
                    </View>
                  )}
                  <TouchableOpacity
                    style={[styles.primaryBtn, images.length >= 6 && styles.primaryBtnDisabled]}
                    onPress={pickImages}
                    disabled={images.length >= 6}
                  >
                    <View style={styles.createButtonContent}>
                      <Ionicons name="camera-outline" size={19} color="#fff" />
                      <Text style={styles.primaryBtnText}>{images.length > 0 ? 'Add More Photos' : 'Choose Photos'}</Text>
                    </View>
                  </TouchableOpacity>
                </View>
            )}
            {!editingListingId && createListingMode === 'standard' && wizardStep === 2 && (
                <View style={styles.createFormGroup}>
                  <View style={styles.createGroupHeader}>
                    <View style={styles.createStepNumber}><Text style={styles.createStepNumberText}>2</Text></View>
                    <View style={styles.tradeTargetCopy}>
                      <Text style={styles.createGroupTitle}>Item Basics</Text>
                      <Text style={styles.helperText}>AI will identify and value the item after creation.</Text>
                    </View>
                  </View>
                <Text style={styles.label}>Category</Text>
                <View style={styles.createOptionGrid}>
                  {[
                    { key: 'clothes', label: 'Clothes', icon: 'shirt-outline' },
                    { key: 'shoes', label: 'Shoes', icon: 'footsteps-outline' },
                    { key: 'handbag', label: 'Handbag', icon: 'bag-handle-outline' },
                    { key: 'accessories', label: 'Accessories', icon: 'watch-outline' },
                  ].map((option) => {
                    const selected = category === option.key;
                    return (
                      <TouchableOpacity
                        key={`create-category-${option.key}`}
                        style={[styles.createOptionButton, selected && styles.modeBtnActive]}
                        onPress={() => {
                          setCategory(option.key);
                          if (itemSize && !sizeOptionsForCategory(option.key).includes(itemSize)) setItemSize('');
                        }}
                      >
                        <Ionicons name={option.icon} size={20} color={selected ? '#fff' : theme.brand} />
                        <Text style={[styles.modeBtnText, selected && styles.modeBtnTextActive]}>{option.label}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <ListingSubcategorySelector category={category} value={subcategory} onChange={setSubcategory} styles={styles} />
                <Text style={styles.label}>Condition</Text>
                <View style={styles.createConditionRow}>
                  {['NewWithTags', 'New', 'LikeNew'].map((condition) => (
                    <TouchableOpacity
                      key={condition}
                      style={[styles.createConditionButton, userCondition === condition && styles.modeBtnActive]}
                      onPress={() => setUserCondition(condition)}
                    >
                      <Text style={[styles.modeBtnText, userCondition === condition && styles.modeBtnTextActive]}>
                        {condition === 'NewWithTags' ? 'New with Tags' : condition === 'LikeNew' ? 'Like New' : condition}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <Text style={styles.label}>Size</Text>
                <ListingSizeSelector brand={editingListing?.analysis?.brand?.name || editingListing?.brand || analysisResult?.brand?.name || ''} category={category} subcategory={subcategory} title={itemTitle} value={itemSize} onChange={setItemSize} sizeDetails={itemSizeDetails} onSizeDetailsChange={setItemSizeDetails} fallbackOptions={sizeOptionsForCategory(category)} styles={styles} />
                </View>
            )}

            {!editingListingId && createListingMode === 'chat' && LISTING_AGENT_ENABLED ? <ListingAgentChat onContext={context => setAppAssistantContext(previous => ({ ...previous, ...context, pending_action: null }))} onOpenPhotos={({ images }) => openExpandedGallery(images, 0)} client={apiClient} apiBaseUrl={apiBaseUrl} getAuth={authContext} images={images} onPickPhotos={pickImages} onClearPhotos={() => setImages([])} styles={styles} /> : null}
            {!editingListingId && createListingMode === 'chat' && !LISTING_AGENT_ENABLED ? (
              <View style={styles.listingAssistantPanel}>
                <View style={styles.listingChatHeader}>
                  <View style={styles.listingChatAvatar}><LogoJ small /></View>
                  <View>
                    <Text style={styles.listingAssistantTitle}>Jouft Listing Assistant</Text>
                    <Text style={styles.listingAssistantSubtitle}>Ready to create your listing</Text>
                  </View>
                </View>
                <View style={styles.listingChatPhotos}>
                  <View style={styles.listingChatAssistantTurn}>
                    <View style={styles.listingChatAvatar}><LogoJ small /></View>
                    <View style={styles.listingChatAssistantBubble}>
                      <Text style={styles.listingAssistantMessageText}>Hi! Let’s create your listing together. Start by sharing a few clear photos, and I’ll guide you through the rest.</Text>
                      <Text style={styles.listingAssistantSubtitle}>{images.length}/6 photos added</Text>
                      <TouchableOpacity style={styles.listingChatPhotoButton} onPress={pickImages} disabled={images.length >= 6}>
                        <Text style={styles.secondaryBtnText}>{images.length ? 'Add More Photos' : 'Choose Photos'}</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                  {images.length ? (
                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.listingChatPhotoRow} style={styles.listingChatUserPhotos}>
                      {images.map((asset, index) => (
                        <View key={`${asset?.uri || 'chat-photo'}-${index}`} style={styles.listingChatPhotoTile}>
                          <Image source={{ uri: asset.uri }} style={styles.listingChatPhoto} />
                          {createImageRoleCheck?.images?.[index]?.role ? <Text style={styles.listingChatPhotoRole} numberOfLines={2}>{[createImageRoleCheck.images[index].role, ...(createImageRoleCheck.images[index].additional_roles || [])].map((role) => IMAGE_ROLE_LABELS[role] || 'Other view').join(' + ')}</Text> : null}
                          <TouchableOpacity style={styles.listingChatPhotoRemove} onPress={() => removePendingImageAt(index)} accessibilityLabel={`Remove photo ${index + 1}`}>
                            <Ionicons name="close" size={17} color={theme.brand} />
                          </TouchableOpacity>
                        </View>
                      ))}
                    </ScrollView>
                  ) : null}
                  {createImageRoleBusy ? <View style={styles.listingChatAssistantTurn}><View style={styles.listingChatAvatar}><LogoJ small /></View><View style={styles.listingChatAssistantBubble}><Text style={styles.helperText}>I’m reviewing the photos and identifying each view...</Text></View></View> : null}
                  {createImageRoleError ? <View style={styles.createGuidanceBlock}><Text style={styles.helperText}>{createImageRoleError}</Text>{renderManualPhotoCategory()}</View> : null}
                  {createImageRoleCheck?.missing_required?.length ? (
                    <View style={styles.listingChatAssistantTurn} accessibilityRole="summary">
                      <View style={styles.listingChatAvatar}><LogoJ small /></View>
                      <View style={styles.listingChatGuidance}>
                        <Text style={styles.listingChatGuidanceTitle}>These photos are a great start. Could you add {createImageRoleCheck.missing_required.length === 1 ? 'one more view' : 'a few more views'}?</Text>
                        {createImageRoleCheck.missing_required.map((role) => <Text key={role} style={styles.listingChatGuidanceText}>{imageRoleGuidance(role)}</Text>)}
                      </View>
                    </View>
                  ) : null}
                </View>
                  {listingChatPhotoGateOpen ? <View style={styles.listingAssistantBody}>
                    {listingAssistantMessages.length === 0 ? (
                      <View style={styles.listingChatAssistantTurn}>
                        <View style={styles.listingChatAvatar}><LogoJ small /></View>
                        <View style={styles.listingChatAssistantBubble}>
                          <Text style={styles.listingAssistantWelcome}>Thanks for the photos! How would you describe the item’s condition?</Text>
                          <View style={styles.listingChatQuickReplies}>
                            {[
                              ['NewWithTags', 'New with tags'],
                              ['New', 'New'],
                              ['LikeNew', 'Like new'],
                            ].map(([value, label]) => (
                              <TouchableOpacity key={value} style={styles.listingChatQuickReply} onPress={() => chooseListingAssistantCondition(value)}>
                                <Text style={styles.listingChatQuickReplyText}>{label}</Text>
                              </TouchableOpacity>
                            ))}
                          </View>
                        </View>
                      </View>
                    ) : null}
                    {listingAssistantMessages.map((message, index) => {
                      const showSizeChoices = message.role === 'assistant'
                        && index === listingAssistantMessages.length - 1
                        && !itemSize
                        && Array.isArray(message.missing_fields)
                        && message.missing_fields.includes('size');
                      return (
                        <React.Fragment key={`${message.role}-${index}`}>
                          <View style={[styles.listingChatAssistantTurn, message.role === 'user' && styles.listingChatUserTurn]}>
                            {message.role === 'assistant' ? <View style={styles.listingChatAvatar}><LogoJ small /></View> : null}
                            <View style={[styles.listingAssistantMessage, message.role === 'user' && styles.listingAssistantUserMessage]}>
                              <Text style={[styles.listingAssistantMessageText, message.role === 'user' && styles.listingAssistantUserMessageText]}>{message.content}</Text>
                              {message.role === 'user' && message.interaction_type === 'quick_reply' ? <Text style={styles.listingChatSelectedLabel}>Selected</Text> : null}
                              {showSizeChoices ? <View style={styles.listingChatQuickReplies}>{sizeOptionsForCategory(category).map((size) => <TouchableOpacity key={size} style={styles.listingChatQuickReply} onPress={() => chooseListingAssistantSize(size)}><Text style={styles.listingChatQuickReplyText}>{size}</Text></TouchableOpacity>)}</View> : null}
                            </View>
                          </View>
                          {message.role === 'assistant' && /review (?:the summary|everything)/i.test(message.content) ? <View style={styles.listingChatAssistantTurn}><View style={styles.listingChatAvatar}><LogoJ small /></View><View style={styles.listingChatCaptured}><Text style={styles.listingAssistantTitle}>Here’s what I have so far</Text><Text style={styles.helperText}>Category: {category ? titleCase(category) : 'I still need this'}</Text><Text style={styles.helperText}>Condition: {userCondition ? displayConditionLabel(userCondition) : 'I still need this'}</Text><Text style={styles.helperText}>Size: {itemSize || 'I still need this'}</Text></View></View> : null}
                          {message.role === 'assistant' && message.content.startsWith('Your analysis is ready') && listingChatListing ? <View style={styles.listingChatResult}>{listingGallery(listingChatListing, apiBaseUrl)[0] ? <Image source={{ uri: listingGallery(listingChatListing, apiBaseUrl)[0] }} style={styles.listingChatResultImage} /> : null}<View style={styles.tradeTargetCopy}><Text style={styles.offerLaneLabel}>{listingChatListing?.brand || 'Unknown brand'}</Text><Text style={styles.listingAssistantTitle}>{listingChatListing?.title || 'Listing draft'}</Text><Text style={styles.helperText}>{titleCase(listingChatListing?.category || category)} • {listingChatListing?.size || itemSize || 'Size not provided'} • {displayConditionLabel(listingChatListing?.condition || userCondition)}</Text>{Number(listingChatListing?.estimated_value || 0) > 0 ? <Text style={styles.helperText}>Estimated trade value: {itemMoney(listingChatListing.estimated_value)}</Text> : null}</View></View> : null}
                          {message.role === 'assistant' && /^(I found|I did not find)/.test(message.content) && listingChatStage === 'published' ? <View style={styles.listingChatWorkflowCard}><Text style={styles.listingAssistantTitle}>{listingChatMatches.length ? `${listingChatMatches.length} potential ${listingChatMatches.length === 1 ? 'match' : 'matches'} found` : 'Your listing is live'}</Text><Text style={styles.helperText}>{listingChatMatches.length ? 'Tell me which item you like by number or title.' : 'No close matches are available yet. We’ll keep matching it as marketplace inventory changes.'}</Text>{listingChatMatches.slice(0, 3).map((match, matchIndex) => { const matchImage = listingGallery(match, apiBaseUrl)[0]; return <View key={listingIdOf(match)} style={styles.listingChatMatchRow}>{matchImage ? <Image source={{ uri: matchImage }} style={styles.listingChatMatchImage} /> : null}<View style={styles.tradeTargetCopy}><Text style={styles.offerLaneLabel}>Match {matchIndex + 1} • {match?.brand || 'Unknown brand'}</Text><Text style={styles.listingAssistantTitle} numberOfLines={2}>{match?.title || 'Matched listing'}</Text><Text style={styles.helperText}>{match?.size || 'Size not provided'} • {displayConditionLabel(match?.condition)}</Text></View></View>; })}<TouchableOpacity style={styles.primaryBtnCompact} onPress={() => setActiveTab('closet')}><Text style={styles.primaryBtnText}>View in My Closet</Text></TouchableOpacity></View> : null}
                        </React.Fragment>
                      );
                    })}
                    {listingAssistantBusy ? <ActivityIndicator size="small" color={theme.brand} style={styles.listingAssistantBusy} /> : null}
                    {listingAssistantError ? <Text style={styles.listingAssistantError}>{listingAssistantError}</Text> : null}
                    {listingChatStage === 'confirm' ? (
                      <View style={styles.listingChatWorkflowCard}>
                        <Text style={styles.listingAssistantTitle}>Ready to create and analyze</Text>
                        <Text style={styles.helperText}>Tell me what you’d like to change, or say “go ahead” to create the private draft and begin analysis.</Text>
                      </View>
                    ) : null}
                    {listingChatStage === 'analyzing' ? (
                      <View style={[styles.listingChatWorkflowCard, styles.listingChatAnalyzing]}>
                        <ActivityIndicator color={theme.brand} />
                        <View style={styles.tradeTargetCopy}><Text style={styles.listingAssistantTitle}>Analyzing your listing</Text><Text style={styles.helperText}>{listingAnalysisProgress || 'Identifying the item, evaluating condition, researching value, and preparing the draft. This can take several minutes.'}</Text></View>
                      </View>
                    ) : null}
                    {['collect', 'confirm', 'review', 'published'].includes(listingChatStage) ? (
                      <View style={styles.listingAssistantComposer}>
                        <TextInput
                          style={[styles.input, styles.listingAssistantInput]}
                          value={listingAssistantInput}
                          onChangeText={setListingAssistantInput}
                          placeholder={listingChatStage === 'published' ? (listingChatTradeTarget ? 'Say “send the trade offer” or “not now”' : 'Tell me which matched item you like') : listingChatStage === 'review' ? 'Describe a change or say “publish it”' : 'Reply to the assistant'}
                          multiline
                          maxLength={2000}
                          editable={!listingAssistantBusy}
                        />
                        <TouchableOpacity
                          style={[styles.listingAssistantSend, (!listingAssistantInput.trim() || listingAssistantBusy) && styles.primaryBtnDisabled]}
                          onPress={() => sendListingAssistantMessage()}
                          disabled={!listingAssistantInput.trim() || listingAssistantBusy}
                          accessibilityLabel="Send message"
                        >
                          <Ionicons name="send" size={19} color="#fff" />
                        </TouchableOpacity>
                      </View>
                    ) : null}
                  </View> : null}
              </View>
            ) : null}

            {wizardStep === 2 && editingListingId && (
              <>
                <Text style={styles.label}>Category</Text>
                <TextInput value={category} onChangeText={setCategory} style={styles.input} placeholder="clothes / shoes / handbag / accessories" />
                <ListingSubcategorySelector category={category} value={subcategory} onChange={setSubcategory} styles={styles} />
                <Text style={styles.label}>Title</Text>
                <TextInput value={itemTitle} onChangeText={setItemTitle} style={[styles.input, styles.multiInput]} multiline />
                <Text style={styles.label}>Description</Text>
                <TextInput value={itemDescription} onChangeText={setItemDescription} style={[styles.input, styles.multiInput]} multiline />
                <Text style={styles.label}>Condition</Text>
                <View style={styles.modeRow}>
                  {['NewWithTags', 'New', 'LikeNew'].map((condition) => (
                    <TouchableOpacity
                      key={condition}
                      style={[styles.modeBtn, userCondition === condition && styles.modeBtnActive]}
                      onPress={() => setUserCondition(condition)}
                    >
                      <Text style={[styles.modeBtnText, userCondition === condition && styles.modeBtnTextActive]}>
                        {condition === 'NewWithTags' ? 'New with Tags' : condition === 'LikeNew' ? 'Like New' : condition}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <Text style={styles.label}>Size</Text>
                <ListingSizeSelector
                  brand={editingListing?.analysis?.brand?.name || editingListing?.brand || analysisResult?.brand?.name || ''}
                  category={category || editingListing?.category || ''} subcategory={subcategory} title={itemTitle}
                  value={itemSize} onChange={setItemSize} sizeDetails={itemSizeDetails} onSizeDetailsChange={setItemSizeDetails} fallbackOptions={sizeOptionsForCategory(category || editingListing?.category)}
                  sourceUrl={brandSizeChartUrl(editingListing?.brand || analysisResult?.brand?.name, category)} styles={styles}
                />
              </>
            )}

            {wizardStep === 3 && editingListingId && (
              <>
                <Text style={styles.label}>Trade notes</Text>
                <TextInput value={tradeNotes} onChangeText={setTradeNotes} style={styles.input} />
              </>
            )}

            <View style={styles.actionRow}>
              {editingListingId && wizardStep > 1 && (
                <TouchableOpacity style={styles.secondaryBtn} onPress={prevStep}>
                  <Text style={styles.secondaryBtnText}>Back</Text>
                </TouchableOpacity>
              )}
              {editingListingId && wizardStep < 3 && (
                <TouchableOpacity style={styles.primaryBtn} onPress={nextStep}>
                  <Text style={styles.primaryBtnText}>Next</Text>
                </TouchableOpacity>
              )}
              {editingListingId && wizardStep === 3 && (
                <TouchableOpacity style={[styles.primaryBtn, loading && styles.primaryBtnDisabled]} onPress={publishListing} disabled={loading}>
                  <Text style={styles.primaryBtnText}>Save Changes</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}

        {activeTab === 'inbox' && (
          <View style={styles.section}>
            <SectionHeader title="Trades" subtitle="OFFERS" rightText="Refresh" onRightPress={refreshActiveTab} />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filterRow}>
              {OFFER_FILTERS.map((filter) => {
                const active = filter === offerFilter;
                return (
                  <TouchableOpacity
                    key={filter}
                    style={[styles.filterButton, active && styles.filterButtonActive]}
                    onPress={async () => {
                      setOfferFilter(filter);
                      await loadInbox(filter);
                    }}
                  >
                    <Text style={[styles.filterButtonText, active && styles.filterButtonTextActive]}>{filter === 'done' ? 'Closed' : titleCase(filter)}</Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
            {incomingOffers.length === 0 ? (
              <Text style={styles.emptyText}>No offers available.</Text>
            ) : (
              incomingOffers.map((offer) => {
                const offerId = offer.offer_id;
                const isPending = String(offer?.status || '').toLowerCase() === 'pending';
                const isAccepted = String(offer?.status || '').toLowerCase() === 'accepted';
                const selectableAddresses = completeShippingAddresses(shippingAddresses);
                const selectedAddressId = selectedAddressByOffer[offerId] || (selectableAddresses.length === 1 ? selectableAddresses[0].id : '');
                const offeredChoices = offerOfferedListings(offer);
                const selectedOfferedListingId = offerAcceptedListingById[offerId] || offer?.selected_offered_listing_id || (offeredChoices.length === 1 ? listingIdOf(offeredChoices[0]) : '');
                const labels = Array.isArray(shippingLabelsByOffer[offerId]) ? shippingLabelsByOffer[offerId] : [];
                const quote = shippingQuoteByOffer[offerId] || null;
                const shippingBusy = Boolean(shippingBusyByOffer[offerId]);
                const offerActionBusy = offerActionBusyById[offerId] || '';
                return (
                  <View key={offerId} style={styles.offerCardWrap}>
                    <OfferCard offer={offer} shipments={shippingLabelsByOffer[offerId]} apiBaseUrl={apiBaseUrl} actorSubject={offerActorSubject(offer, marketplaceActorSubject || clerkUserProfile?.id)} onPress={() => openOfferDetails(offerId)} />
                    {false && isPending ? (
                      <View style={styles.offerActions}>
                        <Text style={styles.label}>Receive address</Text>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.addressRow}>
                          {selectableAddresses.length === 0 ? (
                            <Text style={styles.helperText}>Add a complete shipping address in Profile.</Text>
                          ) : (
                            selectableAddresses.map((address) => {
                              const active = address.id === selectedAddressId;
                              return (
                                <TouchableOpacity
                                  key={`${offerId}-${address.id}`}
                                  style={[styles.addressChip, active && styles.addressChipActive]}
                                  onPress={() => setSelectedAddressByOffer((prev) => ({ ...prev, [offerId]: address.id }))}
                                >
                                  <Text style={[styles.addressChipText, active && styles.addressChipTextActive]}>
                                    {(address.label || 'Address').toUpperCase()}
                                  </Text>
                                  <Text style={[styles.addressChipSubText, active && styles.addressChipSubTextActive]}>
                                    {formatShippingAddress(address)}
                                  </Text>
                                </TouchableOpacity>
                              );
                            })
                          )}
                        </ScrollView>
                        <Text style={styles.label}>Accepted offered item</Text>
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.addressRow}>
                          {offeredChoices.length === 0 ? (
                            <Text style={styles.helperText}>No offered items available.</Text>
                          ) : (
                            offeredChoices.map((listing, idx) => {
                              const listingId = listingIdOf(listing);
                              const active = listingId === selectedOfferedListingId;
                              return (
                                <TouchableOpacity
                                  key={`${offerId}-offered-choice-${listingId || idx}`}
                                  style={[styles.addressChip, active && styles.addressChipActive]}
                                  onPress={() => setOfferAcceptedListingById((prev) => ({ ...prev, [offerId]: listingId }))}
                                >
                                  <Text style={[styles.addressChipText, active && styles.addressChipTextActive]} numberOfLines={1}>
                                    {(listing?.title || `Item ${idx + 1}`).toUpperCase()}
                                  </Text>
                                  <Text style={[styles.addressChipSubText, active && styles.addressChipSubTextActive]}>
                                    {itemMoney(listing?.estimated_value || 0)}
                                  </Text>
                                </TouchableOpacity>
                              );
                            })
                          )}
                        </ScrollView>
                        <View style={styles.actionRow}>
                          <TouchableOpacity
                            style={[styles.primaryBtn, offerActionBusy && styles.primaryBtnDisabled]}
                            onPress={() => respondToOffer(offerId, 'accepted')}
                            disabled={Boolean(offerActionBusy) || !selectedOfferedListingId}
                          >
                            <Text style={styles.primaryBtnText}>{offerActionBusy === 'accepted' ? 'Accepting...' : 'Accept Trade'}</Text>
                          </TouchableOpacity>
                          <TouchableOpacity
                            style={[styles.secondaryBtn, offerActionBusy && styles.primaryBtnDisabled]}
                            onPress={() => respondToOffer(offerId, 'declined')}
                            disabled={Boolean(offerActionBusy)}
                          >
                            <Text style={styles.secondaryBtnText}>{offerActionBusy === 'declined' ? 'Declining...' : 'Decline'}</Text>
                          </TouchableOpacity>
                        </View>
                      </View>
                    ) : null}
                    {false && isAccepted ? (
                      <View style={styles.labelBlock}>
                        <View style={styles.labelBlockHeader}>
                          <Text style={styles.label}>Shipping labels</Text>
                        </View>
                        <View style={styles.actionRow}>
                          <TouchableOpacity
                            style={[styles.primaryBtn, shippingBusy && styles.primaryBtnDisabled]}
                            onPress={() => createShippingLabelsForOffer(offerId)}
                            disabled={shippingBusy}
                          >
                            <Text style={styles.primaryBtnText}>{shippingBusy ? 'Creating...' : 'Get shipping label'}</Text>
                          </TouchableOpacity>
                        </View>
                        {labels.length === 0 ? (
                          null
                        ) : (
                          downloadableShippingLabels(labels).map((shipment) => (
                            <View key={shipment.shipment_id} style={styles.shipmentCard}>
                              <Text style={styles.shipmentTitle}>{shipment.carrier} • {shipment.service_level}</Text>
                              {shipment.tracking_number && !String(shipment.tracking_number).startsWith('TRD') ? <Text style={styles.shipmentMeta}>Tracking: {shipment.tracking_number}</Text> : null}
                              <Text style={styles.shipmentMeta}>Status: {shipmentTrackingLabel(shipment)}</Text>
                            {shipment.ship_by ? <Text style={styles.shipmentMeta}>Ship within 5 business days of purchase (by {shipment.ship_by}).</Text> : null}
                            {shipment.label_refresh_available ? <TouchableOpacity style={styles.secondaryBtnCompact} disabled={shippingBusy} onPress={() => createShippingLabelsForOffer(offerId, shipment.label_purchase_id)}><Text style={styles.secondaryBtnText}>Refresh label (30+ days old)</Text></TouchableOpacity> : null}

                              {shipment.tracking_status_details ? (
                                <Text style={styles.shipmentMeta}>{shipment.tracking_status_details}</Text>
                              ) : null}
                              {shipment.tracking_eta ? (
                                <Text style={styles.shipmentMeta}>Estimated delivery: {shipment.tracking_eta}</Text>
                              ) : null}
                              <Text style={styles.shipmentMeta}>From: {shipment.from_city || ''} {shipment.from_state || ''}</Text>
                              <Text style={styles.shipmentMeta}>To: {shipment.to_city || ''} {shipment.to_state || ''}</Text>
                              {hasDownloadableShippingLabel(shipment) ? <TouchableOpacity style={styles.primaryBtnCompact} onPress={() => openShippingLabel(shipment)}>
                                <Text style={styles.primaryBtnText}>Download Label</Text>
                              </TouchableOpacity> : null}
                            </View>
                          ))
                        )}
                      </View>
                    ) : null}
                  </View>
                );
              })
            )}
          </View>
        )}

        {activeTab === 'notifications' && <NotificationsScreen
          load={async offset => apiClient.listNotifications(50, await authContext(), offset)}
          markRead={async id => apiClient.markNotificationRead(id, await authContext())}
          onBack={() => handleTabPress('profile')}
          onOpen={item => handleTabPress(item.action_tab === 'market' ? 'marketplace' : ['marketplace', 'closet', 'inbox', 'profile'].includes(item.action_tab) ? item.action_tab : 'inbox')}
        />}
        {activeTab === 'profile' && (
          <View style={styles.section}>
            <SectionHeader title="Profile" subtitle="SETTINGS" />
            <Text style={styles.helperText}>{clerkUserLabel || 'Your account'}</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityState={{expanded:profileToolsOpen}} style={styles.secondaryBtnCompact} onPress={() => setProfileToolsOpen(!profileToolsOpen)}><Text style={styles.secondaryBtnText}>Help and activity {profileToolsOpen ? '▴' : '▾'}</Text></TouchableOpacity>
            {profileToolsOpen ? <><HelpSupport buttonStyle={styles.secondaryBtn} textStyle={styles.secondaryBtnText} /><TouchableOpacity style={styles.secondaryBtn} onPress={() => handleTabPress('notifications')}><Text style={styles.secondaryBtnText}>View all activity</Text></TouchableOpacity></> : null}

            <View style={styles.profileSectionGrid}>
              {[
                { key: 'account', label: 'Account', icon: 'person-outline' },
                ...(clerkEnabled ? [{ key: 'security', label: 'Security', icon: 'shield-checkmark-outline' }] : []),
                { key: 'style', label: 'Style', icon: 'shirt-outline' },
                { key: 'shipping', label: 'Shipping', icon: 'location-outline' },
                { key: 'subscription', label: 'Subscription', icon: 'card-outline' },
                { key: 'transactions', label: 'Payments', icon: 'receipt-outline' },
              ].map((section) => {
                const active = profileSection === section.key;
                return (
                  <TouchableOpacity
                    key={section.key}
                    style={[styles.profileSectionButton, active && styles.filterButtonActive]}
                    onPress={() => {if(section.key==='transactions')setPaymentsView('methods');changeProfileSection(section.key);}}
                  >
                    <Ionicons name={section.icon} size={18} color={active ? '#fff' : theme.brand} />
                    <Text style={[styles.filterButtonText, active && styles.filterButtonTextActive]}>{section.label}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>

            <Text style={[styles.offerItemTitle,{marginTop:12}]}>{PROFILE_SECTION_INFO[profileSection]?.[0]}</Text><Text style={styles.helperText}>{PROFILE_SECTION_INFO[profileSection]?.[1]}</Text>
            {profileSection === 'account' ? (
              <>
            <View style={styles.profileDivider} />
            <Text style={styles.label}>First Name</Text>
            <TextInput
              value={profileQuiz?.first_name || ''}
              onChangeText={(value) => updateProfileStyleField('first_name', value)}
              style={styles.input}
              placeholder="First name"
              autoCapitalize="words"
            />
            <Text style={styles.label}>Last Name</Text>
            <TextInput
              value={profileQuiz?.last_name || ''}
              onChangeText={(value) => updateProfileStyleField('last_name', value)}
              style={styles.input}
              placeholder="Last name"
              autoCapitalize="words"
            />
            <Text style={styles.label}>Username</Text>
            <TextInput
              value={profileQuiz?.username || defaultUsername(profileQuiz?.first_name || clerkUserProfile?.firstName, profileQuiz?.last_name || clerkUserProfile?.lastName)}
              onChangeText={(value) => updateProfileStyleField('username', value.replace(/^@/, '').toLowerCase())}
              style={styles.input} placeholder="first_name_last_name" maxLength={40}
              autoCapitalize="none" autoCorrect={false} accessibilityLabel="Username"
            />
            <Text style={styles.helperText}>Your public @handle on listings. Letters, numbers, and underscores only.</Text>
            <Text style={styles.label}>Contact email</Text>
            <TextInput
              value={profileQuiz?.email || ''}
              onChangeText={(value) => updateProfileStyleField('email', value)}
              style={styles.input}
              placeholder="email@example.com"
              autoCapitalize="none"
              keyboardType="email-address"
            />
            <Text style={styles.helperText}>Used for account communications. This does not change your verified sign-in email in Security.</Text>
            <Text style={styles.label}>Phone (optional)</Text>
            <TextInput
              value={profileQuiz?.shipping_phone || ''}
              onChangeText={(value) => updateProfileStyleField('shipping_phone', value)}
              style={styles.input}
              placeholder="Phone number"
              keyboardType="phone-pad"
            />
            <Text style={styles.helperText}>Used to contact you about shipping.</Text>
            <Text style={styles.label}>Birthday</Text>
            <Text style={styles.helperText}>Used to confirm you are at least 18. Not displayed on your listings.</Text>
            <BirthdayPicker
              value={profileQuiz?.birthday || ''}
              onChange={(value) => updateProfileStyleField('birthday', value)}
              inputStyle={styles.input}
            />
            {!!profileSaveMsg && <Text style={styles.notice}>{profileSaveMsg}</Text>}
            <View style={styles.profileDivider} />
            <Text style={styles.label}>Device notifications</Text>
            <Text style={styles.helperText}>These settings save automatically. Device notifications require permission; activity preferences below control in-app updates too.</Text>
            <View style={styles.modeRow}>
              <TouchableOpacity
                style={[styles.modeBtn, pushEnabled && styles.modeBtnActive]}
                onPress={() => setPushEnabled(true)}
              >
                <Text style={[styles.modeBtnText, pushEnabled && styles.modeBtnTextActive]}>Enabled</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modeBtn, !pushEnabled && styles.modeBtnActive]}
                onPress={() => setPushEnabled(false)}
              >
                <Text style={[styles.modeBtnText, !pushEnabled && styles.modeBtnTextActive]}>Disabled</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.helperText}>
              Device permission: {titleCase(notificationPermission)}
            </Text>
            {notificationPermission === 'denied' ? <TouchableOpacity accessibilityRole="button" style={styles.secondaryBtnCompact} onPress={() => Linking.openSettings()}><Text style={styles.secondaryBtnText}>Open device settings</Text></TouchableOpacity> : null}
            <Text style={styles.label}>Activity preferences</Text>
            <View style={styles.alertPreferenceList}>
              {ALERT_CATEGORIES.map((category) => {
                const enabled = Boolean(alertPrefs?.[category.key]);
                return (
                  <View key={category.key} style={styles.alertPreferenceRow}>
                    <Text style={styles.alertPreferenceLabel}>{category.label}</Text>
                    <TouchableOpacity
                      style={[styles.alertToggle, enabled && styles.alertToggleActive]}
                      onPress={() => toggleAlertPreference(category.key)}
                    >
                      <Text style={[styles.alertToggleText, enabled && styles.alertToggleTextActive]}>
                        {enabled ? 'On' : 'Off'}
                      </Text>
                    </TouchableOpacity>
                  </View>
                );
              })}
            </View>

              </>
            ) : null}

            {profileSection === 'security' && clerkEnabled ? (
              <>
                <View style={styles.profileDivider} />
                <Text style={styles.label}>Verified Sign-in Email</Text>
                <View style={styles.profileSecurityIdentity}>
                  <Text style={styles.offerItemTitle}>{clerkUserProfile?.email || 'Not available'}</Text>
                  <Text style={clerkUserProfile?.emailVerified ? styles.profileVerifiedText : styles.profileVerificationPendingText}>
                    {clerkUserProfile?.emailVerified ? 'VERIFIED' : 'VERIFICATION REQUIRED'}
                  </Text>
                </View>
                <Text style={styles.label}>Current Password</Text>
                <TextInput value={securityCurrentPassword} onChangeText={setSecurityCurrentPassword} style={styles.input} secureTextEntry autoComplete="current-password" />
                <Text style={styles.label}>New Password</Text>
                <TextInput value={securityNewPassword} onChangeText={setSecurityNewPassword} style={styles.input} secureTextEntry autoComplete="new-password" />
                <Text style={styles.label}>Confirm New Password</Text>
                <TextInput value={securityConfirmPassword} onChangeText={setSecurityConfirmPassword} style={styles.input} secureTextEntry autoComplete="new-password" />
                <TouchableOpacity style={[styles.primaryBtn, securityBusy && styles.primaryBtnDisabled]} disabled={securityBusy} onPress={async () => {
                  setProfileSaveMsg('');
                  const validationError = passwordValidationError(securityNewPassword);
                  if (validationError) return setProfileSaveMsg(validationError);
                  if (securityNewPassword !== securityConfirmPassword) return setProfileSaveMsg('New passwords do not match.');
                  setSecurityBusy(true);
                  try {
                    await onChangePassword?.({ currentPassword: securityCurrentPassword, newPassword: securityNewPassword });
                    setSecurityCurrentPassword('');
                    setSecurityNewPassword('');
                    setSecurityConfirmPassword('');
                    setProfileSaveMsg('Password updated. Other sessions have been signed out.');
                  } catch (e) {
                    setProfileSaveMsg(e?.errors?.[0]?.longMessage || e?.errors?.[0]?.message || e.message || 'Password could not be updated.');
                  } finally {
                    setSecurityBusy(false);
                  }
                }}>
                  <Text style={styles.primaryBtnText}>{securityBusy ? 'Updating...' : 'Update password'}</Text>
                </TouchableOpacity>
                {!!profileSaveMsg && <Text style={styles.notice}>{profileSaveMsg}</Text>}
              </>
            ) : null}

            {profileSection === 'style' ? (
              <>
            <View style={styles.profileDivider} />
            <Text style={styles.label}>Style Preferences</Text>
            <Text style={styles.label}>Gender</Text>
            <View style={styles.modeRow}>
              {[
                { key: 'female', label: 'Female' },
                { key: 'male', label: 'Male' },
                { key: 'other', label: 'Other' },
              ].map((option) => (
                <TouchableOpacity
                  key={option.key}
                  style={[styles.modeBtn, normalizedProfileGender === option.key && styles.modeBtnActive]}
                  onPress={() => {
                    const nextGender = option.key;
                    updateProfileStyleField('gender', nextGender);

                  }}
                >
                  <Text style={[styles.modeBtnText, normalizedProfileGender === option.key && styles.modeBtnTextActive]}>{option.label}</Text>
                </TouchableOpacity>
              ))}
            </View>

            <ProfileSizeSelect label="Tops sizes" options={profileApparelSizeOptions} value={profileQuiz?.tops_size} onChange={value => updateProfileStyleField('tops_size', value)} styles={styles} />
            <ProfileSizeSelect label="Dress sizes" options={profileApparelSizeOptions} value={profileQuiz?.dresses_size} onChange={value => updateProfileStyleField('dresses_size', value)} styles={styles} />
            <ProfileSizeSelect label="Bottoms sizes" options={profileApparelSizeOptions} value={profileQuiz?.bottoms_size} onChange={value => updateProfileStyleField('bottoms_size', value)} styles={styles} />
            <ProfileSizeSelect label="Shoe sizes" options={profileShoeSizeOptions} value={profileQuiz?.shoes_size} onChange={value => updateProfileStyleField('shoes_size', value)} styles={styles} />
            <Text style={styles.label}>Category Preferences</Text>
            <View style={styles.tagChipRow}>
              {profileCategoryOptions.map((categoryOption) => {
                const selected = Array.isArray(profileQuiz?.category_preferences) && profileQuiz.category_preferences.includes(categoryOption);
                return (
                  <TouchableOpacity
                    key={`cat-${categoryOption}`}
                    style={[styles.tagChip, selected && styles.tagChipActive]}
                    onPress={() => toggleProfileCategory(categoryOption)}
                  >
                    <Text style={[styles.tagChipText, selected && styles.tagChipTextActive]}>{categoryOption}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <Text style={styles.label}>Describe your style — choose up to 3</Text>
            <View style={styles.tagChipRow}>
              {STYLE_DESCRIPTOR_OPTIONS.map((styleOption) => {
                const selected = Array.isArray(profileQuiz?.style_descriptors) && profileQuiz.style_descriptors.includes(styleOption);
                return (
                  <TouchableOpacity
                    key={`style-${styleOption}`}
                    style={[styles.tagChip, selected && styles.tagChipActive]}
                    onPress={() => toggleProfileLimitedArray('style_descriptors', styleOption, 3)}
                  >
                    <Text style={[styles.tagChipText, selected && styles.tagChipTextActive]}>{styleOption}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <Text style={styles.label}>Your goals — choose up to 2</Text>
            <View style={styles.tagChipRow}>
              {JOUFT_GOAL_OPTIONS.map((goalOption) => {
                const selected = Array.isArray(profileQuiz?.jouft_goals) && profileQuiz.jouft_goals.includes(goalOption);
                return (
                  <TouchableOpacity
                    key={`goal-${goalOption}`}
                    style={[styles.tagChip, selected && styles.tagChipActive]}
                    onPress={() => toggleProfileLimitedArray('jouft_goals', goalOption, 2)}
                  >
                    <Text style={[styles.tagChipText, selected && styles.tagChipTextActive]}>{goalOption}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
              </>
            ) : null}

            {profileSection === 'shipping' ? (
              <>
            <View style={styles.profileDivider} />
            <View style={styles.labelBlockHeader}>
              <Text style={styles.label}>Shipping Addresses</Text>
              <TouchableOpacity style={styles.secondaryBtnCompact} onPress={addProfileShippingAddress}>
                <Text style={styles.secondaryBtnText}>Add Address</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.helperText}>{SHIPPING_REGION_NOTICE}</Text>
            {profileShippingAddresses.length === 0 ? (
              <Text style={styles.helperText}>No shipping addresses yet. Add one.</Text>
            ) : (
              profileShippingAddresses.map((entry) => (
                <View key={entry.id} style={styles.profileAddressCard}>
                  <View style={styles.labelBlockHeader}>
                    <Text style={styles.offerLaneLabel}>{entry.label || 'Address'}</Text>
                    <View style={styles.addressActionRow}>
                      <TouchableOpacity style={styles.secondaryBtnCompact} onPress={() => { addressEditBackupRef.current = profileShippingAddresses; setExpandedProfileAddressId(entry.id); }}>
                        <Text style={styles.secondaryBtnText}>Edit</Text>
                      </TouchableOpacity>
                      <TouchableOpacity accessibilityRole="button" accessibilityState={{disabled:entry.is_default}} disabled={entry.is_default} style={styles.secondaryBtnCompact} onPress={() => setProfileShippingDefault(entry.id)}>
                        <Text style={styles.secondaryBtnText}>{entry.is_default ? 'Default' : 'Set Default'}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity style={styles.secondaryBtnCompact} onPress={() => removeProfileShippingAddress(entry.id)}>
                        <Text style={styles.secondaryBtnText}>Remove</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                  {expandedProfileAddressId === entry.id ? <>
                  <Text style={styles.label}>Label</Text>
                  <TextInput value={entry.label} onChangeText={(value) => updateProfileShippingAddress(entry.id, 'label', value)} style={styles.input} />
                  <Text style={styles.label}>Full Name</Text>
                  <TextInput value={entry.full_name} onChangeText={(value) => updateProfileShippingAddress(entry.id, 'full_name', value)} style={styles.input} />
                  <Text style={styles.label}>Address Line 1</Text>
                  <View style={styles.addressInputRow}>
                    <TextInput
                      value={entry.address_line1}
                      onChangeText={(value) => updateAddressLine1WithSuggestions(entry, value)}
                      style={[styles.input, styles.addressInput]}
                      autoComplete="street-address"
                      textContentType="fullStreetAddress"
                    />
                  </View>
                  <TouchableOpacity
                    style={styles.secondaryBtnCompact}
                    onPress={() => loadAddressSuggestionsFor(entry)}
                    disabled={Boolean(addressSuggestBusyById[entry.id])}
                  >
                    <Text style={styles.secondaryBtnText}>
                      {addressSuggestBusyById[entry.id] ? 'Finding...' : 'Find Address Suggestions'}
                    </Text>
                  </TouchableOpacity>
                  {Array.isArray(addressSuggestionsById[entry.id]) && addressSuggestionsById[entry.id].length > 0 ? (
                    <View style={styles.addressSuggestionList}>
                      {addressSuggestionsById[entry.id].map((suggestion, idx) => (
                        <TouchableOpacity
                          key={`${entry.id}-suggestion-${idx}`}
                          style={styles.addressSuggestionCard}
                          onPress={() => applyAddressSuggestion(entry.id, suggestion)}
                        >
                          <Text style={styles.addressSuggestionText}>
                            {suggestion.formatted || [suggestion.street_address, suggestion.city, suggestion.state, suggestion.postal_code].filter(Boolean).join(', ')}
                          </Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  ) : null}
                  <Text style={styles.label}>Address Line 2 (Optional)</Text>
                  <TextInput value={entry.address_line2} onChangeText={(value) => updateProfileShippingAddress(entry.id, 'address_line2', value)} style={styles.input} />
                  <View style={styles.profileAddressRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.label}>City</Text>
                      <TextInput value={entry.city} onChangeText={(value) => updateProfileShippingAddress(entry.id, 'city', value)} style={styles.input} />
                    </View>
                    <View style={{ width: 96 }}>
                      <Text style={styles.label}>State</Text>
                      <TextInput value={entry.state} onChangeText={(value) => updateProfileShippingAddress(entry.id, 'state', value)} style={styles.input} autoCapitalize="characters" />
                    </View>
                  </View>
                  <View style={styles.profileAddressRow}>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.label}>Postal Code</Text>
                      <TextInput value={entry.postal_code} onChangeText={(value) => updateProfileShippingAddress(entry.id, 'postal_code', value)} style={styles.input} />
                    </View>
                    <View style={{ width: 120 }}>
                      <Text style={styles.label}>Country</Text>
                      <TextInput value={entry.country} onChangeText={(value) => updateProfileShippingAddress(entry.id, 'country', value)} style={styles.input} autoCapitalize="characters" accessibilityLabel="Country (US only)" />
                    </View>
                  </View>
                  <View style={styles.actionRow}><TouchableOpacity style={styles.primaryBtnCompact} disabled={profileSaveBusy} onPress={async()=>{await saveProfileShippingAddresses();}}><Text style={styles.primaryBtnText}>Save addresses</Text></TouchableOpacity><TouchableOpacity style={styles.secondaryBtnCompact} onPress={()=>{if(addressEditBackupRef.current)setProfileShippingAddresses(addressEditBackupRef.current);setExpandedProfileAddressId('');setProfileSaveMsg('');}}><Text style={styles.secondaryBtnText}>Cancel edit</Text></TouchableOpacity></View>
                  </> : (
                    <Text style={styles.profileAddressSummary}>
                      {[entry.full_name, entry.address_line1, entry.address_line2, [entry.city, entry.state, entry.postal_code].filter(Boolean).join(' '), entry.country].filter(Boolean).join('\n') || 'Address details not completed'}
                    </Text>
                  )}
                </View>
              ))
            )}
            {!!profileSaveMsg && <Text style={styles.notice}>{profileSaveMsg}</Text>}
              </>
            ) : null}

            {profileSection === 'transactions' ? (
              <>
              <View style={styles.modeRow} accessibilityRole="tablist">
                {[['methods','Payment Methods'],['transactions','Transactions']].map(([value,label]) => <TouchableOpacity key={value} accessibilityRole="tab" accessibilityState={{selected:paymentsView===value}} style={[styles.modeBtn,paymentsView===value&&styles.modeBtnActive]} onPress={() => setPaymentsView(value)}><Text style={[styles.modeBtnText,paymentsView===value&&styles.modeBtnTextActive]}>{label}</Text></TouchableOpacity>)}
              </View>
              {paymentsView==='methods' ? <View>
            <View style={styles.profileDivider} />
            <View style={styles.labelBlockHeader}>
              <Text style={styles.label}>Payment Methods</Text>
              <View style={styles.addressActionRow}>
                <TouchableOpacity style={styles.secondaryBtnCompact} onPress={handleAddPaymentMethod} disabled={paymentBusy}>
                  <Text style={styles.secondaryBtnText}>Add</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.secondaryBtnCompact} onPress={handleSyncPaymentMethods} disabled={paymentBusy}>
                  <Text style={styles.secondaryBtnText}>Refresh payment methods</Text>
                </TouchableOpacity>
              </View>
            </View>
            {!!paymentMsg && <Text style={styles.helperText}>{paymentMsg}</Text>}
            {paymentMethods.length === 0 ? (
              <Text style={styles.helperText}>No payment methods added yet.</Text>
            ) : (
              paymentMethods.map((method) => (
                <View key={method.payment_method_id} style={styles.profilePaymentCard}>
                  <Text style={styles.offerItemTitle}>
                    {method.label || method.brand || method.method_type || 'Payment Method'}
                    {method.is_valid === false ? ' — Unavailable. Add another card.' : ''}
                    {method.is_default ? ' • Default' : ''}
                  </Text>
                  <Text style={styles.offerItemMeta}>
                    {String(method.provider || 'stripe').toUpperCase()} • {String(method.method_type || 'card').toUpperCase()}
                  </Text>
                  <View style={styles.addressActionRow}>
                    {method.is_valid !== false && !method.is_default ? (
                      <TouchableOpacity
                        style={styles.secondaryBtnCompact}
                        onPress={() => handleSetDefaultPaymentMethod(method.payment_method_id)}
                        disabled={paymentBusy}
                      >
                        <Text style={styles.secondaryBtnText}>Set Default</Text>
                      </TouchableOpacity>
                    ) : null}
                    <TouchableOpacity
                      style={styles.secondaryBtnCompact}
                      onPress={() => handleRemovePaymentMethod(method.payment_method_id)}
                      disabled={paymentBusy}
                    >
                      <Text style={styles.secondaryBtnText}>Remove</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))
            )}
              </View> : null}
              {paymentsView==='transactions' ? <View>
            <TransactionHistory styles={styles} fetchPage={async cursor => apiClient.get(`/v1/me/transactions${cursor?`?starting_after=${encodeURIComponent(cursor)}`:''}`,await authContext())} />
              </View> : null}
              </>
            ) : null}

            {profileSection === 'subscription' ? (
              <>
            <View style={styles.profileDivider} />
            <Text style={styles.label}>Subscription</Text>
            <View style={styles.profileAddressCard}><Text style={styles.offerItemTitle}>Current plan: {SUBSCRIPTION_PLANS.find(plan=>plan.key===normalizeSelectableSubscriptionPlan(profileQuiz?.subscription_plan))?.label || 'Free'}</Text><Text style={styles.helperText}>{titleCase(profileQuiz?.subscription_status || 'free')} · {SUBSCRIPTION_PLANS.find(plan=>plan.key===normalizeSelectableSubscriptionPlan(profileQuiz?.subscription_plan))?.limit || '3 listings / month'}</Text>{profileQuiz?.subscription_renewal_date ? <Text style={styles.helperText}>Next billing date: {new Date(profileQuiz.subscription_renewal_date).toLocaleDateString()}</Text> : null}</View>
            {clerkEnabled ? <TrialInvitation apiBaseUrl={apiBaseUrl} getToken={getBearerToken} styles={styles} onChanged={async () => { const data = await apiClient.fetchProfileQuiz(await authContext()); setProfileQuiz(normalizeProfileQuiz(data)); setSubscriptionPlan(normalizeSelectableSubscriptionPlan(data?.subscription_plan)); }} /> : null}
            <View style={styles.profilePlanList}>
              {SUBSCRIPTION_PLANS.map((plan) => {
                const selected = subscriptionPlan === plan.key;
                const activePlan = String(profileQuiz?.subscription_plan || '') === plan.key
                  && ['active', 'trialing'].includes(String(profileQuiz?.subscription_status || '').toLowerCase());
                const amount = subscriptionCycle === 'annual' ? plan.annual : plan.monthly;
                return (
                  <TouchableOpacity
                    key={plan.key}
                    style={[
                      styles.profilePlanCard,
                      selected && !activePlan && styles.profilePlanCardSelected,
                      activePlan && styles.profilePlanCardActive,
                    ]}
                    onPress={() => {
                      setSubscriptionDraftDirty(true);
                      setSubscriptionPlan(plan.key);
                      setProfileSaveMsg('');
                    }}
                  >
                    <View style={styles.profilePlanTitleRow}>
                      <Text style={styles.profilePlanTitle}>{plan.label}</Text>
                      {activePlan ? <Text style={styles.profilePlanActiveBadge}>Active</Text> : null}
                    </View>
                    <Text style={styles.profilePlanPrice}>
                      {amount === 0 ? 'Free' : `$${amount}`} {subscriptionCycle === 'annual' ? '/ year' : '/ month'}
                    </Text>
                    <Text style={styles.profilePlanLimit}>{plan.limit}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
            <View style={styles.modeRow}>
              <TouchableOpacity
                style={[styles.modeBtn, subscriptionCycle === 'monthly' && styles.modeBtnActive]}
                onPress={() => {
                  setSubscriptionDraftDirty(true);
                  setSubscriptionCycle('monthly');
                  setProfileSaveMsg('');
                }}
              >
                <Text style={[styles.modeBtnText, subscriptionCycle === 'monthly' && styles.modeBtnTextActive]}>Monthly</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.modeBtn, subscriptionCycle === 'annual' && styles.modeBtnActive]}
                onPress={() => {
                  setSubscriptionDraftDirty(true);
                  setSubscriptionCycle('annual');
                  setProfileSaveMsg('');
                }}
              >
                <Text style={[styles.modeBtnText, subscriptionCycle === 'annual' && styles.modeBtnTextActive]}>Annual (10% Off)</Text>
              </TouchableOpacity>
            </View>
            {(() => {
              const selectedPlan = SUBSCRIPTION_PLANS.find((plan) => plan.key === subscriptionPlan);
              const amount = subscriptionCycle === 'annual' ? Number(selectedPlan?.annual || 0) : Number(selectedPlan?.monthly || 0);
              if (amount <= 0) return null;
              return (
                <>
                  <Text style={styles.label}>Payment Method For This Subscription</Text>
                  {paymentMethods.length === 0 ? (
                    <Text style={styles.helperText}>Add a payment method before activating a paid plan.</Text>
                  ) : (
                    <View style={styles.profilePlanList}>
                      {paymentMethods.map((method) => {
                        const selectedForSubscription = subscriptionPlan !== 'free' && method.payment_method_id === selectedSubscriptionPaymentMethodId;
                        return (
                          <TouchableOpacity
                            key={`subscription-payment-${method.payment_method_id}`}
                            disabled={method.is_valid === false}
                            style={[styles.profilePaymentCard, selectedForSubscription && styles.profilePaymentCardSelected]}
                            onPress={() => {if(profilePaymentBeforeEditRef.current===null)profilePaymentBeforeEditRef.current=selectedSubscriptionPaymentMethodId;setSubscriptionDraftDirty(true);setSelectedSubscriptionPaymentMethodId(method.payment_method_id)}}
                          >
                            <Text style={styles.offerItemTitle}>
                              {method.label || method.brand || method.method_type || 'Payment Method'}
                    {method.is_valid === false ? ' — Unavailable. Add another card.' : ''}
                              {method.is_default ? ' • Default' : ''}
                            </Text>
                            <Text style={styles.offerItemMeta}>
                              {method.is_valid === false ? 'UNAVAILABLE — ADD ANOTHER CARD' : selectedForSubscription ? 'SELECTED FOR SUBSCRIPTION' : 'TAP TO USE FOR SUBSCRIPTION'}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  )}
                </>
              );
            })()}
            <Text style={styles.helperText}>
              Current status: {titleCase(profileQuiz?.subscription_status || 'not active')}
              {profileQuiz?.subscription_renewal_date ? ` • Renews ${profileQuiz.subscription_renewal_date}` : ''}
            </Text>
            <View style={styles.addressActionRow}>
              <TouchableOpacity style={styles.secondaryBtnCompact} onPress={() => Linking.openURL(TERMS_URL)}>
                <Text style={styles.secondaryBtnText}>View Terms</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.secondaryBtnCompact} onPress={showSubscriptionAuthorization}>
                <Text style={styles.secondaryBtnText}>Authorization Record</Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity style={styles.secondaryBtn} onPress={() => {setPaymentsView('methods');setProfileSaveMsg('');setProfileSection('transactions');}}>
              <Text style={styles.secondaryBtnText}>Manage payment methods in Payments</Text>
            </TouchableOpacity>
            {['active', 'trialing'].includes(String(profileQuiz?.subscription_status || '').toLowerCase()) ? (
              <TouchableOpacity style={styles.secondaryBtn} onPress={cancelCurrentSubscription} disabled={profileSaveBusy}>
                <Text style={styles.secondaryBtnText}>Cancel Subscription</Text>
              </TouchableOpacity>
            ) : null}
              </>
            ) : null}



            {profileSection === 'account' && clerkEnabled && onSignOut ? (
              <View style={styles.profileSignOutFooter}>
                <TouchableOpacity style={styles.secondaryBtn} onPress={onSignOut}>
                  <Text style={styles.secondaryBtnText}>Sign Out</Text>
                </TouchableOpacity>
              </View>
            ) : null}
          </View>
        )}

        {activeTab === 'offerDetail' && !selectedOffer ? <View style={styles.offerDetailPanel}>
          <Text style={styles.offerDetailItemTitle}>{offerDetailRefreshState === 'loading' ? 'Loading current trade details…' : 'Unable to load trade details'}</Text>
          {offerDetailRefreshState === 'error' ? <TouchableOpacity style={styles.primaryBtn} onPress={() => openOfferDetails(selectedOfferId)}><Text style={styles.primaryBtnText}>Retry</Text></TouchableOpacity> : null}
          <TouchableOpacity style={styles.secondaryBtn} onPress={closeOfferDetails}><Text style={styles.secondaryBtnText}>Back to Trades</Text></TouchableOpacity>
        </View> : null}
        {selectedOffer ? (() => {
          const offerId = selectedOffer.offer_id;
          const targetListing = selectedOffer?.target_listing || null;
          const offeredListings = offerOfferedListings(selectedOffer);
          const actorSubject = offerActorSubject(selectedOffer, marketplaceActorSubject || clerkUserProfile?.id);
          const isSender = actorSubject === selectedOffer?.from_subject;
          const offerStatus = String(selectedOffer?.status || '').toLowerCase();
          const isRequested = offerStatus === 'requested';
          const isProposed = offerStatus === 'proposed';
          const ownerSelectionFlow = !isSender && ['requested', 'pending'].includes(offerStatus);
          const proposalCandidates = proposalCandidatesByOffer[offerId] || [];
          const targetGallery = listingGallery(targetListing, apiBaseUrl);
          const selectableAddresses = completeShippingAddresses(shippingAddresses);
          const selectedAddressId = selectedAddressByOffer[offerId] || (selectableAddresses.length === 1 ? selectableAddresses[0].id : '');
          const selectedOfferedListingId = offerAcceptedListingById[offerId] || selectedOffer?.selected_offered_listing_id || (offeredListings.length === 1 ? listingIdOf(offeredListings[0]) : '');
          const labels = Array.isArray(shippingLabelsByOffer[offerId]) ? shippingLabelsByOffer[offerId] : [];
	          const quote = shippingQuoteByOffer[offerId] || null;
	          const shippingBusy = Boolean(shippingBusyByOffer[offerId]);
	          const isPending = String(selectedOffer?.status || '').toLowerCase() === 'pending';
          const isAccepted = String(selectedOffer?.status || '').toLowerCase() === 'accepted';
          return (
            <View style={styles.tradeComposerScreen}>
              <View style={styles.listingDetailScreen}>
                <View style={styles.offerDetailHead}>
                  <View style={styles.offerDetailTitleWrap}>
                    <Text style={[styles.sectionEyebrow, styles.offerDetailEyebrow]}>{titleCase(selectedOffer?.status || 'pending')} Trade</Text>
                    <Text style={styles.offerDetailTitle} numberOfLines={2}>{ownerSelectionFlow ? 'Choose your exchange item' : (isSender ? 'Your trade request' : 'Trade details')}</Text>
                  </View>
                  <TouchableOpacity style={styles.secondaryBtnCompact} onPress={closeOfferDetails}>
                    <Text style={styles.secondaryBtnText}>Back</Text>
                  </TouchableOpacity>
                </View>
                <View style={styles.offerDetailBody}>
                  <View style={[styles.offerDetailPanel, styles.offerExchangeTarget]}>
                    {targetGallery.length > 0 ? (
                      <Image source={{ uri: targetGallery[0] }} style={styles.offerExchangeTargetImage} />
                    ) : (
                      <View style={[styles.offerExchangeTargetImage, styles.offerImageFallback]}>
                        <Text style={styles.emptyText}>No image</Text>
                      </View>
                    )}
                    <View style={styles.tradeTargetCopy}>
                      <Text style={styles.offerLaneLabel}>Requested Item</Text>
                      <Text style={styles.offerDetailItemTitle} numberOfLines={3}>{targetListing?.title || 'Target listing'}</Text>
                      <Text style={styles.offerDetailItemMeta} numberOfLines={2}>
                        {targetListing?.brand || 'Unknown'} • SIZE {listingDisplaySize(targetListing)} • {displayConditionLabel(targetListing?.condition || 'unknown')}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.offerDetailPanel}>
                    <View style={styles.offerChoiceHeading}>
                      <View>
                        <Text style={styles.offerLaneLabel}>{ownerSelectionFlow ? 'Sender’s eligible items' : 'Selected exchange item'}</Text>
                        {ownerSelectionFlow ? <Text style={styles.helperText}>Choose the exact item you want in return</Text> : null}
                      </View>
                      <Text style={styles.offerChoiceCount}>{ownerSelectionFlow ? proposalCandidates.length : offeredListings.length}</Text>
                    </View>
                    {ownerSelectionFlow ? (
                        proposalCandidates.length === 0 ? (
                          <View>
                          {Array.isArray(proposalCandidatesByOffer[offerId]) && !offerActionBusyById[offerId] ? <Text style={styles.emptyText}>No eligible items are currently available. The sender’s listings may have changed.</Text> : null}
                          <TouchableOpacity style={styles.primaryBtn} onPress={() => loadProposalCandidates(offerId)} disabled={Boolean(offerActionBusyById[offerId])}>
                            <Text style={styles.primaryBtnText}>{offerActionBusyById[offerId] === 'loading-options' ? 'Loading...' : 'Refresh sender’s items'}</Text>
                          </TouchableOpacity>
                          </View>
                        ) : (
                          <View style={styles.offerChoiceList}>
                            {proposalCandidates.map((listing) => {
                              const listingId = listingIdOf(listing);
                              const selected = proposalSelectionByOffer[offerId] === listingId;
                              const image = listingGallery(listing, apiBaseUrl)[0];
                              return (
                                <View key={listingId} style={[styles.offerDetailPanel, selected && styles.tradeCandidateRowActive]}>
                                  {image ? <TouchableOpacity onPress={() => openExpandedGallery(listingGallery(listing, apiBaseUrl), 0)}><Image source={{ uri: image }} style={{ width: '100%', height: 360, resizeMode: 'contain' }} /></TouchableOpacity> : null}
                                  {listingGallery(listing, apiBaseUrl).length > 1 ? <ScrollView horizontal showsHorizontalScrollIndicator={false}>{listingGallery(listing, apiBaseUrl).map((src, index) => <TouchableOpacity key={`${listingId}-${index}`} onPress={() => openExpandedGallery(listingGallery(listing, apiBaseUrl), index)}><Image source={{ uri: src }} style={styles.tradeCandidateThumb} /></TouchableOpacity>)}</ScrollView> : null}
                                  <View style={styles.tradeCandidateCopy}>
                                    <Text style={styles.tradeCandidateBrand}>{listing?.brand || 'Unknown brand'}</Text>
                                    <Text style={styles.tradeCandidateTitle}>{listing?.title || 'Listing'}</Text>
                                    <Text style={styles.tradeCandidateMeta}>SIZE {listingDisplaySize(listing)} • {displayConditionLabel(listing?.condition)}</Text>
                                    {listing?.estimated_value != null && <Text style={styles.tradeCandidateMeta}>{itemMoney(listing.estimated_value)}</Text>}
                                    <Text style={styles.offerDetailItemMeta}>{listing?.description || 'No description provided.'}</Text>
                                  </View>
                                  <TouchableOpacity style={styles.secondaryBtnCompact} onPress={() => setProposalSelectionByOffer((prev) => ({ ...prev, [offerId]: listingId }))}><Text style={styles.secondaryBtnText}>{selected ? 'Selected ✓' : 'Select for exchange'}</Text></TouchableOpacity>
                                </View>
                              );
                            })}
                            <TouchableOpacity style={[styles.primaryBtn, !proposalSelectionByOffer[offerId] && styles.primaryBtnDisabled]} onPress={() => proposeTrade(offerId)} disabled={!proposalSelectionByOffer[offerId] || Boolean(offerActionBusyById[offerId])}>
                              <Text style={styles.primaryBtnText}>{offerActionBusyById[offerId] === 'proposed' ? 'Sending...' : 'Review selection'}</Text>
                            </TouchableOpacity>
                          </View>
                        )
                    ) : offeredListings.length === 0 ? (
                      <Text style={styles.emptyText}>Waiting for the listing owner to choose an item.</Text>
                    ) : (
                      <View style={styles.offerChoiceList}>
                        {offeredListings.map((listing, idx) => {
                          const gallery = listingGallery(listing, apiBaseUrl);
                          const listingId = listingIdOf(listing);
                          const active = listingId === selectedOfferedListingId;
                          const imageIndex = Math.min(offerImageIndexByListingId[listingId] || 0, Math.max(0, gallery.length - 1));
                          return (
                            <View key={`${offerId}-offered-${idx}`} style={[styles.offerChoiceCard, active && styles.offerChoiceCardActive]}>
                              <View style={styles.offerChoiceCarousel}>
                                {gallery.length > 0 ? (
                                  <ScrollView
                                    horizontal
                                    pagingEnabled
                                    nestedScrollEnabled
                                    showsHorizontalScrollIndicator={false}
                                    decelerationRate="fast"
                                    onMomentumScrollEnd={({ nativeEvent }) => {
                                      const nextIndex = Math.round(nativeEvent.contentOffset.x / offerCarouselWidth);
                                      setOfferImageIndexByListingId((prev) => ({ ...prev, [listingId]: nextIndex }));
                                    }}
                                  >
                                    {gallery.map((src, imageIdx) => (
                                      <TouchableOpacity
                                        key={`${listingId}-image-${imageIdx}`}
                                        activeOpacity={0.92}
                                        onPress={() => openExpandedGallery(gallery, imageIdx)}
                                      >
                                        <Image source={{ uri: src }} style={[styles.offerChoiceImage, { width: offerCarouselWidth }]} resizeMode="contain" />
                                      </TouchableOpacity>
                                    ))}
                                  </ScrollView>
                                ) : (
                                  <View style={[styles.offerChoiceImage, styles.offerImageFallback, { width: offerCarouselWidth }]}>
                                    <Text style={styles.emptyText}>No image</Text>
                                  </View>
                                )}
                                {gallery.length > 1 ? (
                                  <View style={styles.offerChoiceImageCount}>
                                    <Text style={styles.offerChoiceImageCountText}>{imageIndex + 1} / {gallery.length}</Text>
                                  </View>
                                ) : null}
                              </View>
                              <View style={styles.offerChoiceDetails}>
                                <View style={styles.offerChoiceIdentityRow}>
                                  <View style={styles.tradeTargetCopy}>
                                    <Text style={styles.tradeCandidateBrand}>{listing?.brand || 'Unknown'}</Text>
                                    <Text style={styles.offerChoiceTitle}>{listing?.title || 'Offered listing'}</Text>
                                  </View>
                                  {active ? (
                                    <View style={styles.offerChoiceSelectedBadge}>
                                      <Ionicons name="checkmark" size={16} color="#fff" />
                                    </View>
                                  ) : null}
                                </View>
                                <Text style={styles.offerDetailItemMeta}>
                                  SIZE {listingDisplaySize(listing)} • {displayConditionLabel(listing?.condition || 'unknown')}
                                </Text>
                                {listingDescription(listing) ? (
                                  <Text style={styles.offerChoiceDescription}>{listingDescription(listing)}</Text>
                                ) : null}
                                {isPending ? (
                                  <TouchableOpacity
                                    style={[active ? styles.primaryBtnCompact : styles.secondaryBtnCompact, styles.offerChoiceSelectButton]}
                                    onPress={() => setOfferAcceptedListingById((prev) => ({ ...prev, [offerId]: listingId }))}
                                  >
                                    <Text style={active ? styles.primaryBtnText : styles.secondaryBtnText}>
                                      {active ? 'Selected' : 'Select This Item'}
                                    </Text>
                                  </TouchableOpacity>
                                ) : null}
                              </View>
                            </View>
                          );
                        })}
                      </View>
                    )}
                  </View>

                  {isProposed && isSender ? (
                    <View style={styles.offerDetailPanel}>
                      <Text style={styles.offerLaneLabel}>Delivery & Decision</Text>
                      <View style={styles.offerShippingSummary}>
                        <View style={styles.tradeTargetCopy}>
                          <Text style={styles.helperText}>Shipping cost if accepted</Text>
                          <Text style={styles.offerShippingAmount}>{
                          quote?.status === 'quoted' && quote?.amount
                            ? `${quote.currency || 'USD'} ${quote.amount}`
                            : quote?.status === 'loading'
                              ? 'Calculating...'
                              : 'Unavailable until shipping addresses are complete.'
                          }</Text>
                          {quote?.status === 'quoted' ? <Text style={styles.helperText}>{quote.carrier || 'USPS'} {quote.service_level || ''}</Text> : null}
                        </View>
                        <Ionicons name="cube-outline" size={26} color={theme.brand} />
                      </View>
                      <Text style={styles.label}>Receive at</Text>
                      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.addressRow}>
                        {selectableAddresses.length === 0 ? (
                          <Text style={styles.helperText}>Add a complete shipping address in Profile.</Text>
                        ) : (
                          selectableAddresses.map((address) => {
                            const active = address.id === selectedAddressId;
                            return (
                              <TouchableOpacity
                                key={`${offerId}-detail-${address.id}`}
                                style={[styles.addressChip, active && styles.addressChipActive]}
                                onPress={() => setSelectedAddressByOffer((prev) => ({ ...prev, [offerId]: address.id }))}
                              >
                                <Text style={[styles.addressChipText, active && styles.addressChipTextActive]}>
                                  {(address.label || 'Address').toUpperCase()}
                                </Text>
                                <Text style={[styles.addressChipSubText, active && styles.addressChipSubTextActive]}>
                                  {formatShippingAddress(address)}
                                </Text>
                              </TouchableOpacity>
                            );
                          })
                        )}
                      </ScrollView>
                    </View>
                  ) : null}

                  {isAccepted ? (
                    <View style={styles.offerDetailPanel}>
                      <View style={styles.labelBlockHeader}>
                        <Text style={styles.offerLaneLabel}>Shipping Labels</Text>
                      </View>
                      {showShippingPurchaseControls(labels) ? <View style={styles.actionRow}>
                        <TouchableOpacity
                          style={[styles.primaryBtn, shippingBusy && styles.primaryBtnDisabled]}
                          onPress={() => createShippingLabelsForOffer(offerId)}
                          disabled={shippingBusy}
                        >
                          <Text style={styles.primaryBtnText}>{shippingBusy ? 'Creating...' : 'Get shipping label'}</Text>
                        </TouchableOpacity>
                      </View> : null}
                      {labels.length === 0 ? (
                        null
                      ) : (
                        downloadableShippingLabels(labels).map((shipment) => (
                          <View key={`${offerId}-${shipment.shipment_id}`} style={styles.shipmentCard}>
                            <Text style={styles.shipmentTitle}>{shipment.carrier} • {shipment.service_level}</Text>
                            {shipment.tracking_number && !String(shipment.tracking_number).startsWith('TRD') ? <Text style={styles.shipmentMeta}>Tracking: {shipment.tracking_number}</Text> : null}
                            <Text style={styles.shipmentMeta}>Status: {shipmentTrackingLabel(shipment)}</Text>
                            {shipment.ship_by ? <Text style={styles.shipmentMeta}>Ship within 5 business days of purchase (by {shipment.ship_by}).</Text> : null}
                            {shipment.label_refresh_available ? <TouchableOpacity style={styles.secondaryBtnCompact} disabled={shippingBusy} onPress={() => createShippingLabelsForOffer(offerId, shipment.label_purchase_id)}><Text style={styles.secondaryBtnText}>Refresh label (30+ days old)</Text></TouchableOpacity> : null}

                            {shipment.tracking_status_details ? (
                              <Text style={styles.shipmentMeta}>{shipment.tracking_status_details}</Text>
                            ) : null}
                            {shipment.tracking_eta ? (
                              <Text style={styles.shipmentMeta}>Estimated delivery: {shipment.tracking_eta}</Text>
                            ) : null}
                            {hasDownloadableShippingLabel(shipment) ? <TouchableOpacity style={styles.primaryBtnCompact} onPress={() => openShippingLabel(shipment)}>
                              <Text style={styles.primaryBtnText}>Download Label</Text>
                            </TouchableOpacity> : <Text style={styles.helperText}>Get a shipping label to download it.</Text>}
                          </View>
                        ))
                      )}
                    </View>
                  ) : null}
                </View>
              </View>
            </View>
          );
        })() : null}

        {tradeComposerTarget ? (() => {
          const targetGallery = listingGallery(tradeComposerTarget, apiBaseUrl);
          return (
            <View style={styles.tradeComposerScreen}>
              <View style={styles.listingDetailScreen}>
                <View style={styles.offerDetailHead}>
                  <View style={styles.offerDetailTitleWrap}>
                    <Text style={styles.sectionEyebrow}>Trade Composer</Text>
                    <Text style={styles.offerDetailTitle}>{tradeComposerStep === 'review' ? 'Review Offer' : 'Choose Your Item'}</Text>
                  </View>
                  <TouchableOpacity
                    style={styles.secondaryBtnCompact}
                    onPress={() => {
                      if (tradeComposerStep === 'review') {
                        setTradeComposerStep('select');
                        requestAnimationFrame(() => mainScrollRef.current?.scrollTo?.({ y: 0, animated: false }));
                      } else {
                        closeTradeComposer();
                      }
                    }}
                    hitSlop={{ top: 10, right: 10, bottom: 10, left: 10 }}
                  >
                    <Text style={styles.secondaryBtnText}>Back</Text>
                  </TouchableOpacity>
                </View>
                <View style={styles.offerDetailBody}>
                  <View style={[styles.offerDetailPanel, styles.tradeTargetSummary]}>
                    {targetGallery[0] ? (
                      <Image source={{ uri: targetGallery[0] }} style={styles.tradeTargetThumb} />
                    ) : (
                      <View style={[styles.tradeTargetThumb, styles.offerImageFallback]}>
                        <Text style={styles.emptyText}>No image</Text>
                      </View>
                    )}
                    <View style={styles.tradeTargetCopy}>
                      <Text style={styles.offerLaneLabel}>You want</Text>
                      <Text style={styles.offerDetailItemTitle} numberOfLines={2}>{tradeComposerTarget?.title || 'Target listing'}</Text>
                      <Text style={styles.offerDetailItemMeta} numberOfLines={1}>
                        {tradeComposerTarget?.brand || 'Unknown'} • SIZE {listingDisplaySize(tradeComposerTarget)} • {displayConditionLabel(tradeComposerTarget?.condition || 'unknown')}
                      </Text>
                    </View>
                  </View>

                  {tradeComposerStep === 'select' ? <View style={styles.offerDetailPanel}>
                    <Text style={styles.offerLaneLabel}>Your Listings to Offer</Text>
                    {tradeOfferCandidates.length === 0 ? (
                      <Text style={styles.helperText}>No eligible listings are available from your closet for this trade.</Text>
                    ) : (
                      tradeOfferCandidates.map((listing) => {
                        const checked = tradeOfferListingIds.includes(listing?.listing_id);
                        const gallery = listingGallery(listing, apiBaseUrl);
                        return (
                          <TouchableOpacity
                            key={listing?.listing_id}
                            style={[styles.tradeCandidateRow, checked && styles.tradeCandidateRowActive]}
                            onPress={() => toggleTradeListing(listing?.listing_id)}
                          >
                            {gallery[0] ? (
                              <Image source={{ uri: gallery[0] }} style={styles.tradeCandidateThumb} />
                            ) : (
                              <View style={[styles.tradeCandidateThumb, styles.offerImageFallback]}>
                                <Text style={styles.offerThumbEmptyText}>No image</Text>
                              </View>
                            )}
                            <View style={styles.tradeCandidateCopy}>
                              <Text style={styles.tradeCandidateBrand} numberOfLines={1}>{listing?.brand || 'Unknown brand'}</Text>
                              <Text style={styles.tradeCandidateTitle} numberOfLines={3}>{listing?.title || 'Listing'}</Text>
                              <Text style={styles.tradeCandidateMeta} numberOfLines={2}>
                                SIZE {listingDisplaySize(listing)} • {displayConditionLabel(listing?.condition || 'unknown')} • {titleCase(listing?.category || 'item')}
                              </Text>
                            </View>
                            <View style={[styles.tradeCheck, checked && styles.tradeCheckActive]}>
                              <Text style={[styles.tradeCheckText, checked && styles.tradeCheckTextActive]}>{checked ? '✓' : ''}</Text>
                            </View>
                          </TouchableOpacity>
                        );
                      })
                    )}
                    {tradeOfferError ? <Text style={styles.error}>{tradeOfferError}</Text> : null}
                  </View> : null}

                  {tradeComposerStep === 'review' ? <View style={styles.offerDetailPanel}>
                    <Text style={styles.offerLaneLabel}>Your Offer</Text>
                    {tradeComposerSelectedListings.map((listing) => {
                      const gallery = listingGallery(listing, apiBaseUrl);
                      return (
                        <View key={`review-${listing?.listing_id}`} style={styles.tradeReviewItem}>
                          {gallery[0] ? <Image source={{ uri: gallery[0] }} style={styles.tradeReviewThumb} /> : null}
                          <View style={styles.tradeTargetCopy}>
                            <Text style={styles.offerItemTitle} numberOfLines={2}>{listing?.title || 'Listing'}</Text>
                            <Text style={styles.offerItemMeta} numberOfLines={2}>
                              {listing?.brand || 'Unknown'} • SIZE {listingDisplaySize(listing)} • {displayConditionLabel(listing?.condition || 'unknown')}
                            </Text>
                          </View>
                        </View>
                      );
                    })}
                    <Text style={styles.helperText}>
                      The recipient will select one of your offered items if this trade is accepted.
                    </Text>
                    <View style={styles.tradeShippingNotice}>
                      <Text style={styles.offerLaneLabel}>Shipping charge</Text>
                      <Text style={styles.tradeShippingAmount}>{tradeComposerShippingCharge?.display || 'Calculated when accepted'}</Text>
                      <Text style={styles.helperText}>You will be charged this amount to ship your item only if the recipient accepts the trade.</Text>
                    </View>
                    {tradeOfferError ? <Text style={styles.error}>{tradeOfferError}</Text> : null}
                  </View> : null}
                </View>
              </View>
            </View>
          );
        })() : null}
      </ScrollView>
      <Modal
        visible={activeTab === 'create' && !editingListingId && wizardStep === 1 && createImageRoleBusy}
        animationType="fade"
        transparent
        statusBarTranslucent
        onRequestClose={() => {}}
      >
        <View style={styles.imageProcessingOverlay} accessibilityRole="progressbar" accessibilityLabel="Analyzing your photos">
          <View style={styles.imageProcessingCard}>
            <ActivityIndicator size="large" color={theme.brand} />
            <Text style={styles.imageProcessingTitle}>Analyzing your photos</Text>
            <Text style={styles.imageProcessingMessage}>Identifying the item category and checking each photo type...</Text>
          </View>
        </View>
      </Modal>
      {activeTab === 'profile' && !['security','transactions'].includes(profileSection) ? (
        <View style={[styles.profileSaveFooter, stackMobileActions && styles.stackedActionFooter]}>
          <View style={[styles.createListingFooterCopy, stackMobileActions && styles.stackedFooterCopy]}>
            <Text style={styles.offerLaneLabel}>{titleCase(profileSection)}</Text>
            <Text style={styles.createListingFooterStatus} numberOfLines={2}>
              {profileSaveBusy ? 'Saving…' : profileSaveMsg || (profileSection === 'subscription' && profileSubscriptionIsCurrent ? 'No subscription changes to save. Cards are saved separately.' : profileSection === 'subscription' && subscriptionAction.changed ? 'Subscription change pending. Cards are saved separately.' : profileHasChanges() || subscriptionDraftDirty ? 'Unsaved changes' : 'Your saved settings')}
            </Text>
          </View>
          {!(profileSection === 'subscription' && profileSubscriptionIsCurrent) && <TouchableOpacity
            style={[styles.primaryBtnCompact, styles.profileSaveFooterButton, stackMobileActions && styles.stackedFooterButton, (profileSaveBusy || (profileSection === 'subscription' && profileSubscriptionIsCurrent)) && styles.primaryBtnDisabled]}
            onPress={saveActiveProfileSection}
            disabled={profileSaveBusy || (profileSection === 'subscription' && profileSubscriptionIsCurrent)}
          >
            {profileSaveBusy ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Text style={styles.primaryBtnText}>
                {profileSection === 'shipping'
                  ? 'Save Addresses'
                  : profileSection === 'subscription'
                    ? subscriptionAction.label
                    : profileSection === 'style' ? 'Save preferences' : 'Save account'}
              </Text>
            )}
          </TouchableOpacity>}
        </View>
      ) : null}
      {activeTab === 'create' && !editingListingId && createListingMode !== 'chat' ? (
        <View style={[styles.createListingFooter, stackMobileActions && styles.stackedActionFooter]}>
          <View style={[styles.createListingFooterCopy, stackMobileActions && styles.stackedFooterCopy]}>
            <Text style={styles.offerLaneLabel}>Listing setup</Text>
            <Text style={styles.createListingFooterStatus} numberOfLines={2}>
              {createListingMode === 'chat'
                ? `${images.length}/6 photos • ${category || 'category'} • ${userCondition ? displayConditionLabel(userCondition) : 'condition'}`
                : wizardStep === 1
                ? `${images.length}/6 photos • ${category ? `${category} detected` : 'identifying category'}`
                : createListingReady
                  ? 'Ready to analyze your item'
                  : `${category || 'category'} • ${userCondition ? displayConditionLabel(userCondition) : 'condition'} • ${itemSize || 'size'}`}
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.primaryBtnCompact, styles.createListingFooterButton, stackMobileActions && styles.stackedFooterButton, ((createListingMode === 'chat' ? listingChatStage !== 'collect' || !createListingReady || createImageRoleBusy : wizardStep === 1 ? images.length < 1 || createImageRoleBusy : !createListingReady) || loading) && styles.primaryBtnDisabled]}
            onPress={createListingMode === 'chat' ? reviewChatListing : wizardStep === 1 ? continueCreatePhotoStep : submitCreateListingWithPhotoCheck}
            disabled={(createListingMode === 'chat' ? listingChatStage !== 'collect' || !createListingReady || createImageRoleBusy : wizardStep === 1 ? images.length < 1 || createImageRoleBusy : !createListingReady) || loading}
          >
            {loading ? <ActivityIndicator color="#fff" size="small" /> : <Text style={styles.primaryBtnText}>{createListingMode === 'chat' ? (listingChatStage === 'collect' ? 'Review Listing' : 'Continue in Chat') : wizardStep === 2 ? 'Create Listing' : 'Continue'}</Text>}
          </TouchableOpacity>
        </View>
      ) : null}
      {tradeComposerTarget ? (
        <View style={[styles.tradeComposerFooter, stackMobileActions && styles.stackedActionFooter]}>
          <View style={[styles.tradeComposerFooterCopy, stackMobileActions && styles.stackedFooterCopy]}>
            <Text style={styles.offerLaneLabel}>{tradeComposerStep === 'review' ? 'Shipping if accepted' : 'Selected'}</Text>
            <Text style={styles.tradeComposerFooterValue}>
              {tradeComposerStep === 'review'
                ? (tradeComposerShippingCharge?.display || 'Carrier rate')
                : `${tradeComposerSelectedListings.length} ${tradeComposerSelectedListings.length === 1 ? 'item' : 'items'}`}
            </Text>
          </View>
          <TouchableOpacity
            style={[styles.primaryBtnCompact, styles.tradeComposerFooterButton, stackMobileActions && styles.stackedFooterButton, (!tradeComposerWithinBand || tradeOfferBusy) && styles.primaryBtnDisabled]}
            onPress={tradeComposerStep === 'review' ? submitTradeOffer : reviewTradeOffer}
            disabled={!tradeComposerWithinBand || tradeOfferBusy}
          >
            <Text style={styles.primaryBtnText}>
              {tradeComposerStep === 'review' ? (tradeOfferBusy ? 'Sending...' : 'Send Trade Offer') : 'Review Offer'}
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}
      {selectedOffer && selectedOfferStatus === 'proposed' && selectedOfferIsSender ? (
        <View style={[styles.offerPersistentFooter, stackMobileActions && styles.stackedActionFooter]}>
          <View style={[styles.offerPersistentSummary, stackMobileActions && styles.stackedFooterCopy]}>
            <Text style={styles.offerLaneLabel}>Shipping if accepted</Text>
            <Text style={styles.offerPersistentAmount}>
              {selectedOfferQuote?.status === 'quoted' && selectedOfferQuote?.amount
                ? `${selectedOfferQuote.currency || 'USD'} ${selectedOfferQuote.amount}`
                : selectedOfferQuote?.status === 'loading'
                  ? 'Calculating...'
                  : 'Unavailable'}
            </Text>
            <Text style={styles.offerPersistentSelection} numberOfLines={1}>
              {selectedOfferChoice?.title || 'Select an offered item'}
            </Text>
          </View>
          <View style={[styles.offerPersistentActions, stackMobileActions && styles.stackedFooterActions]}>
            <TouchableOpacity
              style={[styles.secondaryBtnCompact, styles.offerPersistentButton, selectedOfferActionBusy && styles.primaryBtnDisabled]}
              onPress={() => respondToOffer(selectedOffer.offer_id, 'declined')}
              disabled={Boolean(selectedOfferActionBusy)}
            >
              <Text style={styles.secondaryBtnText}>{selectedOfferActionBusy === 'declined' ? 'Declining...' : 'Decline'}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.primaryBtnCompact, styles.offerPersistentAcceptButton, !selectedOfferCanAccept && styles.primaryBtnDisabled]}
              onPress={() => respondToOffer(selectedOffer.offer_id, 'accepted')}
              disabled={!selectedOfferCanAccept}
            >
              <Text style={styles.primaryBtnText}>{selectedOfferActionBusy === 'accepted' ? 'Accepting...' : (selectedOfferStatus === 'proposed' ? 'Accept Proposal' : 'Accept Trade')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      ) : null}
      {listingCameraOpen && <ListingCamera
        maxPhotos={remainingPhotoSlots(images.length + (editingListingId ? editImageUrls.length : 0))}
        onCancel={() => setListingCameraOpen(false)}
        onUsePhotos={(assets) => { addListingPhotoAssets(assets); setListingCameraOpen(false); }}
      />}
      {activeTab === 'marketplace' && isListingDetailOpen && selectedListingSource === 'marketplace' && selectedListing && (
        <View style={styles.marketplaceDetailOverlay}>
          <SafeAreaView style={{ flex: 1 }} edges={['top', 'right', 'bottom', 'left']}>
            {renderListingDetailContent({ asScreen: true, fullScreen: true })}
          </SafeAreaView>
        </View>
      )}
      <Modal
        visible={Boolean(supportListing)}
        animationType="slide"
        transparent
        onRequestClose={() => !supportBusy && setSupportListing(null)}
      >
        <View style={styles.appAlertOverlay}>
          <View style={styles.supportModalCard}>
            <View style={styles.supportModalHeader}>
              <View style={styles.offerDetailTitleWrap}>
                <Text style={styles.sectionEyebrow}>Customer Support</Text>
                <Text style={styles.offerDetailTitle}>Report a Listing Issue</Text>
              </View>
              <TouchableOpacity style={styles.secondaryBtnCompact} onPress={() => setSupportListing(null)} disabled={supportBusy}>
                <Text style={styles.secondaryBtnText}>Close</Text>
              </TouchableOpacity>
            </View>
            <Text style={styles.helperText} numberOfLines={2}>{supportListing?.title || 'Listing'}</Text>
            <View style={styles.supportReasonGrid}>
              {SUPPORT_REASONS.map(([value, label]) => (
                <TouchableOpacity
                  key={value}
                  style={[styles.supportReasonButton, supportReason === value && styles.supportReasonButtonActive]}
                  onPress={() => setSupportReason(value)}
                >
                  <Text style={[styles.supportReasonText, supportReason === value && styles.supportReasonTextActive]}>{label}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <Text style={styles.offerLaneLabel}>What is wrong?</Text>
            <TextInput
              style={[styles.input, styles.supportMessageInput]}
              value={supportMessage}
              onChangeText={setSupportMessage}
              placeholder="Describe what you expected and what appears incorrect."
              multiline
              maxLength={4000}
              editable={!supportBusy}
            />
            {supportError ? <Text style={styles.error}>{supportError}</Text> : null}
            <TouchableOpacity
              style={[styles.primaryBtn, (supportBusy || supportMessage.trim().length < 10) && styles.primaryBtnDisabled]}
              onPress={submitListingSupport}
              disabled={supportBusy || supportMessage.trim().length < 10}
            >
              {supportBusy ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryBtnText}>Submit Request</Text>}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
      <ShippingPurchaseDialog key={shippingPurchase?.quote?.rate_id||'closed'} purchase={shippingPurchase} onDone={() => setShippingPurchase(null)} onDownload={() => {const shipment=shippingPurchase.success.shipment;setShippingPurchase(null);openShippingLabel(shipment);}} onDecision={(confirmed) => {
        const resolve = shippingPurchaseResolver.current;
        shippingPurchaseResolver.current = null;
        if (!resolve) return;
        setShippingPurchase(confirmed?.paymentMethodId ? {...shippingPurchase,processing:true} : null);
        resolve(confirmed);
      }} />
      <Modal
        visible={Boolean(appAlert)}
        animationType="fade"
        transparent
        onRequestClose={() => {
          const onSecondary = appAlert?.onSecondary;
          setAppAlert(null);
          if (typeof onSecondary === 'function') onSecondary();
        }}
      >
        <View style={styles.appAlertOverlay}>
          <View style={styles.appAlertCard}>
            <Text style={styles.appAlertEyebrow}>JOUFT</Text>
            <Text style={styles.appAlertTitle}>{appAlert?.title || 'Notice'}</Text>
            <Text style={styles.appAlertMessage}>{appAlert?.message || ''}</Text>
            <View style={styles.appAlertActions}>
              {appAlert?.secondaryLabel ? (
                <TouchableOpacity
                  style={styles.secondaryBtnCompact}
                  onPress={() => {
                    const onSecondary = appAlert?.onSecondary;
                    setAppAlert(null);
                    if (typeof onSecondary === 'function') onSecondary();
                  }}
                >
                  <Text style={styles.secondaryBtnText}>{appAlert.secondaryLabel}</Text>
                </TouchableOpacity>
              ) : null}
              {appAlert?.primaryLabel ? (
                <TouchableOpacity
                  style={styles.primaryBtnCompact}
                  onPress={() => {
                    if (typeof appAlert?.onPrimary === 'function') appAlert.onPrimary();
                    else setAppAlert(null);
                  }}
                >
                  <Text style={styles.primaryBtnText}>{appAlert.primaryLabel}</Text>
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        </View>
      </Modal>
      <Modal visible={appAssistantOpen} animationType="slide" onRequestClose={() => setAppAssistantOpen(false)}>
        <SafeAreaProvider>
        <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'} keyboardVerticalOffset={0}>
        <SafeAreaView style={styles.appAssistantRoot} edges={['top', 'right', 'bottom', 'left']}>
          <View style={styles.appAssistantHeader}>
            <View><Text style={styles.offerLaneLabel}>JOUFT ASSISTANT</Text><Text style={styles.appAssistantTitle}>What would you like to do?</Text></View>
            <TouchableOpacity style={styles.secondaryBtnCompact} onPress={() => setAppAssistantOpen(false)} accessibilityLabel="Close assistant"><Ionicons name="close" size={22} color={theme.text} /></TouchableOpacity>
          </View>
          {CONVERSATION_PILOT_ENABLED ? <AssistantConversation key={clerkUserProfile?.id || clerkUserProfile?.email || 'local'} client={apiClient} apiBaseUrl={apiBaseUrl} getAuth={authContext} onPhotos={openAssistantListingPhotos} styles={styles} renderWorkflow={LISTING_AGENT_ENABLED ? renderConversationWorkflow : null} /> : <>
          <ScrollView style={styles.appAssistantTranscript} contentContainerStyle={styles.appAssistantTranscriptContent} keyboardShouldPersistTaps="handled">
            {appAssistantMessages.length === 0 ? <View style={styles.appAssistantTurn}><View style={styles.listingChatAvatar}><LogoJ small /></View><View style={styles.appAssistantBubble}><Text style={styles.listingAssistantMessageText}>I can help create a listing, find matches, start a trade, or check shipping. Just tell me what you need.</Text></View></View> : null}
            {appAssistantMessages.map((message, index) => <View key={message.message_id || `${message.role}-${index}`} style={[styles.appAssistantTurn, message.role === 'user' && styles.appAssistantUserTurn]}>
              {message.role === 'assistant' ? <View style={styles.listingChatAvatar}><LogoJ small /></View> : null}
              <View style={[styles.appAssistantBubble, message.role === 'user' && styles.appAssistantUserBubble]}>
                <Text style={[styles.listingAssistantMessageText, message.role === 'user' && styles.listingAssistantUserMessageText]}>{message.content}</Text>
                {(message.listings || []).map((listing, listingIndex) => <View key={`${listing.match_source_listing_id || ''}-${listing.listing_id}`}>
                  {listing.match_source_title && listing.match_source_listing_id !== message.listings[listingIndex - 1]?.match_source_listing_id ? <Text style={styles.listingAssistantTitle}>Matches for {listing.match_source_title}</Text> : null}
                  <View style={styles.appAssistantResultRow}>{listing.image ? <TouchableOpacity accessibilityRole="button" accessibilityLabel={`View photos of ${listing.title}`} onPress={() => openAssistantListingPhotos(listing)}><Image source={{ uri: listing.image }} style={styles.appAssistantResultImage} /></TouchableOpacity> : null}<View style={styles.tradeTargetCopy}><Text style={styles.offerLaneLabel}>{listingIndex + 1} • {listing.brand || 'Unknown brand'}</Text><Text style={styles.listingAssistantTitle} numberOfLines={2}>{listing.title}</Text><Text style={styles.helperText}>{listing.size || 'Size not provided'} • {displayConditionLabel(listing.condition)}</Text></View></View></View>)}
                {(message.trades || []).map((trade) => <View key={trade.offer_id} style={styles.appAssistantStatusRow}><Text style={styles.listingAssistantTitle}>{trade.target_listing?.title || 'Trade offer'}</Text><Text style={styles.helperText}>Status: {trade.status}</Text></View>)}
                {(message.shipments || []).map((shipment) => <View key={shipment.shipment_id} style={styles.appAssistantStatusRow}><Text style={styles.listingAssistantTitle}>{shipment.carrier || 'Shipment'} • {shipment.tracking_number || 'Tracking pending'}</Text><Text style={styles.helperText}>{shipment.tracking_status_details || shipment.tracking_status || shipment.status}</Text></View>)}
                {message.requires_confirmation && index === appAssistantMessages.length - 1 && appAssistantContext.pending_action ? <View accessibilityLabel="Confirm action"><TouchableOpacity accessibilityRole="button" style={styles.primaryBtn} disabled={appAssistantBusy} onPress={() => sendAppAssistantMessage('Yes')}><Text style={styles.primaryBtnText}>Yes</Text></TouchableOpacity><TouchableOpacity accessibilityRole="button" style={styles.secondaryBtnCompact} disabled={appAssistantBusy} onPress={() => sendAppAssistantMessage('No')}><Text style={styles.secondaryBtnText}>No</Text></TouchableOpacity></View> : null}
              </View>
            </View>)}
            {appAssistantListingFlow && LISTING_AGENT_ENABLED ? <ListingAgentChat onContext={context => setAppAssistantContext(previous => ({ ...previous, ...context, pending_action: null }))} onOpenPhotos={({ images }) => openExpandedGallery(images, 0)} initialListingId={appAssistantReviewListingId} newSessionRequestId={appAssistantNewSessionRequestId} onOpenMatch={item => { setAppAssistantOpen(false); openListingDetails(item, 'marketplace'); }} onStartNew={() => { setAppAssistantReviewListingId(null); setAppAssistantNewSessionRequestId(null); }} onExit={() => { setAppAssistantListingFlow(false); setAppAssistantReviewListingId(null); setAppAssistantNewSessionRequestId(null); }} client={apiClient} apiBaseUrl={apiBaseUrl} getAuth={authContext} images={images} onPickPhotos={pickImages} onClearPhotos={() => setImages([])} styles={styles} /> : null}
            {appAssistantListingFlow && !LISTING_AGENT_ENABLED ? <View style={styles.appAssistantListingFlow}>
              {createImageRoleError ? <View style={styles.createGuidanceBlock}><Text style={styles.helperText}>{createImageRoleError}</Text>{renderManualPhotoCategory()}</View> : null}
              <View style={styles.appAssistantTurn}><View style={styles.listingChatAvatar}><LogoJ small /></View><View style={styles.appAssistantBubble}><Text style={styles.listingAssistantMessageText}>{images.length ? `${images.length}/6 photos added.` : 'Add clear photos of the item to begin.'}</Text><TouchableOpacity style={styles.secondaryBtnCompact} onPress={pickImages} disabled={images.length >= 6 || createImageRoleBusy}><Text style={styles.secondaryBtnText}>{images.length ? 'Add More Photos' : 'Choose Photos'}</Text></TouchableOpacity></View></View>
              {images.length > 0 ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.listingChatPhotoRow}>{images.map((asset, index) => <Image key={`${asset?.uri}-${index}`} source={{ uri: asset.uri }} style={styles.listingChatPhoto} />)}</ScrollView> : null}
              {createImageRoleCheck?.missing_required?.length > 0 ? <View style={styles.appAssistantTurn}><View style={styles.listingChatAvatar}><LogoJ small /></View><View style={styles.appAssistantBubble}><Text style={styles.listingAssistantMessageText}>Please add {createImageRoleCheck.missing_required.map((role) => IMAGE_ROLE_LABELS[role] || role).join(', ')} before we continue.</Text></View></View> : null}
              {listingChatPhotoGateOpen && listingAssistantMessages.length === 0 && !createImageRoleBusy && createImageRoleCheck?.missing_required?.length === 0 ? <View style={styles.appAssistantTurn}><View style={styles.listingChatAvatar}><LogoJ small /></View><View style={styles.appAssistantBubble}><Text style={styles.listingAssistantMessageText}>How would you describe the item’s condition?</Text><View style={styles.listingChatQuickReplies}>{[['NewWithTags', 'New with tags'], ['New', 'New'], ['LikeNew', 'Like new']].map(([value, label]) => <TouchableOpacity key={value} style={styles.listingChatQuickReply} onPress={() => chooseListingAssistantCondition(value)}><Text style={styles.listingChatQuickReplyText}>{label}</Text></TouchableOpacity>)}</View></View></View> : null}
              {listingAssistantMessages.map((message, index) => <View key={`listing-${message.role}-${index}`} style={[styles.appAssistantTurn, message.role === 'user' && styles.appAssistantUserTurn]}>{message.role === 'assistant' ? <View style={styles.listingChatAvatar}><LogoJ small /></View> : null}<View style={[styles.appAssistantBubble, message.role === 'user' && styles.appAssistantUserBubble]}><Text style={[styles.listingAssistantMessageText, message.role === 'user' && styles.listingAssistantUserMessageText]}>{message.content}</Text></View></View>)}
              {listingAssistantBusy ? <ActivityIndicator color={theme.brand} /> : null}
              {listingAssistantError ? <Text style={styles.error}>{listingAssistantError}</Text> : null}
            </View> : null}
            {appAssistantBusy ? <ActivityIndicator color={theme.brand} /> : null}
            {appAssistantError ? <Text style={styles.error}>{appAssistantError}</Text> : null}
          </ScrollView>
          {!(LISTING_AGENT_ENABLED && appAssistantListingFlow) ? <>
          <View style={styles.appAssistantComposer}><TextInput style={[styles.input, styles.appAssistantInput]} value={appAssistantInput} onChangeText={setAppAssistantInput} placeholder={appAssistantListingFlow ? 'Reply about your listing' : 'Ask Jouft anything'} multiline editable={!appAssistantBusy && !listingAssistantBusy} /><TouchableOpacity style={[styles.primaryBtnCompact, (!appAssistantInput.trim() || appAssistantBusy || listingAssistantBusy) && styles.primaryBtnDisabled]} onPress={() => { if (appAssistantListingFlow) { const value = appAssistantInput; setAppAssistantInput(''); sendListingAssistantMessage(value); } else sendAppAssistantMessage(); }} disabled={!appAssistantInput.trim() || appAssistantBusy || listingAssistantBusy}><Ionicons name="arrow-up" size={20} color="#fff" /></TouchableOpacity></View>
          </> : null}
          </>}
        </SafeAreaView>
        </KeyboardAvoidingView>
        </SafeAreaProvider>
      </Modal>
      <Modal
        visible={Boolean(selectedGalleryImage)}
        animationType="fade"
        transparent={false}
        onRequestClose={closeExpandedGallery}
      >
        <SafeAreaProvider><SafeAreaView style={styles.galleryModalRoot}>
          <View style={styles.galleryModalHeader}>
            <Text style={styles.galleryModalCount}>
              {selectedGalleryImages.length > 0 ? `${selectedGalleryIndex + 1} / ${selectedGalleryImages.length}` : ''}
            </Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Rotate photo clockwise" style={[styles.secondaryBtnCompact, styles.galleryModalCloseButton]} onPress={() => setGalleryRotations(previous => ({ ...previous, [selectedGalleryIndex]: ((previous[selectedGalleryIndex] || 0) + 90) % 360 }))}>
              <Text style={styles.secondaryBtnText}>Rotate ↻</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.secondaryBtnCompact, styles.galleryModalCloseButton]}
              onPress={closeExpandedGallery}
              hitSlop={{ top: 10, right: 10, bottom: 10, left: 10 }}
            >
              <Text style={styles.secondaryBtnText}>Close</Text>
            </TouchableOpacity>
          </View>
          {selectedGalleryImages.length > 0 ? (
            <ScrollView
              ref={expandedGalleryRef}
              key={`${selectedGalleryImages.join('|')}-${expandedGalleryWidth}`}
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              style={styles.galleryModalCarousel}
              onLayout={({ nativeEvent }) => {
                const width = nativeEvent.layout.width;
                const height = nativeEvent.layout.height;
                if (height > 0) setExpandedGalleryHeight(height);
                if (width > 0 && width !== expandedGalleryWidth) {
                  expandedGalleryNeedsPosition.current = true;
                  setExpandedGalleryWidth(width);
                }
              }}
              onContentSizeChange={(width) => {
                if (!expandedGalleryNeedsPosition.current || width < expandedGalleryWidth * selectedGalleryImages.length - 1) return;
                expandedGalleryNeedsPosition.current = false;
                expandedGalleryRef.current?.scrollTo({ x: selectedGalleryIndex * expandedGalleryWidth, y: 0, animated: false });
              }}
              onMomentumScrollEnd={({ nativeEvent }) => {
                const nextIndex = Math.max(0, Math.min(
                  Math.round(nativeEvent.contentOffset.x / expandedGalleryWidth),
                  selectedGalleryImages.length - 1,
                ));
                setSelectedGalleryIndex(nextIndex);
                setSelectedGalleryImage(selectedGalleryImages[nextIndex]);
              }}
            >
              {selectedGalleryImages.map((src, idx) => (
                <View key={`${src}-${idx}`} style={[styles.galleryModalSlide, { width: expandedGalleryWidth }]}>
                  <Image source={{ uri: src }} style={[styles.galleryModalImage, {
                    flex: 0,
                    width: (galleryRotations[idx] || 0) % 180 ? expandedGalleryHeight : expandedGalleryWidth,
                    height: (galleryRotations[idx] || 0) % 180 ? expandedGalleryWidth : expandedGalleryHeight,
                    transform: [{ rotate: `${galleryRotations[idx] || 0}deg` }],
                  }]} resizeMode="contain" />
                </View>
              ))}
            </ScrollView>
          ) : null}
          {(isMannequinImage(selectedListing, selectedGalleryImage) || isMannequinImage(editingListing, selectedGalleryImage)) && <Text style={[styles.helperText, { color: '#fff', paddingHorizontal: 16, paddingVertical: 8 }]}>{MANNEQUIN_DISCLAIMER}</Text>}
          {selectedGalleryImages.length > 1 && <View style={styles.galleryCarouselControls}>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Previous photo" disabled={selectedGalleryIndex === 0} style={[styles.galleryCarouselArrow, selectedGalleryIndex === 0 && styles.primaryBtnDisabled]} onPress={() => moveExpandedGallery(-1)}><Ionicons name="chevron-back" size={26} color="#fff" /></TouchableOpacity>
            <Text style={styles.galleryModalCount}>Swipe to view all photos</Text>
            <TouchableOpacity accessibilityRole="button" accessibilityLabel="Next photo" disabled={selectedGalleryIndex === selectedGalleryImages.length - 1} style={[styles.galleryCarouselArrow, selectedGalleryIndex === selectedGalleryImages.length - 1 && styles.primaryBtnDisabled]} onPress={() => moveExpandedGallery(1)}><Ionicons name="chevron-forward" size={26} color="#fff" /></TouchableOpacity>
          </View>}
        </SafeAreaView></SafeAreaProvider>
      </Modal>
      </KeyboardAvoidingView>
      {/* Keep the launcher in the footer's coordinate space. The safe-area
          padding and navigation height are then handled by normal layout. */}
      <View>
      {!keyboardVisible && activeTab !== 'create' && <View pointerEvents="box-none" style={styles.appAssistantLauncherRow}><TouchableOpacity style={styles.appAssistantLauncher} onPress={() => setAppAssistantOpen(true)} accessibilityRole="button" accessibilityLabel="Open Jouft assistant">
        <View style={styles.appAssistantLogoJ} pointerEvents="none" accessible={false}>
          <Image source={JOUFT_LOGO_IMAGE} style={styles.appAssistantLogoImage} resizeMode="stretch" accessible={false} />
        </View>
      </TouchableOpacity></View>}
      {!keyboardVisible && !tradeComposerTarget && !selectedOffer && activeTab !== 'create' ? (
        <View style={styles.tabContainer}>
          {TABS.map((tab) => (
            <AppTabButton key={tab} tab={tab} activeTab={activeTab === 'editListing' ? 'closet' : activeTab} onPress={handleTabPress} />
          ))}
        </View>
      ) : null}
      </View>
    </SafeAreaView>
  );
}

function ClerkAuthScreen() {
  const [authPanelOpen, setAuthPanelOpen] = useState(false);
  const [mode, setMode] = useState('sign_in');
  const [authEntryPoint, setAuthEntryPoint] = useState('sign_in');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [verificationCode, setVerificationCode] = useState('');
  const [pendingSignInVerification, setPendingSignInVerification] = useState(false);
  const [signInVerificationStep, setSignInVerificationStep] = useState('first_email_code');
  const [pendingSignUpVerification, setPendingSignUpVerification] = useState(false);
  const [pendingPasswordReset, setPendingPasswordReset] = useState(false);
  const [busy, setBusy] = useState(false);
  const [oauthBusy, setOauthBusy] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const { isLoaded: signInLoaded, signIn, setActive: setSignInActive } = useSignIn();
  const { isLoaded: signUpLoaded, signUp, setActive: setSignUpActive } = useSignUp();
  const { startSSOFlow } = useSSO();

  function clerkErrorMessage(e, fallback) {
    const message = e?.errors?.[0]?.longMessage || e?.errors?.[0]?.message || e?.message || fallback;
    if (String(message || '').toLowerCase().includes('verification strategy')) {
      return `${message} Enable email code verification in Clerk, or change the mobile flow to match the enabled Clerk verification method.`;
    }
    return message;
  }

  function resetAuthFlow(nextMode) {
    setMode(nextMode);
    setError('');
    setNotice('');
    setVerificationCode('');
    setPassword('');
    setConfirmPassword('');
    setShowPassword(false);
    setPendingSignInVerification(false);
    setSignInVerificationStep('first_email_code');
    setPendingSignUpVerification(false);
    setPendingPasswordReset(false);
  }

  function returnToEmailEntry() {
    setError('');
    setNotice('');
    setVerificationCode('');
    setConfirmPassword('');
    setShowPassword(false);
    setPendingSignInVerification(false);
    setSignInVerificationStep('first_email_code');
    setPendingSignUpVerification(false);
    setPendingPasswordReset(false);
  }

  function openAuth(nextMode) {
    setAuthEntryPoint(nextMode === 'sign_up' ? 'request_access' : 'sign_in');
    resetAuthFlow(nextMode);
    setAuthPanelOpen(true);
  }

  async function submitOAuth(provider) {
    const strategy = provider === 'google' ? 'oauth_google' : 'oauth_facebook';
    const providerLabel = provider === 'google' ? 'Google' : 'Facebook';
    setOauthBusy(provider);
    setError('');
    setNotice('');
    try {
      const { createdSessionId, setActive } = await startSSOFlow({strategy});
      if (createdSessionId && setActive) {
        await setActive({ session: createdSessionId });
        return;
      }
      setNotice(`${providerLabel} sign-in was cancelled or did not complete.`);
    } catch (e) {
      setError(clerkErrorMessage(e, `${providerLabel} sign-in failed.`));
    } finally {
      setOauthBusy('');
    }
  }

  async function prepareSignInSecondFactor(result) {
    const secondFactors = Array.isArray(result?.supportedSecondFactors) ? result.supportedSecondFactors : [];
    const emailCodeFactor = secondFactors.find((factor) => factor?.strategy === 'email_code');
    if (emailCodeFactor?.emailAddressId) {
      await signIn.prepareSecondFactor({
        strategy: 'email_code',
        emailAddressId: emailCodeFactor.emailAddressId,
      });
      setSignInVerificationStep('second_email_code');
      setPendingSignInVerification(true);
      setNotice('Enter the additional sign-in code Clerk sent to your email.');
      return;
    }
    const totpFactor = secondFactors.find((factor) => factor?.strategy === 'totp');
    if (totpFactor) {
      setSignInVerificationStep('second_totp');
      setPendingSignInVerification(true);
      setNotice('Enter the authenticator code for this account.');
      return;
    }
    setError('This account requires another sign-in step that the mobile app does not support yet.');
  }

  async function prepareSignInEmailCode(result) {
    const passwordFactor = (result?.supportedFirstFactors || []).find((factor) => factor?.strategy === 'password');
    if (passwordFactor) {
      if (!password.trim()) {
        setError('Enter your password to sign in.');
        return;
      }
      const passwordResult = await signIn.attemptFirstFactor({
        strategy: 'password',
        password,
      });
      if (passwordResult?.status === 'complete' && passwordResult?.createdSessionId) {
        await setSignInActive({ session: passwordResult.createdSessionId });
        return;
      }
      if (passwordResult?.status === 'needs_second_factor') {
        await prepareSignInSecondFactor(passwordResult);
        return;
      }
      setError('Additional sign-in steps are required for this account.');
      return;
    }

    const emailCodeFactor = (result?.supportedFirstFactors || []).find((factor) => factor?.strategy === 'email_code');
    if (!emailCodeFactor?.emailAddressId) {
      setError('This account needs a sign-in method that the mobile app does not support yet.');
      return;
    }
    await signIn.prepareFirstFactor({
      strategy: 'email_code',
      emailAddressId: emailCodeFactor.emailAddressId,
    });
    setSignInVerificationStep('first_email_code');
    setPendingSignInVerification(true);
    setNotice('Enter the sign-in code Clerk sent to your email.');
  }

  async function submitSignInVerification() {
    if (!signInLoaded) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = signInVerificationStep === 'second_email_code'
        ? await signIn.attemptSecondFactor({
          strategy: 'email_code',
          code: verificationCode.trim(),
        })
        : signInVerificationStep === 'second_totp'
          ? await signIn.attemptSecondFactor({
            strategy: 'totp',
            code: verificationCode.trim(),
          })
          : await signIn.attemptFirstFactor({
            strategy: 'email_code',
            code: verificationCode.trim(),
          });
      if (result?.status === 'complete' && result?.createdSessionId) {
        await setSignInActive({ session: result.createdSessionId });
        return;
      }
      if (result?.status === 'needs_second_factor') {
        await prepareSignInSecondFactor(result);
        return;
      }
      setError('Additional sign-in steps are required for this account.');
    } catch (e) {
      setError(clerkErrorMessage(e, 'Verification failed.'));
    } finally {
      setBusy(false);
    }
  }

  async function submitSignIn() {
    if (!signInLoaded) return;
    if (pendingSignInVerification) {
      await submitSignInVerification();
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const payload = { identifier: email.trim() };
      if (password.trim()) payload.password = password;
      const result = await signIn.create(payload);
      if (result?.status === 'complete' && result?.createdSessionId) {
        await setSignInActive({ session: result.createdSessionId });
        return;
      }
      if (result?.status === 'needs_second_factor') {
        await prepareSignInSecondFactor(result);
        return;
      }
      await prepareSignInEmailCode(result);
    } catch (e) {
      const message = clerkErrorMessage(e, 'Sign in failed.');
      if (String(message || '').toLowerCase().includes('verification strategy')) {
        try {
          const result = await signIn.create({ identifier: email.trim() });
          await prepareSignInEmailCode(result);
        } catch (fallbackError) {
          setError(clerkErrorMessage(fallbackError, 'Sign in failed.'));
        }
      } else {
        setError(message);
      }
    } finally {
      setBusy(false);
    }
  }

  async function submitSignUpVerification() {
    if (!signUpLoaded) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await signUp.attemptEmailAddressVerification({
        code: verificationCode.trim(),
      });
      if (result?.status === 'complete' && result?.createdSessionId) {
        await setSignUpActive({ session: result.createdSessionId });
        return;
      }
      setError('Additional sign-up steps are required for this account.');
    } catch (e) {
      setError(clerkErrorMessage(e, 'Verification failed.'));
    } finally {
      setBusy(false);
    }
  }

  async function submitSignUp() {
    if (!signUpLoaded) return;
    if (pendingSignUpVerification) {
      await submitSignUpVerification();
      return;
    }
    const passwordError = passwordValidationError(password);
    if (passwordError) {
      setError(passwordError);
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const result = await signUp.create({
        emailAddress: email.trim(),
        password,
      });
      if (result?.status === 'complete' && result?.createdSessionId) {
        await setSignUpActive({ session: result.createdSessionId });
        return;
      }
      await signUp.prepareEmailAddressVerification({ strategy: 'email_code' });
      setPendingSignUpVerification(true);
      setNotice('Enter the verification code Clerk sent to your email.');
    } catch (e) {
      setError(clerkErrorMessage(e, 'Sign up failed.'));
    } finally {
      setBusy(false);
    }
  }

  async function submitPasswordReset() {
    if (!signInLoaded) return;
    const identifier = email.trim();
    if (!identifier) {
      setError('Enter your email address to reset your password.');
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (!pendingPasswordReset) {
        await signIn.create({
          strategy: 'reset_password_email_code',
          identifier,
        });
        setPendingPasswordReset(true);
        setNotice('Clerk sent a password reset code to your email.');
        return;
      }

      const passwordError = passwordValidationError(password);
      if (passwordError) {
        setError(passwordError);
        return;
      }
      const result = await signIn.attemptFirstFactor({
        strategy: 'reset_password_email_code',
        code: verificationCode.trim(),
        password,
      });
      if (result?.status === 'needs_new_password') {
        const resetResult = await signIn.resetPassword({
          password,
          signOutOfOtherSessions: true,
        });
        if (resetResult?.status === 'complete' && resetResult?.createdSessionId) {
          await setSignInActive({ session: resetResult.createdSessionId });
          return;
        }
      }
      if (result?.status === 'complete' && result?.createdSessionId) {
        await setSignInActive({ session: result.createdSessionId });
        return;
      }
      setError('Additional password reset steps are required for this account.');
    } catch (e) {
      setError(clerkErrorMessage(e, 'Password reset failed.'));
    } finally {
      setBusy(false);
    }
  }

  function authTitleForMode() {
    if (mode === 'reset_password') return 'Reset Password';
    if (authEntryPoint === 'request_access') return 'Join waiting list';
    return mode === 'sign_in' ? 'Sign In' : 'Create Account';
  }

  const pendingVerification = pendingSignInVerification || pendingSignUpVerification;
  const shouldShowPasswordRequirements = (mode === 'sign_up' && !pendingVerification) || (mode === 'reset_password' && pendingPasswordReset);
  const passwordRequirementChecks = [
    [password.length >= PASSWORD_MIN_LENGTH, PASSWORD_REQUIREMENTS[0]],
    [/[A-Za-z]/.test(password), PASSWORD_REQUIREMENTS[1]],
    [/[A-Z]/.test(password), PASSWORD_REQUIREMENTS[2]],
    [/\d/.test(password), PASSWORD_REQUIREMENTS[3]],
  ];
  const renderPasswordInput = (value = password, onChangeText = setPassword, autoComplete = 'password') => (
    <View style={styles.passwordInputWrap}>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        style={[styles.input, styles.passwordInput]}
        secureTextEntry={!showPassword}
        autoCapitalize="none"
        autoComplete={autoComplete}
        textContentType={autoComplete === 'new-password' ? 'newPassword' : 'password'}
      />
      <TouchableOpacity style={styles.passwordVisibilityButton} onPress={() => setShowPassword((value) => !value)}>
        <Text style={styles.passwordVisibilityText}>{showPassword ? 'Hide' : 'Show'}</Text>
      </TouchableOpacity>
    </View>
  );
  const renderPasswordRequirements = () => (
    <View style={styles.passwordRequirements}>
      {passwordRequirementChecks.map(([met, label]) => (
        <Text key={label} style={[styles.passwordRequirement, met && styles.passwordRequirementMet]}>{label}</Text>
      ))}
    </View>
  );

  return (
    <SafeAreaView style={styles.authRoot}>
      <StatusBar style="dark" />
      <ScrollView style={styles.authScroll} contentContainerStyle={styles.authScrollContent}>
        <View style={styles.mobileAuthAnnounceBar}>
          <Text style={styles.mobileAuthAnnounceText}>INVITE ONLY COMMUNITY • CURATED MEMBERSHIP ACCESS</Text>
        </View>
        <View style={styles.mobileAuthHero}>
          <View style={styles.mobileAuthTopbar}>
            <Text style={styles.mobileAuthLogoCaption}>TRADE · ELEVATE · BELONG.</Text>
            <Image source={JOUFT_LOGO_IMAGE} style={styles.mobileAuthLogoImage} resizeMode="contain" accessibilityLabel="TRADE · ELEVATE · BELONG. JOUFT" />
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.mobileAuthMarquee}>
            {['TRADING', 'CLOSET', 'DISCOVER', 'HOW IT WORKS', 'CONTACT US'].map((item) => (
              <Text key={item} style={styles.mobileAuthMarqueeText}>{item}</Text>
            ))}
          </ScrollView>
          <View style={styles.mobileAuthCopy}>
            <Text style={styles.sectionEyebrow}>TRADE. ELEVATE. BELONG.</Text>
            <Text style={styles.mobileAuthTitle}>The Fashion Trading Platform for Collectors</Text>
            <Text style={styles.mobileAuthText}>
              Trade authenticated luxury pieces with a curated community built around style, value, and trust.
            </Text>
            <View style={styles.authHeroActions}>
              <TouchableOpacity style={styles.primaryBtn} onPress={() => WebBrowser.openBrowserAsync('https://jouft.com/request-access')}>
                <Text style={[styles.primaryBtnText, { fontFamily: fonts.display, fontWeight: '500' }]}>Join waiting list</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.secondaryBtn} onPress={() => openAuth('sign_in')}>
                <Text style={styles.secondaryBtnText}>Log In</Text>
              </TouchableOpacity>
            </View>
          </View>
          <View style={styles.mobileAuthHeroImageWrap}>
            <Image source={{ uri: AUTH_HOME_IMAGES.hero }} style={styles.mobileAuthHeroImage} />
            <View style={styles.mobileAuthMembersCard}>
              <Text style={styles.mobileAuthMembersKicker}>MEMBER EDIT</Text>
              <Text style={styles.mobileAuthMembersTitle}>AI-priced pieces ready for value-aligned trades.</Text>
              <Text style={styles.mobileAuthMembersCount}>2,400+ curated listings</Text>
            </View>
          </View>
        </View>

        <View style={styles.authValueStrip}>
          <View style={styles.authValueItem}>
            <Text style={styles.authValueTitle}>Exclusive Access</Text>
            <Text style={styles.authValueText}>An invite-only circle for serious fashion collectors.</Text>
          </View>
          <View style={styles.authValueItem}>
            <Text style={styles.authValueTitle}>Curated Quality</Text>
            <Text style={styles.authValueText}>Listings are guided by image analysis and member review.</Text>
          </View>
          <View style={styles.authValueItem}>
            <Text style={styles.authValueTitle}>Smart Matching</Text>
            <Text style={styles.authValueText}>Discover trade opportunities around comparable value.</Text>
          </View>
          <View style={styles.authValueItem}>
            <Text style={styles.authValueTitle}>Sustainable Impact</Text>
            <Text style={styles.authValueText}>Extend item life while refreshing your closet.</Text>
          </View>
        </View>

        <View style={styles.mobileAuthSection}>
          <View style={styles.mobileAuthSectionHeader}>
            <Text style={styles.sectionEyebrow}>Browse the Closet</Text>
            <Text style={styles.mobileAuthSectionTitle}>Curated categories</Text>
          </View>
          <View style={styles.mobileAuthClosetGrid}>
            {AUTH_HOME_CATEGORIES.map(([title, meta, imageUrl]) => (
              <View key={title} style={styles.mobileAuthClosetCard}>
                <Image source={{ uri: imageUrl }} style={styles.mobileAuthClosetImage} />
                <View style={styles.mobileAuthClosetCopy}>
                  <Text style={styles.mobileAuthClosetTitle}>{title}</Text>
                  <Text style={styles.mobileAuthClosetMeta}>{meta}</Text>
                </View>
              </View>
            ))}
          </View>
          <View style={styles.mobileAuthBanner}>
            <Text style={styles.mobileAuthBannerEyebrow}>NEW THIS WEEK</Text>
            <Text style={styles.mobileAuthBannerText}>Fresh drops from Chanel, Louis Vuitton, Gucci, Prada, and more.</Text>
          </View>
        </View>

        <View style={styles.mobileAuthSection}>
          <View style={styles.mobileAuthSectionHeader}>
            <Text style={styles.sectionEyebrow}>How Jouft Works</Text>
            <Text style={styles.mobileAuthSectionTitle}>A cleaner trade flow</Text>
          </View>
          <View style={styles.mobileAuthSteps}>
            {[
              ['01', 'Upload your closet', 'Add photos and condition details for AI-assisted listing setup.'],
              ['02', 'Review the value', 'Confirm the generated details before publishing to the marketplace.'],
              ['03', 'Discover matches', 'See items from other members that align with your trade value.'],
              ['04', 'Trade with confidence', 'Accept offers and manage shipping from the trade inbox.'],
            ].map(([number, title, body]) => (
              <View key={number} style={styles.mobileAuthStepCard}>
                <Text style={styles.mobileAuthStepNumber}>{number}</Text>
                <Text style={styles.mobileAuthStepTitle}>{title}</Text>
                <Text style={styles.mobileAuthStepText}>{body}</Text>
              </View>
            ))}
          </View>
        </View>

        <View style={styles.mobileAuthSection}>
          <View style={styles.mobileAuthSectionHeader}>
            <Text style={styles.sectionEyebrow}>Contact Us</Text>
            <Text style={styles.mobileAuthSectionTitle}>JOUFT LLC</Text>
            <HelpSupport buttonStyle={styles.secondaryBtn} textStyle={styles.secondaryBtnText} />
          </View>
          <View style={styles.mobileAuthContactBlock}>
            {CONTACT_ADDRESS_LINES.map((line) => (
              <Text key={line} style={styles.mobileAuthContactText}>{line}</Text>
            ))}
            <TouchableOpacity onPress={() => Linking.openURL(`mailto:${CONTACT_EMAIL}`)}>
              <Text style={styles.mobileAuthContactLink}>{CONTACT_EMAIL}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.secondaryBtn} onPress={() => Linking.openURL(CONTACT_DIRECTIONS_URL)}>
              <Text style={styles.secondaryBtnText}>Maps and Directions</Text>
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.mobileAuthFooter}>
          <Text style={styles.mobileAuthFooterCaption}>TRADE · ELEVATE · BELONG.</Text>
          <Image source={JOUFT_LOGO_IMAGE} style={styles.mobileAuthFooterLogoImage} resizeMode="contain" accessibilityLabel="TRADE · ELEVATE · BELONG. JOUFT" />
          <Text style={styles.mobileAuthFooterText}>ABOUT · CONTACT US · FAQ · TERMS · PRIVACY</Text>
          <Text style={styles.mobileAuthFooterText}>© JOUFT LLC</Text>
        </View>

        <Modal
          visible={authPanelOpen}
          animationType="slide"
          transparent
          onRequestClose={() => setAuthPanelOpen(false)}
        >
          <SafeAreaProvider>
          <KeyboardAvoidingView
            style={styles.authModalOverlay}
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            keyboardVerticalOffset={0}
          >
            <SafeAreaView style={styles.authModalSafeArea}>
            <ScrollView
              style={styles.authModalScroll}
              contentContainerStyle={styles.authModalContent}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
            >
              <View style={[styles.authCard, styles.authModalCard]}>
                <View style={styles.authPanelHeader}>
                  <View>
                    <Text style={styles.sectionEyebrow}>Jouft Access</Text>
                    <Text style={styles.authTitle}>{authTitleForMode()}</Text>
                  </View>
                  <TouchableOpacity style={styles.secondaryBtnCompact} onPress={() => setAuthPanelOpen(false)}>
                    <Text style={styles.secondaryBtnText}>Close</Text>
                  </TouchableOpacity>
                </View>

                <TouchableOpacity
                  style={[styles.facebookBtn, oauthBusy && styles.primaryBtnDisabled]}
                  onPress={() => submitOAuth('facebook')}
                  disabled={Boolean(oauthBusy)}
                >
                  <Text style={styles.facebookBtnText}>{oauthBusy === 'facebook' ? 'Connecting...' : 'Continue with Facebook'}</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.googleBtn, oauthBusy && styles.primaryBtnDisabled]}
                  onPress={() => submitOAuth('google')}
                  disabled={Boolean(oauthBusy)}
                >
                  <Text style={styles.googleBtnText}>{oauthBusy === 'google' ? 'Connecting...' : 'Continue with Google'}</Text>
                </TouchableOpacity>

                <View style={styles.authDivider}>
                  <View style={styles.authDividerLine} />
                  <Text style={styles.authDividerText}>or</Text>
                  <View style={styles.authDividerLine} />
                </View>

                {authEntryPoint === 'request_access' ? null : (
                  <View style={styles.modeRow}>
                    <TouchableOpacity style={[styles.modeBtn, mode === 'sign_in' && styles.modeBtnActive]} onPress={() => resetAuthFlow('sign_in')}>
                      <Text style={[styles.modeBtnText, mode === 'sign_in' && styles.modeBtnTextActive]}>Sign In</Text>
                    </TouchableOpacity>
                    <TouchableOpacity style={[styles.modeBtn, mode === 'sign_up' && styles.modeBtnActive]} onPress={() => resetAuthFlow('sign_up')}>
                      <Text style={[styles.modeBtnText, mode === 'sign_up' && styles.modeBtnTextActive]}>Create Account</Text>
                    </TouchableOpacity>
                  </View>
                )}

                <Text style={styles.label}>Email</Text>
                <TextInput
                  value={email}
                  onChangeText={setEmail}
                  style={styles.input}
                  autoCapitalize="none"
                  keyboardType="email-address"
                  editable={!pendingSignInVerification && !pendingSignUpVerification}
                />
                {(pendingSignInVerification || pendingSignUpVerification || pendingPasswordReset) ? (
                  <TouchableOpacity style={styles.authLinkButton} onPress={returnToEmailEntry} disabled={busy}>
                    <Text style={styles.authLinkText}>Change email</Text>
                  </TouchableOpacity>
                ) : null}
                {mode === 'reset_password' ? (
                  <>
                    {pendingPasswordReset ? (
                      <>
                        <Text style={styles.label}>Reset Code</Text>
                        <TextInput value={verificationCode} onChangeText={setVerificationCode} style={styles.input} autoCapitalize="none" keyboardType="number-pad" />
                        <Text style={styles.label}>New Password</Text>
                        {renderPasswordInput(password, setPassword, 'new-password')}
                        {shouldShowPasswordRequirements ? renderPasswordRequirements() : null}
                      </>
                    ) : null}
                  </>
                ) : !pendingSignInVerification && !pendingSignUpVerification ? (
                  <>
                    <Text style={styles.label}>Password</Text>
                    {renderPasswordInput(password, setPassword, mode === 'sign_in' ? 'current-password' : 'new-password')}
                    {mode === 'sign_up' ? (
                      <>
                        <Text style={styles.label}>Confirm Password</Text>
                        {renderPasswordInput(confirmPassword, setConfirmPassword, 'new-password')}
                      </>
                    ) : null}
                    {shouldShowPasswordRequirements ? renderPasswordRequirements() : null}
                    {mode === 'sign_in' ? (
                      <TouchableOpacity style={styles.authLinkButton} onPress={() => resetAuthFlow('reset_password')}>
                        <Text style={styles.authLinkText}>Forgot password?</Text>
                      </TouchableOpacity>
                    ) : null}
                  </>
                ) : (
                  <>
                    <Text style={styles.label}>Verification Code</Text>
                    <TextInput value={verificationCode} onChangeText={setVerificationCode} style={styles.input} autoCapitalize="none" keyboardType="number-pad" />
                  </>
                )}

                {!!error && <Text style={styles.error}>{error}</Text>}
                {!!notice && <Text style={styles.notice}>{notice}</Text>}

                <TouchableOpacity
                  style={[styles.primaryBtn, busy && styles.primaryBtnDisabled]}
                  onPress={mode === 'reset_password' ? submitPasswordReset : (mode === 'sign_in' ? submitSignIn : submitSignUp)}
                  disabled={busy}
                >
                  <Text style={styles.primaryBtnText}>
                    {busy ? 'Please wait...' : (mode === 'reset_password' ? (pendingPasswordReset ? 'Reset Password' : 'Send Reset Code') : ((pendingSignInVerification || pendingSignUpVerification) ? 'Verify Email' : (mode === 'sign_in' ? 'Sign In' : 'Create Account')))}
                  </Text>
                </TouchableOpacity>

                {mode === 'reset_password' ? (
                  <TouchableOpacity style={styles.authLinkButton} onPress={() => resetAuthFlow('sign_in')}>
                    <Text style={styles.authLinkText}>Back to sign in</Text>
                  </TouchableOpacity>
                ) : null}

              </View>
            </ScrollView>
            </SafeAreaView>
          </KeyboardAvoidingView>
          </SafeAreaProvider>
        </Modal>
      </ScrollView>
    </SafeAreaView>
  );
}

function ClerkMobileApp() {
  const { isLoaded, isSignedIn, getToken } = useAuth();
  const { user } = useUser();
  const { signOut } = useClerk();

  if (!isLoaded) {
    return (
      <SafeAreaView style={styles.authRoot}>
        <ActivityIndicator color={theme.brand} />
      </SafeAreaView>
    );
  }

  if (!isSignedIn) return <ClerkAuthScreen />;

  const label = user?.fullName || user?.primaryEmailAddress?.emailAddress || user?.username || user?.id || 'Authenticated user';
  const clerkUserProfile = {
    id: jouftUserId(user?.id) || '',
    firstName: user?.firstName || '',
    lastName: user?.lastName || '',
    email: user?.primaryEmailAddress?.emailAddress || '',
    emailVerified: user?.primaryEmailAddress?.verification?.status === 'verified',
    publicMetadata: user?.publicMetadata || {},
    unsafeMetadata: user?.unsafeMetadata || {},
  };

  return (
    <MarketplaceMobileApp
      clerkEnabled
      getBearerToken={getToken}
      clerkUserLabel={label}
      clerkUserProfile={clerkUserProfile}
      onSignOut={() => signOut()}
      onChangePassword={({ currentPassword, newPassword }) => user.updatePassword({ currentPassword, newPassword, signOutOfOtherSessions: true })}
    />
  );
}

class RootErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { error: null };
  }

  static getDerivedStateFromError(error) {
    return { error };
  }

  render() {
    if (this.state.error) {
      return (
        <SafeAreaProvider>
          <SafeAreaView style={styles.authRoot}>
            <View style={styles.rootErrorCard}>
              <Text style={styles.authTitle}>Unable to Start</Text>
              <Text style={styles.error}>{this.state.error?.message || String(this.state.error)}</Text>
            </View>
          </SafeAreaView>
        </SafeAreaProvider>
      );
    }
    return this.props.children;
  }
}

function AppContent() {
  return (
    <SafeAreaProvider>
      {!CLERK_PUBLISHABLE_KEY ? (
        <MarketplaceMobileApp />
      ) : (
        <ClerkProvider publishableKey={CLERK_PUBLISHABLE_KEY} tokenCache={tokenCache}>
          <ClerkMobileApp />
        </ClerkProvider>
      )}
    </SafeAreaProvider>
  );
}

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
    BodoniModa_500Medium,
    BodoniModa_600SemiBold,
    BodoniModa_700Bold,
  });

  if (!fontsLoaded && !fontError) return null;
  if (fontsLoaded) applyDefaultFonts();

  return (
    <RootErrorBoundary>
      <AppContent />
    </RootErrorBoundary>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: theme.bg },
  createScreenRoot: { backgroundColor: theme.surface },
  createScreenContent: { flexGrow: 1, paddingBottom: 20 },
  createScreenSection: { flex: 1, marginHorizontal: 0, marginBottom: 0, borderWidth: 0, padding: 16 },
  mainScroll: { flex: 1 },
  content: { paddingBottom: 18 },
  profileContentWithFooter: { paddingBottom: 104 },
  tradeComposerContent: {
    flexGrow: 1,
    backgroundColor: theme.surface,
  },
  authRoot: {
    flex: 1,
    backgroundColor: theme.bg,
  },
  authScroll: {
    flex: 1,
  },
  authScrollContent: {
    paddingHorizontal: 16,
    paddingTop: 14,
    paddingBottom: 28,
    gap: 12,
  },
	  authCard: {
	    borderWidth: 1,
	    borderColor: theme.line,
	    backgroundColor: theme.surface,
	    padding: 14,
	    gap: 8,
	    borderRadius: 0,
	  },
  authModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(16, 14, 12, 0.48)',
    justifyContent: 'center',
  },
  authModalSafeArea: { flex: 1 },
  authModalScroll: {
    flex: 1,
  },
  authModalContent: {
    flexGrow: 1,
    justifyContent: 'flex-start',
    paddingHorizontal: 16,
    paddingVertical: 26,
  },
  authModalCard: {
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 12,
  },
  appAlertOverlay: {
    flex: 1,
    backgroundColor: 'rgba(16, 14, 12, 0.52)',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  imageProcessingOverlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: 'rgba(24, 18, 18, 0.58)',
  },
  imageProcessingCard: {
    width: '100%',
    maxWidth: 360,
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: theme.line,
    backgroundColor: '#fffdf9',
    paddingHorizontal: 28,
    paddingVertical: 34,
  },
  imageProcessingTitle: {
    color: theme.text,
    fontFamily: fonts.display,
    fontSize: 23,
    lineHeight: 29,
    textAlign: 'center',
  },
  imageProcessingMessage: {
    color: theme.muted,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
  },
	  appAlertCard: {
	    borderWidth: 1,
	    borderColor: 'rgba(92, 18, 28, 0.22)',
	    backgroundColor: theme.surface,
	    padding: 22,
	    gap: 10,
	    borderRadius: 0,
    shadowColor: '#000',
    shadowOpacity: 0.22,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 14,
  },
  appAlertEyebrow: {
    color: theme.muted,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 4,
    textTransform: 'uppercase',
  },
  appAlertTitle: {
    color: theme.brand,
    fontFamily: fonts.display,
    fontSize: 36,
    lineHeight: 38,
  },
  appAlertMessage: {
    color: theme.muted,
    fontSize: 16,
    lineHeight: 23,
  },
  appAlertActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
    marginTop: 8,
  },
  supportModalCard: {
    borderWidth: 1,
    borderColor: theme.line,
    backgroundColor: theme.surface,
    padding: 18,
    gap: 12,
  },
  supportModalHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  supportReasonGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  supportReasonButton: {
    borderWidth: 1,
    borderColor: theme.lineStrong,
    backgroundColor: '#fff',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  supportReasonButtonActive: {
    borderColor: theme.brand,
    backgroundColor: theme.brandSoft,
  },
  supportReasonText: {
    color: theme.text,
    fontFamily: fonts.bodySemibold,
    fontSize: 11,
  },
  supportReasonTextActive: { color: theme.brand },
  supportMessageInput: {
    minHeight: 120,
    textAlignVertical: 'top',
  },
	  rootErrorCard: {
    margin: 16,
    borderWidth: 1,
    borderColor: theme.line,
    backgroundColor: theme.surface,
    padding: 14,
    gap: 8,
	    borderRadius: 0,
	  },
  authTitle: {
    color: theme.text,
    fontSize: 30,
    lineHeight: 34,
    fontFamily: fonts.display,
  },
  mobileAuthAnnounceBar: {
    backgroundColor: theme.brand,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  mobileAuthAnnounceText: {
    color: '#fff8f2',
    textAlign: 'center',
    fontSize: 10,
    letterSpacing: 1.7,
    fontWeight: '700',
  },
  mobileAuthHero: {
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: theme.line,
    backgroundColor: theme.surface,
    borderRadius: 0,
  },
  mobileAuthTopbar: {
    paddingHorizontal: 14,
    paddingTop: 13,
    paddingBottom: 9,
    alignItems: 'flex-start',
    gap: 5,
  },
  mobileAuthLogoCaption: {
    color: theme.brand,
    fontSize: 10,
    letterSpacing: 4,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  mobileAuthLogoImage: {
    width: 255,
    height: 60,
  },
  mobileAuthMarquee: {
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: theme.line,
    paddingHorizontal: 14,
    paddingVertical: 11,
    gap: 18,
  },
  mobileAuthMarqueeText: {
    color: theme.text,
    fontSize: 10,
    letterSpacing: 2.1,
    fontWeight: '800',
  },
  mobileAuthHeroImage: {
    width: '100%',
    height: 310,
    backgroundColor: '#eee7df',
  },
  mobileAuthCopy: {
    padding: 16,
    gap: 10,
  },
  mobileAuthTitle: {
    color: theme.text,
    fontFamily: fonts.display,
    fontSize: 41,
    lineHeight: 43,
  },
  mobileAuthText: {
    color: theme.muted,
    fontSize: 14,
    lineHeight: 20,
  },
  mobileAuthHeroImageWrap: {
    paddingHorizontal: 16,
    paddingBottom: 16,
  },
  mobileAuthMembersCard: {
    marginTop: -42,
    marginHorizontal: 14,
    borderWidth: 1,
    borderColor: theme.line,
    backgroundColor: theme.surface,
    padding: 12,
    gap: 4,
  },
  mobileAuthMembersKicker: {
    color: theme.brand,
    fontSize: 9,
    letterSpacing: 1.7,
    fontWeight: '800',
  },
  mobileAuthMembersTitle: {
    color: theme.text,
    fontSize: 14,
    lineHeight: 19,
    fontWeight: '700',
  },
  mobileAuthMembersCount: {
    color: theme.muted,
    fontSize: 12,
  },
  authHeroActions: {
    gap: 9,
    marginTop: 4,
  },
  authValueStrip: {
    gap: 8,
  },
	  authValueItem: {
	    borderWidth: 1,
	    borderColor: theme.line,
	    backgroundColor: theme.surface,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  authValueTitle: {
    color: theme.brand,
    fontSize: 12,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  authValueText: {
    color: theme.muted,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  mobileAuthSection: {
    borderWidth: 1,
    borderColor: theme.line,
    backgroundColor: theme.surface,
    padding: 14,
    gap: 12,
  },
  mobileAuthSectionHeader: {
    gap: 2,
    borderBottomWidth: 1,
    borderBottomColor: theme.line,
    paddingBottom: 10,
  },
  mobileAuthSectionTitle: {
    color: theme.text,
    fontFamily: fonts.display,
    fontSize: 31,
    lineHeight: 34,
  },
  mobileAuthClosetGrid: {
    gap: 10,
  },
  mobileAuthClosetCard: {
    borderWidth: 1,
    borderColor: theme.line,
    backgroundColor: '#fff',
  },
  mobileAuthClosetImage: {
    width: '100%',
    height: 150,
    backgroundColor: '#eee7df',
  },
  mobileAuthClosetCopy: {
    padding: 11,
    gap: 2,
  },
  mobileAuthClosetTitle: {
    color: theme.text,
    fontSize: 18,
    fontWeight: '800',
  },
  mobileAuthClosetMeta: {
    color: theme.muted,
    fontSize: 12,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  mobileAuthBanner: {
    borderWidth: 1,
    borderColor: theme.brand,
    backgroundColor: theme.brandSoft,
    padding: 12,
    gap: 4,
  },
  mobileAuthBannerEyebrow: {
    color: theme.brand,
    fontSize: 10,
    letterSpacing: 1.5,
    fontWeight: '800',
  },
  mobileAuthBannerText: {
    color: theme.text,
    fontSize: 14,
    lineHeight: 19,
  },
  mobileAuthSteps: {
    gap: 10,
  },
  mobileAuthStepCard: {
    borderWidth: 1,
    borderColor: theme.line,
    backgroundColor: '#fff',
    padding: 12,
    gap: 5,
  },
  mobileAuthStepNumber: {
    color: theme.brand,
    fontSize: 11,
    letterSpacing: 1.5,
    fontWeight: '800',
  },
  mobileAuthStepTitle: {
    color: theme.text,
    fontSize: 17,
    fontWeight: '800',
  },
  mobileAuthStepText: {
    color: theme.muted,
    fontSize: 13,
    lineHeight: 18,
  },
  mobileAuthContactBlock: {
    gap: 6,
  },
  mobileAuthContactText: {
    color: theme.text,
    fontSize: 14,
    lineHeight: 19,
  },
  mobileAuthContactLink: {
    color: theme.brand,
    fontSize: 14,
    fontWeight: '800',
    textDecorationLine: 'underline',
    marginBottom: 6,
  },
  mobileAuthFooter: {
    paddingVertical: 18,
    gap: 6,
    alignItems: 'center',
  },
  mobileAuthFooterLogoImage: {
    width: 160,
    height: 38,
  },
  mobileAuthFooterCaption: {
    color: theme.brand,
    fontSize: 8,
    letterSpacing: 2.6,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  mobileAuthFooterText: {
    color: theme.muted,
    fontSize: 10,
    letterSpacing: 1.1,
    textAlign: 'center',
  },
  authPanelHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
	  facebookBtn: {
	    backgroundColor: '#1877f2',
	    borderRadius: 0,
	    paddingVertical: 13,
	    paddingHorizontal: 14,
	    alignItems: 'center',
	    minHeight: 44,
	  },
	  facebookBtnText: {
	    color: '#fff',
	    fontSize: 14,
	    fontWeight: '600',
	    letterSpacing: 0.6,
	  },
	  googleBtn: {
	    backgroundColor: theme.surface,
	    borderColor: theme.lineStrong,
	    borderRadius: 0,
	    borderWidth: 1,
	    paddingVertical: 13,
	    paddingHorizontal: 14,
	    alignItems: 'center',
	    minHeight: 44,
	    marginTop: 10,
	  },
	  googleBtnText: {
	    color: theme.text,
	    fontSize: 14,
	    fontWeight: '600',
	    letterSpacing: 0.6,
	  },
  authDivider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
  },
  authDividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: theme.line,
  },
  authDividerText: {
    color: theme.muted,
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  authLinkButton: {
    alignSelf: 'flex-start',
    paddingVertical: 6,
  },
  authLinkText: {
    color: theme.brand,
    fontSize: 13,
    fontWeight: '800',
    textDecorationLine: 'underline',
  },

  brandSubWordmark: {
    color: theme.muted,
    marginTop: -2,
    letterSpacing: 2,
    fontSize: 11,
    textTransform: 'uppercase',
    fontWeight: '500',
  },
  tabContainer: {
    flexDirection: 'row',
    gap: 8,
    borderTopWidth: 1,
    borderTopColor: theme.line,
    backgroundColor: theme.surface,
    paddingHorizontal: 10,
    paddingTop: 10,
    paddingBottom: 12,
  },
	  tabButton: {
	    flex: 1,
	    borderWidth: 1,
	    borderColor: theme.line,
	    borderRadius: 0,
    paddingHorizontal: 6,
    paddingVertical: 7,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 54,
  },
  tabButtonActive: { backgroundColor: theme.brand, borderColor: theme.brand },
  tabButtonIcon: {
    marginBottom: 2,
  },
  tabButtonText: { width: '100%', color: '#4a4139', fontSize: 10, lineHeight: 14, letterSpacing: 0, fontWeight: '600', textAlign: 'center', flexShrink: 1 },
  tabButtonTextActive: { color: '#fff' },

	  section: {
	    marginHorizontal: 16,
	    marginBottom: 12,
	    backgroundColor: theme.surface,
	    borderRadius: 0,
    borderWidth: 1,
    borderColor: theme.line,
    padding: 12,
    gap: 10,
  },
  profileDivider: {
    borderTopWidth: 1,
    borderTopColor: theme.line,
    marginTop: 6,
    paddingTop: 8,
  },
  alertPreferenceList: {
    gap: 8,
  },
	  alertPreferenceRow: {
	    borderWidth: 1,
	    borderColor: theme.line,
	    borderRadius: 0,
    backgroundColor: '#fff',
    paddingHorizontal: 10,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  alertPreferenceLabel: {
    color: '#231c16',
    fontSize: 13,
    fontWeight: '700',
  },
	  alertToggle: {
	    minWidth: 54,
	    borderWidth: 1,
	    borderColor: theme.line,
	    borderRadius: 0,
    paddingHorizontal: 10,
    paddingVertical: 7,
    alignItems: 'center',
    backgroundColor: '#fff',
  },
  alertToggleActive: {
    borderColor: theme.brand,
    backgroundColor: theme.brand,
  },
  alertToggleText: {
    color: theme.brand,
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
  },
  alertToggleTextActive: {
    color: '#fff',
  },
  profilePlanList: {
    gap: 8,
  },
	  profilePlanCard: {
	    borderWidth: 1,
	    borderColor: theme.line,
	    borderRadius: 0,
    padding: 10,
    backgroundColor: '#fff',
    gap: 3,
  },
	  profilePlanCardSelected: {
	    borderColor: theme.lineStrong,
	    backgroundColor: '#fff',
  },
  profilePlanCardActive: {
    borderColor: theme.brand,
    backgroundColor: theme.brandSoft,
  },
  profilePlanTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  profilePlanTitle: {
    color: '#231c16',
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  profilePlanActiveBadge: {
    color: '#fff',
    backgroundColor: theme.brand,
    overflow: 'hidden',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  profilePlanPrice: {
    color: theme.brand,
    fontSize: 13,
    fontWeight: '700',
  },
  profilePlanLimit: {
    color: '#645b51',
    fontSize: 11,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingBottom: 8,
    borderBottomWidth: 1,
    borderBottomColor: theme.line,
  },
  sectionEyebrow: {
    color: '#7f7468',
    fontSize: 10,
    letterSpacing: 1.6,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  sectionTitle: {
    color: theme.text,
    fontSize: 23.25,
    lineHeight: 26.25,
    fontFamily: fonts.display,
  },
	  headerAction: {
	    borderWidth: 1,
	    borderColor: theme.line,
	    borderRadius: 0,
    backgroundColor: '#fff',
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  headerActionText: { color: theme.brand, fontSize: 11, fontWeight: '700', letterSpacing: 1.1, textTransform: 'uppercase' },

  listingCard: {
    position: 'relative',
    borderWidth: 1,
    borderColor: theme.line,
    borderRadius: 0,
    overflow: 'hidden',
    backgroundColor: '#fff',
  },
  listingCardDisabled: {
    borderColor: '#d8cab8',
  },
  listingCardContentDisabled: {
    opacity: 0.3,
  },
  pendingReviewOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 5,
  },
  pendingReviewText: {
    borderWidth: 1,
    borderColor: 'rgba(90, 18, 27, 0.38)',
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    color: theme.brand,
    paddingVertical: 10,
    paddingHorizontal: 14,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 1.4,
    lineHeight: 16,
    textAlign: 'center',
    textTransform: 'uppercase',
  },
  listingImage: { width: '100%', height: 220, backgroundColor: '#ddd4ca' },
  listingPhotoArea: { position: 'relative' },
  listingMoreDropdown: { position: 'absolute', width: 200, padding: 8, backgroundColor: '#fbf8f2', borderWidth: 1, borderColor: '#d8cec5', shadowColor: '#000', shadowOpacity: .15, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 6 },
  listingMoreDropdownItem: { minHeight: 48, padding: 10, flexDirection: 'row', alignItems: 'center', gap: 12 },
  listingMoreDropdownText: { color: '#a82222', fontFamily: fonts.body, fontSize: 12, textTransform: 'uppercase', letterSpacing: 1 },
  listingImageFallback: { alignItems: 'center', justifyContent: 'center' },
  listingBody: { padding: 12, gap: 8 },
  closetMatchCount: {
    position: 'absolute',
    top: 10,
    right: 10,
    zIndex: 3,
    borderWidth: 1,
    borderColor: 'rgba(90, 18, 27, 0.34)',
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  closetMatchCountText: {
    color: theme.brand,
    fontSize: 10,
    lineHeight: 12,
    fontWeight: '700',
    letterSpacing: 1,
  },
  listingBrand: {
    color: theme.brand,
    fontSize: 11,
    lineHeight: 14,
    fontWeight: '700',
    letterSpacing: 1.4,
    textTransform: 'uppercase',
  },
  listingTitleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  listingTitle: {
    color: '#171511',
    fontSize: 18,
    lineHeight: 21,
    fontWeight: '400',
  },
  mannequinToggleRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap', paddingVertical: 6 },
  mannequinToggleLabel: { fontSize: 14, color: '#171511' },
  mannequinToggleState: { fontSize: 13, color: '#5f5a53', minWidth: 22 },
  listingByline: {
    color: '#171511',
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '800',
    letterSpacing: 2,
    textTransform: 'none',
  },
  likeButton: {
    width: 38,
    height: 38,
    borderWidth: 1,
    borderColor: '#d8c8b8',
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
  },
  likeButtonActive: {
    borderColor: theme.brand,
    backgroundColor: theme.brandSoft,
  },
  likeButtonText: {
    color: theme.brand,
    fontSize: 23,
    lineHeight: 26,
  },
  likeButtonTextActive: {
    color: theme.brand,
  },
  likeDetailButtonActive: {
    borderColor: theme.brand,
    backgroundColor: theme.brandSoft,
  },
  likeDetailButtonTextActive: {
    color: theme.brand,
  },
  likeDetailIconButton: {
    width: 54,
    minWidth: 54,
    height: 44,
    paddingHorizontal: 0,
    alignSelf: 'center',
    flexShrink: 0,
  },
  listingIconButton: {
    width: 44,
    minWidth: 44,
    height: 40,
    paddingHorizontal: 0,
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  listingMeta: {
    color: '#55606f',
    fontSize: 12,
    lineHeight: 17,
    textTransform: 'uppercase',
    letterSpacing: 1.7,
  },
  statusBadge: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: '#d8c8b8',
    backgroundColor: '#f7f0e8',
    paddingHorizontal: 9,
    height: 40,
    justifyContent: 'center',
  },
  statusBadgeFailed: {
    borderColor: 'rgba(168,34,34,0.34)',
    backgroundColor: 'rgba(168,34,34,0.08)',
  },
  statusBadgeText: {
    color: '#4a4139',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  statusBadgeTextFailed: {
    color: theme.error,
  },
  analysisFailedText: {
    borderWidth: 1,
    borderColor: 'rgba(168,34,34,0.28)',
    backgroundColor: 'rgba(168,34,34,0.08)',
    color: theme.error,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '700',
  },
  analysisProgressText: {
    borderWidth: 1,
    borderColor: 'rgba(92,25,33,0.18)',
    backgroundColor: 'rgba(92,25,33,0.06)',
    color: theme.primary,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '700',
  },
  matchesRow: {
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  matchesLabel: {
    fontSize: 11,
    color: '#111',
    fontWeight: '600',
    letterSpacing: 1.1,
    textTransform: 'uppercase',
  },
  matchThumbStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  matchThumb: {
    width: 72,
    height: 72,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(18,26,36,0.18)',
    backgroundColor: '#efe8df',
  },
  matchThumbMore: {
    color: '#7a7167',
    fontSize: 11,
    fontFamily: fonts.bold,
  },
  matchThumbEmpty: {
    color: '#7a7167',
    fontSize: 11,
  },

  offerCard: {
    backgroundColor: '#fff',
    padding: 16,
    gap: 12,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: theme.line,
  },
  offerCardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  offerCardHeaderCopy: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  offerTitle: { color: '#171511', fontSize: 18, lineHeight: 23, fontFamily: fonts.display },
  offerMeta: { color: '#574f46', fontSize: 12 },
  offerStatusBadge: {
    maxWidth: '55%',
    flexShrink: 1,
    borderWidth: 1,
    borderColor: '#d8c8b8',
    backgroundColor: '#f7f0e8',
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  offerStatusAccepted: {
    borderColor: 'rgba(20, 122, 82, 0.35)',
    backgroundColor: 'rgba(20, 122, 82, 0.08)',
  },
  offerStatusDeclined: {
    borderColor: 'rgba(168, 34, 34, 0.28)',
    backgroundColor: 'rgba(168, 34, 34, 0.06)',
  },
  offerStatusText: {
    color: theme.text,
    fontSize: 9,
    lineHeight: 12,
    fontWeight: '700',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  offerMediaRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  offerMarketplaceItem: {
    flex: 1,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: theme.line,
    overflow: 'hidden',
  },
  offerMarketplaceImageWrap: { position: 'relative' },
  offerWaitingText: { flex: 1, color: theme.muted, fontSize: 14, lineHeight: 20 },
  offerItemChip: {
    position: 'absolute', top: 10, left: 10,
    backgroundColor: 'rgba(255,255,255,0.94)',
    paddingHorizontal: 8, paddingVertical: 6,
    borderWidth: 1, borderColor: theme.line,
  },
  offerTargetPanel: {
    flex: 1,
    borderWidth: 1,
    borderColor: theme.line,
    padding: 6,
    gap: 5,
    backgroundColor: '#fff',
  },
  offerOfferedPanel: {
    width: 136,
    borderWidth: 1,
    borderColor: theme.line,
    padding: 6,
    gap: 5,
    backgroundColor: '#fff',
  },
  offerLaneLabel: {
    color: '#6c6359',
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  offerTargetImage: {
    width: '100%',
    height: 136,
    backgroundColor: '#ece7df',
  },
  offerImageFallback: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  offerThumbGrid: {
    display: 'flex',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  offerThumb: {
    width: 56,
    height: 56,
    borderWidth: 1,
    borderColor: theme.line,
    backgroundColor: '#ece7df',
  },
  offerThumbEmpty: {
    width: '100%',
    height: 56,
    borderWidth: 1,
    borderColor: theme.line,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f5f1ea',
  },
  offerThumbEmptyText: {
    color: '#7f7468',
    fontSize: 10,
  },
  offerItemTitle: {
    color: '#201c17',
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 15,
  },
  offerItemMeta: {
    color: '#6f665d',
    fontSize: 10,
    lineHeight: 13,
  },
  offerCardOpenRow: {
    minHeight: 44,
    borderTopWidth: 1,
    borderTopColor: theme.line,
    paddingTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  offerCardOpenText: {
    color: theme.brand,
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
	  offerCardWrap: {
	    borderWidth: 1,
	    borderColor: theme.line,
	    borderRadius: 0,
    overflow: 'hidden',
    backgroundColor: '#fff',
  },
  offerDetailCtaRow: {
    borderTopWidth: 1,
    borderTopColor: theme.line,
    paddingHorizontal: 10,
    paddingVertical: 8,
    alignItems: 'flex-end',
    backgroundColor: '#fff',
  },
  offerDetailOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(18, 12, 8, 0.56)',
    paddingHorizontal: 14,
    paddingVertical: 16,
    zIndex: 40,
  },
	tradeComposerScreen: {
	  paddingTop: 8,
	  paddingBottom: 24,
	},
	tradeTargetSummary: {
	  flexDirection: 'row',
	  alignItems: 'center',
	  gap: 12,
	},
	tradeTargetThumb: {
	  width: 92,
	  height: 92,
	  borderWidth: 1,
	  borderColor: theme.line,
	  backgroundColor: '#ece7df',
	},
	tradeTargetCopy: {
	  flex: 1,
	  minWidth: 0,
	  gap: 4,
	},
	tradeReviewItem: {
	  flexDirection: 'row',
	  alignItems: 'center',
	  gap: 10,
	  borderBottomWidth: 1,
	  borderBottomColor: theme.line,
	  paddingBottom: 10,
	},
	tradeReviewThumb: {
	  width: 58,
	  height: 58,
	  borderWidth: 1,
	  borderColor: theme.line,
	  backgroundColor: '#ece7df',
	},
	tradeShippingNotice: {
	  borderWidth: 1,
	  borderColor: 'rgba(90, 18, 27, 0.28)',
	  backgroundColor: 'rgba(90, 18, 27, 0.05)',
	  padding: 12,
	  gap: 5,
	},
	tradeShippingAmount: {
	  color: theme.brand,
	  fontSize: 20,
	  lineHeight: 24,
	  fontWeight: '700',
	},
	tradeComposerFooter: {
	  flexDirection: 'row',
	  alignItems: 'center',
	  gap: 12,
	  borderTopWidth: 1,
	  borderTopColor: theme.line,
	  backgroundColor: '#fff',
	  paddingHorizontal: 16,
	  paddingVertical: 12,
	},
	tradeComposerFooterCopy: {
	  flex: 1,
	  gap: 2,
	},
	tradeComposerFooterValue: {
	  color: theme.text,
	  fontSize: 16,
	  lineHeight: 20,
	  fontWeight: '700',
	},
	tradeComposerFooterButton: {
	  alignSelf: 'center',
	  justifyContent: 'center',
	  minHeight: 46,
	  minWidth: 154,
	  marginTop: 0,
	  paddingHorizontal: 16,
	},
	  offerDetailShell: {
	    flex: 1,
	    borderRadius: 0,
    borderWidth: 1,
    borderColor: theme.line,
    backgroundColor: theme.surface,
    overflow: 'hidden',
  },
  listingDetailScreen: {
    borderWidth: 1,
    borderColor: theme.line,
    backgroundColor: theme.surface,
  },
  marketplaceDetailOverlay: {
    position: 'absolute', top: 0, right: 0, bottom: 0, left: 0,
    zIndex: 200, elevation: 20, backgroundColor: theme.surface,
  },
  marketplaceDetailScreen: { flex: 1, backgroundColor: theme.surface },
  marketplaceDetailFooter: {
    paddingHorizontal: 16, paddingVertical: 12, gap: 8,
    borderTopWidth: 1, borderTopColor: theme.line, backgroundColor: theme.surface,
  },
  offerDetailHead: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: theme.line,
    backgroundColor: '#f7f1e8',
  },
  offerDetailTitleWrap: {
    flex: 1,
    minWidth: 0,
    paddingRight: 8,
    gap: 8,
  },
  offerDetailEyebrow: { lineHeight: 16, paddingTop: 2 },
  offerDetailBackButton: {
    flexShrink: 0,
    minWidth: 68,
  },
  offerDetailTitle: {
    color: '#1c1713',
    fontSize: 20,
    lineHeight: 28,
    fontFamily: fonts.display,
  },
  offerDetailBody: {
    padding: 12,
    gap: 10,
  },
  offerDetailPanel: {
    borderWidth: 1,
    borderColor: theme.line,
    backgroundColor: '#fff',
    padding: 10,
    gap: 8,
  },
  offerExchangeTarget: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  offerExchangeTargetImage: {
    width: 104,
    height: 104,
    borderWidth: 1,
    borderColor: theme.line,
    backgroundColor: '#ece7df',
  },
  offerChoiceHeading: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
  },
  offerChoiceCount: {
    minWidth: 28,
    height: 28,
    borderWidth: 1,
    borderColor: theme.line,
    color: theme.brand,
    fontSize: 12,
    lineHeight: 26,
    fontWeight: '700',
    textAlign: 'center',
  },
  offerChoiceList: {
    gap: 14,
  },
  offerChoiceCard: {
    width: '100%',
    borderWidth: 1,
    borderColor: theme.line,
    backgroundColor: '#fff',
    overflow: 'hidden',
  },
  offerChoiceCardActive: {
    borderColor: theme.brand,
    backgroundColor: theme.brandSoft,
  },
  offerChoiceCarousel: {
    position: 'relative',
    width: '100%',
    backgroundColor: '#f1eee9',
  },
  offerChoiceImage: {
    height: 270,
    backgroundColor: '#ece7df',
  },
  offerChoiceImageCount: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    minWidth: 48,
    paddingHorizontal: 9,
    paddingVertical: 5,
    backgroundColor: 'rgba(20, 17, 15, 0.76)',
    alignItems: 'center',
  },
  offerChoiceImageCountText: {
    color: '#fff',
    fontSize: 12,
    lineHeight: 15,
    fontWeight: '700',
  },
  offerChoiceDetails: {
    padding: 14,
    gap: 8,
  },
  offerChoiceIdentityRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  offerChoiceSelectedBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.brand,
  },
  offerChoiceTitle: {
    color: theme.text,
    fontSize: 18,
    lineHeight: 23,
    fontWeight: '500',
  },
  offerChoiceDescription: {
    color: theme.muted,
    fontSize: 14,
    lineHeight: 20,
  },
  offerChoiceSelectButton: {
    width: '100%',
    justifyContent: 'center',
    marginTop: 4,
  },
  offerShippingSummary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: 'rgba(90, 18, 27, 0.24)',
    backgroundColor: 'rgba(90, 18, 27, 0.05)',
    padding: 12,
  },
  offerShippingAmount: {
    color: theme.brand,
    fontSize: 20,
    lineHeight: 24,
    fontWeight: '700',
  },
  offerPersistentFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: theme.line,
    backgroundColor: '#fff',
  },
  offerPersistentSummary: {
    flex: 1,
    minWidth: 0,
  },
  offerPersistentAmount: {
    color: theme.brand,
    fontSize: 18,
    lineHeight: 22,
    fontWeight: '700',
  },
  offerPersistentSelection: {
    color: theme.muted,
    fontSize: 12,
    lineHeight: 16,
    marginTop: 2,
  },
  offerPersistentActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  offerPersistentButton: {
    minWidth: 82,
    justifyContent: 'center',
  },
  offerPersistentAcceptButton: {
    minWidth: 124,
    justifyContent: 'center',
  },
  offerDetailHero: {
    width: '100%',
    height: 240,
    borderWidth: 1,
    borderColor: theme.line,
    backgroundColor: '#ece7df',
  },
  listingDetailGalleryStack: {
    gap: 8,
  },
  listingDetailMatchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 10,
  },
  listingDetailSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  listingDetailSummaryCopy: {
    flex: 1,
    minWidth: 0,
    gap: 8,
  },
  listingDetailActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flexWrap: 'wrap',
  },
  listingDetailGalleryImageFull: {
    width: '100%',
    height: 260,
    borderWidth: 1,
    borderColor: theme.line,
    backgroundColor: '#ece7df',
  },
  galleryModalRoot: {
    flex: 1,
    backgroundColor: '#0d0b0a',
  },
  galleryModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 10,
    zIndex: 2,
  },
  galleryModalCount: {
    color: '#fff',
    fontSize: 14,
    lineHeight: 18,
    fontWeight: '700',
  },
  galleryModalCloseButton: {
    minWidth: 92,
    minHeight: 44,
    justifyContent: 'center',
  },
  galleryModalCarousel: {
    flex: 1,
  },
  galleryModalSlide: {
    flexShrink: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  galleryModalImage: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  galleryCarouselControls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', padding: 12 },
  galleryCarouselArrow: { minWidth: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  offerDetailThumbRow: {
    gap: 8,
  },
  offerDetailThumb: {
    width: 70,
    height: 70,
    borderWidth: 1,
    borderColor: theme.line,
    backgroundColor: '#ece7df',
  },
  offerDetailListingCard: {
    borderWidth: 1,
    borderColor: theme.line,
    backgroundColor: '#fff',
    padding: 8,
    gap: 7,
  },
  offerDetailListingImage: {
    width: '100%',
    height: 182,
    borderWidth: 1,
    borderColor: theme.line,
    backgroundColor: '#ece7df',
  },
  offerDetailItemTitle: {
    color: '#191510',
    fontSize: 16,
    lineHeight: 20,
    fontFamily: fonts.display,
  },
  offerDetailItemMeta: {
    color: '#5c5349',
    fontSize: 11,
    lineHeight: 14,
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  offerDetailMessage: {
    color: '#3f382f',
    fontSize: 14,
    lineHeight: 20,
  },
  offerActions: {
    borderTopWidth: 1,
    borderTopColor: theme.line,
    padding: 10,
    gap: 8,
  },
	  profileAddressCard: {
	    borderWidth: 1,
	    borderColor: theme.line,
	    borderRadius: 0,
    padding: 9,
    gap: 6,
    backgroundColor: '#fff',
  },
	  profilePaymentCard: {
	    borderWidth: 1,
	    borderColor: theme.line,
	    borderRadius: 0,
    padding: 10,
    gap: 7,
    backgroundColor: '#fff',
  },
  profilePaymentCardSelected: {
    borderColor: theme.brand,
    backgroundColor: theme.brandSoft,
  },
	  profileLegalCard: {
	    borderWidth: 1,
	    borderColor: theme.line,
	    borderRadius: 0,
    padding: 10,
    gap: 7,
    backgroundColor: '#fff',
  },
  profileLegalText: {
    color: '#423935',
    fontSize: 13,
    lineHeight: 19,
  },
  profileLegalLink: {
    color: theme.brand,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '700',
  },
  profileLegalActions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  profileSignOutFooter: {
    borderTopWidth: 1,
    borderTopColor: theme.line,
    marginTop: 12,
    paddingTop: 12,
  },
  profileSectionGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  profileSecurityIdentity: {
    borderWidth: 1,
    borderColor: theme.line,
    padding: 12,
    marginBottom: 12,
    gap: 4,
  },
  profileVerifiedText: {
    color: '#25633b',
    fontSize: 11,
    fontWeight: '700',
  },
  profileVerificationPendingText: {
    color: '#9a6700',
    fontSize: 11,
    fontWeight: '700',
  },
  profileSectionButton: {
    width: '48%',
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderWidth: 1,
    borderColor: theme.line,
    backgroundColor: '#fff',
    paddingHorizontal: 8,
    paddingVertical: 9,
  },
  profileAddressRow: {
    flexDirection: 'row',
    gap: 8,
  },
  profileAddressSummary: {
    color: theme.muted,
    fontSize: 13,
    lineHeight: 19,
  },
  addressInputRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 8,
  },
  addressInput: {
    flex: 1,
    marginBottom: 0,
  },
  addressLocateButton: {
    width: 50,
    minHeight: 50,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: theme.line,
    backgroundColor: '#fff',
  },
  addressLocateButtonActive: {
    borderColor: theme.brand,
    backgroundColor: theme.brand,
  },
  addressSuggestionList: {
    gap: 6,
  },
	  addressSuggestionCard: {
	    borderWidth: 1,
	    borderColor: theme.line,
	    borderRadius: 0,
	    backgroundColor: '#fff',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  addressSuggestionText: {
    color: '#342b24',
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '700',
  },
  addressActionRow: {
    flexDirection: 'row',
    gap: 6,
  },
  addressRow: {
    gap: 8,
    paddingVertical: 2,
  },
	  addressChip: {
	    borderWidth: 1,
	    borderColor: theme.line,
	    borderRadius: 0,
    paddingHorizontal: 10,
    paddingVertical: 7,
    backgroundColor: '#fff',
	    minWidth: 220,
	    maxWidth: 280,
  },
  addressChipActive: {
    borderColor: theme.brand,
    backgroundColor: theme.brandSoft,
  },
  addressChipText: {
    color: '#4d4339',
    fontWeight: '700',
    fontSize: 10,
    letterSpacing: 1.1,
  },
  addressChipTextActive: { color: theme.brand },
  addressChipSubText: {
    color: '#6f665d',
    fontSize: 11,
    lineHeight: 16,
    marginTop: 2,
  },
  addressChipSubTextActive: { color: theme.brand },
  labelBlock: {
    borderTopWidth: 1,
    borderTopColor: theme.line,
    padding: 10,
    gap: 8,
  },
  labelBlockHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
	  shipmentCard: {
	    borderWidth: 1,
	    borderColor: theme.line,
	    borderRadius: 0,
    padding: 9,
    gap: 3,
    backgroundColor: '#fff',
  },
  shipmentTitle: {
    color: '#2a2119',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  shipmentMeta: {
    color: '#6f665d',
    fontSize: 11,
  },

  stepRow: { flexDirection: 'row', gap: 8 },
  stepPill: {
    width: 34,
    height: 34,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#d8cbbd',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
  },
  stepPillActive: { backgroundColor: theme.brand, borderColor: theme.brand },
  stepPillText: { color: '#524941', fontWeight: '600' },
  stepPillTextActive: { color: '#fff' },
	createFormGroup: {
	  borderTopWidth: 1,
	  borderTopColor: theme.line,
	  paddingTop: 14,
	  gap: 12,
	},
	createGroupHeader: {
	  flexDirection: 'row',
	  alignItems: 'flex-start',
	  gap: 10,
	},
	createStepNumber: {
	  width: 28,
	  height: 28,
	  alignItems: 'center',
	  justifyContent: 'center',
	  backgroundColor: theme.brand,
	},
	createStepNumberText: {
	  color: '#fff',
	  fontSize: 13,
	  fontWeight: '800',
	},
	createGroupTitle: {
	  color: theme.text,
	  fontSize: 18,
	  lineHeight: 22,
	  fontWeight: '700',
	},
	createPhotoCount: {
	  color: theme.brand,
	  fontSize: 12,
	  lineHeight: 28,
	  fontWeight: '800',
	},
	createPhotoEmpty: {
	  minHeight: 150,
	  alignItems: 'center',
	  justifyContent: 'center',
	  gap: 7,
	  borderWidth: 1,
	  borderStyle: 'dashed',
	  borderColor: 'rgba(90, 18, 27, 0.4)',
	  backgroundColor: '#faf8f4',
	  padding: 18,
	},
	createPhotoEmptyTitle: {
	  color: theme.text,
	  fontSize: 15,
	  fontWeight: '700',
	  textAlign: 'center',
	},
	createImageGrid: {
	  flexDirection: 'row',
	  flexWrap: 'wrap',
	  gap: 10,
	},
	createImageTile: {
	  position: 'relative',
	  width: '48%',
	  borderWidth: 1,
	  borderColor: theme.line,
	  backgroundColor: '#fff',
	  overflow: 'hidden',
	},
	createImageThumb: {
	  width: '100%',
	  height: 150,
	  backgroundColor: '#ece7df',
	},
	createImageNumber: {
	  position: 'absolute',
	  top: 8,
	  left: 8,
	  width: 24,
	  height: 24,
	  color: '#fff',
	  backgroundColor: 'rgba(20, 17, 15, 0.76)',
	  fontSize: 12,
	  lineHeight: 24,
	  fontWeight: '800',
	  textAlign: 'center',
	},
	createImageRoleBadge: {
	  position: 'absolute',
	  left: 8,
	  right: 8,
	  bottom: 50,
	  color: '#fff',
	  backgroundColor: 'rgba(90, 18, 27, 0.9)',
	  paddingHorizontal: 7,
	  paddingVertical: 5,
	  fontSize: 10,
	  fontWeight: '800',
	  textTransform: 'uppercase',
	  textAlign: 'center',
	},
	createImageActions: {
	  minHeight: 42,
	  flexDirection: 'row',
	  alignItems: 'center',
	  justifyContent: 'space-between',
	  borderTopWidth: 1,
	  borderTopColor: theme.line,
	},
	createImageAction: {
	  flex: 1,
	  minHeight: 42,
	  flexDirection: 'row',
	  alignItems: 'center',
	  gap: 6,
	  paddingHorizontal: 9,
	},
	createImageActionText: {
	  color: theme.text,
	  fontSize: 10,
	  fontWeight: '700',
	  textTransform: 'uppercase',
	},
	createImageRemoveButton: {
	  width: 42,
	  minHeight: 42,
	  alignItems: 'center',
	  justifyContent: 'center',
	  borderLeftWidth: 1,
	  borderLeftColor: theme.line,
	},
	createButtonContent: {
	  flexDirection: 'row',
	  alignItems: 'center',
	  justifyContent: 'center',
	  gap: 8,
	},
	createPhotoCheckPanel: {
	  borderWidth: 1,
	  borderColor: theme.line,
	  backgroundColor: '#faf8f4',
	  padding: 12,
	  gap: 9,
	},
  listingAssistantPanel: {
    borderWidth: 1,
    borderColor: theme.line,
    backgroundColor: '#f8f7f5',
  },
  createModeRow: {
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: theme.line,
    marginBottom: 14,
  },
  createModeButton: {
    flex: 1,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fffdf9',
  },
  listingChatPhotos: {
    padding: 12,
    borderTopWidth: 1,
    borderTopColor: theme.line,
    gap: 10,
  },
  listingChatHeader: { minHeight: 62, paddingHorizontal: 14, paddingVertical: 11, flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fff', borderBottomWidth: 1, borderBottomColor: theme.line },
  listingChatAvatar: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.brand },
  listingChatAvatarText: { color: '#fff', fontFamily: fonts.display, fontSize: 14 },
  listingChatAssistantTurn: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  listingChatUserTurn: { justifyContent: 'flex-end' },
  listingChatAssistantBubble: { maxWidth: '84%', paddingHorizontal: 11, paddingVertical: 10, gap: 9, borderWidth: 1, borderColor: theme.line, backgroundColor: '#fff' },
  listingChatPhotoButton: { minHeight: 42, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: theme.line, backgroundColor: '#fff' },
  listingChatQuickReplies: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  listingChatQuickReply: { minHeight: 38, justifyContent: 'center', paddingHorizontal: 10, borderWidth: 1, borderColor: theme.brand, backgroundColor: '#fff' },
  listingChatQuickReplyText: { color: theme.brand, fontFamily: fonts.bodyBold, fontSize: 11 },
  listingChatUserPhotos: { marginLeft: 38 },
  listingChatPhotoRow: { gap: 9 },
  listingChatPhotoTile: { width: 116, position: 'relative' },
  listingChatPhoto: { width: 116, height: 116, backgroundColor: '#eee' },
  listingChatPhotoRole: { marginTop: 4, color: '#62584f', fontFamily: fonts.body, fontSize: 11 },
  listingChatPhotoRemove: { position: 'absolute', top: 5, right: 5, width: 30, height: 30, alignItems: 'center', justifyContent: 'center', backgroundColor: '#fff' },
  listingChatGuidance: { maxWidth: '84%', borderWidth: 1, borderColor: theme.line, backgroundColor: '#fff', paddingHorizontal: 12, paddingVertical: 10, gap: 4 },
  listingChatGuidanceTitle: { color: theme.text, fontFamily: fonts.bodyBold, fontSize: 12 },
  listingChatGuidanceText: { color: '#3b3029', fontFamily: fonts.body, fontSize: 12, lineHeight: 18 },
  listingChatCaptured: { maxWidth: '84%', borderWidth: 1, borderColor: theme.line, backgroundColor: '#fff', padding: 11, gap: 3 },
  listingChatWorkflowCard: { marginLeft: 38, padding: 12, gap: 10, borderWidth: 1, borderColor: theme.line, backgroundColor: '#fff' },
  listingChatAnalyzing: { flexDirection: 'row', alignItems: 'center' },
  listingChatActionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  listingChatResult: { marginLeft: 38, padding: 11, flexDirection: 'row', gap: 11, borderWidth: 1, borderColor: theme.line, backgroundColor: '#fff' },
  listingChatResultImage: { width: 92, height: 112, backgroundColor: '#eee' },
  listingChatMatchRow: { flexDirection: 'row', gap: 9, alignItems: 'center', paddingTop: 8, borderTopWidth: 1, borderTopColor: theme.line },
  listingChatMatchImage: { width: 64, height: 72, backgroundColor: '#eee' },
  listingAssistantToggle: {
    minHeight: 62,
    paddingHorizontal: 14,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  listingAssistantTitle: {
    color: theme.text,
    fontFamily: fonts.bodyBold,
    fontSize: 14,
  },
  listingAssistantSubtitle: {
    color: '#756b61',
    fontFamily: fonts.body,
    fontSize: 12,
    marginTop: 2,
  },
  listingAssistantBody: {
    borderTopWidth: 1,
    borderTopColor: theme.line,
    padding: 12,
    gap: 9,
  },
  listingAssistantWelcome: {
    color: '#5f554b',
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
  },
  listingAssistantMessage: {
    alignSelf: 'flex-start',
    maxWidth: '88%',
    borderWidth: 1,
    borderColor: theme.line,
    backgroundColor: '#f4efe8',
    paddingHorizontal: 11,
    paddingVertical: 9,
    gap: 8,
  },
  listingAssistantUserMessage: {
    alignSelf: 'flex-end',
    borderColor: theme.brand,
    backgroundColor: theme.brand,
  },
  listingAssistantMessageText: {
    color: theme.text,
    fontFamily: fonts.body,
    fontSize: 13,
    lineHeight: 19,
  },
  listingAssistantUserMessageText: { color: '#fff' },
  listingChatSelectedLabel: {
    marginTop: 4,
    color: 'rgba(255,255,255,0.78)',
    fontSize: 10,
    fontFamily: fonts.bodyBold,
    textTransform: 'uppercase',
  },
  listingAssistantApply: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderColor: theme.brand,
    paddingHorizontal: 9,
    paddingVertical: 7,
    backgroundColor: '#fff',
  },
  listingAssistantApplyText: {
    color: theme.brand,
    fontFamily: fonts.bodyBold,
    fontSize: 10,
    textTransform: 'uppercase',
  },
  listingAssistantBusy: { alignSelf: 'flex-start', marginVertical: 4 },
  listingAssistantError: { color: theme.error, fontFamily: fonts.bodyBold, fontSize: 12 },
  listingAssistantComposer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  listingAssistantInput: {
    flex: 1,
    minHeight: 62,
    maxHeight: 120,
    textAlignVertical: 'top',
  },
  listingAssistantSend: {
    width: 46,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.brand,
  },
	createPhotoCheckHeader: {
	  flexDirection: 'row',
	  alignItems: 'center',
	  justifyContent: 'space-between',
	},
  createPhotoCheckTitle: {
    color: '#6c6359',
    fontSize: 11,
    lineHeight: 16,
    fontFamily: fonts.bodyBold,
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
	createGuidanceBlock: {
	  gap: 5,
	},
	createGuidanceRequired: {
	  color: '#b42318',
	  fontSize: 11,
	  lineHeight: 16,
	  fontFamily: fonts.bodyBold,
	  letterSpacing: 1,
	  textTransform: 'uppercase',
	},
	createGuidanceRecommended: {
	  color: theme.brand,
	  fontSize: 11,
	  lineHeight: 16,
	  fontFamily: fonts.bodyBold,
	  letterSpacing: 1,
	  textTransform: 'uppercase',
	},
	createGuidanceText: {
	  color: theme.text,
	  fontSize: 14,
	  lineHeight: 20,
	  fontFamily: fonts.body,
	},
	createPhotoCheckCategory: {
	  color: theme.brand,
	  fontSize: 14,
	  lineHeight: 20,
	  fontFamily: fonts.bodySemibold,
	},
	createPhotoCheckSuccess: {
	  color: '#167552',
	  fontSize: 14,
	  lineHeight: 20,
	  fontFamily: fonts.bodySemibold,
	},
	createOptionGrid: {
	  flexDirection: 'row',
	  flexWrap: 'wrap',
	  gap: 8,
	},
	createOptionButton: {
	  width: '48%',
	  minHeight: 54,
	  flexDirection: 'row',
	  alignItems: 'center',
	  justifyContent: 'center',
	  gap: 8,
	  borderWidth: 1,
	  borderColor: theme.line,
	  backgroundColor: '#fff',
	},
	createConditionRow: {
	  flexDirection: 'row',
	  gap: 8,
	},
	createConditionButton: {
	  flex: 1,
	  minHeight: 50,
	  alignItems: 'center',
	  justifyContent: 'center',
	  borderWidth: 1,
	  borderColor: theme.line,
	  backgroundColor: '#fff',
	  paddingHorizontal: 4,
	},
	createListingFooter: {
	  flexDirection: 'row',
	  alignItems: 'center',
	  gap: 12,
	  paddingHorizontal: 16,
	  paddingVertical: 11,
	  borderTopWidth: 1,
	  borderTopColor: theme.line,
	  backgroundColor: '#fff',
	},
  profileSaveFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderTopWidth: 1,
    borderTopColor: theme.line,
    backgroundColor: '#fff',
  },
  stackedActionFooter: { flexDirection: 'column', alignItems: 'stretch', gap: 8 },
  stackedFooterCopy: { flex: 0, width: '100%' },
  stackedFooterButton: { width: '100%', alignSelf: 'stretch', minWidth: 0 },
  stackedFooterActions: { width: '100%', flexWrap: 'wrap' },
  profileSaveFooterButton: {
    minWidth: 126,
    minHeight: 44,
    marginTop: 0,
    justifyContent: 'center',
  },
	createListingFooterCopy: {
	  flex: 1,
	  minWidth: 0,
	},
	createListingFooterStatus: {
	  color: theme.muted,
	  fontSize: 12,
	  lineHeight: 16,
	},
	createListingFooterButton: {
	  minWidth: 136,
	  minHeight: 44,
	  marginTop: 0,
	  justifyContent: 'center',
	},
	  editImagePanel: {
	    borderWidth: 1,
	    borderColor: theme.line,
	    borderRadius: 0,
    padding: 10,
    gap: 10,
    backgroundColor: '#fff',
  },
  editImageGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  editImageTile: {
    width: '31%',
    minWidth: 88,
    borderWidth: 1,
    borderColor: theme.line,
    backgroundColor: '#f5f1ea',
    overflow: 'hidden',
  },
  editImageTileHero: {
    borderColor: theme.brand,
    borderWidth: 2,
  },
  editImageThumb: {
    width: '100%',
    height: 96,
    backgroundColor: '#ece7df',
  },
  editImageRemove: {
    paddingVertical: 7,
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: theme.line,
    backgroundColor: '#fff',
  },
  editImageRemoveText: {
    color: '#6b4a36',
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
  },
  editImageHeroButton: {
    paddingVertical: 7,
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: theme.line,
    backgroundColor: '#fffaf4',
  },
  editImageHeroButtonText: {
    color: theme.brand,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.7,
    textTransform: 'uppercase',
  },
  editImageBadge: {
    position: 'absolute',
    top: 5,
    left: 5,
    paddingHorizontal: 6,
    paddingVertical: 3,
    backgroundColor: 'rgba(32, 28, 23, 0.78)',
    color: '#fff',
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  editImageHeroBadge: {
    position: 'absolute',
    top: 5,
    right: 5,
    paddingHorizontal: 6,
    paddingVertical: 3,
    backgroundColor: theme.brand,
    color: '#fff',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },

  label: { fontSize: 12, lineHeight: 18, color: '#6c6359', fontWeight: '600', letterSpacing: 0.2 },
	  input: {
	    borderWidth: 1,
	    borderColor: 'rgba(31, 26, 23, 0.18)',
	    borderRadius: 0,
	    minHeight: 44,
	    paddingHorizontal: 12,
	    paddingVertical: 10,
	    backgroundColor: '#fff',
	    color: '#1c1917',
	    fontSize: 15,
	    fontWeight: '500',
	  },
  passwordInputWrap: {
    position: 'relative',
    justifyContent: 'center',
  },
  passwordInput: {
    paddingRight: 76,
  },
  passwordVisibilityButton: {
    position: 'absolute',
    right: 10,
    top: 0,
    bottom: 0,
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  passwordVisibilityText: {
    color: theme.brand,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  passwordRequirements: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: -2,
  },
  passwordRequirement: {
    borderWidth: 1,
    borderColor: theme.line,
    color: theme.muted,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.4,
    paddingHorizontal: 7,
    paddingVertical: 5,
    textTransform: 'uppercase',
  },
  passwordRequirementMet: {
    borderColor: 'rgba(22, 117, 82, 0.28)',
    color: '#167552',
    backgroundColor: 'rgba(22, 117, 82, 0.06)',
  },
  multiInput: { minHeight: 74, textAlignVertical: 'top' },

  modeRow: { flexDirection: 'row', gap: 8, marginVertical: 2 },
	  modeBtn: {
    flexShrink: 1,
    justifyContent: 'center',
	    flex: 1,
	    borderWidth: 1,
	    borderColor: theme.line,
	    borderRadius: 0,
	    minHeight: 44,
	    paddingVertical: 10,
	    alignItems: 'center',
	    backgroundColor: '#fff',
	    justifyContent: 'center',
	  },
	  modeBtnActive: { borderColor: theme.brand, backgroundColor: theme.brand },
	  modeBtnText: { color: theme.text, fontWeight: '600', fontSize: 12, lineHeight: 18, textAlign: 'center', letterSpacing: 0.1, flexShrink: 1 },
	  modeBtnTextActive: { color: '#fff' },

	  primaryBtn: {
    flexShrink: 1,
    justifyContent: 'center',
	    backgroundColor: '#111',
	    borderRadius: 0,
	    borderWidth: 1,
	    borderColor: theme.lineStrong,
	    minHeight: 44,
	    paddingVertical: 11,
    paddingHorizontal: 14,
    alignItems: 'center',
	  },
	  primaryBtnText: { color: '#fff', fontWeight: '600', letterSpacing: 0.2, fontSize: 13, lineHeight: 19, textAlign: 'center', flexShrink: 1 },
	  secondaryBtn: {
    flexShrink: 1,
    justifyContent: 'center',
	    borderRadius: 0,
	    borderWidth: 1,
	    borderColor: theme.line,
	    minHeight: 44,
    paddingVertical: 11,
    paddingHorizontal: 14,
    alignItems: 'center',
    backgroundColor: '#fff',
  },
	  primaryBtnCompact: {
    minHeight: 44,
    justifyContent: 'center',
    maxWidth: '100%',
	    alignSelf: 'flex-start',
	    marginTop: 6,
	    backgroundColor: '#111',
	    borderRadius: 0,
	    borderWidth: 1,
	    borderColor: theme.lineStrong,
	    paddingVertical: 8,
    paddingHorizontal: 10,
    alignItems: 'center',
  },
  primaryBtnDisabled: {
    opacity: 0.5,
  },
	  secondaryBtnCompact: {
    minHeight: 44,
    justifyContent: 'center',
    maxWidth: '100%',
	    borderRadius: 0,
	    borderWidth: 1,
	    borderColor: theme.line,
	    paddingVertical: 7,
    paddingHorizontal: 9,
    alignItems: 'center',
    backgroundColor: '#fff',
  },
	  paginationLoader: {
	    marginVertical: 20,
	  },
  dangerBtnCompact: {
    borderColor: '#b42318',
  },
  dangerBtnText: {
    color: '#b42318',
  },
  listingActionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    marginTop: 6,
  },
  listingSocialActions: { flexDirection: 'row', gap: 6 },
  listingSocialCircle: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: theme.lineStrong, alignItems: 'center', justifyContent: 'center', backgroundColor: theme.surface },
  listingTextButton: {
    minHeight: 40,
    justifyContent: 'center',
  },
  shareIconButton: {
    width: 42,
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: 0,
  },
	  secondaryBtnText: { color: theme.text, fontWeight: '600', letterSpacing: 0.1, fontSize: 12, lineHeight: 18, textAlign: 'center', flexShrink: 1 },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 },
  tradeCandidateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderColor: theme.line,
    padding: 10,
    minHeight: 132,
    backgroundColor: '#fff',
  },
  tradeCandidateRowActive: {
    borderColor: theme.brand,
    backgroundColor: theme.brandSoft,
  },
  tradeCandidateThumb: {
    width: 112,
    height: 112,
    borderWidth: 1,
    borderColor: theme.line,
    backgroundColor: '#ece7df',
  },
  tradeCandidateCopy: {
    flex: 1,
    minWidth: 0,
    gap: 5,
  },
  tradeCandidateBrand: {
    color: theme.brand,
    fontSize: 10,
    lineHeight: 13,
    fontWeight: '700',
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  tradeCandidateTitle: {
    color: theme.text,
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '500',
  },
  tradeCandidateMeta: {
    color: theme.muted,
    fontSize: 11,
    lineHeight: 16,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  tradeCheck: {
    width: 24,
    height: 24,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#c7b8a6',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
  },
  tradeCheckActive: {
    borderColor: theme.brand,
    backgroundColor: theme.brand,
  },
  tradeCheckText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 12,
  },
  tradeCheckTextActive: {
    color: '#fff',
  },

  filterRow: { gap: 8 },
	marketplaceFilterRow: {
	  flexDirection: 'row',
	  gap: 8,
	  marginBottom: 12,
	},
	  filterButton: {
	    borderWidth: 1,
	    borderColor: theme.line,
	    borderRadius: 0,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: '#fff',
  },
  filterButtonActive: { backgroundColor: theme.brand, borderColor: theme.brand },
  filterButtonText: { color: '#4d4339', fontWeight: '700', fontSize: 11, textTransform: 'uppercase', letterSpacing: 1.2 },
  filterButtonTextActive: { color: '#fff' },
  tagChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
	  tagChip: {
	    borderWidth: 1,
	    borderColor: theme.line,
	    borderRadius: 0,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: '#fff',
  },
	  tagChipActive: {
	    borderColor: theme.brand,
	    backgroundColor: theme.brand,
  },
  sizeChartChip: {
    borderColor: theme.brand,
    backgroundColor: '#fffaf4',
  },
	  tagChipText: {
	    color: theme.text,
	    fontWeight: '600',
    fontSize: 11,
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
	  tagChipTextActive: {
	    color: '#fff',
	  },

  helperText: { color: '#756b61' },
  loadingState: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 28,
  },
  loadingText: {
    color: '#7a7167',
    fontWeight: '700',
    textAlign: 'center',
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 28,
  },
  emptyTitle: {
    color: theme.text,
    fontSize: 18,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptyText: { color: '#7a7167', textAlign: 'center', paddingVertical: 10 },
  appAssistantLauncherRow: { height: 62 },
  appAssistantLauncher: {
    position: 'absolute',
    right: 18,
    bottom: 12,
    zIndex: 40,
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.brand,
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 5 },
    elevation: 6,
  },
  appAssistantLogoJ: { width: 14.03, height: 28, overflow: 'hidden' },
  appAssistantLogoImage: { position: 'absolute', width: 130.11, height: 30.66, left: -0.56, top: -1.79, tintColor: '#fff' },
  chatLogoJ: { width: 10.02, height: 20 },
  chatLogoImage: { width: 92.94, height: 21.9, left: -0.4, top: -1.28 },
  appAssistantRoot: { flex: 1, backgroundColor: theme.surface },
  appAssistantHeader: { minHeight: 68, paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: theme.line, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  appAssistantTitle: { color: theme.text, fontFamily: fonts.bodyBold, fontSize: 17, marginTop: 3 },
  appAssistantTranscript: { flex: 1 },
  appAssistantTranscriptContent: { padding: 16, gap: 14 },
  appAssistantListingFlow: { gap: 14 },
  appAssistantTurn: { flexDirection: 'row', alignItems: 'flex-start', gap: 9 },
  appAssistantUserTurn: { justifyContent: 'flex-end' },
  appAssistantBubble: { maxWidth: '88%', padding: 12, borderWidth: 1, borderColor: theme.line, backgroundColor: '#fff' },
  appAssistantUserBubble: { backgroundColor: theme.brand, borderColor: theme.brand },
  appAssistantResultRow: { flexDirection: 'row', gap: 10, paddingTop: 10, marginTop: 10, borderTopWidth: 1, borderTopColor: theme.line },
  appAssistantResultImage: { width: 62, height: 62, resizeMode: 'cover', backgroundColor: theme.panel },
  appAssistantStatusRow: { gap: 3, paddingTop: 10, marginTop: 10, borderTopWidth: 1, borderTopColor: theme.line },
  appAssistantComposer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 12, borderTopWidth: 1, borderTopColor: theme.line, backgroundColor: '#fff' },
  appAssistantInput: { flex: 1, minHeight: 48, maxHeight: 110, textAlignVertical: 'top' },
  error: { color: theme.error, fontWeight: '700', marginHorizontal: 16, marginBottom: 6 },
  notice: { color: theme.success, fontWeight: '700', marginHorizontal: 16, marginBottom: 6 },
});
