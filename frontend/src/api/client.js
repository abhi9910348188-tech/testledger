import axios from 'axios';

const BASE_URL = import.meta.env.VITE_API_URL || '/api';

// The access token lives in memory only (never localStorage) so an XSS bug
// can't simply read it out of storage. On reload we get a fresh one through
// the httpOnly refresh cookie.
let accessToken = null;
let onSessionExpired = () => {};

export const setAccessToken = (token) => {
  accessToken = token;
};
export const setSessionExpiredHandler = (fn) => {
  onSessionExpired = fn;
};

const api = axios.create({ baseURL: BASE_URL, withCredentials: true });

api.interceptors.request.use((config) => {
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  return config;
});

let refreshing = null;

export async function refreshSession() {
  // single-flight: if 5 requests 401 at once we still refresh only once
  if (!refreshing) {
    refreshing = axios
      .post(`${BASE_URL}/auth/refresh`, null, { withCredentials: true })
      .then(({ data }) => {
        setAccessToken(data.accessToken);
        return data;
      })
      .finally(() => {
        refreshing = null;
      });
  }
  return refreshing;
}

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    const status = error.response?.status;
    const isAuthCall = original?.url?.startsWith('/auth/');

    if (status === 401 && original && !original._retried && !isAuthCall) {
      original._retried = true;
      try {
        const { accessToken: token } = await refreshSession();
        original.headers.Authorization = `Bearer ${token}`;
        return api(original);
      } catch {
        setAccessToken(null);
        onSessionExpired();
      }
    }
    return Promise.reject(error);
  },
);

export function errorMessage(err, fallback = 'Something went wrong') {
  const res = err?.response;
  if (!res) return err?.message === 'Network Error' ? 'Cannot reach the server' : fallback;
  if (res.status === 429) {
    const mins = Math.ceil((res.data?.error?.retryAfterSeconds ?? 60) / 60);
    return `${res.data?.error?.message ?? 'Too many requests.'} (retry in ~${mins} min)`;
  }
  const details = res.data?.error?.details;
  if (Array.isArray(details) && details.length) {
    return details.map((d) => `${d.field.replace(/^(body|query|params)\./, '')}: ${d.message}`).join('\n');
  }
  return res.data?.error?.message ?? fallback;
}

export default api;
