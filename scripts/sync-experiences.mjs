import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const vendor = join(root, "vendor", "experiences");
const output = join(root, "public", "experiences");
const generated = join(root, "src", "generated", "experience-manifest.ts");
const adapterVersion = "2.0.0";

const definitions = [
  {
    id: "before-day-one",
    title: "Navigate: Before Day One",
    shortTitle: "Before Day One",
    description: "Explore preparation, expectations, resources, and the small signals that can reduce uncertainty before orientation.",
    estimatedMinutes: 11,
    sourceFile: "before-day-one.html",
    outputFile: "before-day-one.html",
    sourceVersion: (html) => html.match(/const CONTENT_SOURCE_REV\s*=\s*["']([^"']+)["']/)?.[1]?.trim()
      || html.match(/content revision\s+([^<·]+)/i)?.[1]?.trim()
      || "before-day-one-current",
  },
  {
    id: "week-one",
    title: "Navigate: Week One",
    shortTitle: "Week One",
    description: "Explore first-week navigation, learning routines, knowing what to do next, and finding support across the medical-school environment.",
    estimatedMinutes: 11,
    sourceFile: "navigate-week5.html",
    outputFile: "week-one.html",
    sourceVersion: () => "week5-html-2026-07-23",
  },
];

const clean = (value) => String(value || "").replace(/\s+/g, " ").trim();
const hash = (value) => createHash("sha256").update(value).digest("hex");

function replaceRequired(source, needle, replacement, sourceFile) {
  if (!source.includes(needle)) {
    throw new Error(`${sourceFile} is missing an expected privacy integration point.`);
  }
  return source.replace(needle, replacement);
}

function prepareSource(definition, source) {
  if (definition.id === "before-day-one") {
    const participantCopy = [
      ['gateKicker: "Playtest access"', 'gateKicker: "Workshop access"'],
      ['gateTitle: "Welcome, playtester"', 'gateTitle: "Welcome, Student Design Partner"'],
      ['gateBody: "This public build is meant for invited playtesters. Enter the shared access code from the invitation, then you will see a short playtest briefing before choosing a route."', 'gateBody: "Enter the workshop access code, then review a short orientation before choosing a route through the experience."'],
      ['codeHelp: "Spaces and hyphens are okay. The code is only a light gate for this playtest, not an account or a grade."', 'codeHelp: "Spaces and hyphens are okay. The code is only a workshop entry step, not an account or a grade."'],
      ['unlockLabel: "Unlock playtest"', 'unlockLabel: "Enter workshop experience"'],
      ['codeSuccess: "Access code accepted. Opening the playtest briefing."', 'codeSuccess: "Access code accepted. Opening the workshop orientation."'],
      ['briefingTitle: "How to playtest Navigate: Before Day One"', 'briefingTitle: "How to explore Navigate: Before Day One"'],
      ['briefingBody: "You are looking at a work-in-progress prequel to Navigate. It is built to help younger learners get their feet wet with the feel of a connected medical-school day, while Navigate itself was designed as a study tool for current students."', 'briefingBody: "You are exploring a work-in-progress transition experience designed to help future students prepare for a connected medical-school day."'],
      ['briefingGuide: "Thanks for playtesting. Play naturally, notice where the day feels clear or confusing, and use the notes tool once your route starts so you do not have to remember everything at the end."', 'briefingGuide: "Explore naturally and notice where the experience feels clear, useful, authentic, or confusing. Optional reflections in the workspace will help you capture what matters."'],
      ['"Whether the mini-games feel like they belong in the Navigate world."', '"Whether the interactive activities support the learning experience."'],
      ['notesTitle: "How to collect notes"', 'notesTitle: "As you explore"'],
      ['notesBody: "After you start a route, two small buttons appear: Playtest notes and Feedback form. Use Playtest notes to jot quick comments by scene. At the end, copy or download those notes and paste them into the Google Form."', 'notesBody: "Notice moments that increase or reduce confidence, preparation, and knowing what to do next. You can share those observations in the optional workspace reflections."'],
      ['privacyBody: "Do not include private student, patient, health, or identifying information. The game does not send your notes anywhere; only the Google Form collects what you choose to submit."', 'privacyBody: "Do not include private student, patient, health, or identifying information in any reflection."'],
    ];
    let prepared = source;
    for (const [needle, replacement] of participantCopy) {
      prepared = replaceRequired(prepared, needle, replacement, definition.sourceFile);
    }
    return replaceRequired(
      prepared,
      'const FORMS_URL = "https://docs.google.com/forms/d/e/1FAIpQLSfe0CLd03MfmivXS6Hx6TjV1E7jXHHP3H3e6fUPg275Vl5L9A/viewform";',
      'const FORMS_URL = ""; // Disabled in the embedded Design Studio journey.',
      definition.sourceFile,
    );
  }

  let prepared = replaceRequired(
    source,
    "const AI_ENDPOINT='https://api.anthropic.com/v1/messages';",
    "const AI_ENDPOINT=''; // Disabled in the embedded Design Studio journey.",
    definition.sourceFile,
  );
  const characterCopy = [
    ['<h2>${editing?\'Edit your character\':\'Build your student\'}</h2><p class="lead">Everything here follows you across campus.</p>', '<h2>${editing?\'Edit your character\':\'Create your student character\'}</h2><p class="lead">Choose a starting look, then adjust the details that fit you.</p>'],
    ['<p class="character-count"><b>96 matched combinations.</b> Choose in stages; every result is a complete, fitted character.</p>', '<p class="character-count"><b>96 matched combinations.</b> Every option is a complete character, not a category or identity label.</p>'],
    ['<span class="character-step__title">Choose your person</span><span class="character-step__hint">12 choices</span>', '<span class="character-step__title">Choose a starting look</span><span class="character-step__hint">12 matched previews</span>'],
    ['<span class="character-step__title">Hair or head covering</span><span class="character-step__hint">2 matched choices</span>', '<span class="character-step__title">Adjust hair or headwear</span><span class="character-step__hint">2 variations</span>'],
    ['<span class="character-step__title">Outfit</span><span class="character-step__hint">2 fitted choices</span>', '<span class="character-step__title">Choose an outfit</span><span class="character-step__hint">2 fitted options</span>'],
    ['<span class="character-step__title">Clinical coat</span>', '<span class="character-step__title">Add a clinical coat</span>'],
    ['{"id":"locs","label":"Locs"', '{"id":"locs","label":"Locs + scrubs"'],
    ['{"id":"hijab","label":"Hijab"', '{"id":"hijab","label":"Hijab + business casual"'],
    ['{"id":"wavy","label":"Wavy hair"', '{"id":"wavy","label":"Waves + smart casual"'],
    ['{"id":"alex","label":"Campus style"', '{"id":"alex","label":"Curls + campus hoodie"'],
    ['{"id":"long","label":"Long hair"', '{"id":"long","label":"Long hair + smart casual"'],
    ['{"id":"buzz","label":"Close-cut hair"', '{"id":"buzz","label":"Close-cut + athletics"'],
    ['{"id":"turban","label":"Turban"', '{"id":"turban","label":"Turban + campus knit"'],
    ['{"id":"kippah","label":"Kippah"', '{"id":"kippah","label":"Kippah + spirit knit"'],
    ['{"id":"box-braids","label":"Box braids"', '{"id":"box-braids","label":"Braids + scrubs"'],
    ['{"id":"short-curls","label":"Short curls"', '{"id":"short-curls","label":"Curls + cardigan"'],
    ['{"id":"ponytail","label":"Ponytail"', '{"id":"ponytail","label":"Ponytail + denim"'],
    ['{"id":"gray","label":"Gray hair"', '{"id":"gray","label":"Gray hair + professional"'],
  ];
  for (const [needle, replacement] of characterCopy) {
    prepared = replaceRequired(prepared, needle, replacement, definition.sourceFile);
  }
  prepared = replaceRequired(
    prepared,
    "function googleSheetsEndpoint(){\n  try{ return (localStorage.getItem(ANALYTICS_ENDPOINT_KEY)||GOOGLE_SHEETS_ENDPOINT_DEFAULT||'').trim(); }\n  catch(e){ return GOOGLE_SHEETS_ENDPOINT_DEFAULT; }\n}",
    "function googleSheetsEndpoint(){ return ''; }",
    definition.sourceFile,
  );
  return prepared;
}

function privacyBootstrapFor() {
  return `<script id="navigate-design-studio-privacy-bootstrap">
(() => {
  "use strict";
  const mode = new URLSearchParams(location.search).get("mode");
  // The embedded snapshots are self-contained. Their retired network integrations
  // are disabled so all workshop telemetry flows only through the parent API.
  window.fetch = () => Promise.reject(new TypeError("Network requests are disabled inside embedded Navigate experiences."));
  if (mode !== "view-only") return;
  // View-only use remains ephemeral even though the iframe is same-origin.
  const memory = new Map();
  window.storage = {
    async get(key) { return memory.has(key) ? { value: memory.get(key) } : null; },
    async set(key, value) { memory.set(key, value); return { ok: true }; },
    async delete(key) { memory.delete(key); return { ok: true }; },
  };
  Object.defineProperties(Storage.prototype, {
    getItem: { configurable: true, value: key => memory.has(String(key)) ? memory.get(String(key)) : null },
    setItem: { configurable: true, value: (key, value) => { memory.set(String(key), String(value)); } },
    removeItem: { configurable: true, value: key => { memory.delete(String(key)); } },
    clear: { configurable: true, value: () => { memory.clear(); } },
  });
})();
</script>`;
}

function adapterFor(definition) {
  const isWeekOne = definition.id === "week-one";
  const extraCss = isWeekOne
    ? ".pw-btn[data-week]:not([data-week='0']),#lcCustom,#lcImport,#lcLogin,.landing-secondary,.landing-note,.ai-tutor,.tutor-panel,[data-ai],[data-act*='tutor']{display:none!important}.pw-grid{grid-template-columns:1fr!important}"
    : "";
  return `
<style id="navigate-design-studio-adapter-style">
${extraCss}
</style>
<script id="navigate-design-studio-adapter">
(() => {
  "use strict";
  const experienceId = ${JSON.stringify(definition.id)};
  const targetOrigin = location.origin;
  let lastPhase = "";
  let completeSent = false;
  let observerTimer = 0;
  const clean = value => String(value || "").replace(/\\s+/g, " ").trim();
  const send = (type, payload = {}) => {
    if (parent === window) return;
    parent.postMessage({ source: "navigate-experience", experienceId, type, payload }, targetOrigin);
  };
  const target = element => {
    const node = element?.closest?.("button,a,select,[data-act],[data-kind],[data-hotspot],h1,h2,h3") || element;
    const label = clean(node?.getAttribute?.("aria-label") || node?.innerText || node?.textContent).slice(0, 220);
    return { id: clean(node?.id || node?.dataset?.act || node?.dataset?.kind || node?.dataset?.hotspot).slice(0, 120), label };
  };
  const phase = () => {
    if (experienceId === "before-day-one") {
      return clean(document.querySelector(".world-stage__location")?.textContent || document.querySelector(".schedule__item[aria-current='step']")?.textContent || document.querySelector(".scene__title")?.textContent || "Before Day One");
    }
    const week = typeof window.CURRENT_WEEK === "number" ? window.CURRENT_WEEK + 1 : 1;
    return clean(document.querySelector(".m-kicker")?.textContent || document.querySelector(".scene-title")?.textContent || document.querySelector(".room-name")?.textContent || "Week " + week);
  };
  const completed = () => {
    const text = clean(document.body?.innerText);
    if (experienceId === "before-day-one") return /Before Day One complete|Closing complete/i.test(text);
    return Boolean(window.G?.winShown && window.CURRENT_WEEK === 0) || /you.ve engaged with everything this week has to offer/i.test(text);
  };
  const announce = () => {
    const current = phase();
    if (current && current !== lastPhase) {
      lastPhase = current;
      send("phase", { phase: current });
    }
    if (!completeSent && completed()) {
      completeSent = true;
      send("complete", { phase: current });
    }
  };
  document.addEventListener("click", event => {
    const info = target(event.target);
    const link = event.target?.closest?.("a[href]");
    if (link && /^https?:/i.test(link.href)) send("resource", { ...info, hrefHost: new URL(link.href).host });
    else if (event.target?.closest?.("button,a,[data-act],[data-kind],[data-hotspot]")) send("interaction", info);
    setTimeout(announce, 80);
  }, true);
  document.addEventListener("change", event => {
    if (event.target?.matches?.("select,input[type='radio'],input[type='checkbox']")) send("interaction", target(event.target));
  }, true);
  const observer = new MutationObserver(() => {
    clearTimeout(observerTimer);
    observerTimer = setTimeout(announce, 160);
  });
  observer.observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["aria-current", "data-state", "class"] });
  send("ready", { adapterVersion: ${JSON.stringify(adapterVersion)} });
  ${isWeekOne ? `
  let attempts = 0;
  const beginWeekOne = setInterval(() => {
    attempts += 1;
    const weekOne = document.querySelector(".pw-btn[data-week='0']");
    if (weekOne) {
      clearInterval(beginWeekOne);
      weekOne.click();
      send("phase", { phase: "Week 1 start" });
    } else if (attempts > 40) clearInterval(beginWeekOne);
  }, 100);
  ` : ""}
  setTimeout(announce, 220);
})();
</script>`;
}

await mkdir(output, { recursive: true });
await mkdir(dirname(generated), { recursive: true });

const manifest = [];
for (const definition of definitions) {
  const path = join(vendor, definition.sourceFile);
  const source = await readFile(path, "utf8");
  if (!/<\/body>\s*<\/html>\s*$/i.test(source)) {
    throw new Error(`${definition.sourceFile} does not have a replaceable closing body.`);
  }
  const prepared = prepareSource(definition, source);
  const bootstrapped = prepared.replace(/<head([^>]*)>/i, `<head$1>\n${privacyBootstrapFor()}`);
  const adapted = bootstrapped.replace(/<\/body>\s*<\/html>\s*$/i, `${adapterFor(definition)}\n</body>\n</html>`);
  await writeFile(join(output, definition.outputFile), adapted, "utf8");
  manifest.push({
    id: definition.id,
    title: definition.title,
    shortTitle: definition.shortTitle,
    description: definition.description,
    estimatedMinutes: definition.estimatedMinutes,
    entryPath: `experiences/${definition.outputFile}`,
    sourceFile: definition.sourceFile,
    sourceVersion: clean(definition.sourceVersion(source)),
    sourceHash: hash(source),
    adapterVersion,
  });
}

const manifestSource = `// Generated by scripts/sync-experiences.mjs. Do not edit by hand.\nimport type { ExperienceManifest } from "../types";\n\nexport const experienceManifest: ExperienceManifest[] = ${JSON.stringify(manifest, null, 2)};\n`;
await writeFile(generated, manifestSource, "utf8");
console.log(`Prepared ${manifest.length} Navigate experience snapshots.`);
