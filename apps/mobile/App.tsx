import { StatusBar } from 'expo-status-bar';
import { Pressable, SafeAreaView, ScrollView, StyleSheet, Text, View } from 'react-native';
import { colors, radius, space, touchMin } from '@hr/design-tokens';

export default function App() {
  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Text style={styles.muted}>Merhaba, Ayşe</Text>
          <Text style={styles.title}>Bugünkü vardiyan</Text>
        </View>

        <View style={styles.shiftCard}>
          <Text style={styles.shiftMeta}>08:00 – 16:00 · Depo 2</Text>
          <Text style={styles.shiftTitle}>Giriş yapmadın</Text>
          <Text style={styles.shiftMeta}>Kapıdaki QR kodu okut</Text>
        </View>

        <View style={styles.card}>
          <View>
            <Text style={styles.muted}>İzin bakiyesi</Text>
            <Text style={styles.stat}>9 gün</Text>
          </View>
          <View style={styles.pendingPill}>
            <Text style={styles.pendingText}>1 talep bekliyor</Text>
          </View>
        </View>

        <View style={styles.card}>
          <View>
            <Text style={styles.muted}>Zimmetim</Text>
            <Text style={styles.statSmall}>2 ekipman</Text>
          </View>
          <Text style={styles.link}>Gör →</Text>
        </View>

        <Pressable style={({ pressed }) => [styles.accentButton, pressed && { opacity: 0.85 }]}>
          <Text style={styles.accentButtonText}>İzin talep et</Text>
        </Pressable>
      </ScrollView>
      <StatusBar style="dark" />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  content: { padding: space[5], gap: space[4] },
  header: { gap: space[1] },
  muted: { fontSize: 13, color: colors.textMuted },
  title: { fontSize: 22, fontWeight: '800', color: colors.text },
  shiftCard: {
    backgroundColor: colors.primary,
    borderRadius: radius.lg,
    padding: space[5],
    gap: space[2],
  },
  shiftMeta: { fontSize: 14, color: '#FFFFFF' },
  shiftTitle: { fontSize: 22, fontWeight: '800', color: '#FFFFFF' },
  card: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    padding: space[4],
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  stat: { fontSize: 22, fontWeight: '800', color: colors.text },
  statSmall: { fontSize: 16, fontWeight: '700', color: colors.text },
  pendingPill: {
    backgroundColor: '#FEF3C7',
    borderRadius: radius.pill,
    paddingHorizontal: space[3],
    paddingVertical: space[2],
  },
  pendingText: { fontSize: 12, fontWeight: '700', color: '#92400E' },
  link: { fontSize: 14, fontWeight: '700', color: colors.primary },
  accentButton: {
    minHeight: touchMin,
    borderRadius: radius.md,
    backgroundColor: colors.accentStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accentButtonText: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
});
