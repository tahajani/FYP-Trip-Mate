import { Redirect, Stack, usePathname } from 'expo-router';
import { useAuth } from '../../context/AuthContext';

export default function AppLayout() {
  const { user } = useAuth();
  const pathname = usePathname();

  // Not logged in: go to the login screen
  if (!user) return <Redirect href="/login" />;

  // No interests yet (for example a new Google user): onboarding first
  const needsOnboarding = !user.interests || user.interests.length === 0;
  if (needsOnboarding && pathname !== '/onboarding') {
    return <Redirect href="/onboarding" />;
  }

  return <Stack screenOptions={{ headerShown: false }} />;
}