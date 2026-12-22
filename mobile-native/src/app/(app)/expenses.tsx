import * as DocumentPicker from 'expo-document-picker';
import { useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';

import { KeyboardScroll } from '@/components/keyboard-scroll';
import { PersonChips } from '@/components/person-chips';
import { Badge, Button, Card, Chip, DateField, EmptyState, ErrorBanner, Field, Row, SectionHeader, Segmented, Skeleton, success, type Tone, Txt, warn } from '@/components/ui';
import { api, type PickedMobileFile, uploadForm } from '@/lib/api';
import { parseDate } from '@/lib/dates';
import { downloadAndShare } from '@/lib/files';
import { space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';

interface Item {
  kind: 'company' | 'staff';
  id: number;
  no: string;
  date: string;
  from: string;
  to: string;
  category: string;
  description: string;
  amount: number;
  status: string;
  reply: string;
  receipt: boolean;
  actions: string[];
}
interface Data {
  company: Item[];
  staff: Item[];
  categories: string[];
  people: { id: number; name: string }[];
  accounts: { id: number; name: string }[];
}

const LABEL: Record<string, string> = { approve: 'Approve', reject: 'Reject', claim: 'Claim the money', pay: 'Mark paid', cancel: 'Cancel', accept: 'Accept', decline: 'Decline', received: 'Money received' };
const TONE: Record<string, Tone> = { Waiting: 'warning', Approved: 'info', Accepted: 'info', Claimed: 'warning', Paid: 'success', Settled: 'success', Rejected: 'danger', Declined: 'danger' };
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dubai' }).format(new Date());

async function pickReceipt(): Promise<PickedMobileFile | null> {
  const res = await DocumentPicker.getDocumentAsync({ type: ['image/*', 'application/pdf'], copyToCacheDirectory: true });
  const a = res.canceled ? undefined : res.assets?.[0];
  return a ? { uri: a.uri, name: a.name || 'receipt', mimeType: a.mimeType, size: a.size, file: a.file } : null;
}

/** Add what you spent for the company, claim it once approved, or claim money from a colleague. */
export default function ExpensesScreen() {
  const t = useTheme();
  const { data, error, reload } = useApi<Data>('/expenses', { pollMs: 30_000 });
  const [tab, setTab] = useState<'add' | 'company' | 'staff'>('add');
  const [from, setFrom] = useState<number | null>(null);
  const [date, setDate] = useState(today);
  const [category, setCategory] = useState('Travel');
  const [amount, setAmount] = useState('');
  const [what, setWhat] = useState('');
  const [receipt, setReceipt] = useState<PickedMobileFile | null>(null);
  const [busy, setBusy] = useState(false);
  const [declining, setDeclining] = useState<{ item: Item; action: string; note: string } | null>(null);

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      success();
    } catch (e) {
      warn();
      Alert.alert('Not saved', (e as Error).message);
    } finally {
      setBusy(false);
      reload();
    }
  };
  const sendReceipt = (kind: string, id: number, file: PickedMobileFile) => uploadForm(`/api/v1/expenses/${kind}/${id}/receipt`, [file]);
  const add = () => {
    const aed = Number(amount.replace(/,/g, ''));
    const problem = !parseDate(date) ? 'Write the date as DD/MM/YYYY.' : !(aed > 0) ? 'Enter the amount.' : what.trim().length < 2 ? 'Write what the money was spent on.' : '';
    if (problem) {
      warn();
      return Alert.alert('Almost there', problem);
    }
    void run(async () => {
      const r = await api<{ kind: 'company' | 'staff'; id: number }>('/expenses', { body: { date, category, description: what.trim(), amount: aed, claimFrom: from ?? undefined } });
      const file = receipt;
      setAmount('');
      setWhat('');
      setReceipt(null);
      setTab(r.kind);
      if (file) {
        try {
          await sendReceipt(r.kind, r.id, file);
        } catch (e) {
          Alert.alert('Saved, receipt not sent', `${(e as Error).message}\nAdd the receipt from the list.`);
        }
      }
    });
  };
  const act = (item: Item, action: string, extra: Record<string, unknown> = {}) => void run(() => api(`/expenses/${item.kind}/${item.id}/${action}`, { body: extra }));
  const press = (item: Item, action: string) => {
    if (action === 'reject' || action === 'decline') return setDeclining({ item, action, note: '' });
    if (action === 'cancel')
      return Alert.alert('Cancel this claim?', item.description, [
        { text: 'Keep', style: 'cancel' },
        { text: 'Cancel claim', style: 'destructive', onPress: () => act(item, action) },
      ]);
    if (action === 'pay') {
      const accounts = data?.accounts ?? [];
      if (accounts.length < 2) return act(item, action, { accountId: accounts[0]?.id });
      return Alert.alert('Paid from which account?', undefined, [...accounts.slice(0, 2).map((a) => ({ text: a.name, onPress: () => act(item, action, { accountId: a.id }) })), { text: 'Back', style: 'cancel' as const }]);
    }
    act(item, action);
  };

  const items = tab === 'staff' ? data?.staff : data?.company;
  return (
    <KeyboardScroll style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: space.lg, paddingBottom: 80, gap: space.md }}>
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'add', label: 'Add' },
          { value: 'company', label: 'Company' },
          { value: 'staff', label: 'Between staff' },
        ]}
      />
      {error && !data ? <ErrorBanner message={error.message} onRetry={reload} /> : null}
      {!data && !error ? <Skeleton height={260} /> : null}
      {data && tab === 'add' ? (
        <Card style={{ gap: space.md }}>
          <Txt variant="field">Who pays you back</Txt>
          <PersonChips people={data.people} value={from} all="The company" onChange={setFrom} />
          <Field label="Amount (AED)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="120.50" />
          <Field label="What for" value={what} onChangeText={setWhat} maxLength={500} placeholder="Petrol for the Marina viewing" />
          <Txt variant="field">Category</Txt>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 6 }}>
            {data.categories.map((c) => (
              <Chip key={c} label={c} selected={category === c} onPress={() => setCategory(c)} />
            ))}
          </ScrollView>
          <DateField label="Date" value={date} onChange={setDate} />
          <Button kind="secondary" icon="paperclip" title={receipt ? receipt.name : 'Add receipt (photo or PDF)'} onPress={() => void pickReceipt().then((f) => f && setReceipt(f))} />
          <Button title={from ? 'Send claim' : 'Send for approval'} loading={busy} onPress={add} />
          <Txt variant="caption" tone="muted">
            {from ? 'Your colleague accepts or declines. Press Money received once you are paid.' : 'Once it is approved, press Claim the money in the Company list.'}
          </Txt>
        </Card>
      ) : null}
      {declining ? (
        <Card style={{ gap: space.md }}>
          <SectionHeader title={`${LABEL[declining.action]}: ${declining.item.description}`} />
          <Field label="Reason" value={declining.note} onChangeText={(note) => setDeclining({ ...declining, note })} autoFocus />
          <Row style={{ gap: space.sm }}>
            <Button small kind="secondary" title="Back" onPress={() => setDeclining(null)} />
            <Button
              small
              kind="danger"
              title={LABEL[declining.action]!}
              onPress={() => {
                act(declining.item, declining.action, { note: declining.note });
                setDeclining(null);
              }}
            />
          </Row>
        </Card>
      ) : null}
      {data && tab !== 'add' ? (
        items?.length ? (
          items.map((x) => (
            <Card key={`${x.kind}-${x.id}`} style={{ gap: 6 }}>
              <Row style={{ justifyContent: 'space-between', gap: space.sm }}>
                <Txt style={{ fontWeight: '700' }}>AED {x.amount.toLocaleString('en-US', { minimumFractionDigits: 2 })}</Txt>
                <Badge label={x.status} tone={TONE[x.status]} />
              </Row>
              <Txt>{x.description}</Txt>
              <Txt variant="caption" tone="muted">
                {x.date} · {x.category} · {x.kind === 'staff' ? `${x.from} claims from ${x.to}` : x.from}
              </Txt>
              {x.reply ? <Txt variant="caption">{x.reply}</Txt> : null}
              {x.actions.length || x.receipt ? (
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.sm, marginTop: 4 }}>
                  {x.actions.map((a) => (
                    <Button key={a} small disabled={busy} kind={['approve', 'claim', 'accept', 'pay', 'received'].includes(a) ? 'primary' : 'secondary'} title={LABEL[a]!} onPress={() => press(x, a)} />
                  ))}
                  {x.receipt ? (
                    <Button
                      small
                      kind="secondary"
                      icon="eye"
                      title="Receipt"
                      onPress={() => void downloadAndShare(`/expenses/${x.kind}/${x.id}/receipt`, `receipt-${x.no}`, 'application/octet-stream').catch((e) => Alert.alert('Could not open', (e as Error).message))}
                    />
                  ) : x.actions.includes('cancel') ? (
                    <Button small kind="secondary" icon="paperclip" title="Add receipt" onPress={() => void pickReceipt().then((f) => f && run(() => sendReceipt(x.kind, x.id, f)))} />
                  ) : null}
                </View>
              ) : null}
            </Card>
          ))
        ) : (
          <EmptyState icon="money" title={tab === 'staff' ? 'No claims between staff' : 'No expenses yet'} body="Press Add to enter one." />
        )
      ) : null}
    </KeyboardScroll>
  );
}
