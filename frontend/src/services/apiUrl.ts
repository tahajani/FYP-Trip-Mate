// Works out the backend address so the app runs on any network without editing .env.
// In development the phone loads the app from Metro on your PC (e.g. 192.168.1.7:8081),
// so the same IP with the backend port is your backend.
import Constants from 'expo-constants';
import { Platform } from 'react-native';

const API_PORT = process.env.EXPO_PUBLIC_API_PORT ?? '5000';
const ENV_URL = process.env.EXPO_PUBLIC_API_URL;

const isLocal = (url?: string) => !url || /\/\/(localhost|127\.0\.0\.1)(:|\/|$)/.test(url);

// "192.168.1.7:8081" -> "192.168.1.7"
function metroHost(): string | null {
  const hostUri =
    Constants.expoConfig?.hostUri ??
    (Constants as any).expoGoConfig?.debuggerHost ??
    (Constants as any).manifest2?.extra?.expoGo?.debuggerHost;
  if (!hostUri) return null;
  return String(hostUri).split(':')[0] || null;
}

export function resolveApiUrl(): string {
  // a real server address in .env (for example a deployed backend) always wins
  if (!isLocal(ENV_URL)) return ENV_URL!.replace(/\/+$/, '');

  // web: the backend runs on the same machine as the browser page
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    return `http://${window.location.hostname}:${API_PORT}/api`;
  }

  // phone / emulator in development: the PC that serves Metro also runs the backend
  const host = metroHost();
  if (host && host !== 'localhost' && host !== '127.0.0.1') return `http://${host}:${API_PORT}/api`;

  // Android emulator without a Metro host: 10.0.2.2 is the PC
  if (Platform.OS === 'android') return `http://10.0.2.2:${API_PORT}/api`;
  return `http://localhost:${API_PORT}/api`;
}

export const API_URL = resolveApiUrl();