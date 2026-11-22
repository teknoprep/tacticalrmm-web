// Small display helpers shared by the Backup tab components.

export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function humanBytes(n) {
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

export function runColor(status) {
  return (
    {
      ok: "positive",
      warn: "warning",
      error: "negative",
      running: "info",
      dispatched: "info",
      pending: "grey",
    }[status] || "grey"
  );
}

export function healthColor(h) {
  return (
    {
      ok: "positive",
      warn: "warning",
      failing: "negative",
      stale: "orange",
      never: "grey",
      running: "info",
      unprotected: "grey-5",
      disabled: "grey-5",
    }[h] || "grey"
  );
}

export function scheduleText(job) {
  const days = job.schedule_days || [];
  let d;
  if (days.length === 7) d = "daily";
  else if (days.length === 5 && [0, 1, 2, 3, 4].every((x) => days.includes(x))) d = "weekdays";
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
