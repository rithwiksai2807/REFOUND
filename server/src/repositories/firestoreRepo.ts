import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { getDb } from '../lib/firebase.js';
import { AgentLogEntry, ItemReportRecord, MatchingWeights, PrivateOwnershipQuestion } from '../types/domain.js';
import {
  AiAnalysisRecord,
  DataRepository,
  FinderMatchAnswerRecord,
  ModerationFlagRecord,
  PaginatedResult,
  ProfileRecord,
  StoredMatchRecord,
  StoredNotificationRecord,
  StoredRecoveryRecord,
  StoredVerificationRecord,
} from './types.js';

export class FirestoreRepository implements DataRepository {
  private db() {
    return getDb();
  }

  async getProfile(uid: string): Promise<ProfileRecord | null> {
    const snap = await this.db().collection('profiles').doc(uid).get();
    return snap.exists ? (snap.data() as ProfileRecord) : null;
  }

  async upsertProfile(profile: ProfileRecord): Promise<ProfileRecord> {
    await this.db().collection('profiles').doc(profile.id).set(profile, { merge: true });
    return profile;
  }

  async updateProfile(uid: string, patch: Partial<ProfileRecord>): Promise<ProfileRecord | null> {
    const ref = this.db().collection('profiles').doc(uid);
    const snap = await ref.get();
    if (!snap.exists) return null;
    const updated = { ...snap.data(), ...patch, updated_at: new Date().toISOString() } as ProfileRecord;
    await ref.update({ ...patch, updated_at: updated.updated_at });
    return updated;
  }

  async listProfiles(limit: number, cursor?: string): Promise<PaginatedResult<ProfileRecord>> {
    let q = this.db().collection('profiles').orderBy('created_at', 'desc').limit(limit + 1);
    if (cursor) {
      const cursorSnap = await this.db().collection('profiles').doc(cursor).get();
      if (cursorSnap.exists) q = q.startAfter(cursorSnap);
    }
    const snap = await q.get();
    const docs = snap.docs.map((d) => d.data() as ProfileRecord);
    const hasMore = docs.length > limit;
    const items = hasMore ? docs.slice(0, limit) : docs;
    return { items, nextCursor: hasMore ? items[items.length - 1].id : null };
  }

  async countActiveProfiles(): Promise<number> {
    const snap = await this.db()
      .collection('profiles')
      .where('account_status', '==', 'active')
      .count()
      .get();
    return snap.data().count;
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
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const record: ItemReportRecord & { content_hash: string } = {
      ...report,
      id,
      content_hash: contentHash,
      created_at: now,
      updated_at: now,
    };

    const { private_details: _p, storage_notes: _s, private_questions: _q, ...publicDoc } = record;
    const batch = this.db().batch();
    batch.set(this.db().collection('item_reports').doc(id), publicDoc);
    batch.set(this.db().collection('report_secrets').doc(id), {
      report_id: id,
      user_id: report.user_id,
      private_details: secrets.private_details,
      storage_notes: secrets.storage_notes,
      private_questions: secrets.private_questions || [],
    });
    await batch.commit();

    return {
      ...publicDoc,
      private_details: secrets.private_details,
      storage_notes: secrets.storage_notes,
      private_questions: secrets.private_questions || [],
    };
  }

  async getReportById(id: string, includeSecrets = false): Promise<ItemReportRecord | null> {
    const snap = await this.db().collection('item_reports').doc(id).get();
    if (!snap.exists) return null;
    const report = snap.data() as ItemReportRecord;
    if (includeSecrets) {
      const secretSnap = await this.db().collection('report_secrets').doc(id).get();
      if (secretSnap.exists) {
        const s = secretSnap.data()!;
        report.private_details = (s.private_details as string | null) ?? null;
        report.storage_notes = (s.storage_notes as string | null) ?? null;
        report.private_questions = Array.isArray(s.private_questions)
          ? (s.private_questions as PrivateOwnershipQuestion[])
          : [];
      }
    }
    return report;
  }

  async saveFinderMatchAnswers(
    foundReportId: string,
    matchId: string,
    record: FinderMatchAnswerRecord
  ): Promise<void> {
    await this.db()
      .collection('report_secrets')
      .doc(foundReportId)
      .set(
        {
          finder_answers_by_match: {
            [matchId]: record,
          },
        },
        { merge: true }
      );
  }

  async getFinderMatchAnswers(foundReportId: string, matchId: string): Promise<FinderMatchAnswerRecord | null> {
    const snap = await this.db().collection('report_secrets').doc(foundReportId).get();
    if (!snap.exists) return null;
    const map = snap.data()?.finder_answers_by_match as Record<string, FinderMatchAnswerRecord> | undefined;
    return map?.[matchId] || null;
  }

  async findRecentDuplicateReport(
    userId: string,
    reportType: 'lost' | 'found',
    contentHash: string
  ): Promise<ItemReportRecord | null> {
    const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const snap = await this.db()
      .collection('item_reports')
      .where('user_id', '==', userId)
      .limit(100)
      .get();

    for (const doc of snap.docs) {
      const d = doc.data() as ItemReportRecord & { content_hash?: string };
      if (!d.is_demo && d.report_type === reportType && d.content_hash === contentHash && d.created_at >= cutoff) {
        return d;
      }
    }
    return null;
  }

  async updateReportStatus(id: string, status: string): Promise<ItemReportRecord | null> {
    const ref = this.db().collection('item_reports').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return null;
    const updatedAt = new Date().toISOString();
    await ref.update({ status, updated_at: updatedAt });
    return { ...(snap.data() as ItemReportRecord), status: status as ItemReportRecord['status'], updated_at: updatedAt };
  }

  async listUserReports(userId: string, limit: number, cursor?: string): Promise<PaginatedResult<ItemReportRecord>> {
    const snap = await this.db()
      .collection('item_reports')
      .where('user_id', '==', userId)
      .limit(200)
      .get();

    const sorted = snap.docs
      .map((d) => d.data() as ItemReportRecord)
      .filter((r) => !r.is_demo)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));

    const startIdx = cursor ? Math.max(0, sorted.findIndex((r) => r.id === cursor) + 1) : 0;
    const sliced = sorted.slice(startIdx, startIdx + limit);
    const hasMore = startIdx + limit < sorted.length;
    return { items: sliced, nextCursor: hasMore ? sliced[sliced.length - 1].id : null };
  }

  async listPublicReports(params: {
    type?: 'lost' | 'found';
    category?: string;
    search?: string;
    limit: number;
    cursor?: string;
  }): Promise<PaginatedResult<ItemReportRecord>> {
    let q = this.db().collection('item_reports').orderBy('created_at', 'desc').limit(150);
    if (params.cursor) {
      const cSnap = await this.db().collection('item_reports').doc(params.cursor).get();
      if (cSnap.exists) q = q.startAfter(cSnap);
    }

    const snap = await q.get();
    const searchLower = params.search?.toLowerCase() || '';
    const filtered = snap.docs
      .map((d) => d.data() as ItemReportRecord)
      .filter((r) => {
        if (r.is_demo || r.status === 'flagged' || r.status === 'archived') return false;
        if (params.type && r.report_type !== params.type) return false;
        if (params.category && params.category !== 'All' && r.category !== params.category) return false;
        if (searchLower) {
          const hay = `${r.item_name} ${r.description} ${r.location_description} ${r.brand || ''}`.toLowerCase();
          if (!hay.includes(searchLower)) return false;
        }
        return true;
      });

    const hasMore = filtered.length > params.limit;
    const items = hasMore ? filtered.slice(0, params.limit) : filtered;
    return { items, nextCursor: hasMore ? items[items.length - 1].id : null };
  }

  async listCandidateOppositeReports(
    oppositeType: 'lost' | 'found',
    isDemo: boolean,
    limit: number
  ): Promise<ItemReportRecord[]> {
    const snap = await this.db()
      .collection('item_reports')
      .where('report_type', '==', oppositeType)
      .limit(150)
      .get();

    const activeStatuses = new Set(['open', 'processing', 'matched', 'verification_pending']);
    return snap.docs
      .map((d) => d.data() as ItemReportRecord)
      .filter((r) => r.is_demo === isDemo && activeStatuses.has(r.status))
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, limit);
  }

  async listAllReports(limit: number, cursor?: string): Promise<PaginatedResult<ItemReportRecord>> {
    let q = this.db().collection('item_reports').orderBy('created_at', 'desc').limit(limit + 20);
    if (cursor) {
      const cSnap = await this.db().collection('item_reports').doc(cursor).get();
      if (cSnap.exists) q = q.startAfter(cSnap);
    }
    const snap = await q.get();
    const docs = snap.docs.map((d) => d.data() as ItemReportRecord).filter((r) => !r.is_demo);
    const hasMore = docs.length > limit;
    const items = hasMore ? docs.slice(0, limit) : docs;
    return { items, nextCursor: hasMore ? items[items.length - 1].id : null };
  }

  async countReports(isDemo = false): Promise<{ total: number; lost: number; found: number }> {
    const snap = await this.db().collection('item_reports').where('is_demo', '==', isDemo).get();
    let lost = 0;
    let found = 0;
    for (const d of snap.docs) {
      const rt = d.data().report_type;
      if (rt === 'lost') lost++;
      else if (rt === 'found') found++;
    }
    return { total: lost + found, lost, found };
  }

  async getAnalysis(reportId: string): Promise<AiAnalysisRecord | null> {
    const snap = await this.db().collection('ai_analyses').doc(reportId).get();
    return snap.exists ? (snap.data() as AiAnalysisRecord) : null;
  }

  async saveAnalysis(record: AiAnalysisRecord): Promise<void> {
    await this.db().collection('ai_analyses').doc(record.report_id).set(record);
  }

  async addAgentLog(entry: Omit<AgentLogEntry, 'id'>): Promise<AgentLogEntry> {
    const id = crypto.randomUUID();
    const full = { ...entry, id };
    await this.db().collection('agent_execution_logs').doc(id).set(full);
    return full;
  }

  async listAgentLogsByReport(reportId: string): Promise<AgentLogEntry[]> {
    const snap = await this.db()
      .collection('agent_execution_logs')
      .where('report_id', '==', reportId)
      .limit(100)
      .get();
    return snap.docs
      .map((d) => d.data() as AgentLogEntry)
      .sort((a, b) => b.started_at.localeCompare(a.started_at))
      .slice(0, 50);
  }

  async listAgentLogsByReports(reportIds: string[], limit: number): Promise<AgentLogEntry[]> {
    if (reportIds.length === 0) return [];
    const chunks = reportIds.slice(0, 10);
    const snap = await this.db()
      .collection('agent_execution_logs')
      .where('report_id', 'in', chunks)
      .limit(100)
      .get();
    return snap.docs
      .map((d) => d.data() as AgentLogEntry)
      .sort((a, b) => b.started_at.localeCompare(a.started_at))
      .slice(0, limit);
  }

  async listAllAgentLogs(limit: number, cursor?: string): Promise<PaginatedResult<AgentLogEntry>> {
    let q = this.db().collection('agent_execution_logs').orderBy('started_at', 'desc').limit(limit + 1);
    if (cursor) {
      const cSnap = await this.db().collection('agent_execution_logs').doc(cursor).get();
      if (cSnap.exists) q = q.startAfter(cSnap);
    }
    const snap = await q.get();
    const docs = snap.docs.map((d) => d.data() as AgentLogEntry);
    const hasMore = docs.length > limit;
    const items = hasMore ? docs.slice(0, limit) : docs;
    return { items, nextCursor: hasMore ? items[items.length - 1].id : null };
  }

  async getMatchingWeights(): Promise<MatchingWeights> {
    const snap = await this.db().collection('system_config').doc('matching_weights').get();
    if (!snap.exists) return env.defaultWeights;
    const d = snap.data()!;
    return {
      visual: Number(d.visual ?? env.defaultWeights.visual),
      description: Number(d.description ?? env.defaultWeights.description),
      category: Number(d.category ?? env.defaultWeights.category),
      location: Number(d.location ?? env.defaultWeights.location),
      temporal: Number(d.temporal ?? env.defaultWeights.temporal),
    };
  }

  async saveMatchingWeights(weights: MatchingWeights, updatedBy: string): Promise<MatchingWeights> {
    await this.db()
      .collection('system_config')
      .doc('matching_weights')
      .set({ ...weights, updated_by: updatedBy, updated_at: new Date().toISOString() });
    return weights;
  }

  async upsertMatch(
    match: Omit<StoredMatchRecord, 'id' | 'created_at' | 'updated_at'>
  ): Promise<StoredMatchRecord> {
    const deterministicId = `${match.lost_report_id}__${match.found_report_id}`;
    const ref = this.db().collection('matches').doc(deterministicId);
    const snap = await ref.get();
    const now = new Date().toISOString();
    const record: StoredMatchRecord = snap.exists
      ? { ...(snap.data() as StoredMatchRecord), ...match, id: deterministicId, updated_at: now }
      : { ...match, id: deterministicId, created_at: now, updated_at: now };
    await ref.set(record);
    return record;
  }

  async getMatchById(id: string): Promise<StoredMatchRecord | null> {
    const snap = await this.db().collection('matches').doc(id).get();
    return snap.exists ? (snap.data() as StoredMatchRecord) : null;
  }

  async listMatchesForUser(userId: string, limit: number): Promise<StoredMatchRecord[]> {
    const [lostSnap, foundSnap] = await Promise.all([
      this.db().collection('matches').where('lost_user_id', '==', userId).limit(100).get(),
      this.db().collection('matches').where('found_user_id', '==', userId).limit(100).get(),
    ]);
    const map = new Map<string, StoredMatchRecord>();
    for (const d of [...lostSnap.docs, ...foundSnap.docs]) {
      const m = d.data() as StoredMatchRecord;
      if (!m.is_demo) map.set(m.id, m);
    }
    return Array.from(map.values()).sort((a, b) => b.overall_score - a.overall_score).slice(0, limit);
  }

  async updateMatchStatus(id: string, status: string): Promise<StoredMatchRecord | null> {
    const ref = this.db().collection('matches').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return null;
    const updatedAt = new Date().toISOString();
    await ref.update({ status, updated_at: updatedAt });
    return { ...(snap.data() as StoredMatchRecord), status, updated_at: updatedAt };
  }

  async listAllMatches(limit: number): Promise<StoredMatchRecord[]> {
    const snap = await this.db().collection('matches').orderBy('overall_score', 'desc').limit(limit + 20).get();
    return snap.docs.map((d) => d.data() as StoredMatchRecord).filter((m) => !m.is_demo).slice(0, limit);
  }

  async getVerificationByMatchAndClaimant(
    matchId: string,
    claimantId: string
  ): Promise<StoredVerificationRecord | null> {
    const snap = await this.db()
      .collection('verification_sessions')
      .where('match_id', '==', matchId)
      .limit(10)
      .get();
    for (const doc of snap.docs) {
      const v = doc.data() as StoredVerificationRecord;
      if (v.claimant_id === claimantId) return v;
    }
    return null;
  }

  async getVerificationById(id: string): Promise<StoredVerificationRecord | null> {
    const snap = await this.db().collection('verification_sessions').doc(id).get();
    return snap.exists ? (snap.data() as StoredVerificationRecord) : null;
  }

  async createVerification(
    v: Omit<StoredVerificationRecord, 'id' | 'created_at' | 'updated_at'>
  ): Promise<StoredVerificationRecord> {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const record: StoredVerificationRecord = { ...v, id, created_at: now, updated_at: now };
    await this.db().collection('verification_sessions').doc(id).set(record);
    return record;
  }

  async updateVerification(
    id: string,
    patch: Partial<StoredVerificationRecord>
  ): Promise<StoredVerificationRecord | null> {
    const ref = this.db().collection('verification_sessions').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return null;
    const updatedAt = new Date().toISOString();
    await ref.update({ ...patch, updated_at: updatedAt });
    return { ...(snap.data() as StoredVerificationRecord), ...patch, updated_at: updatedAt };
  }

  async listAllVerifications(limit: number): Promise<StoredVerificationRecord[]> {
    const snap = await this.db()
      .collection('verification_sessions')
      .orderBy('created_at', 'desc')
      .limit(limit)
      .get();
    return snap.docs.map((d) => d.data() as StoredVerificationRecord);
  }

  async getRecoveryByMatchId(matchId: string): Promise<StoredRecoveryRecord | null> {
    const snap = await this.db()
      .collection('recovery_requests')
      .where('match_id', '==', matchId)
      .limit(1)
      .get();
    return snap.empty ? null : (snap.docs[0].data() as StoredRecoveryRecord);
  }

  async getRecoveryById(id: string): Promise<StoredRecoveryRecord | null> {
    const snap = await this.db().collection('recovery_requests').doc(id).get();
    return snap.exists ? (snap.data() as StoredRecoveryRecord) : null;
  }

  async createRecovery(
    r: Omit<StoredRecoveryRecord, 'id' | 'created_at' | 'updated_at'>
  ): Promise<StoredRecoveryRecord> {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const record: StoredRecoveryRecord = { ...r, id, created_at: now, updated_at: now };
    await this.db().collection('recovery_requests').doc(id).set(record);
    return record;
  }

  async updateRecovery(
    id: string,
    patch: Partial<StoredRecoveryRecord>
  ): Promise<StoredRecoveryRecord | null> {
    const ref = this.db().collection('recovery_requests').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return null;
    const updatedAt = new Date().toISOString();
    await ref.update({ ...patch, updated_at: updatedAt });
    return { ...(snap.data() as StoredRecoveryRecord), ...patch, updated_at: updatedAt };
  }

  async listRecoveriesForUser(userId: string): Promise<StoredRecoveryRecord[]> {
    const [oSnap, fSnap] = await Promise.all([
      this.db().collection('recovery_requests').where('owner_id', '==', userId).get(),
      this.db().collection('recovery_requests').where('finder_id', '==', userId).get(),
    ]);
    const map = new Map<string, StoredRecoveryRecord>();
    for (const d of [...oSnap.docs, ...fSnap.docs]) {
      const r = d.data() as StoredRecoveryRecord;
      map.set(r.id, r);
    }
    return Array.from(map.values()).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  }

  async listAllRecoveries(limit: number): Promise<StoredRecoveryRecord[]> {
    const snap = await this.db()
      .collection('recovery_requests')
      .orderBy('updated_at', 'desc')
      .limit(limit)
      .get();
    return snap.docs.map((d) => d.data() as StoredRecoveryRecord);
  }

  async createNotification(
    n: Omit<StoredNotificationRecord, 'id' | 'created_at'>
  ): Promise<{ record: StoredNotificationRecord; deduplicated: boolean }> {
    if (n.dedup_key) {
      const existing = await this.db()
        .collection('notifications')
        .where('user_id', '==', n.user_id)
        .limit(100)
        .get();
      for (const d of existing.docs) {
        const rec = d.data() as StoredNotificationRecord;
        if (rec.dedup_key === n.dedup_key) {
          return { record: rec, deduplicated: true };
        }
      }
    }

    const id = crypto.randomUUID();
    const record: StoredNotificationRecord = {
      ...n,
      id,
      created_at: new Date().toISOString(),
    };
    await this.db().collection('notifications').doc(id).set(record);
    return { record, deduplicated: false };
  }

  async listUserNotifications(
    userId: string,
    limit: number,
    cursor?: string
  ): Promise<PaginatedResult<StoredNotificationRecord>> {
    const snap = await this.db()
      .collection('notifications')
      .where('user_id', '==', userId)
      .limit(150)
      .get();
    const sorted = snap.docs
      .map((d) => d.data() as StoredNotificationRecord)
      .sort((a, b) => b.created_at.localeCompare(a.created_at));
    const startIdx = cursor ? Math.max(0, sorted.findIndex((n) => n.id === cursor) + 1) : 0;
    const items = sorted.slice(startIdx, startIdx + limit);
    const hasMore = startIdx + limit < sorted.length;
    return { items, nextCursor: hasMore ? items[items.length - 1].id : null };
  }

  async markNotificationRead(id: string, userId: string): Promise<StoredNotificationRecord | null> {
    const ref = this.db().collection('notifications').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return null;
    const data = snap.data() as StoredNotificationRecord;
    if (data.user_id !== userId) return null;
    await ref.update({ is_read: true });
    return { ...data, is_read: true };
  }

  async markAllNotificationsRead(userId: string): Promise<void> {
    const snap = await this.db()
      .collection('notifications')
      .where('user_id', '==', userId)
      .get();
    const batch = this.db().batch();
    snap.docs.forEach((doc) => {
      if (!doc.data().is_read) batch.update(doc.ref, { is_read: true });
    });
    await batch.commit();
  }

  async createModerationFlag(
    flag: Omit<ModerationFlagRecord, 'id' | 'created_at' | 'updated_at'>
  ): Promise<ModerationFlagRecord> {
    const id = crypto.randomUUID();
    const now = new Date().toISOString();
    const record: ModerationFlagRecord = { ...flag, id, created_at: now, updated_at: now };
    await this.db().collection('moderation_flags').doc(id).set(record);
    return record;
  }

  async listModerationFlags(limit: number): Promise<ModerationFlagRecord[]> {
    const snap = await this.db()
      .collection('moderation_flags')
      .orderBy('created_at', 'desc')
      .limit(limit)
      .get();
    return snap.docs.map((d) => d.data() as ModerationFlagRecord);
  }

  async updateModerationFlag(
    id: string,
    patch: Partial<ModerationFlagRecord>
  ): Promise<ModerationFlagRecord | null> {
    const ref = this.db().collection('moderation_flags').doc(id);
    const snap = await ref.get();
    if (!snap.exists) return null;
    const updatedAt = new Date().toISOString();
    await ref.update({ ...patch, updated_at: updatedAt });
    return { ...(snap.data() as ModerationFlagRecord), ...patch, updated_at: updatedAt };
  }
}

export const defaultRepo: DataRepository = new FirestoreRepository();
