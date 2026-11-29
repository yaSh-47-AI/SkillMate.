import { apiRequest } from './client.js';

export const studioApi = {
  getDashboard() {
    return apiRequest('/dashboard');
  },

  getDiscover({ q = '', filter = 'top', skill = '' } = {}) {
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (filter) params.set('filter', filter);
    if (skill.trim()) params.set('skill', skill.trim());
    const qs = params.toString();
    return apiRequest(`/discover${qs ? `?${qs}` : ''}`);
  },

  requestConnection(recipientId, introNote = '') {
    return apiRequest('/connections/request', {
      method: 'POST',
      body: { recipientId, introNote },
    });
  },

  respondConnection(connectionId, action) {
    return apiRequest(`/connections/${connectionId}`, {
      method: 'PATCH',
      body: { action },
    });
  },

  getCircles({ q = '', topic = '' } = {}) {
    const params = new URLSearchParams();
    if (q.trim()) params.set('q', q.trim());
    if (topic && topic !== 'All') params.set('topic', topic);
    const qs = params.toString();
    return apiRequest(`/circles${qs ? `?${qs}` : ''}`);
  },

  createCircle(payload) {
    return apiRequest('/circles', {
      method: 'POST',
      body: payload,
    });
  },

  joinCircle(circleId) {
    return apiRequest(`/circles/${circleId}/join`, {
      method: 'POST',
    });
  },

  leaveCircle(circleId) {
    return apiRequest(`/circles/${circleId}/leave`, {
      method: 'DELETE',
    });
  },

  getMyProfile() {
    return apiRequest('/users/me');
  },

  updateMyProfile(payload) {
    return apiRequest('/profile', {
      method: 'PUT',
      body: payload,
    });
  },

  getUserProfile(username) {
    return apiRequest(`/users/${encodeURIComponent(username)}`);
  },

  toggleFollow(userId) {
    return apiRequest(`/users/${userId}/follow`, {
      method: 'POST',
    });
  },

  getConversations() {
    return apiRequest('/conversations');
  },

  openDm(peerId) {
    return apiRequest('/conversations/dm', {
      method: 'POST',
      body: { peerId },
    });
  },

  openCircleChat(circleId) {
    return apiRequest('/conversations/circle', {
      method: 'POST',
      body: { circleId },
    });
  },

  getMessages(conversationId, { before, limit = 40 } = {}) {
    const params = new URLSearchParams();
    if (before) params.set('before', before);
    if (limit) params.set('limit', String(limit));
    const qs = params.toString();
    return apiRequest(`/conversations/${conversationId}/messages${qs ? `?${qs}` : ''}`);
  },

  sendMessageRest(conversationId, body) {
    return apiRequest(`/conversations/${conversationId}/messages`, {
      method: 'POST',
      body: { body },
    });
  },

  markConversationRead(conversationId) {
    return apiRequest(`/conversations/${conversationId}/read`, {
      method: 'POST',
    });
  },

  getFeed({ filter = 'all', sort = 'new', tag = '' } = {}) {
    const params = new URLSearchParams();
    if (filter) params.set('filter', filter);
    if (sort) params.set('sort', sort);
    if (tag.trim()) params.set('tag', tag.trim());
    const qs = params.toString();
    return apiRequest(`/feed${qs ? `?${qs}` : ''}`);
  },

  createPost(formData) {
    return apiRequest('/feed', {
      method: 'POST',
      body: formData,
    });
  },

  votePost(postId, vote) {
    return apiRequest(`/feed/${postId}/vote`, {
      method: 'POST',
      body: { vote },
    });
  },

  savePost(postId) {
    return apiRequest(`/feed/${postId}/save`, {
      method: 'POST',
    });
  },

  getPostComments(postId) {
    return apiRequest(`/feed/${postId}/comments`);
  },

  addPostComment(postId, content) {
    return apiRequest(`/feed/${postId}/comments`, {
      method: 'POST',
      body: { content },
    });
  },

  deletePost(postId) {
    return apiRequest(`/feed/${postId}`, {
      method: 'DELETE',
    });
  },
};
