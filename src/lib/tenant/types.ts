export type WahaStatus = "disconnected" | "pairing" | "connected" | "failed";
export type HermesStatus = "inactive" | "active" | "generating";
export type AiProvider = "platform" | "byok" | "topup";
export type Tier = "free" | "basic" | "pro";
export type GenerationStatus = "started" | "extracting" | "searching" | "generating" | "completed" | "failed";
export type Channel = "whatsapp" | "web";

export interface TenantConfig {
  institutionId: string;
  wahaSessionId: string | null;
  wahaPhone: string | null;
  wahaStatus: WahaStatus;
  wahaLastActive: string | null;
  googleDriveToken: string | null;
  googleDriveFolderId: string | null;
  googleDriveConnected: boolean;
  hermesProfileId: string | null;
  hermesStatus: HermesStatus;
  aiProvider: AiProvider;
  aiApiKey: string | null;
  tier: Tier;
  onboardingComplete: boolean;
}

export interface GenerationEvent {
  id: string;
  institutionId: string;
  userId: string;
  courseCode: string;
  courseName: string;
  channel: Channel;
  status: GenerationStatus;
  documentsGenerated: number;
  avgQualityScore: number | null;
  retriesUsed: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  costUsd: number;
  costMyr: number;
  model: string | null;
  durationMs: number | null;
  driveFolderUrl: string | null;
  startedAt: string;
  completedAt: string | null;
}

export interface TierLimits {
  monthlyCredits: number;
  freeCredits: number;
  maxRetries: number;
  qualityTarget: number;
  maxRefs: number;
  platformTokens: number;
  canDownloadDocx: boolean;
  canEdit: boolean;
  canDrive: boolean;
  canChat: boolean;
  canCrossValidate: boolean;
}

export const TIER_LIMITS: Record<Tier, TierLimits> = {
  free:  { monthlyCredits: 0,  freeCredits: 2, maxRetries: 0, qualityTarget: 85, maxRefs: 5,  platformTokens: 0,         canDownloadDocx: false, canEdit: false, canDrive: false, canChat: false, canCrossValidate: false },
  basic: { monthlyCredits: 2,  freeCredits: 0, maxRetries: 3, qualityTarget: 90, maxRefs: 10, platformTokens: 500_000,   canDownloadDocx: true,  canEdit: true,  canDrive: true,  canChat: true,  canCrossValidate: true },
  pro:   { monthlyCredits: 10, freeCredits: 0, maxRetries: 5, qualityTarget: 90, maxRefs: 15, platformTokens: 2_000_000, canDownloadDocx: true,  canEdit: true,  canDrive: true,  canChat: true,  canCrossValidate: true },
};
