import { Ionicons } from '@expo/vector-icons';
import * as Linking from 'expo-linking';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Platform, Text, View } from 'react-native';
import { getPushPermission, registerForPush, type PushPermission } from '@/lib/push';
import { colors, font, spacing } from '@/lib/theme';
import { Button, Notice } from './ui';

/** Explains why push is useful and asks for permission; points to the settings if it was denied. */
export function PushBanner() {
  const [permission, setPermission] = useState<PushPermission | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      getPushPermission().then(setPermission).catch(() => setPermission(null));
    }, []),
  );

  if (permission === null || (permission === 'granted' && !problem)) return null;

  if (permission === 'granted' && problem) {
    return (
      <Notice tone="warning" icon="warning">
        <Text style={font.body}>Push ist erlaubt, aber dieses Gerät konnte nicht registriert werden: {problem}</Text>
      </Notice>
    );
  }

  if (permission === 'install') {
    return <InstallHint />;
  }

  if (permission === 'unsupported') {
    return (
      <Notice tone="warning" icon="notifications-off">
        <Text style={font.body}>
          Dieser Browser kann keine Push-Nachrichten empfangen. Einladungen findest du trotzdem in deiner
          Mitteilungsübersicht (Glocke oben rechts).
        </Text>
      </Notice>
    );
  }

  if (permission === 'denied') {
    return (
      <Notice tone="warning" icon="notifications-off">
        <Text style={font.body}>
          Benachrichtigungen sind ausgeschaltet. Du verpasst Einladungen, solange die App geschlossen ist – sie landen
          aber weiterhin in deiner Mitteilungsübersicht (Glocke oben rechts).
        </Text>
        {Platform.OS === 'web' ? (
          <Text style={font.small}>
            iPhone: Einstellungen → Mitteilungen → Shisha Connect → Mitteilungen erlauben. Im Browser am Computer: in den
            Website-Einstellungen Benachrichtigungen erlauben.
          </Text>
        ) : (
          <Button title="Einstellungen öffnen" icon="settings-outline" variant="secondary" small onPress={() => Linking.openSettings()} />
        )}
      </Notice>
    );
  }

  return (
    <Notice icon="notifications">
      <Text style={font.body}>
        Damit du sofort erfährst, wenn jemand zur Shisha einlädt, braucht die App deine Erlaubnis für Mitteilungen.
      </Text>
      <Button
        title="Benachrichtigungen erlauben"
        icon="notifications-outline"
        small
        loading={busy}
        onPress={async () => {
          setBusy(true);
          const result = await registerForPush(true);
          setBusy(false);
          setPermission(await getPushPermission());
          setProblem(result.ok || result.reason === 'denied' ? null : result.message);
        }}
      />
    </Notice>
  );
}

/** iPhone Safari: Web Push only works for apps added to the home screen. */
export function InstallHint() {
  const steps: { icon: React.ComponentProps<typeof Ionicons>['name']; text: string }[] = [
    { icon: 'share-outline', text: 'Unten in Safari auf „Teilen“ tippen' },
    { icon: 'add-circle-outline', text: '„Zum Home-Bildschirm“ wählen und „Hinzufügen“' },
    { icon: 'apps-outline', text: 'Shisha Connect über das neue Symbol öffnen' },
  ];
  return (
    <Notice icon="phone-portrait-outline">
      <Text style={[font.body, { fontWeight: '600' }]}>Als App installieren, um Push-Nachrichten zu bekommen</Text>
      {steps.map((step, i) => (
        <View key={step.text} style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm }}>
          <Text style={[font.small, { color: colors.accent, fontWeight: '700', width: 14 }]}>{i + 1}</Text>
          <Ionicons name={step.icon} size={18} color={colors.text} />
          <Text style={[font.small, { color: colors.text, flex: 1 }]}>{step.text}</Text>
        </View>
      ))}
      <Text style={font.small}>Danach meldest du dich dort an und erlaubst die Mitteilungen.</Text>
    </Notice>
  );
}
