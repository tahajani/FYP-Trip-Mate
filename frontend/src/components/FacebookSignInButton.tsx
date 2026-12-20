// Facebook login (proposal, Module 1: "Google and Facebook social login used strictly for identity").
// The app gets a Facebook access token; the backend checks it with Facebook (debug_token + /me) and logs the user in
// (or creates the account the first time, so the same button works on the sign-up screen).
// Shown only when EXPO_PUBLIC_FACEBOOK_APP_ID is set.
// Web: works on localhost once the Meta app settings are done (see the setup notes).
// Phone: Expo Go cannot finish a Facebook login (its exp:// address is not accepted by Facebook),
// so in Expo Go the button explains this; a development build with the fb<APP_ID> scheme works.
import { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import * as WebBrowser from 'expo-web-browser';
import * as Facebook from 'expo-auth-session/providers/facebook';

WebBrowser.maybeCompleteAuthSession();

type Props = {
  onAccessToken: (accessToken: string) => Promise<void>;
  onError?: (message: string) => void;
  label?: string;
};

const APP_ID = process.env.EXPO_PUBLIC_FACEBOOK_APP_ID;
const IN_EXPO_GO = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

// The Facebook hook throws when there is no app id, so the check happens before the hook runs.
export default function FacebookSignInButton(props: Props) {
  if (!APP_ID) return null;
  if (IN_EXPO_GO) {
    return (
      <FacebookButton
        label={props.label}
        onPress={() => props.onError?.('Facebook login works in the installed TripMate app or on the web. Expo Go cannot open it, please use email or Google here.')}
      />
    );
  }
  return <FacebookSignInInner {...props} />;
}

// turns Facebook's error text into a short message for the user
function friendly(raw?: string): string {
  const t = (raw || '').toLowerCase();
  if (t.includes('scope')) return 'Facebook app setup is incomplete: the email permission is not added yet.';
  if (t.includes('domain') || t.includes('redirect') || t.includes('url')) return 'Facebook app setup is incomplete: this address is not allowed in the Facebook app settings.';
  if (t.includes('cancel') || t.includes('dismiss')) return 'Facebook login was cancelled.';
  return raw || 'Facebook sign-in failed. Please try again.';
}

function FacebookSignInInner({ onAccessToken, onError, label }: Props) {
  const [busy, setBusy] = useState(false);
  const [request, response, promptAsync] = Facebook.useAuthRequest({
    clientId: APP_ID,
    scopes: ['public_profile', 'email'],
  });

  // The exact address Facebook sends the user back to. Copy it from the console into
  // Meta dashboard > Facebook Login > Settings > Valid OAuth Redirect URIs.
  useEffect(() => {
    if (request?.redirectUri) console.log('[Facebook] redirectUri =', request.redirectUri);
  }, [request?.redirectUri]);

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
      onError?.(friendly(response.error?.message ?? (response.params as any)?.error_description));
    }
  }, [response]);

  return (
    <FacebookButton
      label={label}
      busy={busy}
      disabled={!request || busy}
      onPress={() => promptAsync(Platform.OS === 'web' ? { windowFeatures: { width: 520, height: 640 } } : undefined)}
    />
  );
}

function FacebookButton({ label = 'Continue with Facebook', busy, disabled, onPress }: {
  label?: string; busy?: boolean; disabled?: boolean; onPress: () => void;
}) {
  return (
    <Pressable
      style={({ pressed }) => [styles.button, disabled && styles.disabled, pressed && styles.pressed]}
      disabled={disabled}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      {busy ? (
        <ActivityIndicator color="#fff" />
      ) : (
        <>
          <View style={styles.badge}><Text style={styles.f}>f</Text></View>
          <Text style={styles.text}>{label}</Text>
        </>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10,
    borderRadius: 12, paddingVertical: 13, marginTop: 10, backgroundColor: '#1877F2',
  },
  pressed: { opacity: 0.85 },
  disabled: { opacity: 0.6 },
  badge: { width: 22, height: 22, borderRadius: 11, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'flex-end', overflow: 'hidden' },
  f: { color: '#1877F2', fontSize: 19, fontWeight: '900', lineHeight: 21, marginRight: -3 },
  text: { fontSize: 16, fontWeight: '700', color: '#fff' },
});