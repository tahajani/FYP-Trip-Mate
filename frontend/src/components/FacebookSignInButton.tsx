// Facebook login (proposal, Module 1: "Google and Facebook social login used strictly for identity").
// The app gets a Facebook access token; the backend checks it with Facebook (debug_token + /me) and logs the user in.
// Shown only when EXPO_PUBLIC_FACEBOOK_APP_ID is set. Works on the web; on a phone it needs a development build
// with the fb<APP_ID> URL scheme (see the setup notes).
import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text } from 'react-native';
import * as WebBrowser from 'expo-web-browser';
import * as Facebook from 'expo-auth-session/providers/facebook';

WebBrowser.maybeCompleteAuthSession();

type Props = {
  onAccessToken: (accessToken: string) => Promise<void>;
  onError?: (message: string) => void;
};

const APP_ID = process.env.EXPO_PUBLIC_FACEBOOK_APP_ID;

// The Facebook hook throws when there is no app id, so the check happens before the hook runs.
export default function FacebookSignInButton(props: Props) {
  if (!APP_ID) return null;
  return <FacebookSignInInner {...props} />;
}

function FacebookSignInInner({ onAccessToken, onError }: Props) {
  const [busy, setBusy] = useState(false);
  const [request, response, promptAsync] = Facebook.useAuthRequest({ clientId: APP_ID, scopes: ['public_profile', 'email'] });

  useEffect(() => {
    if (!response) return;
    if (response.type === 'success') {
      const token = response.authentication?.accessToken ?? (response.params as any)?.access_token;
      if (!token) {
        onError?.('Facebook did not return an access token');
        return;
      }
      setBusy(true);
      onAccessToken(token)
        .catch((e) => onError?.(e?.response?.data?.message ?? e?.message ?? 'Facebook login failed'))
        .finally(() => setBusy(false));
    } else if (response.type === 'error') {
      onError?.(response.error?.message ?? 'Facebook sign-in failed');
    }
  }, [response]);

  return (
    <Pressable
      style={[styles.button, (!request || busy) && styles.disabled]}
      disabled={!request || busy}
      onPress={() => promptAsync()}
      accessibilityRole="button"
    >
      {busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.text}>Continue with Facebook</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: { borderRadius: 10, paddingVertical: 14, alignItems: 'center', marginTop: 10, backgroundColor: '#1877F2' },
  disabled: { opacity: 0.6 },
  text: { fontSize: 16, fontWeight: '600', color: '#fff' },
});