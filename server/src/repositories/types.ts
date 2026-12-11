import {
  AgentLogEntry,
  DescriptionAgentOutput,
  ItemReportRecord,
  MatchingWeights,
  PrivateAnswerComparisonResult,
  PrivateOwnershipQuestion,
  VisionAgentOutput,
} from '../types/domain.js';

export interface ProfileRecord {
  id: string;
  full_name: string;
  email: string;
  phone: string | null;
  role: 'user' | 'admin';
  account_status: 'active' | 'suspended' | 'banned';
  created_at: string;
  updated_at: string;
}

export interface FinderMatchAnswerRecord {
  match_id: string;
  finder_id: string;
  responses: Array<{ question_id: string; answer: string }>;
  evaluation: PrivateAnswerComparisonResult | null;
  updated_at: string;
}

export interface ReportSecretsRecord {
  report_id: string;
  user_id: string;
  private_details: string | null;
  storage_notes: string | null;
  private_questions?: PrivateOwnershipQuestion[];
  finder_answers_by_match?: Record<string, FinderMatchAnswerRecord>;
}

export interface AiAnalysisRecord {
  report_id: string;
  vision_output: VisionAgentOutput | null;
  description_output: DescriptionAgentOutput | null;
  agent_status: 'pending' | 'processing' | 'completed' | 'fallback' | 'failed';
  model_used: string | null;
  content_hash: string;
  updated_at: string;
}

export interface StoredMatchRecord {
  id: string;
  lost_report_id: string;
  found_report_id: string;
  lost_user_id: string;
  found_user_id: string;
  overall_score: number;
  visual_score: number | null;
  description_score: number;
  location_score: number | null;
  temporal_score: number | null;
  category_score: number;
  confidence_level: 'High Confidence' | 'Medium Confidence' | 'Low Confidence';
  matching_characteristics: string[];
  conflicting_characteristics: string[];
  missing_information: string[];
  explanation: string;
  recommended_action: string;
  evidence_coverage: number;
  is_fallback: boolean;
  status: string;
  is_demo: boolean;
  created_at: string;
  updated_at: string;
}

export interface StoredVerificationRecord {
  id: string;
  match_id: string;
  claimant_id: string;
  questions: Array<{ id: string; prompt: string; topic: string }>;
  expected_criteria: Array<{ question_id: string; expected_evidence: string }>;
  responses: Array<{ question_id: string; answer: string }>;
  ai_evaluation: Record<string, unknown> | null;
  attempt_count: number;
  max_attempts: number;
  verification_status: 'Pending' | 'In Progress' | 'Verified' | 'Needs Manual Review' | 'Rejected';
  reviewed_by?: string | null;
  reviewer_notes?: string | null;
  created_at: string;
  updated_at: string;
}

export interface StoredRecoveryRecord {
  id: string;
  match_id: string;
  requester_id: string;
  owner_id: string;
  finder_id: string;
  handover_location: string;
  handover_latitude: number | null;
  handover_longitude: number | null;
  is_safe_hub: boolean;
  scheduled_at: string | null;
  recovery_status: string;
  activity_history: Array<{ timestamp: string; actor_id: string; status: string; note: string }>;
  owner_confirmed: boolean;
  finder_confirmed: boolean;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface StoredNotificationRecord {
  id: string;
  user_id: string;
  title: string;
  message: string;
  notification_type: string;
  related_entity_type: string | null;
  related_entity_id: string | null;
  dedup_key: string | null;
  is_read: boolean;
  created_at: string;
}

export interface ModerationFlagRecord {
  id: string;
  reporter_id: string;
  target_type: 'report' | 'match' | 'user';
  target_id: string;
  reason: string;
  details: string | null;
  status: 'open' | 'reviewing' | 'resolved' | 'dismissed';
  resolved_by?: string | null;
  created_at: string;
  updated_at: string;
}

export interface PaginatedResult<T> {
  items: T[];
  nextCursor: string | null;
}

export interface DataRepository {
  // Profiles
  getProfile(uid: string): Promise<ProfileRecord | null>;
  upsertProfile(profile: ProfileRecord): Promise<ProfileRecord>;
  updateProfile(uid: string, patch: Partial<ProfileRecord>): Promise<ProfileRecord | null>;
  listProfiles(limit: number, cursor?: string): Promise<PaginatedResult<ProfileRecord>>;
  countActiveProfiles(): Promise<number>;

  // Reports & Secrets
  createReport(
    report: Omit<ItemReportRecord, 'id' | 'created_at' | 'updated_at'>,
    secrets: {
      private_details: string | null;
      storage_notes: string | null;
      private_questions?: PrivateOwnershipQuestion[];
    },
    contentHash: string
  ): Promise<ItemReportRecord>;
  getReportById(id: string, includeSecrets?: boolean): Promise<ItemReportRecord | null>;
  saveFinderMatchAnswers(
    foundReportId: string,
    matchId: string,
    record: FinderMatchAnswerRecord
  ): Promise<void>;
  getFinderMatchAnswers(foundReportId: string, matchId: string): Promise<FinderMatchAnswerRecord | null>;
  findRecentDuplicateReport(
    userId: string,
    reportType: 'lost' | 'found',
    contentHash: string
  ): Promise<ItemReportRecord | null>;
  updateReportStatus(id: string, status: string): Promise<ItemReportRecord | null>;
  listUserReports(userId: string, limit: number, cursor?: string): Promise<PaginatedResult<ItemReportRecord>>;
  listPublicReports(params: {
    type?: 'lost' | 'found';
    category?: string;
    search?: string;
    limit: number;
    cursor?: string;
  }): Promise<PaginatedResult<ItemReportRecord>>;
  listCandidateOppositeReports(oppositeType: 'lost' | 'found', isDemo: boolean, limit: number): Promise<ItemReportRecord[]>;
  listAllReports(limit: number, cursor?: string): Promise<PaginatedResult<ItemReportRecord>>;
  countReports(isDemo?: boolean): Promise<{ total: number; lost: number; found: number }>;

  // AI Analyses & Logs & Weights
  getAnalysis(reportId: string): Promise<AiAnalysisRecord | null>;
  saveAnalysis(record: AiAnalysisRecord): Promise<void>;
  addAgentLog(entry: Omit<AgentLogEntry, 'id'>): Promise<AgentLogEntry>;
  listAgentLogsByReport(reportId: string): Promise<AgentLogEntry[]>;
  listAgentLogsByReports(reportIds: string[], limit: number): Promise<AgentLogEntry[]>;
  listAllAgentLogs(limit: number, cursor?: string): Promise<PaginatedResult<AgentLogEntry>>;
  getMatchingWeights(): Promise<MatchingWeights>;
  saveMatchingWeights(weights: MatchingWeights, updatedBy: string): Promise<MatchingWeights>;

  // Matches
  upsertMatch(match: Omit<StoredMatchRecord, 'id' | 'created_at' | 'updated_at'>): Promise<StoredMatchRecord>;
  getMatchById(id: string): Promise<StoredMatchRecord | null>;
  listMatchesForUser(userId: string, limit: number): Promise<StoredMatchRecord[]>;
  updateMatchStatus(id: string, status: string): Promise<StoredMatchRecord | null>;
  listAllMatches(limit: number): Promise<StoredMatchRecord[]>;

  // Verifications
  getVerificationByMatchAndClaimant(matchId: string, claimantId: string): Promise<StoredVerificationRecord | null>;
  getVerificationById(id: string): Promise<StoredVerificationRecord | null>;
  createVerification(v: Omit<StoredVerificationRecord, 'id' | 'created_at' | 'updated_at'>): Promise<StoredVerificationRecord>;
  updateVerification(id: string, patch: Partial<StoredVerificationRecord>): Promise<StoredVerificationRecord | null>;
  listAllVerifications(limit: number): Promise<StoredVerificationRecord[]>;

  // Recoveries
  getRecoveryByMatchId(matchId: string): Promise<StoredRecoveryRecord | null>;
  getRecoveryById(id: string): Promise<StoredRecoveryRecord | null>;
  createRecovery(r: Omit<StoredRecoveryRecord, 'id' | 'created_at' | 'updated_at'>): Promise<StoredRecoveryRecord>;
  updateRecovery(id: string, patch: Partial<StoredRecoveryRecord>): Promise<StoredRecoveryRecord | null>;
  listRecoveriesForUser(userId: string): Promise<StoredRecoveryRecord[]>;
  listAllRecoveries(limit: number): Promise<StoredRecoveryRecord[]>;

  // Notifications
  createNotification(n: Omit<StoredNotificationRecord, 'id' | 'created_at'>): Promise<{ record: StoredNotificationRecord; deduplicated: boolean }>;
  listUserNotifications(userId: string, limit: number, cursor?: string): Promise<PaginatedResult<StoredNotificationRecord>>;
  markNotificationRead(id: string, userId: string): Promise<StoredNotificationRecord | null>;
  markAllNotificationsRead(userId: string): Promise<void>;

  // Moderation
  createModerationFlag(flag: Omit<ModerationFlagRecord, 'id' | 'created_at' | 'updated_at'>): Promise<ModerationFlagRecord>;
  listModerationFlags(limit: number): Promise<ModerationFlagRecord[]>;
  updateModerationFlag(id: string, patch: Partial<ModerationFlagRecord>): Promise<ModerationFlagRecord | null>;
}
