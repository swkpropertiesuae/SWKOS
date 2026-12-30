import crypto from 'node:crypto'
import { db,q,qi,tx,isPg,columnsOf,tableExists } from './db'
import { ENTITY_LIST } from '../shared/entities'
import type { EntityDef,FieldDef } from '../shared/types'
import { nowIso } from './util'

export const MIGRATIONS: { id: string; sql: string }[] = [
  {
    id: '001_system_tables',
    sql: `
    CREATE TABLE sessions (
      id TEXT PRIMARY KEY, user_id INTEGER NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL, last_seen TEXT NOT NULL, ip TEXT, user_agent TEXT
    );
    CREATE INDEX ix_sessions_user ON sessions(user_id);
    CREATE TABLE audit_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, user_id INTEGER, user_name TEXT, entity TEXT NOT NULL, record_id INTEGER, record_label TEXT,
      action TEXT NOT NULL, changes TEXT, ip TEXT
    );
    CREATE INDEX ix_audit_entity ON audit_log(entity, record_id);
    CREATE INDEX ix_audit_at ON audit_log(at);
    CREATE TABLE login_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT, at TEXT NOT NULL, email TEXT, user_id INTEGER, success INTEGER NOT NULL, reason TEXT, ip TEXT, user_agent TEXT
    );
    CREATE TABLE notifications (
      id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, kind TEXT NOT NULL DEFAULT 'info', title TEXT NOT NULL, body TEXT, link TEXT,
      read_at TEXT, created_at TEXT NOT NULL, dedupe_key TEXT
    );
    CREATE INDEX ix_notif_user ON notifications(user_id, read_at);
    CREATE UNIQUE INDEX ux_notif_dedupe ON notifications(user_id, dedupe_key) WHERE dedupe_key IS NOT NULL;
    CREATE TABLE comments (
      id INTEGER PRIMARY KEY AUTOINCREMENT, entity TEXT NOT NULL, record_id INTEGER NOT NULL, user_id INTEGER NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL, deleted_at TEXT
    );
    CREATE INDEX ix_comments_rec ON comments(entity, record_id);
    CREATE TABLE record_refs (
      id INTEGER PRIMARY KEY AUTOINCREMENT, entity TEXT NOT NULL, record_id INTEGER NOT NULL, ref_type TEXT NOT NULL, ref_value TEXT NOT NULL, note TEXT, created_by INTEGER, created_at TEXT NOT NULL
    );
    CREATE INDEX ix_refs_rec ON record_refs(entity, record_id);
    CREATE INDEX ix_refs_val ON record_refs(ref_value);
    CREATE TABLE record_tags (
      id INTEGER PRIMARY KEY AUTOINCREMENT, entity TEXT NOT NULL, record_id INTEGER NOT NULL, tag TEXT NOT NULL, created_by INTEGER, created_at TEXT NOT NULL,
      UNIQUE(entity, record_id, tag)
    );
    CREATE TABLE record_links (
      id INTEGER PRIMARY KEY AUTOINCREMENT, entity TEXT NOT NULL, record_id INTEGER NOT NULL, to_entity TEXT NOT NULL, to_id INTEGER NOT NULL, note TEXT, created_by INTEGER, created_at TEXT NOT NULL,
      UNIQUE(entity, record_id, to_entity, to_id)
    );
    CREATE TABLE record_likes (
      entity TEXT NOT NULL, record_id INTEGER NOT NULL, user_id INTEGER NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY(entity, record_id, user_id)
    );
    CREATE TABLE video_calls (
      id INTEGER PRIMARY KEY AUTOINCREMENT, entity TEXT NOT NULL, record_id INTEGER NOT NULL, room TEXT NOT NULL, url TEXT NOT NULL, created_by INTEGER, created_at TEXT NOT NULL
    );
    CREATE INDEX ix_video_rec ON video_calls(entity, record_id);
    CREATE TABLE settings ( key TEXT PRIMARY KEY, value TEXT, updated_at TEXT );
    CREATE TABLE sequences ( key TEXT PRIMARY KEY, value INTEGER NOT NULL );
    CREATE TABLE webhook_deliveries (
      id INTEGER PRIMARY KEY AUTOINCREMENT, webhook_id INTEGER NOT NULL, event TEXT NOT NULL, status INTEGER, ok INTEGER, response TEXT, at TEXT NOT NULL
    );
    CREATE TABLE job_tracking_tokens ( job_id INTEGER PRIMARY KEY, token TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL );
    `,
  },
  { id: '002_job_controls', sql: `
    CREATE TABLE job_closure_evidence (id INTEGER PRIMARY KEY AUTOINCREMENT, job_id INTEGER NOT NULL, kind TEXT NOT NULL, note TEXT NOT NULL, submitted_by INTEGER NOT NULL, submitted_at TEXT NOT NULL, verified_by INTEGER, verified_at TEXT, fingerprint TEXT);
    CREATE INDEX ix_closure_job ON job_closure_evidence(job_id);
    CREATE TABLE job_reopen_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, job_id INTEGER NOT NULL, reason TEXT NOT NULL, requested_by INTEGER NOT NULL, requested_at TEXT NOT NULL, status TEXT NOT NULL, decided_by INTEGER, decided_at TEXT, decision_reason TEXT);
    CREATE UNIQUE INDEX ix_reopen_pending ON job_reopen_requests(job_id) WHERE status='Pending';
    CREATE TABLE approval_requests (id INTEGER PRIMARY KEY AUTOINCREMENT, entity TEXT NOT NULL, record_id INTEGER NOT NULL, requested_by INTEGER NOT NULL, requested_at TEXT NOT NULL, status TEXT NOT NULL, decided_by INTEGER, decided_at TEXT, reason TEXT);
    CREATE UNIQUE INDEX ix_approval_pending ON approval_requests(entity,record_id) WHERE status='Pending';
  ` },
  { id: '003_email_drafts', sql: `
    CREATE TABLE email_drafts (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, from_addr TEXT NOT NULL DEFAULT '', to_addr TEXT NOT NULL DEFAULT '', cc_addr TEXT NOT NULL DEFAULT '', subject TEXT NOT NULL DEFAULT '', body TEXT NOT NULL DEFAULT '', version INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL);
    CREATE INDEX ix_email_drafts_user ON email_drafts(user_id, updated_at);
  ` },
  { id: '004_swk_one_android', sql: `
    CREATE TABLE mobile_devices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      employee_id INTEGER,
      device_id TEXT NOT NULL,
      device_name TEXT NOT NULL,
      model TEXT,
      manufacturer TEXT,
      os_version TEXT,
      app_version TEXT,
      biometric_enabled INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'Trusted',
      last_ip TEXT,
      last_seen_at TEXT NOT NULL,
      registered_at TEXT NOT NULL,
      revoked_at TEXT,
      revoked_reason TEXT,
      UNIQUE(user_id, device_id)
    );
    CREATE INDEX ix_mob_dev_user ON mobile_devices(user_id, status);
    CREATE TABLE reception_qr_tokens (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_code TEXT NOT NULL UNIQUE,
      short_code TEXT NOT NULL,
      branch_id INTEGER,
      office_network_hint TEXT,
      issued_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      scans_count INTEGER NOT NULL DEFAULT 0,
      created_by INTEGER
    );
    CREATE INDEX ix_qr_tok_exp ON reception_qr_tokens(expires_at);
    CREATE TABLE duty_location_batches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      field_session_id INTEGER NOT NULL,
      employee_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      device_id TEXT,
      points_json TEXT NOT NULL,
      points_count INTEGER NOT NULL DEFAULT 1,
      last_lat TEXT,
      last_lng TEXT,
      accuracy_m REAL,
      battery_pct INTEGER,
      network_type TEXT,
      recorded_at TEXT NOT NULL,
      received_at TEXT NOT NULL
    );
    CREATE INDEX ix_duty_batch_session ON duty_location_batches(field_session_id, received_at);
    CREATE TABLE workday_states (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      employee_id INTEGER,
      work_date TEXT NOT NULL,
      presence_mode TEXT NOT NULL DEFAULT 'Office Work',
      break_started_at TEXT,
      break_minutes INTEGER NOT NULL DEFAULT 0,
      checklist_json TEXT,
      onboarding_json TEXT,
      exit_json TEXT,
      handover_to_user_id INTEGER,
      handover_notes TEXT,
      safety_confirmed_at TEXT,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, work_date)
    );
    CREATE TABLE property_key_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      key_tag TEXT NOT NULL,
      property_id INTEGER,
      building_name TEXT NOT NULL,
      unit_no TEXT NOT NULL,
      action TEXT NOT NULL,
      holder_user_id INTEGER NOT NULL,
      employee_id INTEGER,
      viewing_id INTEGER,
      notes TEXT,
      logged_at TEXT NOT NULL
    );
    CREATE INDEX ix_key_logs_prop ON property_key_logs(building_name, unit_no, logged_at);
    CREATE TABLE offline_sync_queue_log (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      idempotency_key TEXT NOT NULL UNIQUE,
      user_id INTEGER NOT NULL,
      device_id TEXT,
      action_type TEXT NOT NULL,
      payload_json TEXT NOT NULL,
      result_json TEXT,
      queued_at TEXT NOT NULL,
      synced_at TEXT NOT NULL
    );
  ` },
  { id: '005_swk_overhaul', sql: `
    CREATE TABLE portal_syndication_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      property_id INTEGER,
      mandate_id INTEGER,
      portal_name TEXT NOT NULL,
      department_division TEXT,
      action TEXT NOT NULL,
      feed_status TEXT NOT NULL DEFAULT 'Active',
      external_listing_ref TEXT,
      synced_by INTEGER,
      synced_at TEXT NOT NULL
    );
    CREATE INDEX ix_portal_syn_prop ON portal_syndication_logs(property_id, portal_name);
    CREATE TABLE late_contemptor_alerts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      employee_id INTEGER NOT NULL,
      user_id INTEGER,
      work_date TEXT NOT NULL,
      rolling_late_count INTEGER NOT NULL,
      late_dates_json TEXT NOT NULL,
      alerted_owner INTEGER NOT NULL DEFAULT 1,
      alerted_manager INTEGER NOT NULL DEFAULT 1,
      coaching_task_id INTEGER,
      created_at TEXT NOT NULL,
      UNIQUE(employee_id, work_date)
    );
    CREATE INDEX ix_contemptor_emp ON late_contemptor_alerts(employee_id, work_date);
    CREATE INDEX ix_login_events_user ON login_events(user_id);
  ` },
  { id: '006_import_batches', sql: `
    CREATE TABLE import_batches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entity TEXT NOT NULL,
      file_hash TEXT NOT NULL,
      created INTEGER NOT NULL DEFAULT 0,
      failed INTEGER NOT NULL DEFAULT 0,
      imported_by INTEGER,
      imported_at TEXT NOT NULL,
      UNIQUE(entity, file_hash)
    );
  ` },
  { id: '007_lead_source_events', sql: `
    CREATE TABLE lead_source_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_key TEXT NOT NULL UNIQUE,
      source TEXT NOT NULL,
      lead_id INTEGER,
      new_lead INTEGER NOT NULL DEFAULT 0,
      payload_json TEXT NOT NULL,
      received_at TEXT NOT NULL
    );
  ` },
  { id: '008_links_and_invites', sql: `
    ALTER TABLE job_tracking_tokens ADD COLUMN expires_at TEXT;
    ALTER TABLE job_tracking_tokens ADD COLUMN revoked_at TEXT;
    CREATE TABLE user_invites (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      kind TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL
    );
  ` },
  { id: '009_team_chat', sql: `
    CREATE TABLE chat_threads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT,
      kind TEXT NOT NULL,
      created_by INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE TABLE chat_members (
      thread_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      last_read_id INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (thread_id, user_id)
    );
    CREATE TABLE chat_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      thread_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX chat_messages_thread ON chat_messages(thread_id, id);
  ` },
  { id: '010_staff_devices', sql: `
    CREATE TABLE staff_devices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      device_id TEXT NOT NULL,
      label TEXT,
      status TEXT NOT NULL DEFAULT 'Pending',
      first_seen TEXT NOT NULL,
      last_seen TEXT NOT NULL,
      decided_by INTEGER,
      UNIQUE(user_id, device_id)
    );
  ` },
  { id: '011_crm_vault', sql: `
    CREATE TABLE crm_vault_properties (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      external_deal_id TEXT NOT NULL UNIQUE,
      source_dataset TEXT NOT NULL,
      source_sheet TEXT NOT NULL,
      suggested_agent TEXT,
      agent_cluster_territory TEXT,
      agent_deal_rank INTEGER,
      deal_division TEXT NOT NULL,
      dubai_area_community TEXT,
      primary_area_dld TEXT,
      master_project TEXT,
      building_or_project TEXT,
      exact_unit_door_no TEXT,
      floor_or_zone TEXT,
      property_layout_type TEXT,
      area_sqm REAL,
      size_sqft REAL,
      urgency_or_deal_window TEXT,
      score REAL,
      target_deal_value_aed REAL,
      current_or_benchmark_aed REAL,
      est_agency_commission_aed REAL,
      event_or_expiry_date TEXT,
      days_to_event INTEGER,
      portal_or_source_status TEXT,
      owner_name TEXT,
      owner_entity_type TEXT,
      owner_nationality TEXT,
      direct_mobile_enc TEXT,
      direct_mobile_masked TEXT,
      direct_mobile_hash TEXT,
      secondary_phone_enc TEXT,
      secondary_phone_masked TEXT,
      email_address_enc TEXT,
      email_address_masked TEXT,
      closing_strategy_playbook TEXT,
      extra_json TEXT,
      vault_status TEXT NOT NULL DEFAULT 'In Vault',
      assigned_user_id INTEGER,
      assigned_by_user_id INTEGER,
      assigned_at TEXT,
      visible_fields_json TEXT,
      agent_notes TEXT,
      agent_outcome TEXT,
      last_contacted_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX ix_crm_vault_dataset ON crm_vault_properties(source_dataset, deal_division);
    CREATE INDEX ix_crm_vault_assigned ON crm_vault_properties(assigned_user_id, vault_status);
    CREATE INDEX ix_crm_vault_suggested ON crm_vault_properties(suggested_agent, vault_status);
    CREATE INDEX ix_crm_vault_community ON crm_vault_properties(dubai_area_community);
    CREATE INDEX ix_crm_vault_phone_hash ON crm_vault_properties(direct_mobile_hash);

    CREATE TABLE crm_vault_route_tracker (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      route_date TEXT NOT NULL,
      cluster_id TEXT NOT NULL,
      territory_captain TEXT NOT NULL,
      assigned_user_id INTEGER,
      assigned_corridor TEXT,
      total_cluster_units INTEGER DEFAULT 0,
      morning_towers_scheduled TEXT,
      makani_0915_checkin TEXT DEFAULT 'Pending',
      target_doors_swept INTEGER DEFAULT 0,
      watchmen_snaggers_onboarded INTEGER DEFAULT 0,
      qr_serials_issued TEXT,
      direct_forma_keys_locked INTEGER DEFAULT 0,
      afternoon_viewings_conducted INTEGER DEFAULT 0,
      overflow_tenants_routed_80ltv INTEGER DEFAULT 0,
      ejaris_closed_today INTEGER DEFAULT 0,
      day21_landlord_equity_pitches INTEGER DEFAULT 0,
      manager_haseeb_signoff TEXT DEFAULT 'Pending',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      UNIQUE(route_date, cluster_id)
    );
    CREATE INDEX ix_crm_route_date ON crm_vault_route_tracker(route_date, assigned_user_id);

    CREATE TABLE crm_masked_call_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      vault_property_id INTEGER NOT NULL,
      agent_user_id INTEGER NOT NULL,
      agent_name TEXT NOT NULL,
      channel TEXT NOT NULL,
      provider TEXT NOT NULL,
      provider_call_sid TEXT,
      status TEXT NOT NULL,
      duration_sec INTEGER DEFAULT 0,
      recording_url TEXT,
      notes TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX ix_crm_mcall_prop ON crm_masked_call_logs(vault_property_id, created_at);
    CREATE INDEX ix_crm_mcall_agent ON crm_masked_call_logs(agent_user_id, created_at);
  ` },
  { id: '012_custody_handover', sql: `
    ALTER TABLE crm_vault_properties ADD COLUMN custody TEXT;
    CREATE INDEX ix_crm_vault_custody ON crm_vault_properties(custody, source_dataset);
    CREATE TABLE custody_documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      title TEXT NOT NULL,
      kind TEXT NOT NULL,
      staff_email TEXT,
      contains_contacts INTEGER NOT NULL DEFAULT 0,
      mime TEXT NOT NULL,
      size INTEGER NOT NULL,
      sha256 TEXT NOT NULL,
      bundle_offset INTEGER NOT NULL,
      stage TEXT NOT NULL DEFAULT 'Admin Custody',
      manager_released_at TEXT,
      manager_released_by INTEGER,
      recipient_user_id INTEGER,
      staff_released_at TEXT,
      staff_released_by INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX ix_custody_docs_recipient ON custody_documents(recipient_user_id, stage);
  ` },
  { id: '013_custody_documents_storage', sql: `
    ALTER TABLE custody_documents ADD COLUMN stored_name TEXT;
    ALTER TABLE custody_documents ADD COLUMN page_names TEXT;
  ` },
  { id: '014_inside_messenger', sql: `
    ALTER TABLE chat_threads ADD COLUMN description TEXT;
    ALTER TABLE chat_threads ADD COLUMN announce INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE chat_threads ADD COLUMN system_key TEXT;
    ALTER TABLE chat_members ADD COLUMN role TEXT NOT NULL DEFAULT 'member';
    ALTER TABLE chat_members ADD COLUMN last_delivered_id INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE chat_members ADD COLUMN pinned INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE chat_members ADD COLUMN muted INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE chat_members ADD COLUMN archived INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE chat_members ADD COLUMN joined_at TEXT;
    ALTER TABLE chat_messages ADD COLUMN kind TEXT NOT NULL DEFAULT 'text';
    ALTER TABLE chat_messages ADD COLUMN reply_to_id INTEGER;
    ALTER TABLE chat_messages ADD COLUMN forwarded INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE chat_messages ADD COLUMN file_stored TEXT;
    ALTER TABLE chat_messages ADD COLUMN file_name TEXT;
    ALTER TABLE chat_messages ADD COLUMN file_mime TEXT;
    ALTER TABLE chat_messages ADD COLUMN file_size INTEGER;
    ALTER TABLE chat_messages ADD COLUMN edited_at TEXT;
    ALTER TABLE chat_messages ADD COLUMN deleted_at TEXT;
    CREATE TABLE chat_reactions (
      message_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      emoji TEXT NOT NULL,
      created_at TEXT NOT NULL,
      PRIMARY KEY (message_id, user_id)
    );
    CREATE INDEX chat_members_user ON chat_members(user_id);
  ` },
  { id: '015_remove_mobile_app', sql: `
    DROP TABLE IF EXISTS mobile_devices;
  ` },
  { id: '016_client_share_links', sql: `
    CREATE TABLE share_links (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token TEXT NOT NULL UNIQUE,
      entity TEXT NOT NULL,
      ref_ids TEXT NOT NULL,
      title TEXT,
      client_name TEXT,
      created_by INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT,
      revoked_at TEXT,
      views INTEGER NOT NULL DEFAULT 0,
      last_viewed_at TEXT
    );
  ` },
  { id: '017_swk_omni_superapp', sql: `
    CREATE TABLE IF NOT EXISTS ai_provider_routes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      label TEXT NOT NULL,
      provider_key TEXT NOT NULL,
      base_url TEXT NOT NULL DEFAULT '',
      api_key_enc TEXT NOT NULL DEFAULT '',
      model_id TEXT NOT NULL,
      lanes_json TEXT NOT NULL DEFAULT '["general"]',
      tier TEXT NOT NULL DEFAULT 'free',
      priority INTEGER NOT NULL DEFAULT 100,
      zero_retention INTEGER NOT NULL DEFAULT 0,
      rpm_limit INTEGER NOT NULL DEFAULT 30,
      rpd_limit INTEGER NOT NULL DEFAULT 1000,
      enabled INTEGER NOT NULL DEFAULT 1,
      cooldown_until TEXT,
      last_error TEXT,
      last_ok_at TEXT,
      req_today INTEGER NOT NULL DEFAULT 0,
      tokens_today INTEGER NOT NULL DEFAULT 0,
      stats_date TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ix_ai_routes_enabled ON ai_provider_routes(enabled, priority);

    CREATE TABLE IF NOT EXISTS ai_conversations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL DEFAULT 'New chat',
      mode TEXT NOT NULL DEFAULT 'general',
      pinned INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ix_ai_conv_user ON ai_conversations(user_id, updated_at);

    CREATE TABLE IF NOT EXISTS ai_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      model_used TEXT,
      provider_used TEXT,
      tokens INTEGER NOT NULL DEFAULT 0,
      pii_redacted INTEGER NOT NULL DEFAULT 0,
      attachments_json TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ix_ai_msg_conv ON ai_messages(conversation_id, id);
    CREATE INDEX IF NOT EXISTS ix_ai_msg_user ON ai_messages(user_id, created_at);

    CREATE TABLE IF NOT EXISTS ai_usage_daily (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      usage_date TEXT NOT NULL,
      req_count INTEGER NOT NULL DEFAULT 0,
      token_count INTEGER NOT NULL DEFAULT 0,
      updated_at TEXT NOT NULL,
      UNIQUE(user_id, usage_date)
    );

    CREATE TABLE IF NOT EXISTS sip_extensions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE,
      extension_no TEXT NOT NULL UNIQUE,
      sip_username TEXT NOT NULL,
      sip_password_enc TEXT NOT NULL DEFAULT '',
      display_name TEXT,
      allow_direct_dial INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sip_vault_call_tokens (
      token_hash TEXT PRIMARY KEY,
      property_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      target_phone_enc TEXT NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      consumed_at TEXT
    );
    CREATE INDEX IF NOT EXISTS ix_sip_vct_user ON sip_vault_call_tokens(user_id, expires_at);

    CREATE TABLE IF NOT EXISTS staff_live_locations (
      user_id INTEGER PRIMARY KEY,
      employee_id INTEGER,
      field_session_id INTEGER,
      lat REAL NOT NULL,
      lng REAL NOT NULL,
      accuracy_m REAL,
      speed_mps REAL,
      heading REAL,
      battery_pct INTEGER,
      purpose TEXT,
      community TEXT,
      is_flagged INTEGER NOT NULL DEFAULT 0,
      flag_reason TEXT,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ix_staff_live_updated ON staff_live_locations(updated_at);

    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      device_id TEXT,
      channel TEXT NOT NULL DEFAULT 'web_push',
      endpoint_or_token TEXT NOT NULL UNIQUE,
      p256dh TEXT,
      auth_secret TEXT,
      user_agent TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      last_used_at TEXT
    );
    CREATE INDEX IF NOT EXISTS ix_push_sub_user ON push_subscriptions(user_id, active);
    CREATE INDEX IF NOT EXISTS ix_push_sub_device ON push_subscriptions(device_id);

    CREATE TABLE IF NOT EXISTS word_documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      html_content TEXT NOT NULL DEFAULT '',
      rtl INTEGER NOT NULL DEFAULT 0,
      include_letterhead INTEGER NOT NULL DEFAULT 1,
      include_seal INTEGER NOT NULL DEFAULT 0,
      include_signature INTEGER NOT NULL DEFAULT 0,
      source_template_id INTEGER,
      linked_entity TEXT,
      linked_id INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS ix_word_docs_user ON word_documents(user_id, deleted_at, updated_at);
  ` },
  { id: '012_document_seal_approvals', sql: `
    CREATE TABLE IF NOT EXISTS document_seal_approvals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      requester_user_id INTEGER NOT NULL,
      requester_name TEXT NOT NULL,
      requester_email TEXT NOT NULL,
      requester_role TEXT NOT NULL,
      source_type TEXT NOT NULL,
      source_id INTEGER,
      document_title TEXT NOT NULL,
      recipient_name TEXT,
      reason TEXT NOT NULL,
      include_seal INTEGER NOT NULL DEFAULT 1,
      include_signature INTEGER NOT NULL DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'Pending',
      decided_by_user_id INTEGER,
      decided_by_name TEXT,
      decision_note TEXT,
      decided_at TEXT,
      expires_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ix_seal_app_req ON document_seal_approvals(requester_user_id, status, created_at);
    CREATE INDEX IF NOT EXISTS ix_seal_app_src ON document_seal_approvals(source_type, source_id, status);
    CREATE INDEX IF NOT EXISTS ix_seal_app_status ON document_seal_approvals(status, created_at);
  ` },
  { id: '013_hardened_sip_and_qr_security', sql: `
    CREATE TABLE IF NOT EXISTS sip_ws_sessions (
      jti TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      extension_no TEXT NOT NULL,
      sip_username TEXT NOT NULL,
      session_hash TEXT,
      issued_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      revoked_at TEXT
    );
    CREATE INDEX IF NOT EXISTS ix_sip_ws_user ON sip_ws_sessions(user_id, expires_at);
    CREATE INDEX IF NOT EXISTS ix_sip_ws_sess ON sip_ws_sessions(session_hash);

    CREATE TABLE IF NOT EXISTS qr_used_nonces (
      nonce_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      window_id INTEGER NOT NULL,
      used_at TEXT NOT NULL,
      expires_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ix_qr_nonce_exp ON qr_used_nonces(expires_at);
  ` },
  { id: '014_swkos_v4_executive_os', sql: `
    CREATE TABLE IF NOT EXISTS master_change_requests (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entity TEXT NOT NULL,
      action TEXT NOT NULL DEFAULT 'create',
      record_id INTEGER,
      record_label TEXT,
      payload_json TEXT NOT NULL,
      reason TEXT NOT NULL,
      requested_by INTEGER NOT NULL,
      requested_by_name TEXT NOT NULL,
      requested_by_email TEXT NOT NULL,
      requested_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Pending',
      decided_by INTEGER,
      decided_by_name TEXT,
      decided_at TEXT,
      decision_note TEXT
    );
    CREATE INDEX IF NOT EXISTS ix_mcr_status ON master_change_requests(status, requested_at);
    CREATE INDEX IF NOT EXISTS ix_mcr_entity ON master_change_requests(entity, status);

    CREATE TABLE IF NOT EXISTS privacy_fast_track_jobs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ref_code TEXT NOT NULL UNIQUE,
      client_name TEXT NOT NULL,
      client_phone TEXT,
      client_email TEXT,
      property_label TEXT NOT NULL,
      community TEXT,
      deal_type TEXT NOT NULL DEFAULT 'Secondary Sale',
      deal_value_aed REAL NOT NULL DEFAULT 0,
      expected_cash_aed REAL NOT NULL DEFAULT 0,
      urgency TEXT NOT NULL DEFAULT 'CASH_IMMEDIATE',
      stage_12 TEXT NOT NULL DEFAULT '05_offer',
      target_cash_date TEXT,
      status TEXT NOT NULL DEFAULT 'Active',
      notes TEXT,
      created_by INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS ix_pft_jobs_status ON privacy_fast_track_jobs(status, urgency);

    CREATE TABLE IF NOT EXISTS privacy_fast_track_invoices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      job_id INTEGER,
      invoice_no TEXT NOT NULL UNIQUE,
      client_name TEXT NOT NULL,
      client_trn TEXT,
      description TEXT NOT NULL,
      subtotal_aed REAL NOT NULL DEFAULT 0,
      vat_rate REAL NOT NULL DEFAULT 5,
      vat_aed REAL NOT NULL DEFAULT 0,
      total_aed REAL NOT NULL DEFAULT 0,
      due_date TEXT,
      status TEXT NOT NULL DEFAULT 'Issued',
      paid_at TEXT,
      notes TEXT,
      created_by INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ix_pft_inv_job ON privacy_fast_track_invoices(job_id, status);

    CREATE TABLE IF NOT EXISTS privacy_fast_track_docs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      job_id INTEGER,
      title TEXT NOT NULL,
      doc_type TEXT NOT NULL DEFAULT 'Private Memo',
      content_text TEXT NOT NULL,
      created_by INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ix_pft_docs_job ON privacy_fast_track_docs(job_id);

    CREATE TABLE IF NOT EXISTS client_vault_checklists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      party_id INTEGER NOT NULL,
      doc_key TEXT NOT NULL,
      doc_label TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Missing',
      attachment_id INTEGER,
      file_name TEXT,
      expiry_date TEXT,
      verified_by INTEGER,
      verified_by_name TEXT,
      verified_at TEXT,
      notes TEXT,
      updated_at TEXT NOT NULL,
      UNIQUE(party_id, doc_key)
    );
    CREATE INDEX IF NOT EXISTS ix_cvc_party ON client_vault_checklists(party_id, status);

    CREATE TABLE IF NOT EXISTS mortgage_desk_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      mortgage_case_id INTEGER,
      client_name TEXT NOT NULL,
      bank_name TEXT NOT NULL DEFAULT 'Emirates NBD',
      event_type TEXT NOT NULL DEFAULT 'Valuation Booking',
      due_date TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Scheduled',
      rm_name TEXT,
      rm_phone TEXT,
      valuation_company TEXT,
      valuation_fee_aed REAL DEFAULT 0,
      loan_amount_aed REAL DEFAULT 0,
      notes TEXT,
      owner_id INTEGER,
      created_by INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ix_mde_due ON mortgage_desk_events(due_date, status);

    CREATE TABLE IF NOT EXISTS ai_case_studies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT NOT NULL UNIQUE,
      category TEXT NOT NULL DEFAULT 'Secondary Resale',
      title TEXT NOT NULL,
      client_profile TEXT NOT NULL,
      property_context TEXT NOT NULL,
      challenge TEXT NOT NULL,
      strategy_applied TEXT NOT NULL,
      winning_outcome TEXT NOT NULL,
      lessons_learned TEXT NOT NULL,
      tags TEXT,
      trained_by INTEGER,
      trained_by_name TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ix_acs_cat ON ai_case_studies(category, is_active);

    CREATE TABLE IF NOT EXISTS website_social_campaigns (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL,
      channel TEXT NOT NULL DEFAULT 'Instagram',
      status TEXT NOT NULL DEFAULT 'Scheduled',
      publish_date TEXT,
      target_url TEXT,
      caption TEXT NOT NULL,
      offer_highlight TEXT,
      budget_aed REAL DEFAULT 0,
      leads_count INTEGER DEFAULT 0,
      created_by INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  ` },
  { id: '018_shabib_workspace_command_suite', sql: `
    CREATE TABLE IF NOT EXISTS forensic_field_reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      report_no TEXT NOT NULL UNIQUE,
      report_type TEXT NOT NULL DEFAULT 'Site Visit',
      submitted_by_user_id INTEGER NOT NULL,
      submitted_by_name TEXT,
      employee_id INTEGER,
      agent_id INTEGER,
      field_session_id INTEGER,
      viewing_id INTEGER,
      property_id INTEGER,
      unit_id INTEGER,
      job_id INTEGER,
      visit_date TEXT NOT NULL,
      community TEXT,
      building_or_project TEXT,
      unit_no TEXT,
      gps_lat TEXT,
      gps_lng TEXT,
      gps_accuracy_m REAL,
      gps_address_label TEXT,
      verification_status TEXT NOT NULL DEFAULT 'Pending Verification',
      verified_by_user_id INTEGER,
      verified_by_name TEXT,
      verified_at TEXT,
      verification_notes TEXT,
      met_person_name TEXT,
      met_person_role TEXT,
      met_person_phone TEXT,
      met_person_email TEXT,
      owner_or_agent_name TEXT,
      owner_or_agent_phone TEXT,
      owner_or_agent_email TEXT,
      is_third_party INTEGER NOT NULL DEFAULT 0,
      third_party_agency TEXT,
      third_party_agent_name TEXT,
      third_party_brn TEXT,
      third_party_phone TEXT,
      third_party_email TEXT,
      deal_category TEXT DEFAULT 'Sale',
      asking_price_aed REAL DEFAULT 0,
      final_price_aed REAL DEFAULT 0,
      yearly_rent_aed REAL DEFAULT 0,
      cheques_count INTEGER DEFAULT 0,
      outcome TEXT NOT NULL DEFAULT 'Follow-Up Pending',
      not_closed_reason TEXT,
      next_action_date TEXT,
      payment_summary_json TEXT,
      stage_log_json TEXT,
      photos_json TEXT,
      forensic_notes TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS ix_ffr_submitter ON forensic_field_reports(submitted_by_user_id, visit_date);
    CREATE INDEX IF NOT EXISTS ix_ffr_verif ON forensic_field_reports(verification_status, outcome);

    CREATE TABLE IF NOT EXISTS closing_forensic_dossiers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      dossier_no TEXT NOT NULL UNIQUE,
      track TEXT NOT NULL DEFAULT 'Secondary',
      title TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'In Progress',
      job_id INTEGER,
      property_id INTEGER,
      unit_id INTEGER,
      lease_id INTEGER,
      handover_id INTEGER,
      agent_id INTEGER,
      agent_name TEXT,
      community TEXT,
      building_or_project TEXT,
      unit_no TEXT,
      client_name TEXT NOT NULL,
      client_phone TEXT,
      client_email TEXT,
      client_passport_eid TEXT,
      counterparty_name TEXT,
      counterparty_phone TEXT,
      counterparty_email TEXT,
      is_third_party INTEGER NOT NULL DEFAULT 0,
      third_party_agency TEXT,
      third_party_agent TEXT,
      third_party_brn TEXT,
      third_party_phone TEXT,
      third_party_email TEXT,
      asking_price_aed REAL DEFAULT 0,
      agreed_price_aed REAL DEFAULT 0,
      yearly_rent_aed REAL DEFAULT 0,
      deposit_aed REAL DEFAULT 0,
      dld_or_adm_fee_aed REAL DEFAULT 0,
      agency_commission_aed REAL DEFAULT 0,
      vat_aed REAL DEFAULT 0,
      total_cheques_count INTEGER DEFAULT 0,
      payment_mode TEXT DEFAULT 'Bank Transfer (BT)',
      escrow_or_bank_ref TEXT,
      ejari_or_oqood_or_deed_ref TEXT,
      noc_ref TEXT,
      handover_date TEXT,
      keys_and_meters_summary TEXT,
      stages_json TEXT,
      notes TEXT,
      created_by INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS ix_cfd_track ON closing_forensic_dossiers(track, status);

    CREATE TABLE IF NOT EXISTS closing_cheque_ledger (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      dossier_id INTEGER NOT NULL,
      cheque_no TEXT,
      bank_name TEXT,
      payee_name TEXT,
      payer_name TEXT,
      purpose TEXT NOT NULL DEFAULT 'Rent Instalment',
      payment_method TEXT NOT NULL DEFAULT 'Cheque / PDC',
      amount_aed REAL NOT NULL DEFAULT 0,
      cheque_date TEXT,
      status TEXT NOT NULL DEFAULT 'Pending',
      cleared_date TEXT,
      notes TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ix_ccl_dossier ON closing_cheque_ledger(dossier_id, cheque_date);

    CREATE TABLE IF NOT EXISTS shabib_commission_expenses (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entry_no TEXT NOT NULL UNIQUE,
      entry_type TEXT NOT NULL DEFAULT 'Commission',
      agent_id INTEGER,
      employee_id INTEGER,
      agent_name TEXT NOT NULL,
      deal_ref TEXT,
      property_label TEXT,
      track TEXT DEFAULT 'Secondary',
      gross_amount_aed REAL DEFAULT 0,
      split_pct REAL DEFAULT 50,
      net_amount_aed REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'Pending',
      payment_mode TEXT NOT NULL DEFAULT 'Bank Transfer (BT)',
      payment_reference TEXT,
      entry_date TEXT NOT NULL,
      settled_date TEXT,
      expense_category TEXT,
      is_third_party INTEGER NOT NULL DEFAULT 0,
      third_party_agency TEXT,
      third_party_agent_name TEXT,
      third_party_brn TEXT,
      third_party_phone TEXT,
      third_party_email TEXT,
      third_party_payment_details TEXT,
      notes TEXT,
      created_by INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS ix_sce_agent ON shabib_commission_expenses(entry_type, status, agent_name);
  ` },
  { id: '019_user_ui_preferences', sql: `
    CREATE TABLE IF NOT EXISTS user_ui_preferences (
      user_id INTEGER PRIMARY KEY,
      prefs_json TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  ` },
  { id: '020_task_followups', sql: `
    CREATE TABLE IF NOT EXISTS task_followups (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      task_id INTEGER NOT NULL,
      author_id INTEGER NOT NULL,
      author_name TEXT NOT NULL,
      channel TEXT NOT NULL DEFAULT 'Call',
      outcome TEXT NOT NULL DEFAULT 'Reached — Moving Forward',
      stage TEXT NOT NULL DEFAULT 'In progress',
      note TEXT NOT NULL,
      next_action TEXT,
      next_followup_date TEXT,
      next_followup_time TEXT,
      contact_name TEXT,
      contact_phone TEXT,
      attachment_ids_json TEXT NOT NULL DEFAULT '[]',
      escalated INTEGER NOT NULL DEFAULT 0,
      reassigned_to_id INTEGER,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ix_task_followups_task ON task_followups(task_id, id);
    CREATE INDEX IF NOT EXISTS ix_task_followups_next ON task_followups(next_followup_date);
  ` },
  { id: '021_custom_lists', sql: `
    CREATE TABLE IF NOT EXISTS custom_lists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      list_key TEXT NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      section_key TEXT NOT NULL DEFAULT 'tools',
      visible_to TEXT NOT NULL DEFAULT 'staff',
      fields_json TEXT NOT NULL,
      created_by INTEGER,
      created_by_name TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS ux_custom_lists_key ON custom_lists(list_key);
    CREATE TABLE IF NOT EXISTS custom_list_rows (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      list_id INTEGER NOT NULL,
      data_json TEXT NOT NULL,
      created_by INTEGER,
      created_by_name TEXT,
      created_at TEXT NOT NULL,
      updated_by INTEGER,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS ix_custom_list_rows_list ON custom_list_rows(list_id, deleted_at);
  ` },
  { id: '022_sticky_notes', sql: `
    CREATE TABLE IF NOT EXISTS sticky_notes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL,
      owner_name TEXT,
      for_user_id INTEGER,
      broadcast INTEGER NOT NULL DEFAULT 0,
      title TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL DEFAULT '',
      color TEXT NOT NULL DEFAULT 'yellow',
      kind TEXT NOT NULL DEFAULT 'note',
      remind_at TEXT,
      repeat TEXT NOT NULL DEFAULT 'none',
      pinned INTEGER NOT NULL DEFAULT 0,
      done_by TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS ix_sticky_notes_owner ON sticky_notes(owner_id, deleted_at);
    CREATE INDEX IF NOT EXISTS ix_sticky_notes_for ON sticky_notes(for_user_id, deleted_at);
  ` },
  { id: '023_pbx_inside', sql: `
    CREATE TABLE IF NOT EXISTS pbx_extensions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE,
      extension_no TEXT NOT NULL UNIQUE,
      pbx_id TEXT NOT NULL DEFAULT '',
      sip_login TEXT NOT NULL DEFAULT '',
      display_name TEXT NOT NULL DEFAULT '',
      caller_id TEXT NOT NULL DEFAULT '',
      recording_enabled INTEGER NOT NULL DEFAULT 1,
      is_default_responsible INTEGER NOT NULL DEFAULT 0,
      is_online INTEGER NOT NULL DEFAULT 0,
      webrtc_key_enc TEXT NOT NULL DEFAULT '',
      webrtc_key_expires_at TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ix_pbx_ext_user ON pbx_extensions(user_id);
    CREATE INDEX IF NOT EXISTS ix_pbx_ext_no ON pbx_extensions(extension_no);

    CREATE TABLE IF NOT EXISTS pbx_calls (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      pbx_call_id TEXT NOT NULL UNIQUE,
      call_id_with_rec TEXT,
      direction TEXT NOT NULL DEFAULT 'in',
      event_state TEXT NOT NULL DEFAULT 'ringing',
      caller_id TEXT NOT NULL DEFAULT '',
      called_did TEXT NOT NULL DEFAULT '',
      destination TEXT NOT NULL DEFAULT '',
      internal_ext TEXT NOT NULL DEFAULT '',
      user_id INTEGER,
      contact_name TEXT,
      party_id INTEGER,
      lead_id INTEGER,
      is_vault_masked INTEGER NOT NULL DEFAULT 0,
      vault_lead_id INTEGER,
      vault_ref TEXT NOT NULL DEFAULT '',
      disposition TEXT NOT NULL DEFAULT '',
      duration_sec INTEGER NOT NULL DEFAULT 0,
      is_recorded INTEGER NOT NULL DEFAULT 0,
      recording_url TEXT,
      recording_expires_at TEXT,
      started_at TEXT NOT NULL,
      answered_at TEXT,
      ended_at TEXT,
      notes TEXT NOT NULL DEFAULT '',
      raw_json TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ix_pbx_calls_user ON pbx_calls(user_id, started_at);
    CREATE INDEX IF NOT EXISTS ix_pbx_calls_ext ON pbx_calls(internal_ext, started_at);
    CREATE INDEX IF NOT EXISTS ix_pbx_calls_started ON pbx_calls(started_at);
    CREATE INDEX IF NOT EXISTS ix_pbx_calls_vault ON pbx_calls(is_vault_masked, vault_lead_id);

    CREATE TABLE IF NOT EXISTS pbx_sms (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      direction TEXT NOT NULL DEFAULT 'out',
      phone TEXT NOT NULL,
      sender_id TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'sent',
      cost REAL,
      parts INTEGER DEFAULT 1,
      error TEXT,
      user_id INTEGER,
      contact_name TEXT,
      party_id INTEGER,
      lead_id INTEGER,
      is_vault_masked INTEGER NOT NULL DEFAULT 0,
      vault_lead_id INTEGER,
      vault_ref TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ix_pbx_sms_phone ON pbx_sms(phone, id);
    CREATE INDEX IF NOT EXISTS ix_pbx_sms_user ON pbx_sms(user_id, id);
    CREATE INDEX IF NOT EXISTS ix_pbx_sms_vault ON pbx_sms(is_vault_masked, vault_lead_id);

    CREATE TABLE IF NOT EXISTS pbx_blacklist (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      phone TEXT NOT NULL UNIQUE,
      reason TEXT NOT NULL DEFAULT '',
      created_by INTEGER,
      created_at TEXT NOT NULL
    );
  ` },
  { id: '024_inside_leads_vault', sql: `
    CREATE TABLE IF NOT EXISTS inside_vault_leads (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      vault_ref TEXT NOT NULL UNIQUE,
      lead_category TEXT NOT NULL DEFAULT 'Buyer',
      client_name_enc TEXT NOT NULL DEFAULT '',
      phone_enc TEXT NOT NULL DEFAULT '',
      phone_hash TEXT NOT NULL DEFAULT '',
      secondary_phone_enc TEXT NOT NULL DEFAULT '',
      secondary_phone_hash TEXT NOT NULL DEFAULT '',
      email_enc TEXT NOT NULL DEFAULT '',
      email_hash TEXT NOT NULL DEFAULT '',
      exact_unit_enc TEXT NOT NULL DEFAULT '',
      private_details_enc TEXT NOT NULL DEFAULT '',
      community_area TEXT NOT NULL DEFAULT '',
      property_interest TEXT NOT NULL DEFAULT '',
      budget_band TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'Direct',
      agent_brief TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'In Vault',
      assigned_user_id INTEGER,
      assigned_by_user_id INTEGER,
      assigned_at TEXT,
      agent_notes TEXT NOT NULL DEFAULT '',
      last_contacted_at TEXT,
      created_by INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS ix_ivl_assigned ON inside_vault_leads(assigned_user_id, deleted_at);
    CREATE INDEX IF NOT EXISTS ix_ivl_phone_hash ON inside_vault_leads(phone_hash);
    CREATE INDEX IF NOT EXISTS ix_ivl_sec_phone_hash ON inside_vault_leads(secondary_phone_hash);
    CREATE INDEX IF NOT EXISTS ix_ivl_email_hash ON inside_vault_leads(email_hash);

    CREATE TABLE IF NOT EXISTS inside_vault_lead_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      vault_lead_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      user_name TEXT NOT NULL,
      channel TEXT NOT NULL,
      status TEXT NOT NULL,
      summary TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ix_ivll_lead ON inside_vault_lead_logs(vault_lead_id, id);
  ` },
  { id: '025_inside_remarks_sales_desk_academy', sql: `
    ALTER TABLE inside_vault_leads ADD COLUMN share_mode TEXT NOT NULL DEFAULT 'masked';

    CREATE TABLE IF NOT EXISTS inside_vault_lead_remarks (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      vault_lead_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      user_name TEXT NOT NULL DEFAULT '',
      outcome TEXT NOT NULL DEFAULT '',
      body TEXT NOT NULL DEFAULT '',
      next_follow_up_at TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ix_ivlr_lead ON inside_vault_lead_remarks(vault_lead_id, id);

    CREATE TABLE IF NOT EXISTS sales_desk_entries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      purpose TEXT NOT NULL DEFAULT '',
      stage TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Open',
      contact_name TEXT NOT NULL DEFAULT '',
      contact_phone TEXT NOT NULL DEFAULT '',
      contact_email TEXT NOT NULL DEFAULT '',
      community TEXT NOT NULL DEFAULT '',
      project TEXT NOT NULL DEFAULT '',
      unit_ref TEXT NOT NULL DEFAULT '',
      property_type TEXT NOT NULL DEFAULT '',
      bedrooms TEXT NOT NULL DEFAULT '',
      size_sqft REAL,
      price_aed REAL,
      developer TEXT NOT NULL DEFAULT '',
      noc_type TEXT NOT NULL DEFAULT '',
      noc_ref TEXT NOT NULL DEFAULT '',
      scheduled_at TEXT,
      context TEXT NOT NULL DEFAULT '',
      outcome TEXT NOT NULL DEFAULT '',
      next_step TEXT NOT NULL DEFAULT '',
      next_step_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS ix_sde_user ON sales_desk_entries(user_id, kind, deleted_at);
    CREATE INDEX IF NOT EXISTS ix_sde_created ON sales_desk_entries(created_at);

    CREATE TABLE IF NOT EXISTS academy_progress (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      course_id TEXT NOT NULL,
      lesson_id TEXT NOT NULL,
      quiz_score INTEGER,
      completed_at TEXT NOT NULL,
      UNIQUE (user_id, lesson_id)
    );
    CREATE INDEX IF NOT EXISTS ix_academy_user ON academy_progress(user_id, course_id);
  ` },
  { id: '026_social_media_studio', sql: `
    CREATE TABLE IF NOT EXISTS social_media_submissions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ref_no TEXT NOT NULL,
      user_id INTEGER NOT NULL,
      author_name TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL,
      content_type TEXT NOT NULL DEFAULT 'Video / Reel',
      caption TEXT NOT NULL DEFAULT '',
      brief_notes TEXT NOT NULL DEFAULT '',
      target_platforms_json TEXT NOT NULL DEFAULT '[]',
      raw_files_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'Submitted for Editing',
      editor_user_id INTEGER,
      editor_name TEXT NOT NULL DEFAULT '',
      edited_files_json TEXT NOT NULL DEFAULT '[]',
      edited_caption TEXT NOT NULL DEFAULT '',
      edited_hashtags TEXT NOT NULL DEFAULT '',
      editor_notes TEXT NOT NULL DEFAULT '',
      edited_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS ix_sm_sub_user ON social_media_submissions(user_id, deleted_at);
    CREATE INDEX IF NOT EXISTS ix_sm_sub_status ON social_media_submissions(status, deleted_at);

    CREATE TABLE IF NOT EXISTS social_media_daily_updates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      update_date TEXT NOT NULL,
      submission_id INTEGER,
      created_by INTEGER NOT NULL,
      author_name TEXT NOT NULL DEFAULT '',
      title TEXT NOT NULL,
      caption TEXT NOT NULL DEFAULT '',
      hashtags TEXT NOT NULL DEFAULT '',
      share_link TEXT NOT NULL DEFAULT '',
      files_json TEXT NOT NULL DEFAULT '[]',
      platforms_json TEXT NOT NULL DEFAULT '{}',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS ix_sm_upd_date ON social_media_daily_updates(update_date, deleted_at);
  ` },
  { id: '027_project_ecosystems', sql: `
    CREATE TABLE IF NOT EXISTS project_ecosystems (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      entity TEXT NOT NULL,
      record_id INTEGER NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      kind TEXT NOT NULL DEFAULT 'Off-Plan',
      brief_json TEXT NOT NULL DEFAULT '{}',
      script_json TEXT NOT NULL DEFAULT '{}',
      assignees_json TEXT NOT NULL DEFAULT '[]',
      created_by INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS ux_project_eco_record ON project_ecosystems(entity, record_id);
    CREATE TABLE IF NOT EXISTS ecosystem_assets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      ecosystem_id INTEGER NOT NULL,
      kind TEXT NOT NULL,
      title TEXT NOT NULL DEFAULT '',
      scene_no INTEGER,
      status TEXT NOT NULL DEFAULT 'draft',
      prompt TEXT NOT NULL DEFAULT '',
      stored TEXT,
      mime TEXT,
      external_url TEXT,
      provider TEXT,
      op_ref TEXT,
      error TEXT,
      meta_json TEXT NOT NULL DEFAULT '{}',
      created_by INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS ix_eco_assets_eco ON ecosystem_assets(ecosystem_id, kind);
  ` },
  // Partner Portal: A2A partner agencies and referral affiliates sign in separately, refer clients (who become SWK leads)
  // and see only each client's first name, stage and payout status.
  { id: '028_partner_portal', sql: `
    CREATE TABLE IF NOT EXISTS partner_agencies (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      partner_code TEXT NOT NULL UNIQUE,
      partner_type TEXT NOT NULL DEFAULT 'agent',
      contact_name TEXT NOT NULL,
      agency_name TEXT,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL,
      rera_orn TEXT,
      rera_brn TEXT,
      trade_license TEXT,
      bank_name TEXT,
      iban TEXT,
      password_hash TEXT NOT NULL,
      split_pct REAL NOT NULL DEFAULT 25,
      status TEXT NOT NULL DEFAULT 'Pending',
      portal_enabled INTEGER NOT NULL DEFAULT 0,
      notes TEXT,
      decision_note TEXT,
      decided_by INTEGER,
      decided_at TEXT,
      failed_logins INTEGER NOT NULL DEFAULT 0,
      locked_until TEXT,
      last_login_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE TABLE IF NOT EXISTS partner_referrals (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      partner_id INTEGER NOT NULL,
      lead_id INTEGER,
      client_first_name TEXT NOT NULL,
      department TEXT NOT NULL,
      interest TEXT,
      budget_aed REAL,
      community TEXT,
      note TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ix_partner_referrals_partner ON partner_referrals(partner_id);
    CREATE TABLE IF NOT EXISTS partner_payouts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      partner_id INTEGER NOT NULL,
      referral_id INTEGER,
      amount_aed REAL NOT NULL,
      status TEXT NOT NULL DEFAULT 'Approved',
      reference TEXT,
      note TEXT,
      created_by INTEGER,
      created_at TEXT NOT NULL,
      paid_at TEXT
    );
    CREATE INDEX IF NOT EXISTS ix_partner_payouts_partner ON partner_payouts(partner_id);
  ` },
  // Sales Desk becomes the per-line pipeline: deals link to the inventory unit, NOCs/permits link to their deal,
  // a dropped deal records why, and the closing stage records the commission and who pays it.
  { id: '029_sales_desk_pipeline', sql: `
    ALTER TABLE sales_desk_entries ADD COLUMN parent_id INTEGER;
    ALTER TABLE sales_desk_entries ADD COLUMN inventory_ref TEXT NOT NULL DEFAULT '';
    ALTER TABLE sales_desk_entries ADD COLUMN options_shown TEXT NOT NULL DEFAULT '';
    ALTER TABLE sales_desk_entries ADD COLUMN lost_reason TEXT NOT NULL DEFAULT '';
    ALTER TABLE sales_desk_entries ADD COLUMN commission_aed REAL;
    ALTER TABLE sales_desk_entries ADD COLUMN commission_from TEXT NOT NULL DEFAULT '';
    ALTER TABLE sales_desk_entries ADD COLUMN commission_status TEXT NOT NULL DEFAULT '';
    ALTER TABLE sales_desk_entries ADD COLUMN authority TEXT NOT NULL DEFAULT '';
    ALTER TABLE sales_desk_entries ADD COLUMN assigned_to INTEGER;
    ALTER TABLE sales_desk_entries ADD COLUMN expires_at TEXT;
    CREATE INDEX IF NOT EXISTS ix_sde_parent ON sales_desk_entries(parent_id);
  ` },
  // Deal Closed sheet (client ID, payment plan, commission split) and inventory sheet details, kept as one JSON object.
  { id: '030_sales_desk_extra', sql: `
    ALTER TABLE sales_desk_entries ADD COLUMN extra TEXT NOT NULL DEFAULT '{}';
  ` },
  { id: '031_social_post_targets', sql: `
    ALTER TABLE social_media_submissions ADD COLUMN seo_title TEXT NOT NULL DEFAULT '';
    ALTER TABLE social_media_submissions ADD COLUMN seo_description TEXT NOT NULL DEFAULT '';
    ALTER TABLE social_media_daily_updates ADD COLUMN seo_title TEXT NOT NULL DEFAULT '';
    ALTER TABLE social_media_daily_updates ADD COLUMN seo_description TEXT NOT NULL DEFAULT '';
    CREATE TABLE IF NOT EXISTS social_media_post_targets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      update_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      posted_json TEXT NOT NULL DEFAULT '{}',
      posted_at TEXT,
      created_at TEXT NOT NULL,
      UNIQUE (update_id, user_id)
    );
    CREATE INDEX IF NOT EXISTS ix_sm_target_user ON social_media_post_targets(user_id);
  ` },
  // Claims between two staff members, and bulk calling lists: the file, its numbers, who was given how many, every call.
  { id: '032_claims_and_call_lists', sql: `
    CREATE TABLE IF NOT EXISTS staff_claims (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      from_user_id INTEGER NOT NULL,
      to_user_id INTEGER NOT NULL,
      claim_date TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'Other',
      description TEXT NOT NULL DEFAULT '',
      amount INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'Waiting',
      reply TEXT NOT NULL DEFAULT '',
      receipt TEXT NOT NULL DEFAULT '',
      receipt_name TEXT NOT NULL DEFAULT '',
      decided_at TEXT,
      settled_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE INDEX IF NOT EXISTS ix_staff_claims_from ON staff_claims(from_user_id);
    CREATE INDEX IF NOT EXISTS ix_staff_claims_to ON staff_claims(to_user_id);
    CREATE TABLE IF NOT EXISTS call_lists (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      file_name TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'Uploading',
      columns_json TEXT NOT NULL DEFAULT '[]',
      total_rows INTEGER NOT NULL DEFAULT 0,
      no_number INTEGER NOT NULL DEFAULT 0,
      duplicates INTEGER NOT NULL DEFAULT 0,
      error TEXT NOT NULL DEFAULT '',
      uploaded_by INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      deleted_at TEXT
    );
    CREATE TABLE IF NOT EXISTS call_numbers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      list_id INTEGER NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      name TEXT NOT NULL DEFAULT '',
      data TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'New',
      assigned_to INTEGER,
      assigned_at TEXT,
      remark TEXT NOT NULL DEFAULT '',
      follow_up_date TEXT,
      attempts INTEGER NOT NULL DEFAULT 0,
      last_called_at TEXT,
      cold_call_id INTEGER
    );
    CREATE INDEX IF NOT EXISTS ix_call_numbers_list ON call_numbers(list_id, assigned_to, status);
    CREATE INDEX IF NOT EXISTS ix_call_numbers_user ON call_numbers(assigned_to, status);
    CREATE TABLE IF NOT EXISTS call_assignments (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      list_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      action TEXT NOT NULL,
      quantity INTEGER NOT NULL,
      by_user_id INTEGER NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ix_call_assignments_list ON call_assignments(list_id);
    CREATE TABLE IF NOT EXISTS call_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      number_id INTEGER NOT NULL,
      list_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      status TEXT NOT NULL,
      remark TEXT NOT NULL DEFAULT '',
      follow_up_date TEXT,
      called_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ix_call_logs_user ON call_logs(user_id, called_at);
    CREATE INDEX IF NOT EXISTS ix_call_logs_list ON call_logs(list_id);
  ` },
  // A team leader reports a staff member's activity to the Owner, who asks for an explanation, issues a warning or closes it.
  { id: '033_team_reports', sql: `
    CREATE TABLE IF NOT EXISTS team_reports (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      staff_user_id INTEGER NOT NULL,
      reported_by INTEGER NOT NULL,
      category TEXT NOT NULL,
      details TEXT NOT NULL,
      events_json TEXT NOT NULL DEFAULT '[]',
      status TEXT NOT NULL DEFAULT 'With Owner',
      owner_note TEXT NOT NULL DEFAULT '',
      staff_reply TEXT NOT NULL DEFAULT '',
      replied_at TEXT,
      warning_id INTEGER,
      decided_by INTEGER,
      decided_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ix_team_reports_staff ON team_reports(staff_user_id);
  ` },
  { id: '034_enquiries', sql: `
    CREATE TABLE IF NOT EXISTS enquiries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      source TEXT NOT NULL,
      name TEXT NOT NULL DEFAULT '',
      phone TEXT NOT NULL DEFAULT '',
      email TEXT NOT NULL DEFAULT '',
      page_url TEXT NOT NULL DEFAULT '',
      lead_id INTEGER,
      partner_id INTEGER,
      party_id INTEGER,
      visitor_hash TEXT,
      status TEXT NOT NULL DEFAULT 'New',
      assigned_to INTEGER,
      waiting_since TEXT,
      reminded_at TEXT,
      first_response_at TEXT,
      first_response_by INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ix_enquiries_waiting ON enquiries(waiting_since);
    CREATE INDEX IF NOT EXISTS ix_enquiries_updated ON enquiries(updated_at);
    CREATE UNIQUE INDEX IF NOT EXISTS ux_enquiries_visitor ON enquiries(visitor_hash);
    CREATE TABLE IF NOT EXISTS enquiry_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      enquiry_id INTEGER NOT NULL,
      from_side TEXT NOT NULL,
      user_id INTEGER,
      body TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ix_enquiry_messages_thread ON enquiry_messages(enquiry_id, id);
  ` },
  // Open data of the Dubai Land Department and other Dubai authorities (Data.Dubai): what is connected, and a copy of the smaller sets.
  { id: '035_open_data', sql: `
    CREATE TABLE IF NOT EXISTS open_data_sets (
      path TEXT PRIMARY KEY,
      label TEXT NOT NULL DEFAULT '',
      added INTEGER NOT NULL DEFAULT 0,
      rows_kept INTEGER NOT NULL DEFAULT 0,
      columns_json TEXT,
      tried_at TEXT,
      fetched_at TEXT,
      note TEXT NOT NULL DEFAULT ''
    );
    CREATE TABLE IF NOT EXISTS open_data_rows (
      path TEXT NOT NULL,
      row_key TEXT NOT NULL,
      search_text TEXT NOT NULL DEFAULT '',
      data TEXT NOT NULL,
      fetched_at TEXT NOT NULL,
      PRIMARY KEY (path, row_key)
    );
  ` },
  { id: '036_checkin_proof', sql: `
    CREATE TABLE IF NOT EXISTS checkin_photos (
      event_id INTEGER PRIMARY KEY,
      user_id INTEGER NOT NULL,
      stored_name TEXT NOT NULL,
      sha256 TEXT NOT NULL,
      pose TEXT NOT NULL DEFAULT '',
      taken_at TEXT NOT NULL
    );
    CREATE UNIQUE INDEX IF NOT EXISTS ux_checkin_photos_sha ON checkin_photos(sha256);
    CREATE TABLE IF NOT EXISTS office_network_tries (
      user_id INTEGER NOT NULL,
      work_date TEXT NOT NULL,
      network TEXT NOT NULL,
      distance_m INTEGER,
      tried_at TEXT NOT NULL,
      PRIMARY KEY (user_id, work_date, network)
    );
  ` },
  { id: '038_whatsapp_baileys_sessions', sql: `
    CREATE TABLE IF NOT EXISTS wa_baileys_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      slot_key TEXT NOT NULL UNIQUE,
      owner_user_id INTEGER,
      label TEXT NOT NULL DEFAULT '',
      phone_digits TEXT NOT NULL DEFAULT '',
      jid TEXT NOT NULL DEFAULT '',
      lid TEXT NOT NULL DEFAULT '',
      privacy_mode TEXT NOT NULL DEFAULT 'personal_crm',
      mode_locked INTEGER NOT NULL DEFAULT 0,
      is_company_default INTEGER NOT NULL DEFAULT 0,
      is_brief_sender INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'disconnected',
      last_error TEXT,
      last_connected_at TEXT,
      last_active_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS ix_wa_baileys_owner ON wa_baileys_sessions(owner_user_id);
    CREATE TABLE IF NOT EXISTS wa_baileys_auth_keys (
      session_id INTEGER NOT NULL,
      key_type TEXT NOT NULL,
      key_id TEXT NOT NULL,
      value_enc TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (session_id, key_type, key_id)
    );
  ` },
]

/** Translate SQLite-dialect DDL to PostgreSQL-compatible DDL. */
export const translateDdlForPg = (sql: string) => sql
  .replace(/INTEGER PRIMARY KEY AUTOINCREMENT/g, 'BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY')
  .replace(/\bINTEGER\b/g, 'BIGINT')
  .replace(/\bREAL\b/g, 'DOUBLE PRECISION')

/** System-table DDL is written once in SQLite dialect and adapted for PostgreSQL. */
export const ddl = (sql: string, pg = isPg) => (pg ? translateDdlForPg(sql) : sql)
/** SQLite's ROUND() accepts floats; PostgreSQL's only accepts numeric. This keeps the ~70 ROUND() calls in reports working unchanged. */
const PG_COMPAT = `CREATE OR REPLACE FUNCTION round(double precision, integer) RETURNS double precision LANGUAGE sql IMMUTABLE AS 'SELECT round($1::numeric, $2)::double precision';
CREATE OR REPLACE FUNCTION dubai_day(text) RETURNS text LANGUAGE sql STABLE AS $f$SELECT CASE WHEN $1 ~ 'T.*(Z|[+-][0-9]{2}:?[0-9]{2})$' THEN to_char($1::timestamptz AT TIME ZONE 'Asia/Dubai', 'YYYY-MM-DD') WHEN $1 <> '' THEN substr($1, 1, 10) END$f$`

/** Until 28/12/2026 these columns were saved in UTC with the zone cut off, so they were read as Dubai time, 4 hours early. */
const CUT_UTC: Record<string, string[]> = {
  users: ['last_login_at'], webhooks: ['last_delivery_at'], api_keys: ['last_used_at'], studio_documents: ['issued_at'], immigration_cases: ['completed_at'], agent_authorisations: ['activated_at'],
  inventory_submissions: ['inventory_verified_at', 'compliance_verified_at', 'manager_approved_at'], listing_mandates: ['approved_at'], developer_requests: ['submitted_at', 'verified_at'],
  commission_entitlements: ['approved_at', 'executed_at'], compliance_cases: ['decided_at'], universal_approvals: ['step1_decided_at', 'step2_decided_at'], hr_lifecycle_cases: ['approved_at'],
  procurement_requests: ['approved_at'], qa_reviews: ['signed_off_at'], deal_withdrawals: ['manager_reviewed_at', 'owner_approved_at'], recycle_bin_requests: ['requested_at', 'decided_at'],
  daily_reports: ['submitted_at', 'frozen_at', 'reviewed_at'], portal_listings: ['submitted_at', 'manager_approved_at', 'owner_approved_at', 'link_checked_at'], trakheesi_permits: ['dld_checked_at', 'closed_at'],
  permit_alerts: ['manager_alerted_at', 'owner_alerted_at', 'answered_at'], inventory_lists: ['applied_at'], audit_events: ['occurred_at'], location_access_logs: ['accessed_at'], supervisor_access_logs: ['accessed_at'],
  lead_assignment_logs: ['sla_response_due_at', 'assigned_at'], viewings: ['checked_in_at'], field_sessions: ['site_arrival_at', 'site_departure_at', 'last_location_at', 'last_location_received_at'],
}
/** Runs once: gives those times their zone back. */
function restoreCutUtc() {
  const id = '037_utc_stamps_get_their_zone_back'
  if (q.val(`SELECT 1 FROM schema_migrations WHERE id = ?`, id)) return
  const fix = (table: string, column: string, where = '') => q.run(`UPDATE ${qi(table)} SET ${qi(column)} = ${qi(column)} || ':00.000Z' WHERE ${qi(column)} LIKE '____-__-__T__:__'${where}`)
  tx(() => {
    for (const [table, columns] of Object.entries(CUT_UTC)) if (tableExists(table)) for (const c of columns) fix(table, c)
    // Duties planned by hand hold Dubai time. Those a phone started hold UTC: there the planned start is the moment it started.
    const byPhone = ` AND (session_no LIKE 'GPS-%' OR scheduled_start = substr(started_at, 1, 16) OR scheduled_start = substr(started_at, 1, 16) || ':00.000Z')`
    fix('field_sessions', 'scheduled_end', byPhone)
    fix('field_sessions', 'scheduled_start', byPhone)
    fix('field_sessions', 'started_at', ` AND scheduled_start = started_at || ':00.000Z'`)
    fix('field_sessions', 'ended_at', ` AND (scheduled_start LIKE '%Z' OR status = 'Auto-Expired')`)
    // The phone system sent the start in the time zone of its account; the event itself came at that moment.
    if (tableExists('pbx_calls')) q.run(`UPDATE pbx_calls SET started_at = created_at WHERE started_at LIKE '____-__-__ __:__:__' AND started_at <> COALESCE(ended_at, '')`)
    q.run('INSERT INTO schema_migrations(id, applied_at) VALUES (?, ?)', id, nowIso())
  })
}

const colType = (f: FieldDef): string => {
  switch (f.type) {
    case 'int': case 'ref': case 'bool': case 'money': return isPg ? 'BIGINT' : 'INTEGER'
    case 'number': case 'percent': return isPg ? 'DOUBLE PRECISION' : 'REAL'
    default: return 'TEXT'
  }
}
const storedFields = (def: EntityDef) => def.fields.filter(f => !f.virtual)

const entitySchemaSignature = () => {
  const raw = ENTITY_LIST.map(def => {
    const flds = storedFields(def).map(f => `${f.name}:${colType(f)}:${f.unique ? 'u' : ''}:${f.type === 'ref' || f.name === def.statusField || f.search || (f.type === 'date' && f.list) ? 'i' : ''}`).join(',')
    return `${def.key}(${flds})`
  }).join(';')
  return 'entity_ddl_' + crypto.createHash('sha1').update(raw).digest('hex').slice(0, 16)
}

export function syncSchema() {
  if (isPg) db.exec(PG_COMPAT)
  db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (id TEXT PRIMARY KEY, applied_at TEXT NOT NULL)`)
  const done = new Set(q.all<{ id: string }>('SELECT id FROM schema_migrations').map(r => r.id))
  for (const m of MIGRATIONS) {
    if (done.has(m.id)) continue
    tx(() => { db.exec(ddl(m.sql)); q.run('INSERT INTO schema_migrations(id, applied_at) VALUES (?, ?)', m.id, nowIso()) })
  }
  const sig = entitySchemaSignature()
  if (isPg && done.has(sig) && tableExists('users') && tableExists('properties')) {
    tx(() => ensureOmniSuperappColumns())
    restoreCutUtc()
    return
  }
  tx(() => {
    if (isPg) {
      const existingCols = new Map<string, Set<string>>()
      for (const r of q.all<{ table_name: string; column_name: string }>(`SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = current_schema()`)) {
        let s = existingCols.get(r.table_name)
        if (!s) { s = new Set(); existingCols.set(r.table_name, s) }
        s.add(r.column_name)
      }
      const stmts: string[] = []
      for (const def of ENTITY_LIST) {
        const t = def.key
        const fields = storedFields(def)
        const have = existingCols.get(t)
        if (!have) {
          const cols = fields.map(f => `${qi(f.name)} ${colType(f)}`)
          stmts.push(`CREATE TABLE ${qi(t)} (
            id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,
            ${cols.join(',\n            ')}${cols.length ? ',' : ''}
            custom TEXT,
            version BIGINT NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL, updated_at TEXT NOT NULL, created_by BIGINT, updated_by BIGINT, deleted_at TEXT
          )`)
        } else {
          for (const f of fields) if (!have.has(f.name)) stmts.push(`ALTER TABLE ${qi(t)} ADD COLUMN ${qi(f.name)} ${colType(f)}`)
        }
        for (const f of fields) {
          if (f.unique) {
            const nonEmpty = colType(f) === 'TEXT' ? ` AND ${qi(f.name)} <> ''` : ''
            stmts.push(`CREATE UNIQUE INDEX IF NOT EXISTS ${qi(`ux_${t}_${f.name}`)} ON ${qi(t)}(${qi(f.name)}) WHERE deleted_at IS NULL AND ${qi(f.name)} IS NOT NULL${nonEmpty}`)
          } else if (f.type === 'ref' || f.name === def.statusField || f.search || (f.type === 'date' && f.list)) stmts.push(`CREATE INDEX IF NOT EXISTS ${qi(`ix_${t}_${f.name}`)} ON ${qi(t)}(${qi(f.name)})`)
        }
        stmts.push(`CREATE INDEX IF NOT EXISTS ${qi(`ix_${t}_deleted`)} ON ${qi(t)}(deleted_at)`)
      }
      stmts.push(`CREATE INDEX IF NOT EXISTS ix_attachments_link ON attachments(link_entity, link_id)`)
      stmts.push(`CREATE INDEX IF NOT EXISTS ix_activities_link ON activities(link_entity, link_id)`)
      stmts.push(`CREATE INDEX IF NOT EXISTS ix_tasks_link ON tasks(link_entity, link_id)`)
      stmts.push(`CREATE INDEX IF NOT EXISTS ix_api_keys_hash ON api_keys(key_hash)`)
      stmts.push(`CREATE INDEX IF NOT EXISTS ix_comp_exc_link ON compliance_exceptions(link_entity, link_id)`)
      if (stmts.length) db.exec(stmts.join(';\n'))
      q.run('INSERT INTO schema_migrations(id, applied_at) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET applied_at = excluded.applied_at', sig, nowIso())
      return
    }
    for (const def of ENTITY_LIST) syncEntity(def)
    db.exec(`CREATE INDEX IF NOT EXISTS ix_attachments_link ON attachments(link_entity, link_id)`)
    db.exec(`CREATE INDEX IF NOT EXISTS ix_activities_link ON activities(link_entity, link_id)`)
    db.exec(`CREATE INDEX IF NOT EXISTS ix_tasks_link ON tasks(link_entity, link_id)`)
    db.exec(`CREATE INDEX IF NOT EXISTS ix_api_keys_hash ON api_keys(key_hash)`)
    if (tableExists('compliance_exceptions')) {
      db.exec(`CREATE INDEX IF NOT EXISTS ix_comp_exc_link ON compliance_exceptions(link_entity, link_id)`)
    }
  })
  tx(() => ensureOmniSuperappColumns())
  restoreCutUtc()
}

function ensureColumn(table: string, column: string, sqlDef: string) {
  if (!tableExists(table)) return
  const have = new Set(columnsOf(table).map(c => c.name))
  if (!have.has(column)) {
    db.exec(ddl(`ALTER TABLE ${qi(table)} ADD COLUMN ${qi(column)} ${sqlDef}`))
  }
}

function ensureOmniSuperappColumns() {
  ensureColumn('sessions', 'device_id', 'TEXT')
  ensureColumn('sessions', 'app_build', 'INTEGER') // the SWK OS app build this sign-in runs; empty for a browser
  if (tableExists('sessions')) {
    db.exec(`CREATE INDEX IF NOT EXISTS ix_sessions_device ON sessions(device_id)`)
  }
  ensureColumn('users', 'role_grant_sig', 'TEXT')
  ensureColumn('users', 'role_granted_by', 'INTEGER')
  ensureColumn('users', 'last_totp_step', 'INTEGER')
  ensureColumn('staff_devices', 'platform', 'TEXT')
  ensureColumn('staff_devices', 'app_version', 'TEXT')
  ensureColumn('staff_devices', 'biometric_enabled', 'INTEGER NOT NULL DEFAULT 1')
  ensureColumn('staff_devices', 'revoked_at', 'TEXT')
  ensureColumn('staff_devices', 'revoked_reason', 'TEXT')
  ensureColumn('staff_devices', 'checkin_since', 'TEXT') // the phone this person checks in with
  ensureColumn('staff_devices', 'checkin_asked_at', 'TEXT') // another phone, waiting for approval
  ensureColumn('word_documents', 'include_signature', 'INTEGER NOT NULL DEFAULT 0')
  ensureColumn('ai_conversations', 'confidential', 'INTEGER NOT NULL DEFAULT 0')
  ensureColumn('document_seal_approvals', 'content_hash', 'TEXT')
  ensureColumn('document_seal_approvals', 'source_entity', 'TEXT')
}

function syncEntity(def: EntityDef) {
  const t = def.key
  const exists = tableExists(t)
  const fields = storedFields(def)
  if (!exists) {
    const cols = fields.map(f => `${qi(f.name)} ${colType(f)}`)
    db.exec(`CREATE TABLE ${qi(t)} (
      id ${isPg ? 'BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY' : 'INTEGER PRIMARY KEY AUTOINCREMENT'},
      ${cols.join(',\n      ')}${cols.length ? ',' : ''}
      custom TEXT,
      version ${isPg ? 'BIGINT' : 'INTEGER'} NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL, created_by ${isPg ? 'BIGINT' : 'INTEGER'}, updated_by ${isPg ? 'BIGINT' : 'INTEGER'}, deleted_at TEXT
    )`)
  } else {
    const have = new Set(columnsOf(t).map(c => c.name))
    for (const f of fields) if (!have.has(f.name)) db.exec(`ALTER TABLE ${qi(t)} ADD COLUMN ${qi(f.name)} ${colType(f)}`)
  }
  for (const f of fields) {
    if (f.unique) {
      const nonEmpty = colType(f) === 'TEXT' ? ` AND ${qi(f.name)} <> ''` : ''
      db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS ${qi(`ux_${t}_${f.name}`)} ON ${qi(t)}(${qi(f.name)}) WHERE deleted_at IS NULL AND ${qi(f.name)} IS NOT NULL${nonEmpty}`)
    } else if (f.type === 'ref' || f.name === def.statusField || f.search || (f.type === 'date' && f.list)) db.exec(`CREATE INDEX IF NOT EXISTS ${qi(`ix_${t}_${f.name}`)} ON ${qi(t)}(${qi(f.name)})`)
  }
  db.exec(`CREATE INDEX IF NOT EXISTS ${qi(`ix_${t}_deleted`)} ON ${qi(t)}(deleted_at)`)
}

