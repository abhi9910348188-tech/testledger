// Mirror of backend/src/config/permissions.js. Only used to decide what to
// show; the API enforces the same rules on every request.
export const PERMISSIONS = {
  'users:manage': ['admin'],
  'projects:view': ['admin', 'test-lead', 'tester', 'read-only'],
  'projects:create': ['admin', 'test-lead'],
  'projects:update': ['admin', 'test-lead'],
  'projects:delete': ['admin'],
  'projects:manage-members': ['admin', 'test-lead'],
  'testcases:view': ['admin', 'test-lead', 'tester', 'read-only'],
  'testcases:write': ['admin', 'test-lead'],
  'testcases:assign': ['admin', 'test-lead'],
  'testcases:comment': ['admin', 'test-lead', 'tester'],
  'suites:view': ['admin', 'test-lead', 'tester', 'read-only'],
  'suites:write': ['admin', 'test-lead'],
  'executions:view': ['admin', 'test-lead', 'tester', 'read-only'],
  'executions:run': ['admin', 'test-lead', 'tester'],
  'defects:view': ['admin', 'test-lead', 'tester', 'read-only'],
  'defects:create': ['admin', 'test-lead', 'tester'],
  'defects:update': ['admin', 'test-lead', 'tester'],
  'analytics:view': ['admin', 'test-lead', 'tester', 'read-only'],
  'audit:view': ['admin', 'test-lead'],
};

export const can = (role, permission) => Boolean(role && PERMISSIONS[permission]?.includes(role));

export const ROLE_LABELS = {
  admin: 'Admin',
  'test-lead': 'Test Lead',
  tester: 'Tester',
  'read-only': 'Read only',
};
