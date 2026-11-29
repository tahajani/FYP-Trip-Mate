// GoogleSignInButton.native.tsx  Android/iOS: native Google Sign-In (needs a development build, not Expo Go).
// The web version stays in GoogleSignInButton.tsx; Expo picks this file on native automatically.
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TurboModuleRegistry } from 'react-native';

// No top-level import of the library on purpose: in Expo Go the native module does not exist and the import
// itself crashes the login screen. We first ASK whether the module exists (get() returns null, it never throws),
// and only then load the library. Without it the Google button is hidden and email login still works.
let GS: typeof import('@react-native-google-signin/google-signin') | null = null;
if (TurboModuleRegistry.get('RNGoogleSignin') != null) {
  try {
    GS = require('@react-native-google-signin/google-signin');
  } catch {
    GS = null;
  }
}

type Props = {
  onIdToken: (idToken: string) => Promise<void>;
  onError?: (message: string) => void;
};

const WEB_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
const IOS_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;

let configured = false;
function configureOnce() {
  if (configured || !WEB_ID || !GS) return;
  // webClientId on purpose (not the Android id): the idToken's audience is then the web client,
  // which the backend already accepts in GOOGLE_CLIENT_IDS.
  GS.GoogleSignin.configure({ webClientId: WEB_ID, iosClientId: IOS_ID });
  configured = true;
}

export default function GoogleSignInButton({ onIdToken, onError }: Props) {
  const [busy, setBusy] = useState(false);
  useEffect(() => { configureOnce(); }, []);
  if (!WEB_ID || !GS) return null; // no web client id, or running in Expo Go
  const { GoogleSignin, isErrorWithCode, isSuccessResponse, statusCodes } = GS;

  const signIn = async () => {
    setBusy(true);
    try {
      configureOnce();
      await GoogleSignin.hasPlayServices({ showPlayServicesUpdateDialog: true });
      await GoogleSignin.signOut().catch(() => {}); // always show the account picker
      const res = await GoogleSignin.signIn();
      if (!isSuccessResponse(res)) return; // user closed the picker
      const idToken = res.data.idToken;
      if (!idToken) throw new Error('Google did not return an idToken (check the web client id)');
      await onIdToken(idToken);
    } catch (e: any) {
      if (isErrorWithCode(e) && e.code === statusCodes.IN_PROGRESS) return;
      if (isErrorWithCode(e) && e.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        onError?.('Google Play Services is phone par available nahi');
      } else {
        onError?.(e?.response?.data?.message ?? e?.message ?? 'Google login failed');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Pressable style={[styles.button, busy && styles.disabled]} disabled={busy} onPress={signIn}>
      {busy ? <ActivityIndicator /> : <Text style={styles.text}>Continue with Google</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    borderWidth: 1,
    borderColor: '#d0d0d0',
    borderRadius: 10,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 12,
    backgroundColor: '#fff',
  },
  disabled: { opacity: 0.6 },
  text: { fontSize: 16, fontWeight: '600', color: '#222' },
});