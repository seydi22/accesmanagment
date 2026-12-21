export const OPERATOR_ROLE_GROUPS = [
  {
    id: 'agent',
    labelKey: 'role.group.agent',
    roles: [{ id: '500000000000012510', nameKey: 'role.agentUser' }],
  },
  {
    id: 'large',
    labelKey: 'role.group.large',
    hintKey: 'role.group.largeHint',
    roles: [{ id: '500000000000012514', nameKey: 'role.merchantUser' }],
  },
  {
    id: 'small',
    labelKey: 'role.group.small',
    roles: [{ id: '500000000000012512', nameKey: 'role.personalUser' }],
  },
]

export const OPERATOR_ROLE_IDS = new Set(OPERATOR_ROLE_GROUPS.flatMap((group) => group.roles.map((role) => role.id)))

const CATEGORIES = [
  {
    id: 'agent',
    userRoleId: '500000000000012510',
    markers: ['500000000000012510', '500000000000012509', '500000000000012710', '500000000000012709', '500000000000011510'],
  },
  {
    id: 'large',
    userRoleId: '500000000000012514',
    markers: ['500000000000012514', '500000000000012513', '500000000000012810', '500000000000012809', '500000000000011509'],
  },
  {
    id: 'small',
    userRoleId: '500000000000012512',
    markers: ['500000000000012512', '500000000000012511', '500000000000012811', '500000000000012711'],
  },
]

const ADMIN_ROLE_IDS = new Set([
  '500000000000012509',
  '500000000000012513',
  '500000000000012511',
  '500000000000012709',
  '500000000000012809',
  '500000000000012711',
])

function categoriesFor(roleIds, includeAdmins) {
  const ids = roleIds.filter((id) => includeAdmins || !ADMIN_ROLE_IDS.has(id))
  return CATEGORIES.filter((category) => ids.some((id) => category.markers.includes(id)))
}

export function userRoleForOperators(operators) {
  function tally(includeAdmins) {
    const scores = new Map()
    for (const operator of operators || []) {
      const ids = (operator.roles || []).map((role) => String(role.id || '').trim()).filter(Boolean)
      const matched = categoriesFor(ids, includeAdmins)
      const unique = [...new Set(matched.map((category) => category.id))]
      if (unique.length !== 1) continue
      scores.set(unique[0], (scores.get(unique[0]) || 0) + 1)
    }
    return [...scores.entries()].sort((left, right) => right[1] - left[1])
  }

  const ranked = tally(false)
  const chosen = ranked.length && (ranked.length === 1 || ranked[0][1] > ranked[1][1]) ? ranked : tally(true)
  if (!chosen.length || (chosen.length > 1 && chosen[0][1] === chosen[1][1])) return ''
  return CATEGORIES.find((category) => category.id === chosen[0][0])?.userRoleId || ''
}
