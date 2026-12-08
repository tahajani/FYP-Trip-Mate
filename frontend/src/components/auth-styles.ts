import { StyleSheet } from 'react-native';

// App palette: deep teal with a terracotta accent that matches the red sandstone of Pakistan's monuments.
export const colors = {
  primary: '#0f766e',
  primaryDark: '#115e59',
  primarySoft: '#f0fdfa',
  primaryBorder: '#99f6e4',
  accent: '#c2410c',
  accentSoft: '#fff7ed',
  bg: '#f7f6f2',
  card: '#ffffff',
  text: '#0f172a',
  muted: '#64748b',
  border: '#e7e5e4',
  error: '#dc2626',
  errorBg: '#fef2f2',
};

export const shadow = {
  shadowColor: '#0f172a', shadowOpacity: 0.08, shadowRadius: 18,
  shadowOffset: { width: 0, height: 8 }, elevation: 4,
};

export const authStyles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  scroll: { flexGrow: 1, paddingBottom: 32 },
  header: { alignItems: 'center', marginBottom: 28 },
  logo: {
    width: 64, height: 64, borderRadius: 20, backgroundColor: colors.primary,
    alignItems: 'center', justifyContent: 'center', marginBottom: 14,
  },
  logoText: { fontSize: 30 },
  brand: { fontSize: 28, fontWeight: '800', color: colors.text },
  subtitle: { fontSize: 15, color: colors.muted, marginTop: 4, textAlign: 'center' },
  card: {
    width: '92%', maxWidth: 440, alignSelf: 'center', backgroundColor: colors.card,
    borderRadius: 24, padding: 22, gap: 14, marginTop: -48, ...shadow,
  },
  cardTitle: { fontSize: 22, fontWeight: '800', color: colors.text },
  cardSub: { fontSize: 14, color: colors.muted, marginTop: -8 },
  label: { fontSize: 13, fontWeight: '600', color: colors.text, marginBottom: 6 },
  inputWrap: {
    flexDirection: 'row', alignItems: 'center', borderWidth: 1.5,
    borderColor: colors.border, borderRadius: 14, backgroundColor: colors.bg,
  },
  inputFocused: { borderColor: colors.primary, backgroundColor: '#fff' },
  input: { flex: 1, paddingHorizontal: 14, paddingVertical: 13, fontSize: 16, color: colors.text },
  toggle: { paddingHorizontal: 14, paddingVertical: 10 },
  toggleText: { color: colors.primary, fontWeight: '600', fontSize: 13 },
  errorBox: { backgroundColor: colors.errorBg, borderRadius: 12, padding: 12 },
  errorText: { color: colors.error, fontSize: 14 },
  button: {
    backgroundColor: colors.primary, paddingVertical: 15, borderRadius: 14,
    alignItems: 'center', marginTop: 4,
  },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  divider: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dividerLine: { flex: 1, height: 1, backgroundColor: colors.border },
  dividerText: { color: colors.muted, fontSize: 12, fontWeight: '600' },
  footer: { flexDirection: 'row', justifyContent: 'center', marginTop: 22, gap: 6 },
  footerText: { color: colors.muted, fontSize: 15 },
  footerLink: { color: colors.primary, fontSize: 15, fontWeight: '700' },
});
