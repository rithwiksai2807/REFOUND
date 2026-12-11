import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { AgentLogEntry, ItemReportRecord, MatchingWeights, PrivateOwnershipQuestion } from '../types/domain.js';
import {
  AiAnalysisRecord,
  DataRepository,
  FinderMatchAnswerRecord,
  ModerationFlagRecord,
  PaginatedResult,
  ProfileRecord,
  ReportSecretsRecord,
  StoredMatchRecord,
  StoredNotificationRecord,
  StoredRecoveryRecord,
  StoredVerificationRecord,
} from './types.js';

/**
 * In-memory repository used exclusively by automated tests to exercise
 * routes, permissions, matching, verification, recovery, and notifications deterministically.
 */
export class InMemoryRepository implements DataRepository {
  profiles = new Map<string, ProfileRecord>();
  reports = new Map<string, ItemReportRecord & { content_hash?: string }>();
  secrets = new Map<string, ReportSecretsRecord>();
  analyses = new Map<string, AiAnalysisRecord>();
  logs: AgentLogEntry[] = [];
  weights: MatchingWeights = { ...env.defaultWeights };
  matches = new Map<string, StoredMatchRecord>();
  verifications = new Map<string, StoredVerificationRecord>();
  recoveries = new Map<string, StoredRecoveryRecord>();
  notifications = new Map<string, StoredNotificationRecord>();
  flags = new Map<string, ModerationFlagRecord>();

  async getProfile(uid: string) {
    return this.profiles.get(uid) || null;
  }
  async upsertProfile(profile: ProfileRecord) {
    this.profiles.set(profile.id, profile);
    return profile;
  }
  async updateProfile(uid: string, patch: Partial<ProfileRecord>) {
    const existing = this.profiles.get(uid);
    if (!existing) return null;
    const updated = { ...existing, ...patch, updated_at: new Date().toISOString() };
    this.profiles.set(uid, updated);
    return updated;
  }
  async listProfiles(limit: number): Promise<PaginatedResult<ProfileRecord>> {
    const items = Array.from(this.profiles.values()).slice(0, limit);
    return { items, nextCursor: null };
  }
  async countActiveProfiles() {
    return Array.from(this.profiles.values()).filter((p) => p.account_status === 'active').length;
  }

  async createReport(
    report: Omit<ItemReportRecord, 'id' | 'created_at' | 'updated_at'>,
    secrets: {
      private_details: string | null;
      storage_notes: string | null;
      private_questions?: PrivateOwnershipQuestion[];
    },
    contentHash: string
  ): Promise<ItemReportRecord> {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const { private_details: _p, storage_notes: _s, private_questions: _q, ...pub } = report;
    const full = { ...pub, id, content_hash: contentHash, created_at: now, updated_at: now };
    this.reports.set(id, full);
    this.secrets.set(id, {
      report_id: id,
      user_id: report.user_id,
      private_details: secrets.private_details,
      storage_notes: secrets.storage_notes,
      private_questions: secrets.private_questions || [],
      finder_answers_by_match: {},
    });
    return { ...full, ...secrets };
  }

  async getReportById(id: string, includeSecrets = false) {
    const r = this.reports.get(id);
    if (!r) return null;
    if (!includeSecrets) return { ...r };
    const s = this.secrets.get(id);
    return {
      ...r,
      private_details: s?.private_details ?? null,
      storage_notes: s?.storage_notes ?? null,
      private_questions: s?.private_questions ?? [],
    };
  }

  async saveFinderMatchAnswers(
    foundReportId: string,
    matchId: string,
    record: FinderMatchAnswerRecord
  ): Promise<void> {
    const existing = this.secrets.get(foundReportId);
    if (!existing) return;
    existing.finder_answers_by_match = {
      ...(existing.finder_answers_by_match || {}),
      [matchId]: record,
    };
  }

  async getFinderMatchAnswers(foundReportId: string, matchId: string): Promise<FinderMatchAnswerRecord | null> {
    const existing = this.secrets.get(foundReportId);
    return existing?.finder_answers_by_match?.[matchId] || null;
  }

  async findRecentDuplicateReport(userId: string, reportType: 'lost' | 'found', contentHash: string) {
    for (const r of this.reports.values()) {
      if (r.user_id === userId && r.report_type === reportType && r.content_hash === contentHash) {
        return r;
      }
    }
    return null;
  }

  async updateReportStatus(id: string, status: string) {
    const r = this.reports.get(id);
    if (!r) return null;
    const next = { ...r, status: status as ItemReportRecord['status'], updated_at: new Date().toISOString() };
    this.reports.set(id, next);
    return next;
  }

  async listUserReports(userId: string, limit: number): Promise<PaginatedResult<ItemReportRecord>> {
    const items = Array.from(this.reports.values())
      .filter((r) => r.user_id === userId && !r.is_demo)
      .slice(0, limit);
    return { items, nextCursor: null };
  }

  async listPublicReports(params: {
    type?: 'lost' | 'found';
    category?: string;
    search?: string;
    limit: number;
  }): Promise<PaginatedResult<ItemReportRecord>> {
    const q = params.search?.toLowerCase() || '';
    const items = Array.from(this.reports.values())
      .filter((r) => {
        if (r.is_demo || r.status === 'flagged' || r.status === 'archived') return false;
        if (params.type && r.report_type !== params.type) return false;
        if (params.category && params.category !== 'All' && r.category !== params.category) return false;
        if (q && !`${r.item_name} ${r.description} ${r.location_description}`.toLowerCase().includes(q)) return false;
        return true;
      })
      .slice(0, params.limit);
    return { items, nextCursor: null };
  }

  async listCandidateOppositeReports(oppositeType: 'lost' | 'found', isDemo: boolean, limit: number) {
    return Array.from(this.reports.values())
      .filter((r) => r.report_type === oppositeType && r.is_demo === isDemo && ['open', 'processing', 'matched'].includes(r.status))
      .slice(0, limit);
  }

  async listAllReports(limit: number): Promise<PaginatedResult<ItemReportRecord>> {
    return { items: Array.from(this.reports.values()).slice(0, limit), nextCursor: null };
  }

  async countReports(isDemo = false) {
    const list = Array.from(this.reports.values()).filter((r) => r.is_demo === isDemo);
    const lost = list.filter((r) => r.report_type === 'lost').length;
    const found = list.filter((r) => r.report_type === 'found').length;
    return { total: lost + found, lost, found };
  }

  async getAnalysis(reportId: string) {
    return this.analyses.get(reportId) || null;
  }
  async saveAnalysis(record: AiAnalysisRecord) {
    this.analyses.set(record.report_id, record);
  }

  async addAgentLog(entry: Omit<AgentLogEntry, 'id'>) {
    const full = { ...entry, id: crypto.randomUUID() };
    this.logs.unshift(full);
    return full;
  }
  async listAgentLogsByReport(reportId: string) {
    return this.logs.filter((l) => l.report_id === reportId);
  }
  async listAgentLogsByReports(reportIds: string[], limit: number) {
    return this.logs.filter((l) => l.report_id && reportIds.includes(l.report_id)).slice(0, limit);
  }
  async listAllAgentLogs(limit: number): Promise<PaginatedResult<AgentLogEntry>> {
    return { items: this.logs.slice(0, limit), nextCursor: null };
  }

  async getMatchingWeights() {
    return this.weights;
  }
  async saveMatchingWeights(weights: MatchingWeights) {
    this.weights = weights;
    return weights;
  }

  async upsertMatch(match: Omit<StoredMatchRecord, 'id' | 'created_at' | 'updated_at'>) {
    const id = `${match.lost_report_id}__${match.found_report_id}`;
    const now = new Date().toISOString();
    const full = { ...match, id, created_at: now, updated_at: now };
    this.matches.set(id, full);
    return full;
  }
  async getMatchById(id: string) {
    return this.matches.get(id) || null;
  }
  async listMatchesForUser(userId: string, limit: number) {
    return Array.from(this.matches.values())
      .filter((m) => m.lost_user_id === userId || m.found_user_id === userId)
      .slice(0, limit);
  }
  async updateMatchStatus(id: string, status: string) {
    const m = this.matches.get(id);
    if (!m) return null;
    const next = { ...m, status, updated_at: new Date().toISOString() };
    this.matches.set(id, next);
    return next;
  }
  async listAllMatches(limit: number) {
    return Array.from(this.matches.values()).slice(0, limit);
  }

  async getVerificationByMatchAndClaimant(matchId: string, claimantId: string) {
    for (const v of this.verifications.values()) {
      if (v.match_id === matchId && v.claimant_id === claimantId) return v;
    }
    return null;
  }
  async getVerificationById(id: string) {
    return this.verifications.get(id) || null;
  }
  async createVerification(v: Omit<StoredVerificationRecord, 'id' | 'created_at' | 'updated_at'>) {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const full = { ...v, id, created_at: now, updated_at: now };
    this.verifications.set(id, full);
    return full;
  }
  async updateVerification(id: string, patch: Partial<StoredVerificationRecord>) {
    const v = this.verifications.get(id);
    if (!v) return null;
    const next = { ...v, ...patch, updated_at: new Date().toISOString() };
    this.verifications.set(id, next);
    return next;
  }
  async listAllVerifications(limit: number) {
    return Array.from(this.verifications.values()).slice(0, limit);
  }

  async getRecoveryByMatchId(matchId: string) {
    for (const r of this.recoveries.values()) {
      if (r.match_id === matchId) return r;
    }
    return null;
  }
  async getRecoveryById(id: string) {
    return this.recoveries.get(id) || null;
  }
  async createRecovery(r: Omit<StoredRecoveryRecord, 'id' | 'created_at' | 'updated_at'>) {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const full = { ...r, id, created_at: now, updated_at: now };
    this.recoveries.set(id, full);
    return full;
  }
  async updateRecovery(id: string, patch: Partial<StoredRecoveryRecord>) {
    const r = this.recoveries.get(id);
    if (!r) return null;
    const next = { ...r, ...patch, updated_at: new Date().toISOString() };
    this.recoveries.set(id, next);
    return next;
  }
  async listRecoveriesForUser(userId: string) {
    return Array.from(this.recoveries.values()).filter((r) => r.owner_id === userId || r.finder_id === userId);
  }
  async listAllRecoveries(limit: number) {
    return Array.from(this.recoveries.values()).slice(0, limit);
  }

  async createNotification(n: Omit<StoredNotificationRecord, 'id' | 'created_at'>) {
    if (n.dedup_key) {
      for (const existing of this.notifications.values()) {
        if (existing.user_id === n.user_id && existing.dedup_key === n.dedup_key) {
          return { record: existing, deduplicated: true };
        }
      }
    }
    const id = crypto.randomUUID();
    const record = { ...n, id, created_at: new Date().toISOString() };
    this.notifications.set(id, record);
    return { record, deduplicated: false };
  }
  async listUserNotifications(userId: string, limit: number): Promise<PaginatedResult<StoredNotificationRecord>> {
    const items = Array.from(this.notifications.values())
      .filter((n) => n.user_id === userId)
      .slice(0, limit);
    return { items, nextCursor: null };
  }
  async markNotificationRead(id: string, userId: string) {
    const n = this.notifications.get(id);
    if (!n || n.user_id !== userId) return null;
    const next = { ...n, is_read: true };
    this.notifications.set(id, next);
    return next;
  }
  async markAllNotificationsRead(userId: string) {
    for (const [id, n] of this.notifications.entries()) {
      if (n.user_id === userId) this.notifications.set(id, { ...n, is_read: true });
    }
  }

  async createModerationFlag(flag: Omit<ModerationFlagRecord, 'id' | 'created_at' | 'updated_at'>) {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const full = { ...flag, id, created_at: now, updated_at: now };
    this.flags.set(id, full);
    return full;
  }
  async listModerationFlags(limit: number) {
    return Array.from(this.flags.values()).slice(0, limit);
  }
  async updateModerationFlag(id: string, patch: Partial<ModerationFlagRecord>) {
    const f = this.flags.get(id);
    if (!f) return null;
    const next = { ...f, ...patch, updated_at: new Date().toISOString() };
    this.flags.set(id, next);
    return next;
  }
}
