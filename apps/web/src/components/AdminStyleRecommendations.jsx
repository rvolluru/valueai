import { useEffect, useMemo, useRef, useState } from 'react'
import { createWebApiClient } from '../lib/apiClient'

const categoryName = value => ({ clothes: 'Clothing', shoes: 'Shoes', handbag: 'Handbags', accessories: 'Accessories' }[value] || value)

export default function AdminStyleRecommendations({ apiBaseUrl, getBearerToken }) {
  const { client } = useMemo(() => createWebApiClient({ apiBaseUrl, getBearerToken }), [apiBaseUrl, getBearerToken])
  const [users, setUsers] = useState([])
  const [subject, setSubject] = useState('')
  const [category, setCategory] = useState('all')
  const [profile, setProfile] = useState(null)
  const [discovery, setDiscovery] = useState(null)
  const [loadingUsers, setLoadingUsers] = useState(false)
  const [loadingProfile, setLoadingProfile] = useState(false)
  const [discovering, setDiscovering] = useState(false)
  const [error, setError] = useState('')
  const revision = useRef(0)

  async function loadUsers() {
    setLoadingUsers(true); setError('')
    try { const result = await client.get('/v1/admin/users?limit=500'); setUsers(result.items || []) }
    catch (e) { setError(e.message || 'Users could not be loaded.') }
    finally { setLoadingUsers(false) }
  }
  useEffect(() => { void loadUsers() }, [client])
  async function loadProfile(target = subject) {
    const current = ++revision.current
    setProfile(null); setDiscovery(null); setError(''); setLoadingProfile(true); setDiscovering(false)
    try {
      const result = await client.get(`/v1/admin/style-recommendations/profile?user_subject=${encodeURIComponent(target)}`)
      if (current === revision.current) setProfile(result)
    } catch (e) { if (current === revision.current) setError(e.message || 'Style profile could not be loaded.') }
    finally { if (current === revision.current) setLoadingProfile(false) }
  }
  useEffect(() => {
    if (subject) void loadProfile(subject)
    else { revision.current++; setProfile(null); setDiscovery(null); setError(''); setDiscovering(false); setLoadingProfile(false) }
    return () => { revision.current++ }
  }, [subject, client])
  function selectCategory(value) {
    revision.current++; setCategory(value); setDiscovery(null); setDiscovering(false); setError('')
  }
  async function discover() {
    const current = ++revision.current
    setDiscovering(true); setDiscovery(null); setError('')
    try {
      const result = await client.post('/v1/admin/style-recommendations/discover', { user_subject: subject, category })
      if (current === revision.current) setDiscovery(result)
    } catch (e) { if (current === revision.current) setError(e.message || 'Discovery could not be completed.') }
    finally { if (current === revision.current) setDiscovering(false) }
  }
  const selectedUser = users.find(u => u.owner_subject === subject)
  return <section className="panel style-recommendations">
    <div className="panel-header"><div><p className="eyebrow">Admin preview</p><h2>Style Recommendations</h2>
      <p>Explore listed items and confirmed trade choices to discover products from familiar and complementary brands.</p></div></div>
    <div className="style-discovery-controls">
      <label><span>Member</span><select value={subject} disabled={loadingUsers} onChange={e => { setCategory('all'); setSubject(e.target.value) }}>
        <option value="">{loadingUsers ? 'Loading members…' : 'Select a member'}</option>
        {users.map(u => <option key={u.owner_subject} value={u.owner_subject}>{u.email || [u.first_name, u.last_name].filter(Boolean).join(' ') || u.owner_subject}</option>)}
      </select></label>
      <button className="ghost small" type="button" disabled={loadingUsers || discovering} onClick={loadUsers}>Refresh members</button>
    </div>
    {users.length === 500 && <p className="tiny-note">Showing the 500 most recently updated member profiles.</p>}
    {error && <div role="alert" className="error-text"><p>{error}</p>{subject && !profile && <button type="button" className="ghost small" disabled={loadingProfile} onClick={() => loadProfile()}>Retry profile</button>}</div>}
    {loadingProfile && <p role="status">Reading listings and trade history…</p>}
    {!subject && !loadingUsers && <p className="tiny-note">Choose a member to review their style signals. No recommendations are emailed or added to their account.</p>}
    {profile && <>
      <div className="style-profile-summary"><h3>Style signals{selectedUser?.first_name ? ` · ${selectedUser.first_name}` : ''}</h3>
        <p>{profile.listing_count} listings · {profile.trade_signal_records || 0} confirmed-trade records · {profile.distinct_items} distinct item signals · {profile.duplicates_removed} repeated records removed</p>
        <p className="tiny-note">{profile.caveat}</p>
      </div>
      {!profile.distinct_items && <p>No listing or confirmed-trade signals yet. Select a member with item history.</p>}
      <div className="style-profile-grid">{profile.categories.map(c => <article className="style-profile-card" key={c.category}>
        <h3>{categoryName(c.category)} <span className="tiny-note">{c.count} items · {c.share}%</span></h3>
        <p className="tiny-note">{c.sources?.received_trade || 0} received through trade · {c.sources?.agreed_trade || 0} chosen, delivery unconfirmed · {c.sources?.listed || 0} listed</p>
        <p className="tiny-note">{c.signal_note}</p>
        <p><strong>Brands:</strong> {c.brands.map(b => `${b.name} (${b.count})`).join(', ') || 'Not identified'}</p>
        <div className="style-interest-tags">{c.themes.map(t => <span key={t.name}>{t.name} · {t.count}</span>)}</div>
        {!c.themes.length && <p className="tiny-note">Not enough descriptive evidence for a style theme.</p>}
        {!!c.colors.length && <p><strong>Color signals:</strong> {c.colors.map(x => x.name).join(', ')}</p>}
        <details><summary>Item evidence</summary><ul>{c.examples.map((x, i) => <li key={i}>{x}</li>)}</ul>{!!c.trade_examples?.length && <><strong>Trade choices</strong><ul>{c.trade_examples.map((x, i) => <li key={i}>{x.title} — {x.source === 'received_trade' ? 'Received' : 'Confirmed choice; receipt unverified'}</li>)}</ul></>}</details>
      </article>)}</div>
      {!!profile.distinct_items && <div className="style-discovery-controls">
        <label><span>Discover in</span><select value={category} disabled={loadingProfile} onChange={e => selectCategory(e.target.value)}>
          <option value="all">All categories</option>{profile.categories.map(c => <option value={c.category} key={c.category}>{categoryName(c.category)}</option>)}
        </select></label>
        <button className="primary" type="button" disabled={discovering || loadingProfile} onClick={discover}>{discovering ? 'Finding products…' : 'Discover new arrivals'}</button>
        <button className="ghost small" type="button" disabled={discovering || loadingProfile} onClick={() => loadProfile()}>Refresh style signals</button>
      </div>}
      {discovering && <p role="status">Searching retailer and brand sources for this member’s style. This can take about a minute.</p>}
      {discovery && <div aria-live="polite"><h3>Recommended products</h3>
        <p className="tiny-note">Checked {new Date(discovery.checked_at).toLocaleString()}{discovery.cached ? ' · Recent saved search' : ''}. {discovery.note}</p>
        {!discovery.items.length && <p>No source-backed products matched this search. Try a specific category; the style signals remain available.</p>}
        <div className="style-products-grid">{discovery.items.map(item => <article className="style-product-card" key={item.url}>
          <p className="eyebrow">{item.brand}</p><h3>{item.title}</h3><p className="tiny-note">{categoryName(item.category)} · {item.affinity}</p>
          <p>{item.summary}</p><ul>{item.reasons.map(reason => <li key={reason}>{reason}</li>)}</ul>
          <p className="tiny-note">{item.freshness}</p>
          {item.freshness_source_url && <a href={item.freshness_source_url} target="_blank" rel="noopener noreferrer">View new-arrival evidence</a>}
          <p className="tiny-note">{item.availability}</p><a className="ghost small" href={item.url} target="_blank" rel="noopener noreferrer">View at {new URL(item.url).hostname.replace(/^www\./, '')} ↗</a>
        </article>)}</div>
      </div>}
    </>}
  </section>
}
