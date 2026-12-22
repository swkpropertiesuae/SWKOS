import * as DocumentPicker from 'expo-document-picker';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
import { Alert, ScrollView, View } from 'react-native';

import { KeyboardScroll } from '@/components/keyboard-scroll';
import { Badge, Button, Card, Chip, EmptyState, ErrorBanner, Field, KpiTile, SectionHeader, Skeleton, Txt } from '@/components/ui';
import { api, uploadForm } from '@/lib/api';
import { BUSINESS_LINES, type BusinessLine } from '@/lib/shared/business-lines';
import { space, useTheme } from '@/lib/theme';
import { useApi } from '@/lib/use-api';

interface Unit { unit_no: string; bedrooms?: number; area_sqft?: number; sale_price?: number; rent_annual?: number; status?: string }
interface PlanRow { unit: Unit; action: 'new' | 'update' | 'same'; changes?: Record<string, [unknown, unknown]> }
interface Preview {
  file: string;
  units: Unit[];
  read_by: 'table' | 'text' | 'ai';
  warnings: string[];
  plan: { rows: PlanRow[]; missing: { unit_no: string }[]; counts: { new: number; update: number; same: number; missing: number } };
}
type Missing = 'keep' | 'Sold' | 'Blocked';
const MISSING: { value: Missing; label: string }[] = [
  { value: 'keep', label: 'Leave as is' },
  { value: 'Sold', label: 'Mark Sold' },
  { value: 'Blocked', label: 'Mark Blocked' },
];
const aed = (n?: number) => (n ? `AED ${Math.round(n).toLocaleString('en-AE')}` : '');

/** Developer / management inventory list from the phone (Excel, PDF, photo of the list…) into OS units. */
export default function InventoryImport() {
  const t = useTheme();
  const projects = useApi<{ projects: { id: number; title: string; total_units: number | null; available_units: number | null }[] }>('/api/inventory-import/projects');
  const [projectId, setProjectId] = useState<number | null>(null);
  const [title, setTitle] = useState('');
  const [line, setLine] = useState<BusinessLine>('Off-Plan');
  const [missing, setMissing] = useState<Missing>('keep');
  const [preview, setPreview] = useState<Preview | null>(null);
  const [busy, setBusy] = useState<'' | 'read' | 'apply'>('');

  const pick = async () => {
    const res = await DocumentPicker.getDocumentAsync({ type: '*/*', copyToCacheDirectory: true });
    const a = res.canceled ? undefined : res.assets?.[0];
    if (!a) return;
    setBusy('read');
    setPreview(null);
    try {
      setPreview(await uploadForm<Preview>('/api/inventory-import/preview', [{ uri: a.uri, name: a.name || 'inventory', mimeType: a.mimeType, size: a.size, file: a.file }], projectId ? { project_id: String(projectId) } : {}, 120_000));
    } catch (e) {
      Alert.alert('Could not read the list', (e as Error).message);
    } finally {
      setBusy('');
    }
  };

  const apply = async () => {
    if (!preview) return;
    if (!projectId && title.trim().length < 2) return Alert.alert('Name the project', 'Pick a project, or type the new project name.');
    setBusy('apply');
    try {
      const r = await api<{ created: number; updated: number; retired: number }>('/api/inventory-import/apply', {
        method: 'POST',
        body: { project_id: projectId ?? undefined, new_project: projectId ? undefined : { title: title.trim(), line }, units: preview.units, missing_status: missing },
      });
      Alert.alert('Inventory updated', `${r.created} new, ${r.updated} changed${r.retired ? `, ${r.retired} marked ${missing}` : ''}.`);
      router.back();
    } catch (e) {
      Alert.alert('Not applied', (e as Error).message);
    } finally {
      setBusy('');
    }
  };

  const p = preview?.plan;
  return (
    <KeyboardScroll style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ padding: space.xl, gap: space.lg, paddingBottom: 80 }}>
      <Stack.Screen options={{ title: 'Import inventory list' }} />
      <Txt tone="muted">The list a developer or management sent: Excel, CSV, PDF, Word or a photo. Check the changes, then apply. OS and the app update at once.</Txt>
      {projects.error && !projects.data ? <ErrorBanner message={projects.error.message} onRetry={projects.reload} /> : null}
      {!projects.data ? (
        projects.error ? null : <Skeleton height={60} />
      ) : (
        <>
          <SectionHeader title="Project" />
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.xs }}>
            <Chip label="New project" selected={projectId === null} onPress={() => setProjectId(null)} />
            {projects.data.projects.map((pr) => (
              <Chip key={pr.id} label={pr.title} selected={projectId === pr.id} onPress={() => setProjectId(pr.id)} />
            ))}
          </ScrollView>
          {projectId === null ? (
            <>
              <Field label="New project name" value={title} onChangeText={setTitle} placeholder="e.g. Sky Canal by Danube" />
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.xs }}>
                {BUSINESS_LINES.map((l) => (
                  <Chip key={l} label={l} selected={line === l} onPress={() => setLine(l)} />
                ))}
              </ScrollView>
            </>
          ) : null}
          <Button icon="paperclip" title={preview ? 'Choose another file' : 'Choose the list'} kind={preview ? 'secondary' : 'primary'} loading={busy === 'read'} onPress={() => void pick()} />
        </>
      )}
      {p ? (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.md }}>
            <KpiTile label="New" value={String(p.counts.new)} icon="plus" tone={t.success} />
            <KpiTile label="Changed" value={String(p.counts.update)} icon="note" tone={t.warning} />
            <KpiTile label="No change" value={String(p.counts.same)} icon="check" />
            <KpiTile label="Not on list" value={String(p.counts.missing)} icon="warning" tone={t.danger} />
          </View>
          {preview!.read_by === 'ai' ? <Badge label="Read by AI: check the rows" tone="warning" style={{ alignSelf: 'flex-start' }} /> : null}
          {preview!.warnings.map((w) => (
            <Txt key={w} variant="caption" tone="muted">
              {w}
            </Txt>
          ))}
          {p.counts.missing ? (
            <View style={{ gap: 6 }}>
              <Txt variant="field">{`Open units not on this list (${p.missing.slice(0, 6).map((m) => m.unit_no).join(', ')}${p.missing.length > 6 ? '…' : ''})`}</Txt>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.xs }}>
                {MISSING.map((m) => (
                  <Chip key={m.value} label={m.label} selected={missing === m.value} onPress={() => setMissing(m.value)} />
                ))}
              </ScrollView>
            </View>
          ) : null}
          <Button icon="check" title="Apply to inventory" loading={busy === 'apply'} onPress={() => void apply()} />
          <SectionHeader title={`Units (${p.rows.length})`} />
          {p.rows.length ? (
            p.rows.slice(0, 80).map((r) => (
              <Card key={r.unit.unit_no} style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Txt variant="bodyStrong" numberOfLines={1}>
                    {r.unit.unit_no}
                  </Txt>
                  <Txt variant="caption" tone="muted" numberOfLines={1}>
                    {[r.unit.bedrooms === undefined ? '' : r.unit.bedrooms === 0 ? 'Studio' : `${r.unit.bedrooms} BR`, r.unit.area_sqft ? `${Math.round(r.unit.area_sqft)} sq ft` : '', aed(r.unit.sale_price ?? r.unit.rent_annual), r.unit.status ?? 'Available'].filter(Boolean).join(' · ')}
                  </Txt>
                </View>
                <Badge label={r.action === 'new' ? 'New' : r.action === 'update' ? 'Changed' : 'Same'} tone={r.action === 'new' ? 'success' : r.action === 'update' ? 'warning' : 'neutral'} />
              </Card>
            ))
          ) : (
            <EmptyState icon="home" title="No units" />
          )}
        </>
      ) : null}
    </KeyboardScroll>
  );
}
