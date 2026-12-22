import { useCallback, useEffect, useMemo, useState } from 'react'
import { createWebApiClient } from '../lib/apiClient'

export default function EmailUpdatesPreference({ apiBaseUrl, apiKey, clerkEnabled, getBearerToken, preference, onPreferenceChange, disabled = false }) {
  const { client, authContext } = useMemo(() => createWebApiClient({ apiBaseUrl, apiKey: clerkEnabled ? '' : apiKey }), [apiBaseUrl, apiKey, clerkEnabled])
  const getAuth = useCallback(async () => authContext(clerkEnabled && getBearerToken ? await getBearerToken() : null), [authContext, clerkEnabled, getBearerToken])
  const [subscribed, setSubscribed] = useState(null)
  const [message, setMessage] = useState('')
  useEffect(() => {
    let cancelled = false
    async function load() {
      try {
        const data = await client.get('/v1/me/email-updates', await getAuth())
        if (!cancelled) { setSubscribed(data.subscribed); onPreferenceChange({ saved: data.subscribed, draft: data.subscribed }) }
      } catch { if (!cancelled) setMessage('Save your profile email first, or try again later.') }
    }
    void load()
    return () => { cancelled = true }
  }, [client, getAuth])
  return <section className="email-updates-preference" aria-label="Receive email updates">
    <span>Receive email updates</span>
    {subscribed !== null && <button className={preference.draft ? 'primary small' : 'ghost small'} type="button" role="switch" aria-label="Receive email updates" aria-checked={!!preference.draft} disabled={disabled} onClick={() => onPreferenceChange({ ...preference, draft: !preference.draft })}>
      {preference.draft ? 'ON' : 'OFF'}
    </button>}
    {message && <p role="status">{message}</p>}
  </section>
}
