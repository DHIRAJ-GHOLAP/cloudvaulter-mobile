import axios, { AxiosProgressEvent } from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';

const BASE_URL = 'https://api.cloudvaulter.space/api/v1';

export const apiClient = axios.create({
  baseURL: BASE_URL,
  headers: {
    'Content-Type': 'application/json',
    'ngrok-skip-browser-warning': 'true',
  },
});

// Attach stored auth token to every request
apiClient.interceptors.request.use(async (config) => {
  const token = await AsyncStorage.getItem('cv_auth_token');
  if (token && !config.headers.Authorization) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

let unauthorizedHandler: (() => void) | null = null;
export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const status = error?.response?.status;
    const reqUrl: string = error?.config?.url || '';
    if (status === 401 && !reqUrl.includes('/auth/')) {
      await AsyncStorage.multiRemove(['cv_auth_token', 'cv_user']);
      if (unauthorizedHandler) {
        unauthorizedHandler();
      }
    }
    return Promise.reject(error);
  }
);

// ─── Helpers ────────────────────────────────────────────────────────────────

const mapUser = (u: any) => ({
  id: String(u.id ?? u._id ?? ''),
  name: u.name ?? u.full_name ?? u.email?.split('@')[0] ?? 'User',
  email: u.email ?? '',
  role: (u.is_admin ? 'admin' : 'user') as 'user' | 'admin',
  walletBalance: u.wallet_balance,
  freeCredits: u.free_credits ?? 0,
  is_active: u.is_active,
  email_verified: u.email_verified,
});

// ─── Auth API ────────────────────────────────────────────────────────────────

export const authApi = {
  login: async (email: string, password: string) => {
    const { data } = await apiClient.post('/auth/login', { email, password });
    const user = mapUser(data.user ?? (await apiClient.get('/users/me')).data);
    return { access_token: data.access_token, user };
  },

  loginWithGoogle: async (token: string) => {
    const { data } = await apiClient.post('/auth/google', { token });
    const user = mapUser(data.user ?? (await apiClient.get('/users/me')).data);
    return { access_token: data.access_token, user };
  },

  register: async (name: string, email: string, password: string) => {
    const { data } = await apiClient.post('/auth/register', { name, email, password });
    if (data.access_token) {
      const user = mapUser(data.user ?? (await apiClient.get('/users/me')).data);
      return { access_token: data.access_token, user };
    }
    return {
      access_token: null,
      user: null,
      requiresVerification: data.email_verification_required ?? true,
      message: data.message,
    };
  },

  logout: async (_token?: string | null) => {
    try {
      await apiClient.post('/auth/logout');
    } catch {}
  },

  getCurrentUser: async (_token?: string | null) => {
    const { data } = await apiClient.get('/users/me');
    return mapUser(data);
  },

  forgotPassword: async (email: string) => {
    const { data } = await apiClient.post('/auth/forgot-password', { email, source: 'mobile' });
    return data as { message: string };
  },

  resetPassword: async (token: string, newPassword: string) => {
    const { data } = await apiClient.post('/auth/reset-password', {
      token,
      new_password: newPassword,
    });
    return data as { message: string };
  },

  resendVerification: async (email: string) => {
    const { data } = await apiClient.post('/auth/resend-verification', { email });
    return data as { message: string };
  },
};

// ─── Files API ───────────────────────────────────────────────────────────────

export const filesApi = {
  list: async (parentId?: string) => {
    const params: Record<string, string> = {};
    if (parentId) params['parent_id'] = parentId;
    const { data } = await apiClient.get('/files/', { params });
    return data as { folders: any[]; files: any[]; path?: any[] };
  },

  createFolder: async (name: string, parentId?: string) => {
    const { data } = await apiClient.post('/files/folders', {
      name,
      parent_id: parentId,
    });
    return data;
  },

  upload: async (
    uri: string,
    name: string,
    type: string,
    parentId?: string,
    onProgress?: (progress: number) => void,
  ) => {
    const formData = new FormData();
    formData.append('file', { uri, name, type } as any);
    if (parentId) formData.append('parent_id', parentId);
    const { data } = await apiClient.post('/files/upload', formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
      onUploadProgress: (e: AxiosProgressEvent) => {
        if (e.total && onProgress) {
          onProgress(Math.round((e.loaded / e.total) * 100));
        }
      },
    });
    return data;
  },

  delete: async (fileId: string) => {
    await apiClient.delete(`/files/${fileId}`);
  },

  deleteFolder: async (folderId: string) => {
    await apiClient.delete(`/files/folders/${folderId}`);
  },

  getMedia: async (limit = 120) => {
    const { data } = await apiClient.get('/files/media', { params: { limit } });
    return data as any[];
  },

  getSignedUrl: async (fileId: string, purpose = 'download') => {
    const { data } = await apiClient.post('/signed-urls/generate', {
      file_id: fileId,
      purpose,
    });
    return data as { url: string };
  },

  toggleFolderSharing: async (folderId: string, isShared: boolean) => {
    const { data } = await apiClient.post(`/files/folders/${folderId}/share`, {
      is_shared: isShared,
    });
    return data as { share_url: string; share_token: string };
  },

  moveItems: async (fileIds: string[], folderIds: string[], targetParentId?: string) => {
    const { data } = await apiClient.post('/files/move', {
      file_ids: fileIds,
      folder_ids: folderIds,
      target_parent_id: targetParentId,
    });
    return data;
  },
};

// ─── Wallet API ──────────────────────────────────────────────────────────────

export const walletApi = {
  getBalance: async () => {
    const { data } = await apiClient.get('/wallet/balance');
    return data as { balance: number; free_credits?: number; currency: string };
  },

  getTransactions: async (skip = 0, limit = 50) => {
    const { data } = await apiClient.get('/wallet/transactions', {
      params: { skip, limit },
    });
    return data as { transactions: any[]; total: number; total_credits?: number; total_debits?: number };
  },

  getUsageEvents: async (skip = 0, limit = 30) => {
    const { data } = await apiClient.get('/wallet/usage/events', {
      params: { skip, limit },
    });
    return data as { events: any[]; total: number };
  },

  createOrder: async (amount: number) => {
    const { data } = await apiClient.post('/payments/create-order', { amount });
    return data;
  },

  verifyPayment: async (payload: {
    razorpay_order_id: string;
    razorpay_payment_id: string;
    razorpay_signature: string;
    amount: number;
  }) => {
    const { data } = await apiClient.post('/payments/verify', payload);
    return data;
  },
};

// ─── Dashboard API ───────────────────────────────────────────────────────────

export const dashboardApi = {
  getStats: async () => {
    const { data } = await apiClient.get('/dashboard/stats');
    return data;
  },
};

// ─── Usage API ───────────────────────────────────────────────────────────────

export const usageApi = {
  getCurrent: async () => {
    const { data } = await apiClient.get('/usage/current');
    return data;
  },
};

// ─── Pricing API ─────────────────────────────────────────────────────────────

export const pricingApi = {
  getConfig: async () => {
    const { data } = await apiClient.get('/pricing/config');
    return data;
  },
};

// ─── Developer API ───────────────────────────────────────────────────────────

export const developerApi = {
  getApiKeys: async () => {
    const { data } = await apiClient.get('/dev/api-keys');
    return data as any[];
  },

  createApiKey: async (payload: {
    name: string;
    key_type?: string;
    environment?: string;
    scopes?: string[];
    budget_limit_inr?: number;
  }) => {
    const { data } = await apiClient.post('/dev/api-keys', {
      name: payload.name,
      key_type: payload.key_type || 'secret',
      environment: payload.environment || 'production',
      scopes: payload.scopes || ['storage.read', 'storage.write', 'files.upload'],
      budget_limit_inr: payload.budget_limit_inr,
    });
    return data;
  },

  deleteApiKey: async (id: string) => {
    await apiClient.delete(`/dev/api-keys/${id}`);
  },

  getBuckets: async () => {
    const { data } = await apiClient.get('/dev/buckets');
    return data as any[];
  },

  createBucket: async (payload: {
    name: string;
    description?: string;
    visibility?: string;
    max_file_size_mb?: number;
    auto_ocr?: boolean;
    encryption?: boolean;
  }) => {
    const { data } = await apiClient.post('/dev/buckets', payload);
    return data;
  },

  deleteBucket: async (id: string) => {
    await apiClient.delete(`/dev/buckets/${id}`);
  },

  getTemplates: async () => {
    const { data } = await apiClient.get('/dev/templates');
    return data as any[];
  },

  getWebhooks: async () => {
    const { data } = await apiClient.get('/dev/webhooks');
    return data as any[];
  },

  createWebhook: async (payload: {
    url: string;
    events: string[];
    description?: string;
  }) => {
    const { data } = await apiClient.post('/dev/webhooks', payload);
    return data;
  },

  deleteWebhook: async (id: string) => {
    await apiClient.delete(`/dev/webhooks/${id}`);
  },

  getLogs: async (limit = 50) => {
    const { data } = await apiClient.get('/dev/logs', { params: { limit } });
    return data as any[];
  },

  getUsage: async () => {
    const { data } = await apiClient.get('/dev/usage');
    return data;
  },
};

// ─── User API ────────────────────────────────────────────────────────────────

export const userApi = {
  getProfile: async () => {
    const { data } = await apiClient.get('/users/me');
    return mapUser(data);
  },

  updateProfile: async (updates: Partial<{ name: string }>) => {
    const { data } = await apiClient.patch('/users/me', updates);
    return mapUser(data);
  },
};

// ─── Life Vault & Emergency Vault API ─────────────────────────────────────────

export const vaultApi = {
  getCategories: async () => {
    const { data } = await apiClient.get('/vault/categories');
    return data;
  },

  getEmergencyVault: async () => {
    const { data } = await apiClient.get('/vault/emergency');
    return data;
  },

  setupEmergencyVault: async (pin: string, emergencyNote?: string) => {
    const { data } = await apiClient.post('/vault/emergency/setup', { pin, emergency_note: emergencyNote });
    return data;
  },

  addTrustedContact: async (contact: { name: string; relationship: string; phone?: string; email?: string }) => {
    const { data } = await apiClient.post('/vault/emergency/contacts', contact);
    return data;
  },

  removeTrustedContact: async (contactId: string) => {
    const { data } = await apiClient.delete(`/vault/emergency/contacts/${contactId}`);
    return data;
  },

  getExpiries: async () => {
    const { data } = await apiClient.get('/vault/expiries');
    return data;
  },

  aiSearch: async (query: string, category?: string, isEmergencyOnly?: boolean) => {
    const { data } = await apiClient.post('/vault/ai-search', { query, category, is_emergency_only: isEmergencyOnly });
    return data;
  },

  updateMetadata: async (fileId: string, metadata: any) => {
    const { data } = await apiClient.patch(`/vault/files/${fileId}/metadata`, metadata);
    return data;
  },
};

