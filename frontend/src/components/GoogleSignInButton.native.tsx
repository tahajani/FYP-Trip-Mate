// GoogleSignInButton.native.tsx  Android/iOS: native Google Sign-In (needs a development build, not Expo Go).
// The web version stays in GoogleSignInButton.tsx; Expo picks this file on native automatically.
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';
import {
  GoogleSignin,
  isErrorWithCode,
  isSuccessResponse,
  statusCodes,
} from '@react-native-google-signin/google-signin';

type Props = {
  onIdToken: (idToken: string) => Promise<void>;
  onError?: (message: string) => void;
};

const WEB_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
const IOS_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;

let configured = false;
function configureOnce() {
  if (configured || !WEB_ID) return;
  // webClientId on purpose (not the Android id): the idToken's audience is then the web client,
  // which the backend already accepts in GOOGLE_CLIENT_IDS.
  GoogleSignin.configure({ webClientId: WEB_ID, iosClientId: IOS_ID });
  configured = true;
}

export default function GoogleSignInButton({ onIdToken, onError }: Props) {
  const [busy, setBusy] = useState(false);
  useEffect(() => { configureOnce(); }, []);
  if (!WEB_ID) return null;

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