export const ITEM_CATEGORIES = [
  'Electronics',
  'Bags',
  'Wallets',
  'Identification Cards',
  'Books',
  'Clothing',
  'Accessories',
  'Jewellery',
  'Keys',
  'Other',
] as const;

export type ItemCategory = (typeof ITEM_CATEGORIES)[number];
export type ReportType = 'lost' | 'found';
export type StorageStatus = 'with_finder' | 'institutional_office' | 'handed_to_admin';

export interface UserProfile {
  id: string;
  full_name: string;
  email: string;
  phone?: string | null;
  role: 'user' | 'admin';
  account_status: 'active' | 'suspended' | 'banned';
  email_notifications_enabled: boolean;
  created_at: string;
}

export interface ItemReport {
  id: string;
  user_id: string;
  report_type: ReportType;
  item_name: string;
  category: ItemCategory;
  description: string;
  brand?: string | null;
  colour?: string | null;
  distinctive_features?: string | null;
  private_details?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  location_description: string;
  event_date: string;
  event_time?: string | null;
  storage_status?: StorageStatus | null;
  storage_notes?: string | null;
  status: string;
  is_demo?: boolean;
  created_at: string;
  images?: { id: string; image_url: string }[];
  ai_analysis?: {
    vision_output: Record<string, unknown> | null;
    description_output: Record<string, unknown> | null;
    agent_status: string;
    model_used: string | null;
  } | null;
}

export interface PrivateQuestionPrompt {
  id: string;
  prompt: string;
}

export interface PrivateAnswerEvaluation {
  decision: 'Verified' | 'Needs Clarification';
  similarity_score: number;
  reasoning: string;
  clarification_prompt: string | null;
  used_fallback: boolean;
}

export interface FinderVerificationRecord {
  match_id: string;
  finder_id: string;
  responses: Array<{ question_id: string; answer: string }>;
  evaluation: PrivateAnswerEvaluation | null;
  updated_at: string;
}

export interface MatchRecord {
  id: string;
  lost_report_id: string;
  found_report_id: string;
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
  created_at: string;
  userRoleInMatch?: 'owner' | 'finder' | 'admin';
  lost_report?: ItemReport | null;
  found_report?: ItemReport | null;
  owner_question_prompts?: PrivateQuestionPrompt[];
  finder_verification?: FinderVerificationRecord | null;
  verification?: VerificationSession | null;
  recovery?: RecoveryRequest | null;
}

export interface VerificationQuestion {
  id: string;
  prompt: string;
  topic: string;
}

export interface VerificationSession {
  id: string;
  match_id: string;
  claimant_id: string;
  questions: VerificationQuestion[];
  responses: Array<{ question_id: string; answer: string }>;
  ai_evaluation?: {
    decision: string;
    confidence_score: number;
    reasoning: string;
    flagged_discrepancies: string[];
    used_fallback: boolean;
  } | null;
  attempt_count: number;
  max_attempts: number;
  verification_status: 'Pending' | 'In Progress' | 'Verified' | 'Needs Manual Review' | 'Rejected';
  created_at: string;
}

export interface RecoveryRequest {
  id: string;
  match_id: string;
  requester_id: string;
  handover_location: string;
  handover_latitude?: number | null;
  handover_longitude?: number | null;
  is_safe_hub: boolean;
  scheduled_at?: string | null;
  recovery_status:
    | 'Match Identified'
    | 'Verification Pending'
    | 'Ownership Verified'
    | 'Handover Requested'
    | 'Handover Scheduled'
    | 'Successfully Recovered';
  activity_history: Array<{
    timestamp: string;
    actor_id: string;
    status: string;
    note: string;
  }>;
  owner_confirmed: boolean;
  finder_confirmed: boolean;
  completed_at?: string | null;
  created_at: string;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  title: string;
  message: string;
  notification_type: string;
  related_entity_type?: string | null;
  related_entity_id?: string | null;
  is_read: boolean;
  email_sent: boolean;
  created_at: string;
}
