import axios from 'axios';
import { IReportAnalysis, SaveReportAnalysisRequest } from '../models/IReportAnalysis';
import type { IBudget } from '../models/IBudget';
import type { Bank } from '../models/Bank';
import type { ReportSendPeriod } from '../models/ReportSendPeriod';
import type { CyclePayDays } from './IDataAnalysisService';
import type { CategoryDefinition } from '../data/categories';

declare const __API_URL__: string;
const VITE_API_URL =
  typeof __API_URL__ !== 'undefined' ? __API_URL__ : 'http://localhost:3001/api/v1';

const TOKEN_KEY = 'authToken';

const globalScope = globalThis as unknown as {
  localStorage?: {
    getItem(key: string): string | null;
    setItem(key: string, value: string): void;
    removeItem(key: string): void;
  };
  dispatchEvent?: (event: unknown) => boolean;
  CustomEvent?: new (type: string) => unknown;
};

let authToken: string | null = globalScope.localStorage?.getItem(TOKEN_KEY) ?? null;

function setToken(token: string): void {
  authToken = token;
  globalScope.localStorage?.setItem(TOKEN_KEY, token);
}

// Tabs share localStorage but each keeps its own token, so a stale tab must not remove the token
// of a login made in another tab.
function clearToken(): void {
  if (globalScope.localStorage?.getItem(TOKEN_KEY) === authToken) {
    globalScope.localStorage?.removeItem(TOKEN_KEY);
  }
  authToken = null;
}

function emitLogout(): void {
  if (globalScope.dispatchEvent && globalScope.CustomEvent) {
    globalScope.dispatchEvent(new globalScope.CustomEvent('auth:logout'));
  }
}

const api = axios.create({ baseURL: VITE_API_URL });

api.interceptors.request.use(config => {
  if (authToken) {
    config.headers = config.headers ?? {};
    config.headers.Authorization = `Bearer ${authToken}`;
  }
  return config;
});

api.interceptors.response.use(
  response => response,
  error => {
    if (error?.response?.status === 401) {
      clearToken();
      emitLogout();
    }
    return Promise.reject(error);
  }
);

export interface UserProfile {
  userId: number;
  firstName: string;
  lastName: string;
  email: string;
  emailVerified: boolean;
  pendingEmail: string | null;
  canDeleteAccount: boolean;
  canEmailReports: boolean;
  canSendFeedback: boolean;
}

export interface LoginResponse {
  token: string;
  user: UserProfile;
}

export interface ApiError {
  status?: number;
  error?: string;
  code?: string;
  retentionEndsAt?: string;
}

export function toApiError(err: unknown): ApiError {
  const response = (err as { response?: { status?: number; data?: Omit<ApiError, 'status'> } })
    ?.response;
  return { status: response?.status, ...response?.data };
}

let categoriesPromise: Promise<CategoryDefinition[]> | null = null;

export interface RegisterRequest {
  firstName: string;
  lastName: string;
  email: string;
  password: string;
}

export interface ReportConfig {
  autoSend: boolean;
  sendPeriod: ReportSendPeriod;
}

export const apiClient = {
  getCategories: async (): Promise<CategoryDefinition[]> => {
    categoriesPromise ??= api
      .get('/GetCategories')
      .then(response => response.data.categories as CategoryDefinition[])
      .catch(error => {
        categoriesPromise = null; // let the next caller retry
        throw error;
      });
    return categoriesPromise;
  },
  login: async (email: string, password: string): Promise<LoginResponse> => {
    const response = await api.post('/Login', { email, password });
    setToken(response.data.token);
    return response.data;
  },
  getProfile: async (): Promise<UserProfile> => {
    const response = await api.get('/Me');
    return response.data.user;
  },
  logout: (): void => {
    clearToken();
    emitLogout();
  },
  isAuthenticated: (): boolean => authToken != null,
  requestAccountDeletion: async (): Promise<void> => {
    await api.delete('/Account');
  },
  reactivateAccount: async (email: string, password: string): Promise<LoginResponse> => {
    const response = await api.post('/ReactivateAccount', { email, password });
    setToken(response.data.token);
    return response.data;
  },
  checkEmailAvailable: async (email: string): Promise<{ available: boolean }> => {
    const response = await api.post('/CheckEmail', { email });
    return response.data;
  },
  register: async (request: RegisterRequest): Promise<LoginResponse> => {
    const response = await api.post('/Register', request);
    setToken(response.data.token);
    return response.data;
  },
  forgotPassword: async (email: string): Promise<{ message: string }> => {
    const response = await api.post('/ForgotPassword', { email });
    return response.data;
  },
  validatePasswordReset: async (token: string): Promise<{ firstName: string }> => {
    const response = await api.post('/ValidatePasswordReset', { token });
    return response.data;
  },
  resetPassword: async (token: string, password: string): Promise<void> => {
    await api.post('/ResetPassword', { token, password });
  },
  resendVerification: async (): Promise<{ sentTo: string }> => {
    const response = await api.post('/ResendVerification');
    return response.data;
  },
  changeEmail: async (email: string, password: string): Promise<{ sentTo: string }> => {
    const response = await api.post('/ChangeEmail', { email, password });
    return response.data;
  },
  validateEmailVerification: async (
    token: string
  ): Promise<{ firstName: string; email: string }> => {
    const response = await api.post('/ValidateEmailVerification', { token });
    return response.data;
  },
  confirmEmail: async (token: string): Promise<void> => {
    await api.post('/ConfirmEmail', { token });
  },
  saveReportAnalysis: async (reportAnalysis: IReportAnalysis) => {
    try {
      const requestBody = {} as SaveReportAnalysisRequest;
      const reportAnalysisReq: IReportAnalysis = { ...reportAnalysis };
      requestBody.ReportAnalysis = reportAnalysisReq;
      await api.post(`/SaveReportInformation`, requestBody);
    } catch (error) {
      console.error('Error saving report analysis:', error);
      throw error;
    }
  },
  emailReport: async (month: number, year: number): Promise<void> => {
    await api.post('/EmailReport', { month, year });
  },
  submitFeedback: async (message: string): Promise<void> => {
    await api.post('/SubmitFeedback', { message });
  },
  getReportConfig: async (): Promise<ReportConfig> => {
    const response = await api.get('/ReportConfig');
    return response.data;
  },
  updateReportConfig: async (config: ReportConfig): Promise<ReportConfig> => {
    const response = await api.put('/ReportConfig', config);
    return response.data;
  },
  getPayDays: async (month: number, year: number): Promise<CyclePayDays | null> => {
    const response = await api.get('/GetPayDays', { params: { month, year } });
    return response.data;
  },
  processStatementFile: async (
    file: File,
    month: number,
    year: number,
    payDays: CyclePayDays,
    bank: Bank
  ) => {
    try {
      const formData = new FormData();
      formData.append('month', String(month));
      formData.append('year', String(year));
      formData.append('payDayPrevious', String(payDays.previousMonth));
      formData.append('payDayTarget', String(payDays.targetMonth));
      formData.append('bank', bank);
      formData.append('file', file);

      const response = await api.post(`/ProcessStatementFile`, formData, {
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });
      return response.data;
    } catch (error) {
      console.error('Error processing statement file:', error);
      throw error;
    }
  },
  getBudgetForMonth: async (month: number, year: number): Promise<{ budget: IBudget }> => {
    try {
      const response = await api.get(`/GetBudgetForMonth`, {
        params: { month, year },
      });
      return response.data;
    } catch (error) {
      console.error('Error fetching budget:', error);
      throw error;
    }
  },
  saveOrUpdateBudget: async (budget: IBudget): Promise<void> => {
    try {
      await api.post(`/SaveBudget`, { budget });
    } catch (error) {
      console.error('Error saving budget:', error);
      throw error;
    }
  },
  getLatestBudget: async (): Promise<{ budget: IBudget | null }> => {
    try {
      const response = await api.get(`/GetLatestBudget`);
      return response.data;
    } catch (error) {
      console.error('Error fetching latest budget:', error);
      throw error;
    }
  },
  getReportForMonth: async (
    month: number,
    year: number
  ): Promise<{ ReportAnalysis: IReportAnalysis | null; PreviousClosingBalance: number | null }> => {
    try {
      const response = await api.get(`/GetReportForMonth`, {
        params: { month, year },
      });
      return response.data;
    } catch (error) {
      console.error('Error fetching report for month:', error);
      throw error;
    }
  },
  getTrendAnalysis: async (months = 12): Promise<{ reports: IReportAnalysis[] }> => {
    try {
      const response = await api.get(`/GetTrendAnalysis`, {
        params: { months },
      });
      return response.data;
    } catch (error) {
      console.error('Error fetching trend analysis:', error);
      throw error;
    }
  },
  updateTransactionCategories: async (
    updates: Array<{ id: number; category: string }>
  ): Promise<number> => {
    try {
      const response = await api.put(`/UpdateTransactionCategories`, { updates });
      return response.data.updated;
    } catch (error) {
      console.error('Error updating transaction categories:', error);
      throw error;
    }
  },
};
