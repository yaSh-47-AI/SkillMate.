import { apiRequest } from './client.js';

export const authApi = {
  signup(data) {
    return apiRequest('/auth/signup', { method: 'POST', body: data });
  },
  login(data) {
    return apiRequest('/auth/login', { method: 'POST', body: data });
  },
  me() {
    return apiRequest('/auth/me');
  },
  completeOnboarding(data) {
    return apiRequest('/users/onboarding', { method: 'POST', body: data });
  },
  listSkills(query = '') {
    const qs = query ? `?q=${encodeURIComponent(query)}` : '';
    return apiRequest(`/skills${qs}`);
  },
};
