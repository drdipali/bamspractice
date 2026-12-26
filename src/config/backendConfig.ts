/**
 * Backend Cloud Configuration (Supabase / Firebase)
 *
 * To connect to your live remote Firebase or Supabase instance,
 * supply your project credentials below. If left as default, the app
 * uses the built-in Cloud Storage Engine with instant persistence and pre-seeded demo accounts.
 */

export const BACKEND_PROVIDER: 'supabase' | 'firebase' | 'cloud_sync' = 'cloud_sync';

function cleanEnvValue(raw: string | undefined, fallback: string): string {
  const val = String(raw || '').trim();
  if (!val || val === 'undefined' || val === 'null') {
    return fallback;
  }
  return val.replace(/\/+$/, '');
}

export const SUPABASE_CONFIG = {
  url: cleanEnvValue(
    process.env.EXPO_PUBLIC_SUPABASE_URL || process.env.VITE_SUPABASE_URL,
    'https://actbsxmvmaiajazgljek.supabase.co'
  ),
  anonKey: cleanEnvValue(
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY,
    'sb_publishable_7UPy1gt0PIEcFM10uiFWfQ_PNV6IMew'
  ),
};

export const WEB3FORMS_CONFIG = {
  endpoint: 'https://api.web3forms.com/submit',
  accessKey: cleanEnvValue(
    process.env.EXPO_PUBLIC_WEB3FORMS_ACCESS_KEY || process.env.VITE_WEB3FORMS_ACCESS_KEY,
    '5dc3e221-52c9-4f93-b9d8-ff5cf744f9f2'
  ),
  fromName: 'BAMS Practice Alerts',
};

export const FIREBASE_CONFIG = {
  apiKey: process.env.EXPO_PUBLIC_FIREBASE_API_KEY || 'YOUR_FIREBASE_API_KEY',
  authDomain: process.env.EXPO_PUBLIC_FIREBASE_AUTH_DOMAIN || 'YOUR_PROJECT.firebaseapp.com',
  projectId: process.env.EXPO_PUBLIC_FIREBASE_PROJECT_ID || 'YOUR_PROJECT_ID',
  storageBucket: process.env.EXPO_PUBLIC_FIREBASE_STORAGE_BUCKET || 'YOUR_PROJECT.appspot.com',
  messagingSenderId: process.env.EXPO_PUBLIC_FIREBASE_MESSAGING_SENDER_ID || 'YOUR_SENDER_ID',
  appId: process.env.EXPO_PUBLIC_FIREBASE_APP_ID || 'YOUR_APP_ID',
};

export const isRemoteSupabaseConfigured = (): boolean => {
  if (
    typeof navigator !== 'undefined' &&
    (navigator as any).webdriver &&
    !process.env.EXPO_PUBLIC_E2E_REMOTE
  ) {
    return false;
  }
  return (
    Boolean(SUPABASE_CONFIG.url) &&
    Boolean(SUPABASE_CONFIG.anonKey) &&
    !SUPABASE_CONFIG.url.includes('YOUR_PROJECT_ID') &&
    !SUPABASE_CONFIG.anonKey.includes('YOUR_SUPABASE_ANON_KEY')
  );
};

export const isRemoteFirebaseConfigured = (): boolean => {
  return (
    !FIREBASE_CONFIG.apiKey.includes('YOUR_FIREBASE_API_KEY') &&
    !FIREBASE_CONFIG.projectId.includes('YOUR_PROJECT_ID')
  );
};
