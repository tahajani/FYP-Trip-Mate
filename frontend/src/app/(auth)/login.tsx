import { useState } from 'react';
import {
  View, Text, Pressable, ActivityIndicator, KeyboardAvoidingView,
  ScrollView, Platform,
} from 'react-native';
import { Link } from 'expo-router';
import { useAuth } from '../../context/AuthContext';
import AuthField from '../../components/AuthField';
import GoogleSignInButton from '../../components/GoogleSignInButton';
import FacebookSignInButton from '../../components/FacebookSignInButton';
import AuthHero from '../../components/AuthHero';
import { authStyles as s } from '../../components/auth-styles';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { login, loginWithGoogle, loginWithFacebook } = useAuth();

  const onSubmit = async () => {
    if (!email.trim() || !password) {
      return setError('Enter your email and password.');
    }
    setError('');
    setLoading(true);
    try {
      await login(email.trim().toLowerCase(), password);
    } catch (e: any) {
      setError(e.response?.data?.message ?? 'Login failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={s.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={s.scroll} keyboardShouldPersistTaps="handled">
        <AuthHero image={require('../../../assets/destinations/lahore.jpg')} caption="BADSHAHI MOSQUE · LAHORE" />

        <View style={s.card}>
          <Text style={s.cardTitle}>Welcome back</Text>
          <Text style={s.cardSub}>Log in to continue planning</Text>
          <AuthField
            label="Email"
            placeholder="you@example.com"
            autoCapitalize="none"
            keyboardType="email-address"
            value={email}
            onChangeText={setEmail}
          />
          <AuthField
            label="Password"
            placeholder="Your password"
            isPassword
            value={password}
            onChangeText={setPassword}
          />

          {!!error && (
            <View style={s.errorBox}><Text style={s.errorText}>{error}</Text></View>
          )}

          <Pressable
            style={[s.button, loading && s.buttonDisabled]}
            onPress={onSubmit}
            disabled={loading}
          >
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={s.buttonText}>Log in</Text>}
          </Pressable>

          <View style={s.divider}>
            <View style={s.dividerLine} />
            <Text style={s.dividerText}>OR</Text>
            <View style={s.dividerLine} />
          </View>

          <GoogleSignInButton onIdToken={loginWithGoogle} onError={setError} />
          <FacebookSignInButton onAccessToken={loginWithFacebook} onError={setError} />
        </View>

        <View style={s.footer}>
          <Text style={s.footerText}>New to TripMate?</Text>
          <Link href="/register" style={s.footerLink}>Sign up</Link>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}