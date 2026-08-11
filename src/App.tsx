import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiError, flushQueue, journeyApi, queueRequest } from "./api";
import { config } from "./config";
import { promptsFor, reflectionPrompts } from "./data/prompts";
import { experienceManifest } from "./generated/experience-manifest";
import { parseExperienceMessage } from "./experienceMessages";
import { clearJourneyState, createJourneyState, loadJourneyState, persistJourneyState } from "./state";
import type {
  ExperienceId,
  ExperienceManifest,
  ExperienceMessage,
  JourneyStage,
  JourneyState,
  ReflectionPrompt,
  ReflectionResponse,
} from "./types";

const stages: { id: JourneyStage; label: string; shortLabel: string }[] = [
  { id: "workspace", label: "Participant Workspace", shortLabel: "Workspace" },
  { id: "before-day-one", label: "Before Day One", shortLabel: "Before Day One" },
  { id: "transition-reflection", label: "Transition Reflection", shortLabel: "Reflect" },
  { id: "week-one", label: "Navigate: Week One", shortLabel: "Week One" },
  { id: "comparison-reflection", label: "Comparative Reflection", shortLabel: "Compare" },
  { id: "design-studio", label: "Design Studio", shortLabel: "Design" },
  { id: "thank-you", label: "Thank You", shortLabel: "Finish" },
];

const makeId = () => crypto.randomUUID();
const now = () => new Date().toISOString();

function App() {
  const [journey, setJourney] = useState<JourneyState | null>(() => loadJourneyState());
  const [liveMessage, setLiveMessage] = useState("");
  const [showSettings, setShowSettings] = useState(false);

  useEffect(() => {
    if (journey?.mode === "contributor") persistJourneyState(journey);
  }, [journey]);

  useEffect(() => {
    if (journey) window.scrollTo({ top: 0, behavior: "auto" });
  }, [journey?.mode]);

  useEffect(() => {
    if (!journey || journey.mode !== "contributor" || !journey.token) return;
    let cancelled = false;
    journeyApi
      .resume(journey)
      .then(() => flushQueue(journey))
      .then((next) => {
        if (!cancelled) setJourney(next);
      })
      .catch((error: ApiError) => {
        if (error.status === 401 && !cancelled) {
          clearJourneyState();
          setJourney(null);
          setLiveMessage("Your previous session expired. Enter the workshop again to continue.");
        }
      });
    return () => {
      cancelled = true;
    };
    // Resume only when the stored session is first restored.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const send = useCallback(
    async (action: string, payload: Record<string, unknown>) => {
      if (!journey || journey.mode !== "contributor") return;
      try {
        await journeyApi.authenticated(journey, action, payload);
      } catch {
        setJourney((current) => (current ? queueRequest(current, action, payload) : current));
        setLiveMessage("Your work is saved on this device and will sync when the service is available.");
      }
    },
    [journey],
  );

  const goTo = useCallback(
    (stage: JourneyStage) => {
      setJourney((current) => (current ? { ...current, currentStage: stage } : current));
      setLiveMessage(`${stages.find((item) => item.id === stage)?.label || "Section"} opened.`);
      const experienceId = stage === "week-one" ? "week-one" : stage === "before-day-one" ? "before-day-one" : null;
      const runId = experienceId && journey?.runs[experienceId].launched ? journey.runs[experienceId].id : undefined;
      void send("event", {
        runId,
        event: { id: makeId(), type: "stage_view", stage, at: now() },
      });
      window.scrollTo({ top: 0, behavior: "smooth" });
    },
    [journey, send],
  );

  const launchExperience = useCallback(
    (id: ExperienceId) => {
      const manifest = experienceManifest.find((item) => item.id === id);
      if (!manifest) return;
      let runId = "";
      setJourney((current) => {
        if (!current) return current;
        const existing = current.runs[id];
        runId = existing.id;
        return {
          ...current,
          currentStage: id,
          runs: {
            ...current.runs,
            [id]: {
              ...existing,
              launched: true,
              startedAt: existing.startedAt || now(),
            },
          },
        };
      });
      void send("start_run", {
        runId: journey?.runs[id].id || runId,
        experience: id,
        version: manifest.sourceVersion,
        startedAt: journey?.runs[id].startedAt || now(),
      });
    },
    [journey, send],
  );

  const completeExperience = useCallback(
    (id: ExperienceId, source: "adapter" | "manual") => {
      const currentRun = journey?.runs[id];
      if (!currentRun || currentRun.completed) return;
      const completedAt = now();
      setJourney((current) =>
        current
          ? {
              ...current,
              runs: {
                ...current.runs,
                [id]: { ...current.runs[id], completed: true, completedAt, completionSource: source },
              },
            }
          : current,
      );
      setLiveMessage(`${id === "before-day-one" ? "Before Day One" : "Week One"} marked complete.`);
      void send("complete_run", { runId: currentRun.id, completedAt, completionSource: source });
    },
    [journey, send],
  );

  const experienceEvent = useCallback(
    (message: ExperienceMessage) => {
      const run = journey?.runs[message.experienceId];
      if (!run) return;
      if (message.type === "complete") {
        completeExperience(message.experienceId, "adapter");
        return;
      }
      if (message.type === "ready" && !run.launched) launchExperience(message.experienceId);
      const typeMap = {
        ready: "experience_start",
        phase: "experience_phase",
        interaction: "experience_interaction",
        resource: "resource_open",
      } as const;
      void send("event", {
        runId: run.id,
        context: message.payload || {},
        event: {
          id: makeId(),
          type: typeMap[message.type as keyof typeof typeMap],
          experienceId: message.experienceId,
          at: now(),
          ...message.payload,
        },
      });
    },
    [completeExperience, journey, launchExperience, send],
  );

  const saveResponse = useCallback(
    (prompt: ReflectionPrompt, status: "answered" | "skipped", value: string) => {
      const response: ReflectionResponse = {
        promptId: prompt.id,
        stage: prompt.stage,
        status,
        value: status === "skipped" ? "" : value.trim().slice(0, prompt.maxLength),
        updatedAt: now(),
      };
      setJourney((current) =>
        current ? { ...current, responses: { ...current.responses, [prompt.id]: response } } : current,
      );
      if (journey?.mode === "contributor") {
        journeyApi.saveReflection(journey, response).catch(() => {
          setJourney((current) =>
            current ? queueRequest(current, "save_reflection", { response }) : current,
          );
        });
      }
      setLiveMessage(status === "skipped" ? "Prompt skipped." : "Response saved.");
    },
    [journey],
  );

  const finishJourney = useCallback(() => {
    const completedAt = now();
    setJourney((current) =>
      current ? { ...current, journeyCompletedAt: completedAt, currentStage: "thank-you" } : current,
    );
    void send("complete_journey", { completedAt, buildVersion: config.buildVersion });
  }, [send]);

  const resetDevice = useCallback(() => {
    clearJourneyState();
    setShowSettings(false);
    setJourney(null);
    setLiveMessage("This device was reset. Previously submitted contributions were not deleted.");
  }, []);

  const deleteContribution = useCallback(async () => {
    if (!journey || journey.mode !== "contributor") return;
    await journeyApi.authenticated(journey, "delete_session");
    clearJourneyState();
    setShowSettings(false);
    setJourney(null);
    setLiveMessage("Your contribution and this device’s saved journey were deleted.");
  }, [journey]);

  if (!journey) {
    return <Welcome onEnter={setJourney} announcement={liveMessage} />;
  }

  const completedCount = Object.values(journey.runs).filter((run) => run.completed).length;

  return (
    <div className="app-shell">
      <a className="skip-link" href="#workspace-content">Skip to workspace content</a>
      <Header
        journey={journey}
        completedCount={completedCount}
        onOpenSettings={() => setShowSettings(true)}
      />
      {config.apiIsPlaceholder && <ConfigurationWarning />}
      <div className="workspace-layout">
        <JourneyRail journey={journey} onNavigate={goTo} />
        <main id="workspace-content" className="workspace-main" tabIndex={-1}>
          {journey.currentStage === "workspace" && (
            <WorkspaceHome journey={journey} onLaunch={launchExperience} onNavigate={goTo} />
          )}
          {journey.currentStage === "before-day-one" && (
            <ExperienceFrame
              manifest={experienceManifest.find((item) => item.id === "before-day-one")}
              run={journey.runs["before-day-one"]}
              mode={journey.mode}
              onMessage={experienceEvent}
              onComplete={() => completeExperience("before-day-one", "manual")}
              onNext={() => goTo("transition-reflection")}
            />
          )}
          {journey.currentStage === "transition-reflection" && (
            <ReflectionStage
              eyebrow="Transition reflection"
              title="What should we keep or change after Before Day One?"
              introduction="This is feedback checkpoint 1 of 3. Spend about two minutes on one useful observation; you may answer either prompt, skip both, or continue."
              prompts={promptsFor("transition")}
              journey={journey}
              onSave={saveResponse}
              onNext={() => launchExperience("week-one")}
              nextLabel="Continue to Navigate: Week One"
            />
          )}
          {journey.currentStage === "week-one" && (
            <ExperienceFrame
              manifest={experienceManifest.find((item) => item.id === "week-one")}
              run={journey.runs["week-one"]}
              mode={journey.mode}
              onMessage={experienceEvent}
              onComplete={() => completeExperience("week-one", "manual")}
              onNext={() => goTo("comparison-reflection")}
            />
          )}
          {journey.currentStage === "comparison-reflection" && (
            <ReflectionStage
              eyebrow="Feedback checkpoint 2 of 3"
              title="Compare the two transition experiences"
              introduction="Spend about two minutes identifying which experience supported the transition more strongly and the first change you would prioritize."
              prompts={promptsFor("comparison")}
              journey={journey}
              onSave={saveResponse}
              onNext={() => goTo("design-studio")}
              nextLabel="Enter the Design Studio"
            />
          )}
          {journey.currentStage === "design-studio" && (
            <DesignStudio journey={journey} onSave={saveResponse} onFinish={finishJourney} />
          )}
          {journey.currentStage === "thank-you" && (
            <ThankYou journey={journey} onReturn={() => goTo("workspace")} />
          )}
        </main>
        <SessionPanel journey={journey} completedCount={completedCount} />
      </div>
      <p className="sr-only" aria-live="polite">{liveMessage}</p>
      {showSettings && (
        <SettingsPanel
          journey={journey}
          onClose={() => setShowSettings(false)}
          onReset={resetDevice}
          onDelete={deleteContribution}
        />
      )}
    </div>
  );
}

function Welcome({ onEnter, announcement }: { onEnter: (state: JourneyState) => void; announcement: string }) {
  const [accessCode, setAccessCode] = useState("");
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function enter(mode: "contributor" | "view-only") {
    setBusy(true);
    setError("");
    try {
      if (config.apiIsPlaceholder) {
        if (mode === "contributor") throw new ApiError("Contributor mode needs a configured Cloudflare service.");
        onEnter(createJourneyState("view-only"));
        return;
      }
      if (!accessCode.trim()) throw new ApiError("Enter the workshop access code.");
      if (mode === "view-only") {
        await journeyApi.validateAccess(accessCode.trim());
        onEnter(createJourneyState("view-only"));
        return;
      }
      if (!consent) throw new ApiError("Choose the consent checkbox before contributing data.");
      const clientId = makeId();
      const data = await journeyApi.access(accessCode.trim(), clientId);
      const state = createJourneyState("contributor");
      state.clientId = String(data.clientId);
      state.participantId = String(data.participantId);
      state.token = String(data.token);
      state.noticeVersion = config.noticeVersion;
      persistJourneyState(state);
      onEnter(state);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The workshop could not be opened.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="welcome-page">
      <section className="welcome-story" aria-labelledby="welcome-title">
        <div className="wordmark" aria-label="Navigate Design Studio">
          <span className="wordmark-dot" aria-hidden="true">N</span>
          <span>Navigate</span>
        </div>
        <p className="eyebrow">Student Design Partner Session</p>
        <h1 id="welcome-title">Help shape how future learners navigate transition.</h1>
        <p className="welcome-lede">
          You will experience two connected learning environments, reflect on what supported you,
          and help decide what Navigate should become next.
        </p>
        <div className="evaluation-note">
          <strong>We are evaluating the experience, not you.</strong>
          <span>There are no graded responses and every reflection can be skipped.</span>
        </div>
        <dl className="session-facts">
          <div><dt>Workshop path</dt><dd>2 sampled experiences</dd></div>
          <div><dt>Estimated time</dt><dd>About 15 minutes</dd></div>
          <div><dt>Feedback</dt><dd>3 major checkpoints</dd></div>
        </dl>
      </section>

      <section className="entry-card" aria-labelledby="entry-title">
        <p className="eyebrow">Enter the workspace</p>
        <h2 id="entry-title">Begin your design session</h2>
        <p>Use the access code provided by the facilitator. No name or email is requested.</p>

        {config.apiIsPlaceholder && (
          <div className="config-warning" role="status">
            <strong>Development preview</strong>
            <span>The live contribution service has not been configured. View-only preview is available.</span>
          </div>
        )}

        <label className="field-label" htmlFor="access-code">Workshop access code</label>
        <input
          id="access-code"
          className="text-input"
          type="password"
          autoComplete="off"
          maxLength={80}
          value={accessCode}
          disabled={config.apiIsPlaceholder}
          onChange={(event) => setAccessCode(event.target.value)}
        />

        <div className="data-notice">
          <h3>How your contribution is used</h3>
          <p>
            If you opt in, Navigate stores a random Participant ID, progress, interaction events,
            and the reflections you choose to submit. Do not include patient information or other sensitive details.
          </p>
          <label className="consent-check">
            <input
              type="checkbox"
              checked={consent}
              disabled={config.apiIsPlaceholder}
              onChange={(event) => setConsent(event.target.checked)}
            />
            <span>I agree to contribute anonymous interaction data and optional reflections for this formative evaluation.</span>
          </label>
        </div>

        {error && <p className="form-error" role="alert">{error}</p>}
        {announcement && <p className="form-note" role="status">{announcement}</p>}

        <button className="primary-button" disabled={busy || !consent || config.apiIsPlaceholder} onClick={() => void enter("contributor")}>
          {busy ? "Opening workspace…" : "Begin as a Student Design Partner"}
        </button>
        <button className="text-button" disabled={busy} onClick={() => void enter("view-only")}>
          {config.apiIsPlaceholder ? "Preview the workspace without data" : "Continue in view-only mode"}
        </button>
        <p className="privacy-caption">
          View-only mode does not create a Participant ID, save progress, or transmit application activity.
        </p>
      </section>
    </main>
  );
}

function Header({
  journey,
  completedCount,
  onOpenSettings,
}: {
  journey: JourneyState;
  completedCount: number;
  onOpenSettings: () => void;
}) {
  return (
    <header className="topbar">
      <div className="topbar-brand">
        <span className="brand-mark" aria-hidden="true">N</span>
        <div><strong>Navigate Design Studio</strong><span>Student Partner Workspace</span></div>
      </div>
      <div className="topbar-actions">
        <span className={`mode-chip ${journey.mode}`}>{journey.mode === "contributor" ? "Contributing" : "View only"}</span>
        <span className="topbar-progress">{completedCount} of 2 reviewed</span>
        <button className="icon-button" onClick={onOpenSettings} aria-label="Open workspace settings">•••</button>
      </div>
    </header>
  );
}

function ConfigurationWarning() {
  return (
    <div className="configuration-banner" role="status">
      <strong>Development configuration:</strong> the live API URL is missing or still a placeholder. Contributor mode is unavailable.
    </div>
  );
}

function JourneyRail({ journey, onNavigate }: { journey: JourneyState; onNavigate: (stage: JourneyStage) => void }) {
  return (
    <nav className="journey-rail" aria-label="Journey sections">
      <p className="rail-label">Your journey</p>
      <ol>
        {stages.map((stage, index) => {
          const active = journey.currentStage === stage.id;
          return (
            <li key={stage.id}>
              <button className={active ? "active" : ""} aria-current={active ? "step" : undefined} onClick={() => onNavigate(stage.id)}>
                <span className="step-number" aria-hidden="true">{index + 1}</span>
                <span className="step-copy"><strong>{stage.shortLabel}</strong><span>{stage.label}</span></span>
              </button>
            </li>
          );
        })}
      </ol>
      <p className="rail-note">This is a suggested path. You can revisit any section.</p>
    </nav>
  );
}

function WorkspaceHome({
  journey,
  onLaunch,
  onNavigate,
}: {
  journey: JourneyState;
  onLaunch: (id: ExperienceId) => void;
  onNavigate: (stage: JourneyStage) => void;
}) {
  return (
    <div className="page-stack">
      <section className="page-intro">
        <p className="eyebrow">Guided Participant Workspace</p>
        <h1>A focused walkthrough with feedback built in.</h1>
        <p>
          Sample each experience rather than trying to finish it. The workspace pauses at major moments
          to capture what helped, what caused friction, and what should change next.
        </p>
      </section>

      {journey.mode === "view-only" && (
        <div className="privacy-banner" role="status">
          <strong>View-only mode is active.</strong>
          <span>No Participant ID, progress, reflections, or interaction events are being stored.</span>
        </div>
      )}

      <section className="walkthrough-plan" aria-labelledby="walkthrough-title">
        <div className="walkthrough-heading">
          <div><p className="eyebrow">Recommended workshop path</p><h2 id="walkthrough-title">A guided 15-minute walkthrough</h2></div>
          <button className="primary-button compact" onClick={() => onLaunch("before-day-one")}>Start guided walkthrough</button>
        </div>
        <p>Follow the cues, stop when time is called, and leave one focused observation at each checkpoint.</p>
        <ol className="walkthrough-list">
          <li><span>3 min</span><strong>Sample Before Day One</strong><small>Try one route until something feels especially clear or confusing.</small></li>
          <li><span>2 min</span><strong>Feedback checkpoint</strong><small>Capture one thing to keep or change.</small></li>
          <li><span>3 min</span><strong>Sample Week One</strong><small>Use the map and try one learning or support interaction.</small></li>
          <li><span>2 min</span><strong>Compare</strong><small>Name the stronger transition support and your first change.</small></li>
          <li><span>5 min</span><strong>Choose one design lens</strong><small>Offer one final priority, then finish.</small></li>
        </ol>
        <p className="walkthrough-note">The path is guidance, not a lock. Every checkpoint remains optional.</p>
      </section>

      <section className="experience-grid" aria-label="Navigate experiences">
        {experienceManifest.map((manifest, index) => {
          const run = journey.runs[manifest.id];
          return (
            <article className="experience-card" key={manifest.id}>
              <div className="card-number">0{index + 1}</div>
              {manifest.id === "before-day-one" && (
                <img className="experience-logo" src={`${import.meta.env.BASE_URL}assets/navigate-before-day-one-logo.png`} alt="Navigate: Before Day One" />
              )}
              {manifest.id === "week-one" && <div className="week-one-title">Navigate<span>Week One</span></div>}
              <p>{manifest.description}</p>
              <div className="card-meta"><span>3-minute workshop sample</span><span>{run.completed ? "Reviewed" : run.launched ? "In progress" : "Ready"}</span></div>
              <button className="primary-button" onClick={() => onLaunch(manifest.id)}>
                {run.launched ? `Return to ${manifest.shortTitle}` : `Open ${manifest.shortTitle}`}
              </button>
            </article>
          );
        })}
      </section>

      <section className="reflection-preview">
        <div><p className="eyebrow">Design partnership</p><h2>Your perspective becomes part of the design.</h2></div>
        <p>Feedback checkpoints appear immediately after each sample. Every prompt is optional; one specific observation is enough.</p>
        <button className="secondary-button" onClick={() => onNavigate("design-studio")}>Preview Design Studio</button>
      </section>
    </div>
  );
}

function ExperienceFrame({
  manifest,
  run,
  mode,
  onMessage,
  onComplete,
  onNext,
}: {
  manifest?: ExperienceManifest;
  run: JourneyState["runs"][ExperienceId];
  mode: JourneyState["mode"];
  onMessage: (message: ExperienceMessage) => void;
  onComplete: () => void;
  onNext: () => void;
}) {
  const iframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const listener = (event: MessageEvent) => {
      const parsed = parseExperienceMessage(event, iframeRef.current?.contentWindow || null, window.location.origin);
      if (parsed && parsed.experienceId === manifest?.id) onMessage(parsed);
    };
    window.addEventListener("message", listener);
    return () => window.removeEventListener("message", listener);
  }, [manifest?.id, onMessage]);

  if (!manifest) return <MissingExperience />;

  const workshopStop = manifest.id === "before-day-one"
    ? { step: "Guided stop 1 of 5", time: "3 minutes", focus: "Choose one route. Stop after one moment feels especially clear, useful, or confusing." }
    : { step: "Guided stop 3 of 5", time: "3 minutes", focus: "Use the map, open one learning or support location, and make one meaningful choice." };

  return (
    <section className="experience-page" aria-labelledby="experience-heading">
      <div className="experience-toolbar">
        <div><p className="eyebrow">Current experience</p><h1 id="experience-heading">{manifest.title}</h1></div>
        <div className="experience-status" aria-live="polite"><span className={run.completed ? "complete" : ""} />{run.completed ? "Sample reviewed" : "Sampling"}</div>
      </div>
      <div className="workshop-focus" role="note">
        <div><span>{workshopStop.step}</span><strong>{workshopStop.time}</strong></div>
        <p><strong>Sample; do not try to finish.</strong> {workshopStop.focus}</p>
      </div>
      <div className="frame-shell">
        <iframe
          ref={iframeRef}
          title={manifest.title}
          src={`${import.meta.env.BASE_URL}${manifest.entryPath}?mode=${encodeURIComponent(mode)}`}
          loading="lazy"
          allow="clipboard-write"
        />
      </div>
      <div className="experience-footer">
        <div><strong>Ready to give feedback?</strong><span>You can leave at any point; reaching the end is not required for this workshop sample.</span></div>
        <button className="secondary-button" disabled={run.completed} onClick={onComplete}>{run.completed ? "Sample reviewed" : "Mark sample reviewed"}</button>
        <button className="primary-button compact" onClick={onNext}>Go to feedback checkpoint</button>
      </div>
    </section>
  );
}

function MissingExperience() {
  return <div className="empty-state" role="alert"><h1>Experience files are not ready.</h1><p>Run the experience synchronization step, then reload the workspace.</p></div>;
}

function ReflectionStage({
  eyebrow,
  title,
  introduction,
  prompts,
  journey,
  onSave,
  onNext,
  nextLabel,
}: {
  eyebrow: string;
  title: string;
  introduction: string;
  prompts: ReflectionPrompt[];
  journey: JourneyState;
  onSave: (prompt: ReflectionPrompt, status: "answered" | "skipped", value: string) => void;
  onNext: () => void;
  nextLabel: string;
}) {
  return (
    <div className="page-stack narrow-page">
      <section className="page-intro"><p className="eyebrow">{eyebrow}</p><h1>{title}</h1><p>{introduction}</p></section>
      <div className="checkpoint-cue"><strong>One focused observation is enough.</strong><span>Answer, skip, or continue when the facilitator calls time.</span></div>
      <div className="sensitive-reminder"><strong>Protect privacy.</strong> Do not include patient information, names, or other sensitive details.</div>
      <div className="prompt-list">
        {prompts.map((prompt) => <ReflectionCard key={prompt.id} prompt={prompt} journey={journey} onSave={onSave} />)}
      </div>
      <div className="stage-actions"><p>Responses are optional. Continue whenever you are ready.</p><button className="primary-button compact" onClick={onNext}>{nextLabel}</button></div>
    </div>
  );
}

function ReflectionCard({
  prompt,
  journey,
  onSave,
}: {
  prompt: ReflectionPrompt;
  journey: JourneyState;
  onSave: (prompt: ReflectionPrompt, status: "answered" | "skipped", value: string) => void;
}) {
  const existing = journey.responses[prompt.id];
  const [value, setValue] = useState(existing?.value || "");
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    if (!dirty || journey.mode !== "contributor") return;
    const timer = window.setTimeout(() => {
      if (value.trim()) onSave(prompt, "answered", value);
      setDirty(false);
    }, 700);
    return () => window.clearTimeout(timer);
  }, [dirty, journey.mode, onSave, prompt, value]);

  if (journey.mode === "view-only") {
    return (
      <article className="prompt-card view-only-prompt">
        <p className="prompt-kicker">Optional reflection</p><h2>{prompt.title}</h2><p>{prompt.prompt}</p>
        <span>Response tools are available in contributor mode.</span>
      </article>
    );
  }

  const status = existing?.status;
  return (
    <article className="prompt-card">
      <p className="prompt-kicker">Optional reflection</p><h2>{prompt.title}</h2>
      <label htmlFor={`prompt-${prompt.id}`}>{prompt.prompt}</label>
      {prompt.helper && <p className="prompt-helper">{prompt.helper}</p>}
      <textarea
        id={`prompt-${prompt.id}`}
        maxLength={prompt.maxLength}
        rows={5}
        value={value}
        onChange={(event) => { setValue(event.target.value); setDirty(true); }}
        onBlur={() => { if (value.trim()) onSave(prompt, "answered", value); setDirty(false); }}
      />
      <div className="prompt-footer">
        <span aria-live="polite">{dirty ? "Saving…" : status === "answered" ? "Saved" : status === "skipped" ? "Skipped" : "Not answered"}</span>
        <span>{value.length} / {prompt.maxLength}</span>
        <button className="text-button inline" onClick={() => { setValue(""); setDirty(false); onSave(prompt, "skipped", ""); }}>Skip this prompt</button>
      </div>
    </article>
  );
}

function DesignStudio({ journey, onSave, onFinish }: { journey: JourneyState; onSave: (prompt: ReflectionPrompt, status: "answered" | "skipped", value: string) => void; onFinish: () => void }) {
  const groups: { id: ReflectionPrompt["stage"]; title: string; description: string }[] = [
    { id: "educational-value", title: "Educational Value", description: "Preparation, meaning, and developmental support." },
    { id: "usability", title: "Usability", description: "Clarity, pacing, navigation, and friction." },
    { id: "authenticity", title: "Authenticity", description: "Realism, belonging, and the student transition." },
    { id: "innovation", title: "Innovation", description: "The next module, connection, or possibility." },
  ];
  return (
    <div className="page-stack studio-page">
      <section className="page-intro"><p className="eyebrow">Feedback checkpoint 3 of 3</p><h1>Choose one priority for what Navigate becomes next.</h1><p>You have about five minutes. Select the lens where your experience gives you the strongest observation; you do not need to complete every section.</p></section>
      <div className="checkpoint-cue"><strong>Choose one lens and one prompt.</strong><span>Educational Value, Usability, Authenticity, or Innovation.</span></div>
      <nav className="theme-nav" aria-label="Design Studio themes">
        {groups.map((group) => <a key={group.id} href={`#theme-${group.id}`}>{group.title}</a>)}
      </nav>
      <div className="sensitive-reminder"><strong>Design the platform, not the person.</strong> Keep responses focused on the experience and leave out sensitive details.</div>
      {groups.map((group, index) => (
        <section className="theme-section" id={`theme-${group.id}`} key={group.id}>
          <div className="theme-heading"><span>0{index + 1}</span><div><h2>{group.title}</h2><p>{group.description}</p></div></div>
          <div className="prompt-list">{promptsFor(group.id).map((prompt) => <ReflectionCard key={prompt.id} prompt={prompt} journey={journey} onSave={onSave} />)}</div>
        </section>
      ))}
      <div className="finish-panel"><div><p className="eyebrow">Complete the journey</p><h2>Your contribution can be brief and still matter.</h2><p>Choose one of {reflectionPrompts.length} available prompts—or finish without answering.</p></div><button className="primary-button compact" onClick={onFinish}>Finish Design Studio</button></div>
    </div>
  );
}

function ThankYou({ journey, onReturn }: { journey: JourneyState; onReturn: () => void }) {
  const answered = Object.values(journey.responses).filter((response) => response.status === "answered").length;
  const skipped = Object.values(journey.responses).filter((response) => response.status === "skipped").length;
  const experiences = Object.values(journey.runs).filter((run) => run.completed).length;
  return (
    <section className="thank-you-page">
      <div className="thank-you-mark" aria-hidden="true">N</div>
      <p className="eyebrow">Journey complete</p>
      <h1>{journey.mode === "contributor" ? "Thank you for designing with us." : "Thank you for exploring Navigate."}</h1>
      <p>{journey.mode === "contributor" ? "Your perspective will help the team decide what to preserve, what to improve, and what to build next." : "View-only mode remained private, so no progress or responses were saved."}</p>
      <dl className="contribution-summary">
        <div><dt>Experiences completed</dt><dd>{experiences} / 2</dd></div>
        <div><dt>Reflections contributed</dt><dd>{journey.mode === "contributor" ? answered : "Not recorded"}</dd></div>
        <div><dt>Prompts skipped</dt><dd>{journey.mode === "contributor" ? skipped : "Not recorded"}</dd></div>
      </dl>
      <button className="secondary-button" onClick={onReturn}>Return to workspace</button>
      <p className="version-note">Navigate Design Studio v{config.buildVersion}</p>
    </section>
  );
}

function SessionPanel({ journey, completedCount }: { journey: JourneyState; completedCount: number }) {
  const answered = Object.values(journey.responses).filter((response) => response.status === "answered").length;
  return (
    <aside className="session-panel" aria-label="Session status">
      <p className="rail-label">Session status</p>
      <div className="status-block"><span>Workspace mode</span><strong>{journey.mode === "contributor" ? "Contributor" : "View only"}</strong></div>
      {journey.participantId && <div className="status-block"><span>Participant ID</span><strong>{journey.participantId}</strong></div>}
      <div className="status-block"><span>Experience samples</span><strong>{completedCount} of 2 reviewed</strong><div className="progress-track" aria-hidden="true"><span style={{ width: `${completedCount * 50}%` }} /></div></div>
      <div className="status-block"><span>Reflections saved</span><strong>{journey.mode === "contributor" ? answered : "Not recorded"}</strong></div>
      <div className="status-block"><span>Workshop pace</span><strong>About 15 minutes total</strong></div>
      {journey.pendingRequests.length > 0 && <div className="sync-note" role="status">{journey.pendingRequests.length} update{journey.pendingRequests.length === 1 ? "" : "s"} waiting to sync</div>}
    </aside>
  );
}

function SettingsPanel({ journey, onClose, onReset, onDelete }: { journey: JourneyState; onClose: () => void; onReset: () => void; onDelete: () => Promise<void> }) {
  const [confirming, setConfirming] = useState<"reset" | "delete" | null>(null);
  const [busy, setBusy] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    panelRef.current?.focus();
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="settings-panel" role="dialog" aria-modal="true" aria-labelledby="settings-title" tabIndex={-1} ref={panelRef}>
        <button className="modal-close" onClick={onClose} aria-label="Close settings">×</button>
        <p className="eyebrow">Workspace controls</p><h2 id="settings-title">Settings and privacy</h2>
        <section><h3>Reset this device</h3><p>Clear this browser’s saved journey and return to the welcome page. Data already submitted to the service will remain.</p>
          {confirming === "reset" ? <div className="confirm-row"><span>Reset this device now?</span><button className="danger-button" onClick={onReset}>Yes, reset</button><button className="text-button inline" onClick={() => setConfirming(null)}>Cancel</button></div> : <button className="secondary-button" onClick={() => setConfirming("reset")}>Reset this device</button>}
        </section>
        {journey.mode === "contributor" && <section><h3>Delete my contribution</h3><p>Permanently delete this session’s participant record, events, progress, and reflections, then clear this device.</p>
          {confirming === "delete" ? <div className="confirm-row"><span>This cannot be undone.</span><button className="danger-button" disabled={busy} onClick={async () => { setBusy(true); try { await onDelete(); } finally { setBusy(false); } }}>{busy ? "Deleting…" : "Delete permanently"}</button><button className="text-button inline" onClick={() => setConfirming(null)}>Cancel</button></div> : <button className="danger-outline" onClick={() => setConfirming("delete")}>Delete my contribution</button>}
        </section>}
        <p className="version-note">Version {config.buildVersion} · Notice {config.noticeVersion}</p>
      </div>
    </div>
  );
}

export default App;
