/** What someone came to do, as they answered on their first visit. */
export type Role = 'employer' | 'employee'

const ROLE_KEY = 'sweldo-role-v1'

export function savedRole(): Role | null {
  try {
    const value = localStorage.getItem(ROLE_KEY)
    return value === 'employer' || value === 'employee' ? value : null
  } catch { return null }
}

export function saveRole(role: Role) {
  try { localStorage.setItem(ROLE_KEY, role) } catch { /* The choice still works for this visit. */ }
}
