export const SEVERITIES = ["critical", "high", "medium", "low", "info"];

export const severityColor = (sev) =>
  ({ critical: "red-10", high: "red-7", medium: "orange-8", low: "amber-8", info: "blue-grey-5" }[sev] ||
  "grey");

export const stateColor = (state) =>
  ({ queued: "blue-grey-5", running: "blue-7", done: "positive", failed: "negative" }[state] || "grey");

export const fmtDate = (iso) => (iso ? new Date(iso).toLocaleString() : "—");

export function ago(iso) {
  if (!iso) return "never";
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 90) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
}

export const parseList = (v) =>
  (v || "")
    .toString()
    .split(/[\s,]+/)
    .filter((x) => x.trim());

export const scopeParams = (client, site) => (site ? { site } : client ? { client } : {});

export const errMsg = (e) =>
  e?.response?.data?.error || e?.response?.data?.detail || e?.message || "Request failed";

export const WEEKDAYS = [
  { value: 0, label: "Monday" },
  { value: 1, label: "Tuesday" },
  { value: 2, label: "Wednesday" },
  { value: 3, label: "Thursday" },
  { value: 4, label: "Friday" },
  { value: 5, label: "Saturday" },
  { value: 6, label: "Sunday" },
];

export function scheduleLabel(plan) {
  const s = (plan && plan.schedule) || {};
  if (s.label) return s.label;
  if (s.kind === "hours") return `Every ${s.every_hours} h`;
  if (s.kind === "daily") return `Daily ${s.time} UTC`;
  if (s.kind === "weekly") {
    const d = WEEKDAYS.find((w) => w.value === s.weekday);
    return `${d ? d.label : "Weekly"} ${s.time} UTC`;
  }
  return "Off";
}

export const runStateColor = (status) =>
  ({ queued: "blue-grey-5", running: "blue-7", done: "positive", failed: "negative" }[status] || "grey");
