export interface Bootstrap {
  user: { id: number; name: string; email: string; role: string };
  permissions: {
    can_assign_leads: boolean;
    can_create_leads: boolean;
    can_whatsapp_all: boolean;
    sales_desk: boolean;
    sales_desk_supervisor: boolean;
    sales_desk_agent: boolean;
  };
  line: {
    pbx_configured: boolean;
    extension: { number: string; caller_id: string; online: boolean } | null;
    whatsapp_configured: boolean;
    sms_enabled: boolean;
  };
  counts: { chat_unread: number; leads_open: number; follow_ups_due: number };
  lead_statuses: string[];
  lead_categories: string[];
  remark_outcomes: string[];
}

export interface ChatThread {
  id: number;
  kind: 'dm' | 'group';
  title: string;
  peer: { id: number; email: string; online: boolean; last_seen: string | null } | null;
  members: number;
  pinned: boolean;
  muted: boolean;
  archived: boolean;
  announce: boolean;
  system: boolean;
  unread: number;
  last: ChatMessage | null;
}

export interface ChatFile {
  name: string;
  mime: string;
  size: number;
  url: string;
}

export interface ChatMessage {
  id: number;
  user_id: number;
  name: string;
  kind: string;
  body: string;
  created_at: string;
  edited: boolean;
  forwarded: boolean;
  file: ChatFile | null;
  files?: ChatFile[];
  reply: { id: number; name: string; body: string; kind: string } | null;
  reactions: { emoji: string; count: number; mine: boolean }[];
  status: 'sent' | 'delivered' | 'read' | null;
}

export interface Person {
  id: number;
  name: string;
  email: string;
  designation?: string | null;
  online: boolean;
}

export interface WaThread {
  wa_id: string;
  name: string;
  direction: 'in' | 'out';
  last: string;
  at: string;
  is_vault_masked: boolean;
  vault_lead_id?: number | null;
  vault_ref?: string;
}

export interface WaMessage {
  id: number;
  direction: 'in' | 'out';
  body: string;
  status: string;
  error: string | null;
  at: string;
}

export interface Lead {
  id: number;
  vault_ref: string;
  lead_category: string;
  share_mode: 'masked' | 'unmasked';
  client_name: string;
  phone_display: string;
  secondary_phone_display: string;
  email_display: string;
  exact_unit_display: string;
  has_phone: boolean;
  has_secondary_phone: boolean;
  is_hardcoded_masked: boolean;
  community_area: string;
  property_interest: string;
  budget_band: string;
  source: string;
  agent_brief: string;
  status: string;
  shared_by_name: string;
  assigned_at: string | null;
  agent_notes: string;
  last_contacted_at: string | null;
  updated_at: string;
}

export interface LeadRemark {
  id: number;
  user_name: string;
  outcome: string;
  body: string;
  next_follow_up_at: string | null;
  created_at: string;
}

export interface LeadActivity {
  id: number;
  user_name: string;
  channel: string;
  status: string;
  summary: string;
  created_at: string;
}

export interface AssignLead {
  id: number;
  vault_ref: string;
  lead_category: string;
  client_name: string;
  phone: string;
  community_area: string;
  property_interest: string;
  budget_band: string;
  status: string;
  share_mode: 'masked' | 'unmasked';
  assigned_user_id: number | null;
  assigned_user_name: string | null;
  last_contacted_at: string | null;
}

export interface PbxCall {
  id: number;
  direction: 'in' | 'out' | 'internal';
  caller_id: string;
  destination: string;
  contact_name?: string | null;
  disposition: string;
  duration: number;
  started_at: string;
  is_vault_masked: boolean;
  vault_ref?: string;
  notes?: string;
  user_name?: string | null;
}

export interface DeskEntry {
  id: number;
  kind: 'deal' | 'inventory' | 'viewing' | 'noc' | 'contact';
  user_id: number;
  agent_name: string;
  title: string;
  purpose: string;
  stage: string;
  status: string;
  contact_name: string;
  contact_phone: string;
  contact_email: string;
  community: string;
  project: string;
  unit_ref: string;
  property_type: string;
  bedrooms: string;
  size_sqft: number | null;
  price_aed: number | null;
  developer: string;
  noc_type: string;
  noc_ref: string;
  scheduled_at: string | null;
  context: string;
  outcome: string;
  next_step: string;
  next_step_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface DeskMeta {
  kinds: { kind: DeskEntry['kind']; label: string; plural: string; hint: string; statuses: string[]; defaultStatus: string }[];
  stages: { code: string; label: string; step: number; color: string }[];
  purposes: string[];
  property_types: string[];
  noc_types: string[];
  supervisor: boolean;
  agents: { id: number; name: string }[];
  today: string;
}

export interface DeskToday {
  day: string;
  supervisor: boolean;
  counts: Record<DeskEntry['kind'], number>;
  viewings_today: DeskEntry[];
  due: DeskEntry[];
  today_items: DeskEntry[];
  board: { code: string; label: string; step: number; color: string; deals: DeskEntry[] }[];
  open_deals: number;
  pipeline_value_aed: number;
  by_agent: ({ user_id: number; agent_name: string } & Record<DeskEntry['kind'], number>)[];
}
