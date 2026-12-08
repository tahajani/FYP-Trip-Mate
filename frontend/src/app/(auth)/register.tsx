import { useState } from 'react';
import {
  View, Text, Pressable, ActivityIndicator, KeyboardAvoidingView,
  ScrollView, Platform,
} from 'react-native';
import { Link } from 'expo-router';
import { useAuth } from '../../context/AuthContext';
import AuthField from '../../components/AuthField';
import AuthHero from '../../components/AuthHero';
import { authStyles as s } from '../../components/auth-styles';

export default function Register() {
  const { register } = useAuth();
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const onSubmit = async () => {
    if (!name.trim() || !email.trim() || !password) {
      return setError('Please fill in all fields.');
    }
    if (password.length < 6) {
      return setError('The password must be at least 6 characters.');
    }
    setError('');
    setLoading(true);
    try {
      await register(name.trim(), email.trim().toLowerCase(), password);
    } catch (e: any) {
      setError(e.response?.data?.message ?? 'Sign up failed. Please try again.');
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
        <AuthHero image={require('../../../assets/destinations/karachi.jpg')} caption="MAZAR-E-QUAID · KARACHI" />

        <View style={s.card}>
          <Text style={s.cardTitle}>Create your account</Text>
          <Text style={s.cardSub}>Find companions and plan trips across Pakistan</Text>
          <AuthField
            label="Name"
            placeholder="Your full name"
            value={name}
            onChangeText={setName}
          />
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
            placeholder="At least 6 characters"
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
            {loading ? <ActivityIndicator color="#fff" /> : <Text style={s.buttonText}>Create account</Text>}
          </Pressable>
        </View>

        <View style={s.footer}>
          <Text style={s.footerText}>Already have an account?</Text>
          <Link href="/login" style={s.footerLink}>Log in</Link>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}