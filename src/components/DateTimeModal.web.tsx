// Web variant: the browser's own date/time input (on iPhone Safari: the native wheel picker).
import { createElement, useState } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { colors, font, radius, spacing } from '@/lib/theme';
import { Button } from './ui';

function toLocalInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function DateTimeModal({
  visible,
  initial,
  onConfirm,
  onCancel,
}: {
  visible: boolean;
  initial: Date;
  onConfirm: (date: Date) => void;
  onCancel: () => void;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      {visible && <Sheet initial={initial} onConfirm={onConfirm} onCancel={onCancel} />}
    </Modal>
  );
}

function Sheet({ initial, onConfirm, onCancel }: { initial: Date; onConfirm: (date: Date) => void; onCancel: () => void }) {
  const [value, setValue] = useState(toLocalInput(initial));
  const parsed = value ? new Date(value) : null;
  const valid = !!parsed && !Number.isNaN(parsed.getTime());

  return (
    <View style={styles.backdrop}>
      <View style={styles.sheet}>
        <Text style={font.h2}>Datum und Uhrzeit</Text>
        {createElement('input', {
          type: 'datetime-local',
          value,
          min: toLocalInput(new Date()),
          step: 300,
          onChange: (event: { target: { value: string } }) => setValue(event.target.value),
          style: {
            colorScheme: 'dark',
            background: colors.glass,
            color: colors.text,
            border: `1px solid ${colors.border}`,
            borderRadius: radius.md,
            padding: '14px 16px',
            fontSize: 18,
            fontFamily: '-apple-system, BlinkMacSystemFont, system-ui, sans-serif',
            width: '100%',
            boxSizing: 'border-box',
          },
        })}
        <View style={{ flexDirection: 'row', gap: spacing.md }}>
          <Button title="Abbrechen" variant="secondary" onPress={onCancel} style={{ flex: 1 }} />
          <Button title="Übernehmen" onPress={() => valid && onConfirm(parsed!)} disabled={!valid} style={{ flex: 1 }} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.6)' },
  sheet: {
    backgroundColor: colors.surface,
    borderTopLeftRadius: radius.lg,
    borderTopRightRadius: radius.lg,
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
    gap: spacing.md,
  },
});
