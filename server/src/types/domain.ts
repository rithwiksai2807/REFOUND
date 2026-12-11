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
export type ReportStatus =
  | 'open'
  | 'processing'
  | 'matched'
  | 'verification_pending'
  | 'verified'
  | 'recovered'
  | 'archived'
  | 'flagged';

export type ConfidenceLevel = 'High Confidence' | 'Medium Confidence' | 'Low Confidence';

export type VerificationStatus =
  | 'Pending'
  | 'In Progress'
  | 'Verified'
  | 'Needs Manual Review'
  | 'Rejected';

export type RecoveryStatus =
  | 'Match Identified'
  | 'Verification Pending'
  | 'Ownership Verified'
  | 'Handover Requested'
  | 'Handover Scheduled'
  | 'Successfully Recovered';

export type AgentName =
  | 'Vision Agent'
  | 'Description Agent'
  | 'Location Agent'
  | 'Temporal Agent'
  | 'Matching Agent'
  | 'Verification Agent'
  | 'Notification Agent'
  | 'Recovery Agent';

export type AgentExecutionStatus = 'started' | 'completed' | 'fallback' | 'failed';

export interface MatchingWeights {
  visual: number;
  description: number;
  category: number;
  location: number;
  temporal: number;
}

export interface VisionAgentOutput {
  detected_object: string;
  predicted_category: string;
  primary_colors: string[];
  identified_brand: string | null;
  brand_guesses: string[];
  material_or_finish: string[];
  distinctive_visible_features: string[];
  other_visual_features: string[];
  condition_notes: string;
  visual_tags: string[];
  confidence_note: string;
  used_fallback: boolean;
}

export interface DescriptionAgentOutput {
  normalized_keywords: string[];
  extracted_brand: string | null;
  extracted_colors: string[];
  extracted_features: string[];
  semantic_summary: string;
  potential_contradictions: string[];
  used_fallback: boolean;
}

export interface LocationAgentOutput {
  distance_km: number | null;
  location_score: number | null;
  proximity_label: string;
  missing_coordinates: boolean;
  notes: string;
}

export interface TemporalAgentOutput {
  days_apart: number | null;
  temporal_score: number | null;
  plausible_sequence: boolean;
  notes: string;
}

export interface MatchingAgentOutput {
  overall_score: number;
  visual_score: number | null;
  description_score: number;
  category_score: number;
  location_score: number | null;
  temporal_score: number | null;
  evidence_coverage: number;
  confidence_level: ConfidenceLevel;
  matching_characteristics: string[];
  conflicting_characteristics: string[];
  missing_information: string[];
  explanation: string;
  recommended_action: string;
  used_fallback: boolean;
  model_used?: string;
  error?: string;
}

export interface VerificationQuestion {
  id: string;
  prompt: string;
  topic: string;
}

export interface PrivateOwnershipQuestion {
  id: string;
  prompt: string;
  answer: string;
}

export interface PublicQuestionPrompt {
  id: string;
  prompt: string;
}

export interface PrivateAnswerComparisonResult {
  decision: 'Verified' | 'Needs Clarification';
  similarity_score: number;
  reasoning: string;
  clarification_prompt: string | null;
  used_fallback: boolean;
}

export interface VerificationCriteria {
  question_id: string;
  expected_evidence: string;
}

export interface VerificationEvaluationOutput {
  decision: 'Verified' | 'Needs Manual Review' | 'Rejected';
  confidence_score: number;
  reasoning: string;
  flagged_discrepancies: string[];
  used_fallback: boolean;
}

export interface ItemReportRecord {
  id: string;
  user_id: string;
  report_type: ReportType;
  item_name: string;
  category: ItemCategory;
  description: string;
  brand: string | null;
  colour: string | null;
  distinctive_features: string | null;
  private_details?: string | null;
  private_questions?: PrivateOwnershipQuestion[];
  latitude: number | null;
  longitude: number | null;
  location_description: string;
  event_date: string;
  event_time: string | null;
  storage_status: StorageStatus | null;
  storage_notes?: string | null;
  status: ReportStatus;
  is_demo: boolean;
  created_at: string;
  updated_at?: string;
  images?: { id: string; image_url: string }[];
  ai_analysis?: {
    vision_output: VisionAgentOutput | null;
    description_output: DescriptionAgentOutput | null;
    agent_status: string;
    model_used: string | null;
  } | null;
}

export interface AgentLogEntry {
  id: string;
  report_id: string | null;
  match_id?: string | null;
  agent_name: AgentName;
  execution_status: AgentExecutionStatus;
  input_summary: Record<string, unknown> | null;
  output_summary: Record<string, unknown> | null;
  error_message: string | null;
  duration_ms: number | null;
  started_at: string;
  completed_at: string | null;
}
