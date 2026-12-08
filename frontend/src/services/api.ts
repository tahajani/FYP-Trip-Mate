import axios from 'axios';
import { getToken } from './tokenStorage';
import { API_URL } from './apiUrl';

const api = axios.create({
  baseURL: process.env.EXPO_PUBLIC_API_URL,
  timeout: 15000,
});

// Every request carries the token automatically
api.interceptors.request.use(async (config) => {
  const token = await getToken();
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

// On 401 (expired or invalid token) or a suspended account, AuthContext logs the user out
let onUnauthorized: (() => void) | null = null;
export const setOnUnauthorized = (fn: () => void) => {
  onUnauthorized = fn;
};

api.interceptors.response.use(
  (res) => res,
  (error) => {
    const r = error.response;
    if (r?.status === 401 || (r?.status === 403 && r.data?.code === 'suspended')) onUnauthorized?.();
    return Promise.reject(error);
  }
);

export default api;