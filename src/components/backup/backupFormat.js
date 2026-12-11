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

// "Scanned 3 min ago" style age of an ISO time; `nowMs` lets a component refresh it
export function agoText(iso, nowMs = Date.now()) {
  const t = iso ? new Date(iso).getTime() : NaN;
  if (Number.isNaN(t)) return "never";
  const s = Math.max(0, Math.round((nowMs - t) / 1000));
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`;
  if (s < 172800) return `${Math.round(s / 3600)} h ago`;
  return `${Math.round(s / 86400)} d ago`;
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

// Explainer texts for the "i" icons (BackupInfo). Static, trusted HTML; wording follows
// docs/08-rmm-extension.md of the rmm-backup repo.
export const INFO = {
  type: {
    files:
      "Copies the chosen paths file by file, with a VSS snapshot so open files are consistent. You can restore single files or folders.",
    image:
      "Copies every byte of every disk as a VHDX image. It <b>includes</b> the operating system, installed applications, user data and the system state (registry, boot files, SYSVOL, AD). Restore is whole-disk onto a VM, not single files, unless you use Browse inside to mount it read-only.",
    both: "Both of the above in one run: file-level restore for convenience, block-level image for bare-metal recovery. Largest option.",
  },
  systemState:
    "A small separate snapshot of the OS state only, <b>captured as files from a shadow copy: no Windows Server Backup or any other software has to be installed</b>. It holds the registry hives (SYSTEM, SOFTWARE, SAM, SECURITY, DEFAULT and each user's NTUSER.DAT), boot files and BCD, COM+ registration, the WMI repository, scheduled tasks, SYSVOL and AD DS (ntds.dit and its logs) on a domain controller, and, where present, certificate services, DHCP, DFS-R, IIS config and the cluster hive. A manifest.json lists what was captured, with sizes, and what is missing. It does <b>not</b> contain user data, shares, application data or installed programs. Restoring it is manual unless the target has wbadmin (see the restore form).",
  allDrives:
    "Backs up every local fixed disk instead of only the paths listed in the policy. Network shares, removable media, /proc, /sys, /dev and snap/loop mounts are always excluded.",
  consistency: {
    none: "Crash-consistent only: the backup is like pulling the power plug. Fine for static data, risky for running databases.",
    crash:
      "Crash-consistent but atomic across volumes: all files come from one point in time (VSS on Windows, LVM snapshot on Linux), so they agree with each other. Still not application-aware.",
    app: "App-consistent: the database is asked to flush and quiesce before the snapshot (DB hooks). Only claimed when the hook actually succeeded — if it fails the run says so.",
  },
  timeout:
    "How long a run may take before it is stopped, including time spent waiting for the host's lock. Set Never for jobs that legitimately run for days.",
  notify: {
    none: "No email is sent for this job.",
    fail: "An email only when a run ends in error or with a warning. Quiet nights send nothing.",
    always:
      "An email after every run of this job, including successful and cancelled ones. Useful while a new job is being proven.",
  },
  inherit:
    "Use whatever the job says. Ticking anything else here overrides the job for this host only.",
  dockerConfig:
    "Adds /docker, /etc/docker, detected compose files and an export of containers, images and compose config. Needs Docker on the host; ignored on hosts without Docker.",
  media:
    "USB and other removable drives, and network shares mounted on the host, are <b>left out of every backup unless you turn this on</b>. When it is on you either pick the volumes that are connected right now, or let every run take whatever is connected at that moment.",
  mediaAll:
    "Needs no selection. At the start of every run the host is asked what removable and network volumes are connected and all of them are backed up, so a drive plugged in last week is included and one that is unplugged is simply not there. A bigger or slower night than you expect is possible: use <b>Only the media I select</b> if that is a risk.",
  mediaSelected:
    "Scan the host, then tick the volumes to back up. A ticked volume that is not connected when the job runs is skipped with a line in the log; the run does not fail for it. Fixed disks you tick stay in the normal backup.",
  keep: "How many restore points to keep: the newest per day, week and month. Older ones are pruned.",
  jitter:
    "Each host starts at a random moment within this many minutes after the start time, so a whole site does not hit the storage at once.",
  restoreKind: {
    files:
      "Copies the chosen files or folders out of the snapshot. Into the original location it overwrites files with the same path; into another path it adds new files and changes nothing else.",
    image:
      "Writes the raw disk image of the snapshot to a file on the host. It does not replace a running disk by itself; the file is for you to attach or write out.",
    imagefiles:
      "Copies single files out of the mounted read-only image into a new empty folder on the target. Nothing is overwritten; NTFS images carry data and timestamps only (no ACLs, owners or streams).",
    systemstate:
      "Windows only. Restores registry, boot state, Active Directory and SYSVOL from a system state snapshot, replacing the current state of the server. It does not restore user data or programs. It needs a reboot, which RMM does not do for you.",
    server:
      "Restores the whole server (files plus image) from this snapshot to the target you choose. What is destroyed depends on the target: see the info on each target. The copy's RMM and Mesh agents are switched off so it cannot check in as the original.",
  },
  target: {
    "agent-original":
      "Writes every file of the snapshot over the live server. It cannot be undone and files changed since the backup are lost. It cannot rebuild a server that is down: use Proxmox or AWS for that.",
    "agent-other":
      "Restores onto another agent of the same operating system. Either into a new folder (nothing overwritten), or over the originals, which also replaces its network, name and fstab settings. The target keeps its own RMM identity.",
    proxmox:
      "Creates a new empty VM in the host's restore id range (9920–9939 by default, name rmmr-…), rebuilds the server on it and leaves it stopped. Nothing existing is overwritten. The VM is destroyed if the restore fails.",
    aws: "A helper instance rebuilds the server on a new EBS volume, which becomes an image and a new instance (Windows uses import-image). It costs money while it runs and never touches an existing instance. Superuser only.",
  },
  confirmHost:
    "Type the hostname of the machine that will be changed, exactly. It stops a restore from hitting the wrong server.",
  authoritative:
    "Marks the restored SYSVOL as authoritative so it replicates to the other domain controllers and overwrites theirs. Leave it off unless you are recovering the only good copy.",
  vmid: "The Proxmox VM id for the restored copy. Leave blank to use the first free id in the host's restore range; an id outside the range is refused.",
  keepVm:
    "Leaves the restored machine in place after a successful restore. Off removes it again. A failed restore is always cleaned up.",
  isolation: {
    none: "The guest uses the host's normal network. Only for data restores that cannot do harm; refused for restored copies of whole servers.",
    "no-network":
      "The guest can reach nothing: no route out. The guest agent channel is the only way in. The safest choice.",
    rule: "The guest can reach only what the chosen isolation rule allows: listed IPs/CIDRs, hostnames and ports (default DNS 53 and HTTPS 443).",
  },
  isolationRule:
    "A named allow list of IPs/CIDRs, hostnames (resolved at run time) and ports. The runner builds the isolated bridge and firewall on the Proxmox host itself; nothing to prepare by hand.",
  ai: 'An AI reads the probe output and the evidence the template allows and writes findings. It is advisory only: it never makes a run pass or fail. If "required" is on, a run that would be OK becomes a warning when the AI does not answer healthy.',
  sampleFiles:
    "How many files of the restored data are read and checked against the backup to prove they are intact (default 20).",
  sampleMaxMb:
    "The largest single file (in MB) that is picked as a sample, so the check stays quick (default 200).",
  maxRestoreGb:
    "The most data one validation may restore. It is reserved against the Proxmox host's disk quota; a run that would exceed the quota is refused.",
};

// options + their explainer text ({label, value, info})
export function withInfo(options, texts) {
  return options.map((o) => ({ ...o, info: texts[o.value] || "" }));
}

// One list entry per option, for the info next to a select's label
export function optionsInfo(options) {
  return `<ul>${options
    .filter((o) => o.info)
    .map((o) => `<li><b>${o.label}</b>: ${o.info}</li>`)
    .join("")}</ul>`;
}

// live progress helpers
export function humanSpeed(bytesPerSecond) {
  if (
    bytesPerSecond == null ||
    !isFinite(bytesPerSecond) ||
    bytesPerSecond <= 0
  )
    return "";
  return `${humanBytes(bytesPerSecond)}/s`;
}
export function etaText(seconds) {
  if (seconds == null || !isFinite(seconds) || seconds < 0) return "";
  const s = Math.round(seconds);
  if (s < 60) return `${s} s`;
  if (s < 3600)
    return `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, "0")} s`;
  return `${Math.floor(s / 3600)} h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")} min`;
}
export function secondsAgoText(s) {
  if (s == null) return "";
  return s < 2 ? "just now" : `${Math.round(s)} s ago`;
}
// the progress fields of a run row / stream event -> what the UI shows
export function progressView(p) {
  if (!p) return null;
  const pct =
    p.progress_pct == null ? null : Math.min(100, Math.max(0, p.progress_pct));
  return {
    action: p.current_action || "",
    pct,
    done: p.progress_bytes_done,
    total: p.progress_bytes_total,
    eta: p.progress_eta_seconds,
    files: p.progress_files_done,
    speed: p.progress_speed_bps,
    avg: p.progress_avg_bps,
    target: p.progress_target || "",
    age: p.log_age_seconds,
    stalled: !!p.stalled,
  };
}
