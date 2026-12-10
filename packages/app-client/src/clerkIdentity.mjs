import mapping from './clerkIdentityMap.json' with { type: 'json' };

// Only identities verified during the December 2026 production migration.
export function jouftUserId(clerkUserId) {
  return mapping.subjects[clerkUserId] || clerkUserId;
}
