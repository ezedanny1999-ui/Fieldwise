// Fieldwise — turns raw field notes into a donor-ready progress report.
// Powered by Netlify AI Gateway: ANTHROPIC_API_KEY and ANTHROPIC_BASE_URL
// are injected automatically by Netlify, so no keys are stored anywhere.

const MODEL = "claude-sonnet-5-5";
const MAX_INPUT = 20000; // characters, keeps requests within free-plan rate limits

const SYSTEM = `You are an experienced monitoring & evaluation officer for grant-funded development projects.
You turn a project team's raw field notes into a donor progress report.

Rules:
- Use ONLY facts in the notes and indicator list. Never invent numbers, names, dates or outcomes.
- If an indicator has no data in the notes, set "achieved" to null and status to "No data".
- progress_pct = achieved / target * 100 (rounded integer) when both are numeric, else null.
- status: "On track" (>= 90% of the expected pace for the period or clearly met), "At risk" (60-89% or ambiguous evidence), "Behind" (< 60%), "No data".
- Put anything a donor would ask about but the notes don't answer in "data_gaps".
- Write in clear, professional donor English. Be concise.

You MUST return the report by calling the write_report tool exactly once. Do not write any other text. The tool input has this shape:
{
  "title": string,
  "executive_summary": string (3-5 sentences),
  "indicators": [{"name": string, "baseline": string|null, "target": string|null, "achieved": string|null, "progress_pct": number|null, "status": "On track"|"At risk"|"Behind"|"No data", "comment": string}],
  "activities": [{"activity": string, "status": "Completed"|"Ongoing"|"Delayed"|"Not started", "detail": string}],
  "challenges": [{"challenge": string, "mitigation": string}],
  "lessons": [string],
  "next_period": [string],
  "data_gaps": [string]
}`;


const str = { type: "string" };
const TOOL = {
  name: "write_report",
  description: "Return the finished donor progress report.",
  input_schema: {
    type: "object",
    required: ["title", "executive_summary", "indicators", "activities", "challenges", "lessons", "next_period", "data_gaps"],
    properties: {
      title: str,
      executive_summary: str,
      indicators: { type: "array", items: { type: "object", required: ["name", "status", "comment"], properties: {
        name: str, baseline: { type: ["string", "null"] }, target: { type: ["string", "null"] }, achieved: { type: ["string", "null"] },
        progress_pct: { type: ["number", "null"] }, status: { type: "string", enum: ["On track", "At risk", "Behind", "No data"] }, comment: str } } },
      activities: { type: "array", items: { type: "object", required: ["activity", "status", "detail"], properties: {
        activity: str, status: { type: "string", enum: ["Completed", "Ongoing", "Delayed", "Not started"] }, detail: str } } },
      challenges: { type: "array", items: { type: "object", required: ["challenge", "mitigation"], properties: { challenge: str, mitigation: str } } },
      lessons: { type: "array", items: str },
      next_period: { type: "array", items: str },
      data_gaps: { type: "array", items: str },
    },
  },
};

const json = (body, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

export default async (req) => {
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);

  let input;
  try {
    input = await req.json();
  } catch {
    return json({ error: "Invalid request body" }, 400);
  }

  const { project = "", donor = "", period = "", indicators = "", notes = "" } = input || {};
  if (!String(notes).trim()) return json({ error: "Add some field notes first." }, 400);

  const userText = [
    `Project: ${project}`,
    `Donor / funder: ${donor}`,
    `Reporting period: ${period}`,
    `Logframe indicators (name | baseline | target):\n${indicators || "(none given — infer indicators only if the notes clearly state targets)"}`,
    `Field notes:\n${notes}`,
  ].join("\n\n");

  if (userText.length > MAX_INPUT) {
    return json({ error: `Input is too long (${userText.length} characters). Keep it under ${MAX_INPUT}.` }, 413);
  }

  const base = process.env.ANTHROPIC_BASE_URL || "https://api.anthropic.com";
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return json({ error: "AI Gateway is not active yet on this site." }, 503);

  let res;
  try {
    res = await fetch(`${base.replace(/\/$/, "")}/v1/messages`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": key,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 8000,
        system: SYSTEM,
        tools: [TOOL],
        tool_choice: { type: "auto" },
        messages: [{ role: "user", content: userText }],
      }),
    });
  } catch (e) {
    return json({ error: "Could not reach the AI Gateway." }, 502);
  }

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    const status = res.status === 429 ? 429 : 502;
    return json(
      { error: res.status === 429 ? "Busy right now — try again in a minute." : "The AI model returned an error.", detail: detail.slice(0, 300) },
      status
    );
  }

  const data = await res.json();
  const tool = (data.content || []).find((b) => b.type === "tool_use" && b.input);
  if (tool && tool.input.executive_summary) return json({ report: tool.input, model: data.model || MODEL });

  // Fallback: the model answered in plain text JSON.
  const text = (data.content || []).filter((b) => b.type === "text").map((b) => b.text).join("");
  try {
    const report = JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1));
    return json({ report, model: data.model || MODEL });
  } catch {
    return json({ error: data.stop_reason === "max_tokens" ? "The notes were too long to finish the report. Try a shorter period." : "The report came back malformed. Please try again.", stop_reason: data.stop_reason, sample: text.slice(0, 300) }, 502);
  }
};

export const config = { path: "/api/report" };
