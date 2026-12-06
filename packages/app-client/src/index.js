/**
 * @typedef {import("./types.js").ApiClientOptions} ApiClientOptions
 * @typedef {import("./types.js").AuthContext} AuthContext
 */

function normalizeBaseUrl(apiBaseUrl) {
  return String(apiBaseUrl || "").replace(/\/$/, "");
}

async function parseJsonOrNull(resp) {
  try {
    return await resp.json();
  } catch {
    return null;
  }
}

function detailFromPayload(payload) {
  if (!payload) return null;
  if (Array.isArray(payload.detail)) {
    return payload.detail[0]?.msg || payload.detail[0] || null;
  }
  return payload.detail || null;
}

export function buildAuthHeaders(auth = {}) {
  const bearer = (auth.bearerToken || "").trim();
  if (bearer) return { Authorization: `Bearer ${bearer}` };
  const apiKey = (auth.apiKey || "").trim();
  if (apiKey) return { "x-api-key": apiKey };
  return {};
}

export function resolveApiUrl(apiBaseUrl, path) {
  const base = normalizeBaseUrl(apiBaseUrl);
  if (!path.startsWith("/")) return `${base}/${path}`;
  return `${base}${path}`;
}

export async function requestJson({
  apiBaseUrl,
  path,
  method = "GET",
  auth = {},
  body,
  headers = {},
  fetchImpl = fetch,
  refreshBearerToken = null,
  signal,
}) {
  let requestHeaders = {
    ...buildAuthHeaders(auth),
    ...headers,
  };
  const url = resolveApiUrl(apiBaseUrl, path);
  let resp = await fetchImpl(url, { method, headers: requestHeaders, body, signal });
  let payload = await parseJsonOrNull(resp);
  let refreshAttempted = false;

  if (resp.status === 401 && !auth.apiKey && typeof refreshBearerToken === "function") {
    refreshAttempted = true;
    try {
      const refreshedToken = await refreshBearerToken({ skipCache: true });
      if (refreshedToken && refreshedToken.trim()) {
        requestHeaders = {
          ...requestHeaders,
          Authorization: `Bearer ${refreshedToken.trim()}`,
        };
        resp = await fetchImpl(url, { method, headers: requestHeaders, body, signal });
        payload = await parseJsonOrNull(resp);
      }
    } catch {
      // The final 401 below confirms whether the Clerk session is no longer usable.
    }
  }

  if (!resp.ok) {
    const detail = detailFromPayload(payload);
    const error = new Error(detail || `API error (${resp.status})`);
    error.status = resp.status;
    error.payload = payload;
    error.path = path;
    if (resp.status === 401 && typeof window !== "undefined" && typeof window.dispatchEvent === "function") {
      window.dispatchEvent(
        new CustomEvent("valueai:unauthorized", {
          detail: { status: resp.status, path, refreshAttempted },
        }),
      );
    }
    throw error;
  }
  return payload;
}

export async function requestFormData({
  apiBaseUrl,
  path,
  auth = {},
  formData,
  headers = {},
  fetchImpl = fetch,
  refreshBearerToken = null,
  signal,
}) {
  return requestJson({
    apiBaseUrl,
    path,
    method: "POST",
    auth,
    body: formData,
    headers,
    fetchImpl,
    refreshBearerToken,
    signal,
  });
}

/**
 * @param {ApiClientOptions} options
 */
export function createApiClient(options) {
  const apiBaseUrl = normalizeBaseUrl(options.apiBaseUrl);
  const fetchImpl = options.fetchImpl || fetch;
  const getBearerToken = options.getBearerToken;
  const requestOptions = { fetchImpl, refreshBearerToken: getBearerToken };

  async function resolveAuth(auth = {}) {
    if (auth.bearerToken || auth.apiKey) return auth;
    if (!getBearerToken) return auth;
    const token = await getBearerToken();
    if (token && token.trim()) return { ...auth, bearerToken: token.trim() };
    return auth;
  }

  async function get(path, auth = {}) {
    const resolvedAuth = await resolveAuth(auth);
    return requestJson({ apiBaseUrl, path, auth: resolvedAuth, ...requestOptions });
  }

  async function post(path, body, auth = {}, headers = {}) {
    const resolvedAuth = await resolveAuth(auth);
    return requestJson({
      apiBaseUrl,
      path,
      method: "POST",
      auth: resolvedAuth,
      ...requestOptions,
      headers: {
        "Content-Type": "application/json",
        ...headers,
      },
      body: body == null ? undefined : JSON.stringify(body),
    });
  }

  async function patch(path, body, auth = {}) {
    const resolvedAuth = await resolveAuth(auth);
    return requestJson({
      apiBaseUrl,
      path,
      method: "PATCH",
      auth: resolvedAuth,
      ...requestOptions,
      headers: { "Content-Type": "application/json" },
      body: body == null ? undefined : JSON.stringify(body),
    });
  }

  async function put(path, body, auth = {}) {
    const resolvedAuth = await resolveAuth(auth);
    return requestJson({
      apiBaseUrl,
      path,
      method: "PUT",
      auth: resolvedAuth,
      ...requestOptions,
      headers: { "Content-Type": "application/json" },
      body: body == null ? undefined : JSON.stringify(body),
    });
  }

  async function del(path, auth = {}) {
    const resolvedAuth = await resolveAuth(auth);
    return requestJson({
      apiBaseUrl,
      path,
      method: "DELETE",
      auth: resolvedAuth,
      ...requestOptions,
    });
  }

  async function analyzeItem({ images = [], category, userCondition, itemDescription, itemSize, debug = true }, auth = {}) {
    const resolvedAuth = await resolveAuth(auth);
    const fd = new FormData();
    images.forEach((img, idx) => {
      if (img?.uri && !img?.file) {
        fd.append("images", {
          uri: img.uri,
          name: img.fileName || `upload-${idx + 1}.jpg`,
          type: img.mimeType || "image/jpeg",
        });
        return;
      }
      fd.append("images", img.file || img);
    });
    if (category) fd.append("category", category);
    if (userCondition) fd.append("user_condition", userCondition);
    if (itemDescription) fd.append("item_description", itemDescription);
    if (itemSize) fd.append("item_size", itemSize);
    fd.append("debug", String(Boolean(debug)));
    return requestFormData({
      apiBaseUrl,
      path: "/v1/analyze",
      auth: resolvedAuth,
      formData: fd,
      ...requestOptions,
    });
  }

  async function classifyImageRoles({ images = [], category, signal }, auth = {}) {
    const resolvedAuth = await resolveAuth(auth);
    const fd = new FormData();
    images.forEach((img, idx) => {
      if (img?.uri && !img?.file) {
        fd.append("images", {
          uri: img.uri,
          name: img.fileName || `image-${idx + 1}.jpg`,
          type: img.mimeType || "image/jpeg",
        });
        return;
      }
      fd.append("images", img.file || img);
    });
    if (category) fd.append("category", category);
    return requestFormData({
      apiBaseUrl,
      path: "/v1/images/classify-roles",
      signal,
      auth: resolvedAuth,
      formData: fd,
      ...requestOptions,
    });
  }

  async function uploadImages({ images = [], itemId, roleHints = [] }, auth = {}) {
    const resolvedAuth = await resolveAuth(auth);
    const fd = new FormData();
    images.forEach((img, idx) => {
      if (img?.uri && !img?.file) {
        fd.append("images", {
          uri: img.uri,
          name: img.fileName || `upload-${idx + 1}.jpg`,
          type: img.mimeType || "image/jpeg",
        });
        return;
      }
      fd.append("images", img.file || img);
    });
    if (itemId) fd.append("item_id", itemId);
    if (roleHints.length) fd.append("role_hints", JSON.stringify(roleHints));
    return requestFormData({
      apiBaseUrl,
      path: "/v1/uploads/images",
      auth: resolvedAuth,
      formData: fd,
      ...requestOptions,
    });
  }

  async function createImageUploadSlots({ images = [], itemId }, auth = {}) {
    const resolvedAuth = await resolveAuth(auth);
    return post(
      "/v1/uploads/images/presign",
      {
        item_id: itemId || null,
        images: images.map((img, idx) => ({
          filename: img.filename || img.fileName || img.name || `upload-${idx + 1}.jpg`,
          content_type: img.contentType || img.mimeType || img.type || "image/jpeg",
          content_length: Number.isFinite(Number(img.contentLength || img.size)) ? Number(img.contentLength || img.size) : null,
        })),
      },
      resolvedAuth,
    );
  }

  async function confirmImageUploads({ itemId, uploadedImages = [] }, auth = {}) {
    const resolvedAuth = await resolveAuth(auth);
    return post(
      "/v1/uploads/images/confirm",
      {
        item_id: itemId,
        uploaded_images: uploadedImages.map((img) => ({
          image_id: img.image_id || img.imageId,
          filename: img.filename || img.fileName || null,
          content_type: img.content_type || img.contentType || img.mimeType || "image/jpeg",
          storage_uri: img.storage_uri || img.storageUri,
          role_hint: img.role_hint || img.roleHint || null,
          content_hash: img.content_hash || img.contentHash || null,
        })),
      },
      resolvedAuth,
    );
  }

  async function queueListingAnalysis(
    { listingId, images = [], category, userCondition, itemDescription, itemSize, debug = true },
    auth = {},
  ) {
    const resolvedAuth = await resolveAuth(auth);
    const fd = new FormData();
    images.forEach((img, idx) => {
      if (img?.uri && !img?.file) {
        fd.append("images", {
          uri: img.uri,
          name: img.fileName || `upload-${idx + 1}.jpg`,
          type: img.mimeType || "image/jpeg",
        });
        return;
      }
      fd.append("images", img.file || img);
    });
    if (category) fd.append("category", category);
    if (userCondition) fd.append("user_condition", userCondition);
    if (itemDescription) fd.append("item_description", itemDescription);
    if (itemSize) fd.append("item_size", itemSize);
    fd.append("debug", String(Boolean(debug)));
    return requestFormData({
      apiBaseUrl,
      path: `/v1/listings/${encodeURIComponent(listingId)}/analysis-jobs`,
      auth: resolvedAuth,
      formData: fd,
      ...requestOptions,
    });
  }

  async function chatWithListingAssistant({ conversation_id = null, messages = [], context = {} }, auth = {}) {
    const resolvedAuth = await resolveAuth(auth);
    return post("/v1/listing-assistant/chat", { conversation_id, messages, context }, resolvedAuth);
  }

  async function uploadListingAgentPhotos({ sessionId, requestId, expectedRevision, images }, auth = {}) {
    const fd = new FormData();
    fd.append('request_id', requestId);
    fd.append('expected_revision', String(expectedRevision));
    images.forEach((img, index) => {
      if (img?.uri && !img?.file) fd.append('images', { uri: img.uri, name: img.fileName || `photo-${index + 1}.jpg`, type: img.mimeType || 'image/jpeg' });
      else fd.append('images', img.file || img);
    });
    return requestFormData({ apiBaseUrl, path: `/v1/listing-agent/sessions/${encodeURIComponent(sessionId)}/photos`,
      auth: await resolveAuth(auth), formData: fd, ...requestOptions });
  }

  return {
    get,
    post,
    patch,
    put,
    delete: del,
    analyzeItem,
    classifyImageRoles,
    uploadImages,
    createImageUploadSlots,
    confirmImageUploads,
    queueListingAnalysis,
    chatWithListingAssistant,
    uploadListingAgentPhotos,
    removeListingAgentPhoto: (id, payload, auth = {}) => post(`/v1/listing-agent/sessions/${encodeURIComponent(id)}/photos/remove`, payload, auth),
    getListingAgentSession: (id, auth = {}) => get(`/v1/listing-agent/sessions/${encodeURIComponent(id)}`, auth),
    getActiveListingAgentSession: (auth = {}) => get('/v1/listing-agent/sessions/active', auth),
    startListingAgentSession: (payload, auth = {}) => post('/v1/listing-agent/sessions', payload, auth),
    openListingAgentReview: (payload, auth = {}) => post('/v1/listing-agent/sessions/review', payload, auth),
    turnWithListingAgent: (id, payload, auth = {}) => post(`/v1/listing-agent/sessions/${encodeURIComponent(id)}/turns`, payload, auth),
    chatWithAppAssistant: (payload, auth = {}) => post("/v1/app-assistant/chat", payload, auth),
    startAssistantConversation: (payload, auth = {}) => post('/v1/assistant-conversations', payload, auth),
    listAssistantConversations: (auth = {}) => get('/v1/assistant-conversations', auth),
    getAssistantConversation: (id, auth = {}) => get(`/v1/assistant-conversations/${encodeURIComponent(id)}`, auth),
    messageAssistantConversation: (id, payload, auth = {}) => post(`/v1/assistant-conversations/${encodeURIComponent(id)}/messages`, payload, auth),
    readAssistantConversation: (id, payload, auth = {}) => post(`/v1/assistant-conversations/${encodeURIComponent(id)}/turns`, payload, auth),
    getActiveListingAssistantConversation: (auth = {}) => get("/v1/listing-assistant/conversations/active", auth),
    updateListingAssistantConversation: (conversationId, payload, auth = {}) => patch(`/v1/listing-assistant/conversations/${encodeURIComponent(conversationId)}`, payload, auth),
    marketplaceGuidance: (auth = {}) => get('/v1/marketplace/guidance', auth),
    authorizeEntrupy: (listingId, sdkRequest, auth = {}) => post(`/v1/listings/${encodeURIComponent(listingId)}/authentication/authorize`, { sdk_authorization_request: sdkRequest }, auth),
    getEntrupyAuthentication: (listingId, auth = {}) => get(`/v1/listings/${encodeURIComponent(listingId)}/authentication`, auth),
    listListings: (params = {}, auth = {}) => {
      const query = new URLSearchParams();
      Object.entries(params).forEach(([k, v]) => {
        if (v !== undefined && v !== null && v !== "") query.set(k, String(v));
      });
      const suffix = query.toString() ? `?${query.toString()}` : "";
      return get(`/v1/listings${suffix}`, auth);
    },
    createListing: (payload, auth = {}) => post("/v1/listings", payload, auth),
    updateListing: (listingId, payload, auth = {}) => put(`/v1/listings/${encodeURIComponent(listingId)}`, payload, auth),
    deleteListing: (listingId, auth = {}) => del(`/v1/listings/${encodeURIComponent(listingId)}`, auth),
    createListingSupportRequest: (listingId, payload, auth = {}) =>
      post(`/v1/listings/${encodeURIComponent(listingId)}/support-requests`, payload, auth),
    listMyListings: (limit = 100, auth = {}, options = {}) => {
      const offset = Math.max(0, Number(options.offset || 0));
      const query = String(options.q || '').trim();
      return get(`/v1/listings?mine=true&limit=${limit}&offset=${offset}&include_matches=true${query ? `&q=${encodeURIComponent(query)}` : ''}`, auth);
    },
    listClosetListingMatches: (listingId, limit = 50, auth = {}, options = {}) => {
      const offset = Math.max(0, Number(options.offset || 0));
      return get(`/v1/listings/${encodeURIComponent(listingId)}/marketplace-matches?limit=${limit}&offset=${offset}`, auth);
    },
    listMarketplace: (limit = 50, auth = {}, options = {}) => {
      const offset = Math.max(0, Number(options.offset || 0));
      return get(`/v1/listings?limit=${limit}&offset=${offset}&include_matches=true`, auth);
    },
    listOfferCandidates: (listingId, limit = 100, auth = {}) =>
      get(`/v1/listings/${encodeURIComponent(listingId)}/offer-candidates?limit=${limit}`, auth),
    createOffer: (payload, auth = {}) => post("/v1/offers", payload, auth),
    proposalCandidates: async (offerId, limit = 100, auth = {}) => {
      const items = [];
      let offset = 0;
      while (true) {
        const page = await get(`/v1/offers/${encodeURIComponent(offerId)}/proposal-candidates?limit=${limit}&offset=${offset}`, auth);
        items.push(...(Array.isArray(page?.items) ? page.items : []));
        if (!page?.has_more) return { count: items.length, items };
        if (!Number.isInteger(page.next_offset) || page.next_offset <= offset) throw new Error('Invalid eligible-item pagination');
        offset = page.next_offset;
      }
    },
    incomingOffers: (status = "pending", limit = 50, auth = {}, offerId = "") =>
      get(`/v1/offers/incoming?status=${encodeURIComponent(status)}&limit=${limit}${offerId ? `&offer_id=${encodeURIComponent(offerId)}` : ""}`, auth),
    offerAction: (offerId, status, receiveAddress = null, selectedOfferedListingId = null, auth = {}) => {
      const selectedIsAuth = selectedOfferedListingId
        && typeof selectedOfferedListingId === "object"
        && !Array.isArray(selectedOfferedListingId);
      const resolvedAuth = selectedIsAuth ? selectedOfferedListingId : auth;
      const resolvedSelectedId = selectedIsAuth ? null : selectedOfferedListingId;
      return post(
        `/v1/offers/${encodeURIComponent(offerId)}/action`,
        {
          status,
          receive_address: receiveAddress,
          selected_offered_listing_id: resolvedSelectedId || null,
        },
        resolvedAuth,
      );
    },
    proposeOffer: (offerId, proposedListingIds, auth = {}) => post(
      `/v1/offers/${encodeURIComponent(offerId)}/action`,
      { status: "proposed", proposed_listing_ids: proposedListingIds },
      auth,
    ),
    profileQuiz: (auth = {}) => get("/v1/me/profile-quiz", auth),
    saveProfileQuiz: (payload, auth = {}) => put("/v1/me/profile-quiz", payload, auth),
    clientState: (auth = {}) => get("/v1/me/client-state", auth),
    saveClientState: (payload, auth = {}) => put("/v1/me/client-state", payload, auth),
    listNotifications: (limit = 50, auth = {}, offset = 0) => get(`/v1/me/notifications?limit=${limit}&offset=${offset}&include_read=true`, auth),
    markNotificationRead: (id, auth = {}) => patch(`/v1/me/notifications/${encodeURIComponent(id)}/read`, {}, auth),
    clearNotifications: (auth = {}) => del("/v1/me/notifications", auth),
    deleteNotification: (notificationId, auth = {}) => del(`/v1/me/notifications/${encodeURIComponent(notificationId)}`, auth),
    likeListing: (listingId, auth = {}) => post(`/v1/listings/${encodeURIComponent(listingId)}/like`, {}, auth),
    paymentMethods: (auth = {}) => get("/v1/me/payment-methods", auth),
    createSetupCheckoutSession: ({ successUrl, cancelUrl }, auth = {}) =>
      post("/v1/me/payment-methods/stripe/setup-checkout-session", { success_url: successUrl, cancel_url: cancelUrl }, auth),
    syncStripePaymentMethods: (auth = {}) => post("/v1/me/payment-methods/stripe/sync", {}, auth),
  };
}
