// Single source of truth for "who can do what".
// The frontend keeps a mirror of this table in src/utils/permissions.js so the
// UI can hide/disable buttons - but the API never trusts the UI, every route
// is still guarded with authorize() below.

export const ROLES = Object.freeze({
  ADMIN: 'admin',
  TEST_LEAD: 'test-lead',
  TESTER: 'tester',
  READ_ONLY: 'read-only',
});

export const ALL_ROLES = Object.values(ROLES);

const { ADMIN, TEST_LEAD, TESTER, READ_ONLY } = ROLES;

export const PERMISSIONS = Object.freeze({
  'users:manage': [ADMIN],

  'projects:view': [ADMIN, TEST_LEAD, TESTER, READ_ONLY],
  'projects:create': [ADMIN, TEST_LEAD],
  'projects:update': [ADMIN, TEST_LEAD],
  'projects:delete': [ADMIN],
  'projects:manage-members': [ADMIN, TEST_LEAD],

  'testcases:view': [ADMIN, TEST_LEAD, TESTER, READ_ONLY],
  'testcases:write': [ADMIN, TEST_LEAD],
  'testcases:assign': [ADMIN, TEST_LEAD],
  'testcases:comment': [ADMIN, TEST_LEAD, TESTER],

  'suites:view': [ADMIN, TEST_LEAD, TESTER, READ_ONLY],
  'suites:write': [ADMIN, TEST_LEAD],

  'executions:view': [ADMIN, TEST_LEAD, TESTER, READ_ONLY],
  'executions:run': [ADMIN, TEST_LEAD, TESTER],

  'defects:view': [ADMIN, TEST_LEAD, TESTER, READ_ONLY],
  'defects:create': [ADMIN, TEST_LEAD, TESTER],
  'defects:update': [ADMIN, TEST_LEAD, TESTER],

  'analytics:view': [ADMIN, TEST_LEAD, TESTER, READ_ONLY],
  'audit:view': [ADMIN, TEST_LEAD],
});

export function can(role, permission) {
  return PERMISSIONS[permission]?.includes(role) ?? false;
}

export function permissionsFor(role) {
  return Object.keys(PERMISSIONS).filter((p) => can(role, p));
}
