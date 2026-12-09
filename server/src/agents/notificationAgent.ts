import { defaultRepo } from '../repositories/firestoreRepo.js';
import { DataRepository } from '../repositories/types.js';

export type NotificationType =
  | 'Potential Match Found'
  | 'Ownership Verification Required'
  | 'Verification Successful'
  | 'Recovery Request Received'
  | 'Handover Confirmed'
  | 'Item Successfully Recovered'
  | 'System Alert';

export async function runNotificationAgent(
  params: {
    userId: string;
    title: string;
    message: string;
    notificationType: NotificationType;
    relatedEntityType?: string;
    relatedEntityId?: string;
    dedupKey?: string;
  },
  repo: DataRepository = defaultRepo
): Promise<{ delivered: boolean; deduplicated: boolean }> {
  const { deduplicated } = await repo.createNotification({
    user_id: params.userId,
    title: params.title,
    message: params.message,
    notification_type: params.notificationType,
    related_entity_type: params.relatedEntityType || null,
    related_entity_id: params.relatedEntityId || null,
    dedup_key: params.dedupKey || null,
    is_read: false,
  });

  return { delivered: !deduplicated, deduplicated };
}
