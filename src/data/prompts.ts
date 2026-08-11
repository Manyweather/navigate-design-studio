import type { ReflectionPrompt } from "../types";

export const reflectionPrompts: ReflectionPrompt[] = [
  {
    id: "transition-understanding",
    stage: "transition",
    title: "A moment that helped",
    prompt: "What helped you understand what to expect before the first day?",
    helper: "A scene, interaction, resource, or small detail is enough.",
    maxLength: 1200,
  },
  {
    id: "transition-uncertainty",
    stage: "transition",
    title: "Remaining uncertainty",
    prompt: "Where would you still feel unsure about what to do next?",
    maxLength: 1200,
  },
  {
    id: "comparison-stronger",
    stage: "comparison",
    title: "Compare the experiences",
    prompt: "Which experience supported the transition more strongly, and why?",
    maxLength: 1200,
  },
  {
    id: "comparison-first-change",
    stage: "comparison",
    title: "Your first change",
    prompt: "If the team changed one thing first, what should it be?",
    maxLength: 1200,
  },
  {
    id: "value-prepare",
    stage: "educational-value",
    title: "Preparation",
    prompt: "How could Navigate better prepare someone for a real educational transition?",
    maxLength: 1200,
  },
  {
    id: "value-expand",
    stage: "educational-value",
    title: "What to expand",
    prompt: "Which part felt most meaningful and deserves more attention?",
    maxLength: 1200,
  },
  {
    id: "usability-friction",
    stage: "usability",
    title: "Friction",
    prompt: "Where did navigation, wording, or pacing slow you down?",
    maxLength: 1200,
  },
  {
    id: "authenticity-missing",
    stage: "authenticity",
    title: "What was missing",
    prompt: "What from your own first month should exist in Navigate but does not yet?",
    maxLength: 1200,
  },
  {
    id: "authenticity-realism",
    stage: "authenticity",
    title: "Realism",
    prompt: "What felt authentic, and what felt unlike medical school?",
    maxLength: 1200,
  },
  {
    id: "innovation-next",
    stage: "innovation",
    title: "Build the next module",
    prompt: "If Navigate became part of Roseman’s educational ecosystem, what would you build next?",
    maxLength: 1200,
  },
];

export const promptsFor = (stage: ReflectionPrompt["stage"]) =>
  reflectionPrompts.filter((prompt) => prompt.stage === stage);
