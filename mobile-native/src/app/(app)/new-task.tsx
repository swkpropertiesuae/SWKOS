import * as DocumentPicker from 'expo-document-picker';
import { router, useLocalSearchParams } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { Alert, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { KeyboardScroll } from '@/components/keyboard-scroll';
import { Icon } from '@/components/icon';
import { Avatar, Button, Card, Chip, Field, Row, success, Txt, warn } from '@/components/ui';
import { api, uploadAttachments, type PickedMobileFile } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { todayDubai } from '@/lib/format';
import { radius, space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';
import type { AssignableStaffMember, TaskPriority } from '@/lib/types';

const PRIORITIES: TaskPriority[] = ['Critical', 'High', 'Normal', 'Low'];

function addDays(n: number) {
  const d = new Date(`${todayDubai()}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

function fmtBytes(n?: number | null): string {
  if (!n || n <= 0) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

export default function NewTask() {
  const t = useTheme();
  const insets = useSafeAreaInsets();
  const { assignee, caseId, caseLabel } = useLocalSearchParams<{ assignee?: string; caseId?: string; caseLabel?: string }>();
  const { user } = useAuth();
  // Strictly server-filtered assignable staff: NEVER includes Owners or anyone senior to the logged-in user.
  const assignableQ = useApi<{ staff: AssignableStaffMember[]; myRank: number }>('/tasks/assignable-staff');
  const assignable = useMemo(() => assignableQ.data?.staff ?? [], [assignableQ.data?.staff]);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('Normal');
  const [due, setDue] = useState(todayDubai());
  const [pickedTo, setPickedTo] = useState<string | null>(null);
  const [files, setFiles] = useState<PickedMobileFile[]>([]);
  const [busy, setBusy] = useState(false);

  // Derive legal assignee cleanly: never accepts an Owner or senior via URL param or stale state.
  const to = useMemo(() => {
    if (!assignable.length) return pickedTo ?? user?.id ?? '';
    if (pickedTo && assignable.some((m) => m.userId === pickedTo)) return pickedTo;
    if (assignee && assignable.some((m) => m.userId === assignee)) return assignee;
    return user?.id ?? assignable[0]?.userId ?? '';
  }, [assignable, assignee, pickedTo, user?.id]);

  const dueOptions: [string, string][] = [
    ['Today', todayDubai()],
    ['Tomorrow', addDays(1)],
    ['In 3 days', addDays(3)],
    ['Next week', addDays(7)],
  ];

  const pickFiles = async () => {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: '*/*',
        multiple: true,
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.length) return;
      const picked: PickedMobileFile[] = res.assets.map((a) => ({
        uri: a.uri,
        name: a.name || 'attachment',
        mimeType: a.mimeType,
        size: a.size,
        file: a.file,
      }));
      setFiles((prev) => [...prev, ...picked].slice(0, 10));
    } catch (err) {
      warn();
      Alert.alert('Could not open file picker', (err as Error).message);
    }
  };

  const removeFile = (idx: number) => setFiles((prev) => prev.filter((_, i) => i !== idx));

  const savedId = useRef<string | undefined>(undefined);
  const save = async () => {
    if (!title.trim()) {
      warn();
      return;
    }
    setBusy(true);
    try {
      // Saved already but a file failed: only the files are sent again, never a second task.
      savedId.current ??= (await api<{ task?: { id: string } }>('/tasks', {
        body: {
          title: title.trim(),
          description: description.trim(),
          priority,
          dueDate: due,
          assignedTo: to || user?.id,
          caseId,
        },
      })).task?.id;
      if (files.length > 0 && savedId.current) {
        await uploadAttachments('tasks', savedId.current, files, { category: 'General' });
      }
      success();
      router.back();
    } catch (err) {
      warn();
      Alert.alert(savedId.current ? 'Task saved, file not sent' : 'Could not create task', savedId.current ? `${(err as Error).message}\nPress save to send the file again, or remove the file.` : (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const selectedMember = assignable.find((m) => m.userId === to);
  const targetName = selectedMember?.name ?? user?.name ?? 'Me';

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <KeyboardScroll
        style={{ flex: 1 }}
        contentContainerStyle={{ padding: space.xl, gap: space.lg, paddingBottom: Math.max(64, insets.bottom + 48) }}>
        <View>
          {caseLabel ? (
            <Txt tone="muted">For {caseLabel}</Txt>
          ) : (
            <Txt variant="caption" tone="muted">
              Updates instantly across SWK OS Web &amp; Mobile.
            </Txt>
          )}
        </View>

        <Field
          label="Task Title"
          value={title}
          onChangeText={setTitle}
          placeholder="e.g. Confirm viewing access with landlord"
          autoFocus
          maxLength={200}
        />

        <View style={{ gap: space.sm }}>
          <Txt variant="field">Priority</Txt>
          <Row style={{ gap: space.sm, flexWrap: 'wrap' }}>
            {PRIORITIES.map((p) => (
              <Chip
                key={p}
                label={p}
                selected={priority === p}
                color={p === 'Critical' ? t.danger : p === 'High' ? t.warning : undefined}
                onPress={() => setPriority(p)}
              />
            ))}
          </Row>
        </View>

        <View style={{ gap: space.sm }}>
          <Txt variant="field">Due Date</Txt>
          <Row style={{ gap: space.sm, flexWrap: 'wrap' }}>
            {dueOptions.map(([label, value]) => (
              <Chip key={label} label={label} selected={due === value} onPress={() => setDue(value)} />
            ))}
          </Row>
        </View>

        <View style={{ gap: space.sm }}>
          <Txt variant="field">Assign To</Txt>
          <Row style={{ gap: space.sm, flexWrap: 'wrap' }}>
            {assignable.length > 0 ? (
              assignable.map((m) => (
                <Chip
                  key={m.userId}
                  label={m.isSelf ? 'Myself' : `${m.name.split(' ')[0]}`}
                  selected={to === m.userId}
                  onPress={() => setPickedTo(m.userId)}
                />
              ))
            ) : (
              <Chip label="Myself" selected onPress={() => setPickedTo(user?.id ?? '')} />
            )}
          </Row>
          <Card style={{ backgroundColor: t.surfaceAlt, borderColor: t.border }}>
            <Row style={{ gap: space.sm }}>
              <Icon name="shield" size={16} color={t.primary} />
              <Txt variant="caption" tone="muted" style={{ flex: 1 }}>
                Tasks can only be assigned to yourself or eligible team members — never to Owners or senior leadership.
              </Txt>
            </Row>
          </Card>
          {to && to !== user?.id ? (
            <Row style={{ gap: space.sm }}>
              <Avatar size={24} name={targetName} />
              <Txt variant="caption" tone="muted" style={{ flex: 1 }}>
                {user?.name?.split(' ')[0]} → {targetName} ({selectedMember?.designation || 'Team'})
              </Txt>
            </Row>
          ) : null}
        </View>

        <Field label="Details / Notes (optional)" value={description} onChangeText={setDescription} multiline maxLength={2000} />

        <View style={{ gap: space.sm }}>
          <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: space.sm }}>
            <Txt variant="field" style={{ flex: 1, minWidth: 180 }}>
              Attachments (optional)
            </Txt>
            {files.length > 0 ? (
              <Txt variant="caption" tone="primary" style={{ flexShrink: 0 }}>
                {files.length} selected
              </Txt>
            ) : null}
          </Row>
          <Button title="Attach files" icon="paperclip" kind="secondary" small onPress={pickFiles} />
          {files.length > 0 ? (
            <Card padded={false}>
              {files.map((f, idx) => (
                <Row
                  key={`${f.name}-${idx}`}
                  style={{
                    paddingHorizontal: space.md,
                    paddingVertical: space.sm,
                    borderTopWidth: idx ? 1 : 0,
                    borderColor: t.border,
                  }}>
                  <Icon name="doc" size={16} color={t.primary} />
                  <View style={{ flex: 1 }}>
                    <Txt variant="caption" numberOfLines={1} style={{ fontWeight: '600' }}>
                      {f.name}
                    </Txt>
                    {f.size ? (
                      <Txt variant="caption" tone="faint" style={{ fontSize: 11 }}>
                        {fmtBytes(f.size)}
                      </Txt>
                    ) : null}
                  </View>
                  <Pressable
                    onPress={() => removeFile(idx)}
                    hitSlop={10}
                    accessibilityLabel={`Remove ${f.name}`}
                    style={{
                      width: 28,
                      height: 28,
                      borderRadius: radius.pill,
                      alignItems: 'center',
                      justifyContent: 'center',
                      backgroundColor: t.surfaceAlt,
                    }}>
                    <Icon name="close" size={13} color={t.textMuted} />
                  </Pressable>
                </Row>
              ))}
            </Card>
          ) : null}
        </View>

        <Button
          title={files.length > 0 ? `Save Task & Upload ${files.length} File${files.length === 1 ? '' : 's'}` : 'Save Task'}
          loading={busy}
          disabled={!title.trim()}
          onPress={save}
        />
      </KeyboardScroll>
    </View>
  );
}
