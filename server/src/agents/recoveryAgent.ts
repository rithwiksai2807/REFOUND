import { defaultRepo } from '../repositories/firestoreRepo.js';
import { DataRepository, StoredRecoveryRecord } from '../repositories/types.js';
import { RecoveryStatus } from '../types/domain.js';
import { runNotificationAgent } from './notificationAgent.js';

export const SAFE_HANDOVER_HUBS = [
  {
    name: 'Central Library Security Desk',
    description: '24/7 staffed institutional lost & found desk with CCTV coverage.',
    latitude: 37.4275,
    longitude: -122.1701,
  },
  {
    name: 'Student Union Info & Recovery Hub',
    description: 'Verified daytime handover counter near main plaza.',
    latitude: 37.4241,
    longitude: -122.1708,
  },
  {
    name: 'Campus Transit & Safety Pavilion',
    description: 'Public transit hub staffed by campus safety officers.',
    latitude: 37.4292,
    longitude: -122.1656,
  },
];

export async function runRecoveryAgentCreate(
  params: {
    matchId: string;
    requesterId: string;
    finderId: string;
    ownerId: string;
    itemName: string;
    handoverLocation: string;
    handoverLatitude?: number | null;
    handoverLongitude?: number | null;
    isSafeHub?: boolean;
    scheduledAt?: string | null;
  },
  repo: DataRepository = defaultRepo
): Promise<{ recovery: StoredRecoveryRecord }> {
  const now = new Date().toISOString();
  const event = {
    timestamp: now,
    actor_id: params.requesterId,
    status: 'Handover Requested' as RecoveryStatus,
    note: `Handover requested at "${params.handoverLocation}".`,
  };

  const existing = await repo.getRecoveryByMatchId(params.matchId);
  let recovery: StoredRecoveryRecord;

  if (existing) {
    const updated = await repo.updateRecovery(existing.id, {
      handover_location: params.handoverLocation,
      handover_latitude: params.handoverLatitude ?? null,
      handover_longitude: params.handoverLongitude ?? null,
      is_safe_hub: params.isSafeHub ?? true,
      scheduled_at: params.scheduledAt ?? null,
      recovery_status: 'Handover Requested',
      activity_history: [...(existing.activity_history || []), event],
    });
    if (!updated) throw new Error('Failed to update recovery request.');
    recovery = updated;
  } else {
    recovery = await repo.createRecovery({
      match_id: params.matchId,
      requester_id: params.requesterId,
      owner_id: params.ownerId,
      finder_id: params.finderId,
      handover_location: params.handoverLocation,
      handover_latitude: params.handoverLatitude ?? null,
      handover_longitude: params.handoverLongitude ?? null,
      is_safe_hub: params.isSafeHub ?? true,
      scheduled_at: params.scheduledAt ?? null,
      recovery_status: 'Handover Requested',
      activity_history: [event],
      owner_confirmed: false,
      finder_confirmed: false,
      completed_at: null,
    });
  }

  const recipientId = params.requesterId === params.ownerId ? params.finderId : params.ownerId;
  await runNotificationAgent(
    {
      userId: recipientId,
      title: 'Recovery Handover Requested',
      message: `A safe handover for "${params.itemName}" has been proposed at ${params.handoverLocation}.`,
      notificationType: 'Recovery Request Received',
      relatedEntityType: 'recovery',
      relatedEntityId: recovery.id,
    },
    repo
  );

  return { recovery };
}

export async function runRecoveryAgentAdvance(
  params: {
    recoveryId: string;
    actorId: string;
    actorRole: 'user' | 'admin';
    action: 'schedule' | 'confirm_handover' | 'complete' | 'reject_request';
    scheduledAt?: string;
    note?: string;
  },
  repo: DataRepository = defaultRepo
): Promise<{ recovery: StoredRecoveryRecord }> {
  const current = await repo.getRecoveryById(params.recoveryId);
  if (!current) throw new Error('Recovery request not found.');

  const match = await repo.getMatchById(current.match_id);
  if (!match) throw new Error('Associated match not found.');

  const lostReport = await repo.getReportById(match.lost_report_id);
  const foundReport = await repo.getReportById(match.found_report_id);
  if (!lostReport || !foundReport) throw new Error('Associated reports not found.');

  const isOwner = params.actorId === lostReport.user_id;
  const isFinder = params.actorId === foundReport.user_id;
  const isAdmin = params.actorRole === 'admin';
  if (!isOwner && !isFinder && !isAdmin) {
    throw new Error('Unauthorized to update this recovery case.');
  }

  const now = new Date().toISOString();
  const history = [...(current.activity_history || [])];
  let nextStatus = current.recovery_status as RecoveryStatus;
  let ownerConfirmed = current.owner_confirmed;
  let finderConfirmed = current.finder_confirmed;
  let completedAt = current.completed_at;

  if (params.action === 'schedule') {
    nextStatus = 'Handover Scheduled';
    history.push({
      timestamp: now,
      actor_id: params.actorId,
      status: nextStatus,
      note: params.note || `Handover scheduled${params.scheduledAt ? ` for ${params.scheduledAt}` : ''}.`,
    });
  } else if (params.action === 'confirm_handover') {
    if (isOwner) ownerConfirmed = true;
    if (isFinder) finderConfirmed = true;
    if (isAdmin) {
      ownerConfirmed = true;
      finderConfirmed = true;
    }
    nextStatus = ownerConfirmed && finderConfirmed ? 'Successfully Recovered' : 'Handover Scheduled';
    if (nextStatus === 'Successfully Recovered') {
      completedAt = now;
    }
    history.push({
      timestamp: now,
      actor_id: params.actorId,
      status: nextStatus,
      note:
        params.note ||
        (nextStatus === 'Successfully Recovered'
          ? 'Both parties confirmed safe item return.'
          : 'Handover confirmed by participant.'),
    });
  } else if (params.action === 'complete') {
    ownerConfirmed = true;
    finderConfirmed = true;
    nextStatus = 'Successfully Recovered';
    completedAt = now;
    history.push({
      timestamp: now,
      actor_id: params.actorId,
      status: nextStatus,
      note: params.note || 'Item officially marked as successfully recovered.',
    });
  } else if (params.action === 'reject_request') {
    nextStatus = 'Ownership Verified';
    history.push({
      timestamp: now,
      actor_id: params.actorId,
      status: nextStatus,
      note: params.note || 'Handover proposal declined; awaiting new handover location/time.',
    });
  }

  const updated = await repo.updateRecovery(current.id, {
    recovery_status: nextStatus,
    scheduled_at: params.scheduledAt || current.scheduled_at,
    owner_confirmed: ownerConfirmed,
    finder_confirmed: finderConfirmed,
    completed_at: completedAt,
    activity_history: history,
  });
  if (!updated) throw new Error('Failed to advance recovery status.');

  if (nextStatus === 'Successfully Recovered') {
    await Promise.all([
      repo.updateMatchStatus(match.id, 'recovered'),
      repo.updateReportStatus(lostReport.id, 'recovered'),
      repo.updateReportStatus(foundReport.id, 'recovered'),
    ]);

    for (const uid of new Set([lostReport.user_id, foundReport.user_id])) {
      await runNotificationAgent(
        {
          userId: uid,
          title: 'Item Successfully Recovered',
          message: `"${lostReport.item_name}" has been confirmed as safely returned to its owner.`,
          notificationType: 'Item Successfully Recovered',
          relatedEntityType: 'recovery',
          relatedEntityId: current.id,
          dedupKey: `recovered-${current.id}-${uid}`,
        },
        repo
      );
    }
  } else if (nextStatus === 'Handover Scheduled') {
    for (const uid of new Set([lostReport.user_id, foundReport.user_id])) {
      if (uid === params.actorId) continue;
      await runNotificationAgent(
        {
          userId: uid,
          title: 'Handover Confirmed',
          message: `Handover schedule updated for "${lostReport.item_name}" at ${current.handover_location}.`,
          notificationType: 'Handover Confirmed',
          relatedEntityType: 'recovery',
          relatedEntityId: current.id,
        },
        repo
      );
    }
  }

  return { recovery: updated };
}
