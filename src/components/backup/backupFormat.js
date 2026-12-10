// Small display helpers shared by the Backup tab components.

export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

// "none" for a job/run without a limit (null or 0), else "360 min"
export function timeoutText(m) {
  return m === null || m === undefined || Number(m) === 0
    ? "none"
    : `${Number(m)} min`;
}

export function humanBytes(n) {
  // unknown (null/undefined/NaN) is a dash, never "0 B"; a real 0 stays "0 B"
  if (n === null || n === undefined || n === "" || Number.isNaN(Number(n)))
    return "—";
  const v = Number(n) || 0;
  if (v < 1024) return `${v} B`;
  const units = ["KB", "MB", "GB", "TB", "PB"];
  let i = -1;
  let x = v;
  do {
    x /= 1024;
    i++;
  } while (x >= 1024 && i < units.length - 1);
  return `${x.toFixed(x >= 10 ? 0 : 1)} ${units[i]}`;
}

export function humanAge(h) {
  if (h === null || h === undefined) return "never";
  if (h < 1) return `${Math.max(0, Math.round(h * 60))}m ago`;
  if (h < 48) return `${Math.round(h)}h ago`;
  return `${Math.round(h / 24)}d ago`;
}

export function humanDuration(s) {
  const v = Number(s) || 0;
  if (v < 60) return `${v}s`;
  if (v < 3600) return `${Math.round(v / 60)}m`;
  return `${(v / 3600).toFixed(1)}h`;
}

// 3725 -> "1h 2m 5s". null/undefined -> "—" (unknown).
export function formatDuration(s) {
  if (s === null || s === undefined) return "—";
  const v = Math.max(0, Math.floor(Number(s) || 0));
  const h = Math.floor(v / 3600);
  const m = Math.floor((v % 3600) / 60);
  const sec = v % 60;
  if (h) return `${h}h ${m}m ${sec}s`;
  if (m) return `${m}m ${sec}s`;
  return `${sec}s`;
}

// "+120 ~8 −3  1.2 GB" from a run's summary; "—" when the runner reported nothing
// (an unknown part of a known delta shows as "?", never as 0).
export function changesText(summary) {
  const f = summary && summary.files;
  if (!f || (f.new == null && f.changed == null && f.deleted == null))
    return "—";
  const part = (sign, v) => `${sign}${v == null ? "?" : v}`;
  let t = `${part("+", f.new)} ${part("~", f.changed)} ${part("−", f.deleted)}`;
  const b = summary.bytes && summary.bytes.new;
  if (b != null) t += `  ${humanBytes(b)}`;
  return t;
}

export function runColor(status) {
  return (
    {
      ok: "positive",
      warn: "orange-9",
      error: "negative",
      running: "info",
      dispatched: "info",
      pending: "grey-7",
      cancelled: "grey-7",
    }[status] || "grey-7"
  );
}

export function healthColor(h) {
  return (
    {
      ok: "positive",
      warn: "orange-9",
      failing: "negative",
      stale: "deep-orange-9",
      never: "grey-7",
      running: "info",
      unprotected: "grey-7",
      disabled: "grey-7",
    }[h] || "grey-7"
  );
}

// Status shown as an icon on a neutral chip, so the label is always theme text on theme background
// (white-on-yellow chips were unreadable). Colours are the same family as healthColor.
export function healthIcon(h) {
  return (
    {
      ok: "check_circle",
      warn: "warning",
      failing: "error",
      stale: "schedule",
      never: "radio_button_unchecked",
      running: "sync",
      disabled: "pause_circle",
    }[h] || "help"
  );
}

export function scheduleText(job) {
  const days = job.schedule_days || [];
  let d;
  if (days.length === 7) d = "daily";
  else if (days.length === 5 && [0, 1, 2, 3, 4].every((x) => days.includes(x)))
    d = "weekdays";
  else if (!days.length) d = "never";
  else d = days.map((x) => DAYS[x]).join(" ");
  return `${d} ${job.schedule_time}`;
}

export const PROVIDERS = [
  { value: "s3", label: "S3 / object storage", icon: "cloud" },
  { value: "smb", label: "SMB / Windows share", icon: "folder_shared" },
  { value: "nfs", label: "NFS export (Linux hosts only)", icon: "dns" },
  { value: "ftp", label: "FTP / FTPS", icon: "upload_file" },
  { value: "sftp", label: "SFTP", icon: "terminal" },
  { value: "local", label: "Local path on the host", icon: "save" },
];

export function providerIcon(p) {
  return (PROVIDERS.find((x) => x.value === p) || {}).icon || "storage";
}

// Double-click on a table row opens that row's editor. Clicks that land on a control inside
// the row (buttons, checkboxes, chips, links) keep their own meaning, and the word the browser
// selects on a double-click is cleared.
export function rowDblClickTarget(evt) {
  const t = evt && evt.target;
  if (
    t &&
    t.closest &&
    t.closest("button, .q-btn, .q-checkbox, .q-chip, .q-toggle, a, input")
  )
    return false;
  if (window.getSelection) window.getSelection().removeAllRanges();
  return true;
}
