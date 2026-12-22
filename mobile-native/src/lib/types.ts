// DTOs mirrored from the SWK OS /api/v1 responses (src/app/api/v1/** in the web repo).

export type UserRole =
  | 'OWNER'
  | 'TEAM_MANAGER'
  | 'OPERATIONS_MANAGER'
  | 'INDEPENDENT'
  | 'OFFICE_ADMIN'
  | 'ADVISOR'
  | 'COORDINATOR'
  | 'MARKETING'
  | 'HR_MANAGER'
  | string;

export interface SessionUser {
  id: string;
  empCode: string;
  name: string;
  email: string;
  phone: string;
  role: UserRole;
  designation: string;
  department: string;
  avatarUrl: string | null;
  portraitUrl: string | null;
  initials: string;
  isOwner: boolean;
  isIndependent?: boolean;
  mustChangePassword?: boolean;
}

export interface Capabilities {
  pipelineScope: 'ALL' | 'TEAM' | 'OWN' | 'NONE';
  canViewFieldGpsAll?: boolean;
  isIndependent?: boolean;
  [k: string]: unknown;
}

export type TaskStatus = 'Todo' | 'In Progress' | 'Done';
export type TaskPriority = 'Critical' | 'High' | 'Normal' | 'Low';

export interface Task {
  id: string;
  title: string;
  description: string;
  priority: TaskPriority;
  status: TaskStatus;
  due_date: string;
  dueDate?: string;
  assigned_to: string;
  created_by: string;
  fromId?: string;
  fromName?: string;
  toId?: string;
  toName?: string;
  case_id: string | null;
  completed_at: string | null;
  contactName?: string;
  bankName?: string;
  followUpStage?: string;
  nextFollowUpDate?: string | null;
  followUpCount?: number;
  attachmentCount?: number;
}

export interface StageCount {
  code: string;
  order: number;
  label: string;
  shortLabel: string;
  count: number;
  loanVolumeAed: number;
  accentHex: string;
}

export interface TeamMemberSummary {
  userId: string;
  name: string;
  designation: string;
  avatarUrl: string | null;
  initials: string;
  openCount: number;
  criticalCount: number;
  doneCount: number;
  checkedInToday: boolean;
  /** Checked out of the office today (older servers leave this out). */
  checkedOutToday?: boolean;
  /** Whether today's Detailed Daily Activity Report has been submitted (unlocks check-out). */
  dailyReportSubmittedToday?: boolean;
  isIndependent?: boolean;
}

export interface DailyReportMetrics {
  callsMade: number;
  whatsappChats: number;
  newLeadsLogged: number;
  followUpsDone: number;
  viewingsConducted: number;
  clientMeetings: number;
  listingsAdded: number;
  offersSubmitted: number;
  dealsProgressed: number;
  tasksCompleted: number;
}

export interface DailyActivityItem {
  id: string;
  time: string;
  /** Call, WhatsApp, Meeting, Viewing, Area visit, Follow-up… (see lib/segments ACTIVITY_TYPES). */
  category: string;
  /** Client name (or project / building for area visits). */
  clientOrProject: string;
  phone: string;
  email: string;
  /** Leasing | Off-Plan | Secondary | Commercial */
  segment: string;
  requirement: string;
  area: string;
  stage: string;
  details: string;
  outcome: string;
  /** YYYY-MM-DD */
  nextFollowUp: string;
  nextAction: string;
  /** Call source (Data, Lead, Agent…) or data-received source. */
  source?: string;
  /** Buy, Sell, Take on rent, Give on rent. */
  interest?: string;
  /** How many this entry stands for; more than 1 for a quick count. */
  qty?: number;
}

export interface DailySheetResponse {
  since: string;
  activities: (DailyActivityItem & { date: string })[];
  leads: {
    id: string;
    ref: string;
    name: string;
    phone: string;
    email: string;
    segment: string;
    status: string;
    source: string;
    area: string;
    nextFollowUp: string;
    lostReason: string;
    createdAt: string;
    requirement?: string;
    followUps?: string[];
  }[];
  summary: { activities: number; calls: number; meetings: number; viewings: number; followUps: number; leads: number; converted: number; lost: number };
}

export interface DailySectionNotes {
  calls?: string;
  leads?: string;
  visits?: string;
  inventory?: string;
  deals?: string;
}

export interface StructuredNextDayPlan {
  targetDate: string;
  metrics: DailyReportMetrics;
  sectionNotes: DailySectionNotes;
  summary: string;
  plannedActivities?: DailyActivityItem[];
}

export interface PlanVarianceItem {
  key: keyof DailyReportMetrics;
  label: string;
  section: string;
  planned: number;
  actual: number;
  shortfall: number;
  status: 'completed' | 'partial' | 'missed';
}

export interface PlanVsActualResult {
  forDate: string;
  hasPlan: boolean;
  plannedFromDate: string | null;
  planSummary: string;
  plannedSectionNotes: DailySectionNotes;
  plannedMetrics: DailyReportMetrics;
  actualMetrics: DailyReportMetrics;
  completionPct: number;
  totalPlanned: number;
  totalExecuted: number;
  completedCount: number;
  partialCount: number;
  missedCount: number;
  items: PlanVarianceItem[];
  missedItems: PlanVarianceItem[];
}

export interface StaffBossAuditRow {
  userId: string;
  name: string;
  designation: string;
  forDate: string;
  hasPlan: boolean;
  plannedFromDate: string | null;
  completionPct: number;
  totalPlanned: number;
  totalExecuted: number;
  missedCount: number;
  partialCount: number;
  planSummary: string;
  missedItems: PlanVarianceItem[];
  reportSubmitted: boolean;
}

export interface AssignableStaffMember {
  userId: string;
  name: string;
  designation: string;
  roleName: string;
  isSelf: boolean;
  hierarchyRank: number;
}

export interface PrivatePipelineItem {
  id: string;
  recordId: string;
  kind: 'lead' | 'deal';
  refCode: string;
  clientName: string;
  phoneDisplay: string;
  rawPhone: string;
  stage: string;
  rawStatus: string;
  department: string;
  community: string;
  sourceChannel: string;
  budgetAed: number;
  outcomeSummary: string;
  nonConversionReason: string | null;
  nextFollowUpDate: string | null;
  updatedAt: string;
}

export interface DetailedFollowUpItem {
  id: string;
  entity: 'lead' | 'task' | 'viewing';
  recordId: string;
  refCode: string;
  clientName: string;
  phone: string;
  stage: string;
  dueDate: string;
  urgency: 'overdue' | 'today' | 'upcoming';
  lastNote: string;
  nextAction: string;
}

export interface DetailedDailyReport {
  id: number;
  reportNo: string;
  reportDate: string;
  dayType: string;
  workMode: string;
  status: string;
  submitted: boolean;
  submittedAt: string | null;
  managerFeedback: string;
  metrics: DailyReportMetrics;
  sectionNotes?: DailySectionNotes;
  activities: DailyActivityItem[];
  workSummary: string;
  leadsAndDealsUpdate: string;
  fieldAndMeetingsNotes: string;
  pendingAndFollowUps: string;
  blockersAndSupport: string;
  evidenceReferences: string;
  planTomorrow: string;
  nextDayPlan?: StructuredNextDayPlan;
  confidentialEscalation: boolean;
}

export interface DailyReportStatusResponse {
  todayDubai: string;
  date: string;
  tomorrowDate?: string;
  checkedInToday: boolean;
  checkedOutToday: boolean;
  checkInTime: string | null;
  checkOutTime: string | null;
  reportSubmitted: boolean;
  canCheckout: boolean;
  planVsActual?: PlanVsActualResult;
  systemMetrics: {
    callsCount: number;
    tasksCompleted: number;
    leadsContacted: number;
    viewingsCompleted: number;
    offersLogged: number;
  };
  report: DetailedDailyReport | null;
  recentReports: {
    id: number;
    reportNo: string;
    reportDate: string;
    status: string;
    submittedAt: string | null;
    summary: string;
    managerFeedback: string;
  }[];
}

export interface NotificationItem {
  id: string;
  severity: 'info' | 'warning' | 'critical';
  title: string;
  body: string;
  href: string;
  is_read: boolean;
  created_at: string;
}

export interface CalendarEvent {
  id: string;
  title: string;
  starts_at: string;
  event_kind?: string;
  location?: string;
}

export interface ApprovalLite {
  id: string;
  approval_kind: string;
  approval_mode: '1_OF_2' | '2_OF_2';
  title: string;
  status: ApprovalStatus;
}

export type ApprovalStatus = 'PENDING' | 'OWNER_1_APPROVED' | 'APPROVED' | 'REJECTED';

export interface Approval extends ApprovalLite {
  summary: string;
  amount_aed: number;
  requested_by: string;
  reference_table: string;
  approver_1_id: string | null;
  approver_1_note: string | null;
  rejection_note: string | null;
  created_at: string;
  updated_at: string;
}

export interface DashboardOverview {
  user: SessionUser;
  todayDubai: string;
  kpis: {
    loanBookAed: number;
    expectedDsaAed: number;
    activeCasesCount: number;
    totalLeadsCount: number;
    todayEnquiriesCount: number;
    checkedInCount: number;
    totalStaffCount: number;
    activeFieldVisitsCount: number;
    pendingApprovalsCount: number;
    eibor3m: number;
  };
  stageCounts: StageCount[];
  myTasks: Task[];
  teamTasks: Task[];
  teamTaskSummary: TeamMemberSummary[];
  assignableStaff?: AssignableStaffMember[];
  pipelinePrivacyScope?: 'brokerage' | 'private_own';
  myPipelineStages?: { stage: string; count: number }[];
  myPipelineItems?: PrivatePipelineItem[];
  todayDailyWork?: {
    date: string;
    submitted: boolean;
    status: string;
    metrics: DailyReportMetrics;
    sectionNotes: DailySectionNotes;
    workSummary: string;
    activitiesCount: number;
    recent?: DailyActivityItem[];
  };
  tomorrowPlan?: StructuredNextDayPlan;
  planVsActual?: PlanVsActualResult;
  teamPlanAudit?: StaffBossAuditRow[];
  detailedFollowUps?: DetailedFollowUpItem[];
  assignedClients: {
    id: string;
    referenceCode: string;
    contactName: string;
    phoneDisplay: string;
    sourceChannel: string;
    propertyPriceAed: number;
    status: string;
    receivedDateDubai: string;
  }[];
  upcomingDeadlines: CalendarEvent[];
  criticalAlerts: NotificationItem[];
  pendingApprovals: ApprovalLite[];
}

export interface StageDef {
  order: number;
  code: string;
  label: string;
  shortLabel: string;
  ownerDesk: string;
  slaHours: number;
  requiredEvidence: string;
  accentHex: string;
}

export type MobileDocumentSection = 'personal' | 'deals' | 'tasks' | 'company' | 'uploads';

export interface MobileDocumentItem {
  id: string;
  fileName: string;
  category: string;
  section: MobileDocumentSection;
  linkEntity: string | null;
  linkId: number | null;
  linkLabel: string;
  size: number;
  mime: string;
  docVersion: number;
  expiryDate: string | null;
  note: string | null;
  uploadedById: number | null;
  uploadedByName: string;
  uploadedByMe: boolean;
  canDelete: boolean;
  createdAt: string;
  downloadUrl: string;
  isImage: boolean;
  isPdf: boolean;
}

export interface MobileUploadTargetOption {
  scope: 'users' | 'jobs' | 'leads' | 'tasks' | 'company';
  entityId: string;
  label: string;
  sublabel: string;
}

export interface MobileDocumentsResponse {
  documents: MobileDocumentItem[];
  counts: {
    all: number;
    personal: number;
    deals: number;
    tasks: number;
    company: number;
    myUploads: number;
  };
  categories: string[];
  uploadTargets: MobileUploadTargetOption[];
  staffTargets: { userId: string; name: string; designation: string }[];
}

export interface Lead {
  id: string;
  reference_code: string;
  contact_name: string;
  contact_phone: string;
  contact_phone_masked: string;
  source_channel: string;
  status: string;
  property_price_aed: number;
  received_date_dubai: string;
  assigned_to: string | null;
  created_at: string;
}

export interface ChatMessage {
  id: string;
  channel: string;
  sender_id: string;
  sender_name: string;
  sender_role: string;
  message_kind: 'TEXT' | 'CHECKIN_CARD' | 'ALERT' | 'SOS';
  body: string;
  created_at: string;
  metadata?: ChatMetadata | null;
}

export interface ChatAttachment {
  id: string;
  name: string;
  scope?: string;
  entityId?: string;
  mimeType?: string;
  sizeBytes?: number;
  downloadUrl?: string | null;
}

export interface ChatMetadata {
  replyTo?: { id: string; senderName: string; excerpt: string };
  attachments?: ChatAttachment[];
  reactions?: Record<string, string[]>;
}

export interface ChannelSummary {
  id: string;
  sender_name: string;
  body: string;
  message_kind: string;
  created_at: string;
  count: number;
  sender_id?: string;
  /** Messages from others since this user last read the chat. */
  unread?: number;
  muted?: boolean;
}

/** One staff member's calls → enquiries → closings funnel for a period (GET /team/workflow). */
export interface StaffWorkflowRow {
  userId: string;
  name: string;
  designation: string;
  initials: string;
  calls: number;
  connected: number;
  enquiries: number;
  worked: number;
  viewings: number;
  offers: number;
  closed: number;
  lost: number;
  conversionPct: number | null;
  overdueFollowUps: number;
  /** Today columns (always today): check-in time or 'Off', entries logged, plan done of total, items planned for tomorrow, follow-ups due today. */
  checkIn: string | null;
  logged: number;
  planDone: number;
  planTotal: number;
  tomorrowPlanned: number;
  dueToday: number;
  followUpsDone: number;
  meetings: number;
  /** AED; null when this viewer may not see the person's money. */
  commission: number | null;
  commissionPaid: number | null;
}

export interface StaffWorkflowReport {
  range: 'today' | 'week' | 'month';
  from: string;
  to: string;
  scope: 'team' | 'self';
  rows: StaffWorkflowRow[];
  totals: Omit<StaffWorkflowRow, 'userId' | 'name' | 'designation' | 'initials' | 'checkIn'> & { checkedIn: number };
}

export type FollowUpBucket = 'overdue' | 'dueToday' | 'later' | 'noDate';

/** An open enquiry on the follow-ups screen (GET /follow-ups). */
export interface FollowUpLead {
  id: string;
  ref: string;
  name: string;
  phone: string;
  status: string;
  source: string;
  area: string;
  budgetAed: number;
  ownerName: string;
  nextFollowUp: string | null;
  bucket: FollowUpBucket;
  lastRemark: string;
  history: { date: string; by: string; text: string }[];
  canLog: boolean;
}

export interface FollowUpsResponse {
  scope: 'mine' | 'team';
  canSeeTeam: boolean;
  today: string;
  counts: Record<FollowUpBucket, number>;
  items: FollowUpLead[];
}

/** GET /daily-work — one day's logged work, entry by entry, plus that day's planned items. */
export interface DailyWorkDay {
  date: string;
  today: string;
  canEdit: boolean;
  submitted: boolean;
  own: boolean;
  name: string;
  entries: DailyActivityItem[];
  counts: Record<string, number>;
  plan: (DailyActivityItem & { done: boolean })[];
  planDone: number;
  system: { calls: number; leadsContacted: number; tasksCompleted: number; viewings: number };
}

/** GET /day-plan — one day's planned items (tomorrow's are editable) and yesterday's missed items. */
export type DayPlanItem = DailyActivityItem & { status: 'planned' | 'done' | 'due' | 'missed'; reason: string };
export interface DayPlanView {
  date: string;
  today: string;
  tomorrow: string;
  userId: string;
  name: string;
  own: boolean;
  canEdit: boolean;
  submitted: boolean;
  items: DayPlanItem[];
  missed: { date: string; items: DayPlanItem[] };
}

/** GET /team-day — each staff member's attendance, logged work and plan against work done (managers). */
export interface TeamDayRow {
  userId: string;
  name: string;
  designation: string;
  checkedIn: boolean;
  off: boolean;
  late: boolean;
  lateMinutes: number;
  checkIn: string | null;
  checkOut: string | null;
  dayClosed: boolean;
  entries: number;
  plan: { total: number; done: number; open: DayPlanItem[] };
  gap: boolean;
}
export interface TeamDay {
  date: string;
  today: string;
  summary: { staff: number; checkedIn: number; late: number; off: number; workLogged: number; planDone: number; planOpen: number };
  rows: TeamDayRow[];
}

/** GET /my-team — my team's day: leader first, then members, plus the team's logged work as updates. */
export interface MyTeam {
  date: string;
  today: string;
  team: { leaderUserId: string; leaderName: string; youLead: boolean; size: number } | null;
  summary: TeamDay['summary'] | null;
  members: (TeamDayRow & { isLeader: boolean; isYou: boolean; canOpen: boolean })[];
  updates: { userId: string; name: string; time: string; category: string; client: string; outcome: string; details: string }[];
}

/** GET /my-cases — own case files (deals) and enquiries; owners and independents see everyone's. */
export interface MyCaseFile {
  id: string;
  ref: string;
  client: string;
  phone: string;
  stage: string;
  state: 'open' | 'closed' | 'lost';
  dealType: string;
  community: string;
  valueAed: number;
  ownerName: string;
  openedAt: string;
}
export interface MyCases {
  scope: 'mine' | 'all';
  today: string;
  cases: MyCaseFile[];
  enquiries: (FollowUpLead & { createdAt: string })[];
}
