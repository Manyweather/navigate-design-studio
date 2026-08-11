export type ConsentMode = "contributor" | "view-only";

export type ExperienceId = "before-day-one" | "week-one";

export type JourneyStage =
  | "workspace"
  | "before-day-one"
  | "transition-reflection"
  | "week-one"
  | "comparison-reflection"
  | "design-studio"
  | "thank-you";

export interface ExperienceManifest {
  id: ExperienceId;
  title: string;
  shortTitle: string;
  description: string;
  estimatedMinutes: number;
  entryPath: string;
  sourceFile: string;
  sourceVersion: string;
  sourceHash: string;
  adapterVersion: string;
}

export interface ExperienceRun {
  id: string;
  experienceId: ExperienceId;
  launched: boolean;
  completed: boolean;
  startedAt?: string;
  completedAt?: string;
  completionSource?: "adapter" | "manual";
}

export type ReflectionStatus = "draft" | "answered" | "skipped";

export interface ReflectionPrompt {
  id: string;
  stage: "transition" | "comparison" | "educational-value" | "usability" | "authenticity" | "innovation";
  title: string;
  prompt: string;
  helper?: string;
  maxLength: number;
}

export interface ReflectionResponse {
  promptId: string;
  stage: ReflectionPrompt["stage"];
  status: ReflectionStatus;
  value: string;
  updatedAt: string;
}

export interface JourneyEvent {
  id: string;
  type:
    | "stage_view"
    | "experience_start"
    | "experience_phase"
    | "experience_interaction"
    | "resource_open"
    | "experience_complete"
    | "reflection_answered"
    | "reflection_skipped"
    | "journey_complete";
  experienceId?: ExperienceId;
  stage?: JourneyStage;
  context?: Record<string, string | number | boolean>;
  at: string;
}

export interface PendingRequest {
  id: string;
  action: string;
  payload: Record<string, unknown>;
  createdAt: string;
  attempts: number;
}

export interface JourneyState {
  schemaVersion: 1;
  mode: ConsentMode;
  clientId?: string;
  participantId?: string;
  token?: string;
  noticeVersion?: string;
  currentStage: JourneyStage;
  runs: Record<ExperienceId, ExperienceRun>;
  responses: Record<string, ReflectionResponse>;
  pendingRequests: PendingRequest[];
  journeyCompletedAt?: string;
}

export interface ExperienceMessage {
  source: "navigate-experience";
  experienceId: ExperienceId;
  type: "ready" | "phase" | "interaction" | "resource" | "complete";
  payload?: Record<string, unknown>;
}
