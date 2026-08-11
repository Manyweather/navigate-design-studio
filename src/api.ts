import { config } from "./config";
import type { JourneyState, PendingRequest, ReflectionResponse } from "./types";

export class ApiError extends Error {
  constructor(message: string, public status = 0) {
    super(message);
  }
}

async function post(action: string, payload: Record<string, unknown> = {}) {
  if (config.apiIsPlaceholder) throw new ApiError("The live service has not been configured.");
  const response = await fetch(config.apiBase, {
    method: "POST",
    headers: { "content-type": "text/plain;charset=UTF-8" },
    body: JSON.stringify({ action, ...payload }),
  });
  const data = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (!response.ok || !data?.ok) {
    throw new ApiError(String(data?.error || "The live service could not complete this request."), response.status);
  }
  return data;
}

export const journeyApi = {
  validateAccess: (accessCode: string) => post("validate_access", { accessCode }),

  access: (accessCode: string, clientId: string, resumeToken = "") =>
    post("access", {
      accessCode,
      clientId,
      resumeToken,
      consentGiven: true,
      noticeVersion: config.noticeVersion,
    }),

  resume: (state: JourneyState) =>
    post("access", {
      clientId: state.clientId,
      resumeToken: state.token,
      consentGiven: true,
      noticeVersion: state.noticeVersion,
    }),

  authenticated: (state: JourneyState, action: string, payload: Record<string, unknown> = {}) =>
    post(action, { token: state.token, ...payload }),

  saveReflection: (state: JourneyState, response: ReflectionResponse) =>
    post("save_reflection", { token: state.token, response }),
};

export function queueRequest(state: JourneyState, action: string, payload: Record<string, unknown>): JourneyState {
  if (state.mode !== "contributor") return state;
  const request: PendingRequest = {
    id: crypto.randomUUID(),
    action,
    payload,
    attempts: 0,
    createdAt: new Date().toISOString(),
  };
  return {
    ...state,
    pendingRequests: [...state.pendingRequests, request].slice(-config.maxPendingRequests),
  };
}

export async function flushQueue(state: JourneyState): Promise<JourneyState> {
  if (state.mode !== "contributor" || !state.pendingRequests.length) return state;
  const remaining: PendingRequest[] = [];
  for (const item of state.pendingRequests) {
    try {
      await journeyApi.authenticated(state, item.action, item.payload);
    } catch {
      remaining.push({ ...item, attempts: item.attempts + 1 });
    }
  }
  return { ...state, pendingRequests: remaining };
}
