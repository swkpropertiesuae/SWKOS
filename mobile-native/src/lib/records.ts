import { dubaiTime, showDates } from './dates';
import { aed } from './format';

export interface RecordField {
  name: string;
  label: string;
  type: string;
  list: boolean;
  section: string;
}
export interface RecordDef {
  key: string;
  label: string;
  plural: string;
  description: string;
  statusField: string | null;
  canCreate: boolean;
  fields: RecordField[];
}
export type OsRecord = { id: number; _title?: string; _labels?: Record<string, string> } & Record<string, unknown>;

/** A field as text, or '' when it is empty. */
export function fieldText(f: RecordField, r: OsRecord): string {
  const v = r[f.name];
  if (v === null || v === undefined || v === '') return '';
  if (f.type === 'ref') return r._labels?.[f.name] ?? `#${String(v)}`;
  if (f.type === 'money') return typeof v === 'number' ? aed(v) : String(v);
  if (f.type === 'percent') return `${String(v)}%`;
  if (f.type === 'bool') return v ? 'Yes' : 'No';
  if (f.type === 'datetime') return showDates(dubaiTime(String(v)));
  if (Array.isArray(v)) return v.join(', ');
  return typeof v === 'object' ? '' : String(v);
}
