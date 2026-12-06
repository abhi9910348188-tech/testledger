import api from './client';

const data = (promise) => promise.then((r) => r.data);

export const authApi = {
  login: (body) => data(api.post('/auth/login', body)),
  register: (body) => data(api.post('/auth/register', body)),
  logout: () => api.post('/auth/logout'),
  me: () => data(api.get('/auth/me')),
};

export const usersApi = {
  list: (params) => data(api.get('/users', { params })),
  directory: () => data(api.get('/users/directory')),
  update: (id, body) => data(api.patch(`/users/${id}`, body)),
};

export const projectsApi = {
  list: () => data(api.get('/projects')),
  get: (id) => data(api.get(`/projects/${id}`)),
  create: (body) => data(api.post('/projects', body)),
  update: (id, body) => data(api.put(`/projects/${id}`, body)),
  remove: (id) => api.delete(`/projects/${id}`),
  members: (id) => data(api.get(`/projects/${id}/members`)),
  addMembers: (id, userIds) => data(api.post(`/projects/${id}/members`, { userIds })),
  removeMember: (id, userId) => api.delete(`/projects/${id}/members/${userId}`),
};

// turn arrays into comma lists so the query string stays short
const toParams = (filters) =>
  Object.fromEntries(
    Object.entries(filters)
      .filter(([, v]) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && !v.length))
      .map(([k, v]) => [k, Array.isArray(v) ? v.join(',') : v]),
  );

export const testCasesApi = {
  list: (filters) => data(api.get('/testcases', { params: toParams(filters) })),
  tags: (projectId) => data(api.get('/testcases/tags', { params: { projectId } })),
  get: (id) => data(api.get(`/testcases/${id}`)),
  create: (body) => data(api.post('/testcases', body)),
  update: (id, body) => data(api.put(`/testcases/${id}`, body)),
  remove: (id) => api.delete(`/testcases/${id}`),
  bulk: (body) => data(api.post('/testcases/bulk', body)),
  assign: (id, assignedTo) => data(api.patch(`/testcases/${id}/assign`, { assignedTo })),
  versions: (id) => data(api.get(`/testcases/${id}/versions`)),
  comments: (id) => data(api.get(`/testcases/${id}/comments`)),
  addComment: (id, body) => data(api.post(`/testcases/${id}/comments`, { body })),
  exportCsv: (filters) => api.get('/testcases/export', { params: toParams(filters), responseType: 'blob' }),
  importCsv: (projectId, file) => {
    const form = new FormData();
    form.append('projectId', projectId);
    form.append('file', file);
    return data(api.post('/testcases/import', form));
  },
};

export const suitesApi = {
  list: (projectId) => data(api.get('/suites', { params: { projectId } })),
  get: (id) => data(api.get(`/suites/${id}`)),
  create: (body) => data(api.post('/suites', body)),
  update: (id, body) => data(api.put(`/suites/${id}`, body)),
  remove: (id) => api.delete(`/suites/${id}`),
  addCases: (id, testCaseIds) => data(api.post(`/suites/${id}/cases`, { testCaseIds })),
  removeCase: (id, caseId) => api.delete(`/suites/${id}/cases/${caseId}`),
  run: (id, body) => data(api.post(`/suites/${id}/run`, body)),
  report: (id) => data(api.get(`/suites/${id}/report`)),
};

export const executionsApi = {
  list: (filters) => data(api.get('/testexecutions', { params: toParams(filters) })),
  get: (id) => data(api.get(`/testexecutions/${id}`)),
  create: (body) => data(api.post('/testexecutions', body)),
  update: (id, body) => data(api.put(`/testexecutions/${id}`, body)),
  assign: (id, assignedTo) => data(api.patch(`/testexecutions/${id}/assign`, { assignedTo })),
  upload: (id, files) => {
    const form = new FormData();
    [...files].forEach((f) => form.append('files', f));
    return data(api.post(`/testexecutions/${id}/attachments`, form));
  },
  download: (attachmentId) => api.get(`/attachments/${attachmentId}`, { responseType: 'blob' }),
  removeAttachment: (attachmentId) => api.delete(`/attachments/${attachmentId}`),
};

export const runsApi = {
  list: (filters) => data(api.get('/testruns', { params: toParams(filters) })),
  get: (id) => data(api.get(`/testruns/${id}`)),
  create: (body) => data(api.post('/testruns', body)),
  setStatus: (id, status) => data(api.patch(`/testruns/${id}`, { status })),
};

export const defectsApi = {
  list: (filters) => data(api.get('/defects', { params: toParams(filters) })),
  get: (id) => data(api.get(`/defects/${id}`)),
  create: (body) => data(api.post('/defects', body)),
  update: (id, body) => data(api.patch(`/defects/${id}`, body)),
};

export const analyticsApi = {
  dashboard: (projectId, days) =>
    api.get('/analytics/dashboard', { params: { projectId, days } }).then((r) => ({
      ...r.data,
      cacheHeader: r.headers['x-cache'],
      responseTime: r.headers['x-response-time'],
    })),
  cacheMetrics: () => data(api.get('/metrics/cache')),
  benchmark: (projectId) => data(api.post('/metrics/cache/benchmark', null, { params: { projectId } })),
  resetCacheStats: () => api.delete('/metrics/cache/stats'),
  audit: (params) => data(api.get('/audit', { params: toParams(params) })),
};

/** Saves a blob response (CSV export, attachments) as a file. */
export function saveBlob(response, fallbackName) {
  const disposition = response.headers['content-disposition'] || '';
  const name = /filename="?([^"]+)"?/.exec(disposition)?.[1] || fallbackName;
  const url = URL.createObjectURL(response.data);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
