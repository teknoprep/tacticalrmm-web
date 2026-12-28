import axios from "axios";
import { getBaseUrl } from "@/boot/axios";
import { useAuthStore } from "@/stores/auth";

const baseUrl = "/backup";

export async function fetchBackupSummary(params = {}) {
  const { data } = await axios.get(`${baseUrl}/summary/`, { params });
  return data;
}

// runs (History tab) + run now
export async function fetchBackupRuns(params = {}) {
  const { data } = await axios.get(`${baseUrl}/runs/`, { params });
  return data;
}

export async function runBackupNow(policy, agentIds) {
  const { data } = await axios.post(`${baseUrl}/runs/`, {
    policy,
    agent_ids: agentIds,
  });
  return data;
}

export async function cancelBackupRun(id) {
  const { data } = await axios.post(`${baseUrl}/runs/${id}/cancel/`);
  return data;
}

// Without `offset`: the whole log (old behaviour). With it: { offset, chunk, eof, status, summary }
// holding only the bytes after `offset` (live log polling; errors are not toasted, the poller retries).
export async function fetchBackupRunLog(id, offset) {
  if (offset === undefined) {
    const { data } = await axios.get(`${baseUrl}/runs/${id}/log/`);
    return data;
  }
  const { data } = await axios.get(`${baseUrl}/runs/${id}/log/`, {
    params: { offset },
    skipGlobalErrorNotify: true,
  });
  return data;
}

export const ACTIVE_STATUSES = ["pending", "dispatched", "running"];

// Live log over server-sent events. EventSource cannot send the Authorization header, so this is fetch()
// plus a small parser. Events: log {offset, chunk}, progress {...fields}, done {status, message, offset},
// reconnect {offset}; ": keepalive" comments are ignored. Resolves with "done" when the run ended and with
// "ended" when the server closed the stream first (the caller reconnects from its last offset);
// rejects (error.status set for HTTP errors) when the stream could not be read. Abort with `signal`.
export async function streamBackupRunLog(id, offset, handlers, signal) {
  const auth = useAuthStore();
  const resp = await fetch(
    `${getBaseUrl()}${baseUrl}/runs/${id}/log/stream/?offset=${encodeURIComponent(offset)}`,
    {
      headers: {
        Authorization: `Token ${auth.token}`,
        Accept: "text/event-stream",
      },
      credentials: "include",
      cache: "no-store",
      signal,
    },
  );
  if (!resp.ok || !resp.body) {
    const err = new Error(`live log stream failed (${resp.status})`);
    err.status = resp.status;
    throw err;
  }
  const reader = resp.body.getReader();
  const decoder = new TextDecoder("utf-8");
  let buf = "";
  let outcome = "ended";
  const dispatch = (block) => {
    let name = "message";
    const data = [];
    for (const line of block.split("\n")) {
      if (line.startsWith("event:")) name = line.slice(6).trim();
      else if (line.startsWith("data:"))
        data.push(line.slice(5).replace(/^ /, ""));
    }
    if (!data.length) return;
    let payload;
    try {
      payload = JSON.parse(data.join("\n"));
    } catch (e) {
      return;
    }
    if (name === "log") handlers.onLog?.(payload);
    else if (name === "progress") handlers.onProgress?.(payload);
    else if (name === "done") {
      outcome = "done";
      handlers.onDone?.(payload);
    }
  };
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      buf = buf.replace(/\r\n/g, "\n");
      let i;
      while ((i = buf.indexOf("\n\n")) >= 0) {
        dispatch(buf.slice(0, i));
        buf = buf.slice(i + 2);
      }
      if (outcome === "done") break;
    }
  } finally {
    try {
      await reader.cancel();
    } catch (e) {
      /* already closed */
    }
  }
  return outcome;
}

// jobs ("policies" in the API)
export async function fetchBackupPolicies(params = {}) {
  const { data } = await axios.get(`${baseUrl}/policies/`, { params });
  return data;
}

export async function saveBackupPolicy(payload) {
  const { data } = payload.id
    ? await axios.put(`${baseUrl}/policies/${payload.id}/`, payload)
    : await axios.post(`${baseUrl}/policies/`, payload);
  return data;
}

export async function deleteBackupPolicy(id) {
  const { data } = await axios.delete(`${baseUrl}/policies/${id}/`);
  return data;
}

// locations ("storage" in the API)
export async function fetchBackupStorage(params = {}) {
  const { data } = await axios.get(`${baseUrl}/storage/`, { params });
  return data;
}

export async function saveBackupStorage(payload) {
  const { data } = payload.id
    ? await axios.put(`${baseUrl}/storage/${payload.id}/`, payload)
    : await axios.post(`${baseUrl}/storage/`, payload);
  return data;
}

export async function deleteBackupStorage(id) {
  const { data } = await axios.delete(`${baseUrl}/storage/${id}/`);
  return data;
}

// hosts
export async function fetchBackupPolicy(id) {
  const { data } = await axios.get(`${baseUrl}/policies/${id}/`);
  return data;
}

export async function fetchBackupHosts(params = {}) {
  const { data } = await axios.get(`${baseUrl}/hosts/`, { params });
  return data;
}

export async function saveBackupHostJobs(agentId, jobIds) {
  const { data } = await axios.put(`${baseUrl}/hosts/${agentId}/`, {
    jobs: jobIds,
  });
  return data;
}

// per-host overrides of a job (null field = inherit the job's value)
export async function fetchBackupHostOverride(policyId, agentId) {
  const { data } = await axios.get(
    `${baseUrl}/policies/${policyId}/hosts/${agentId}/override/`,
  );
  return data;
}

export async function saveBackupHostOverride(policyId, agentId, payload) {
  const { data } = await axios.put(
    `${baseUrl}/policies/${policyId}/hosts/${agentId}/override/`,
    payload,
  );
  return data;
}

export async function deleteBackupHostOverride(policyId, agentId) {
  const { data } = await axios.delete(
    `${baseUrl}/policies/${policyId}/hosts/${agentId}/override/`,
  );
  return data;
}

// removable / network media: live discovery on a host ("Scan now") and the cached last scan
export async function scanBackupMedia(host) {
  const { data } = await axios.post(`${baseUrl}/media/scan/`, { host });
  return data;
}

// polled while a scan runs: errors are not toasted, the poller retries
export async function fetchBackupMediaScan(id) {
  const { data } = await axios.get(`${baseUrl}/media/${id}/`, {
    skipGlobalErrorNotify: true,
  });
  return data;
}

// { latest: {id, results, scanned_at} | null, scans: [...] } for one host (agent_id or numeric id)
export async function fetchBackupMediaScans(host) {
  const { data } = await axios.get(`${baseUrl}/media/`, {
    params: { host },
    skipGlobalErrorNotify: true,
  });
  return data;
}

// reporting
export async function fetchBackupReport(params = {}) {
  const { data } = await axios.get(`${baseUrl}/report/`, { params });
  return data;
}

export async function downloadBackupReportCsv(params = {}) {
  const { data } = await axios.get(`${baseUrl}/report/`, {
    params: { ...params, as: "csv" },
    responseType: "blob",
  });
  return data;
}

// email reports / alerts
export async function fetchBackupNotify(params = {}) {
  const { data } = await axios.get(`${baseUrl}/notify/`, { params });
  return data;
}

export async function saveBackupNotify(payload) {
  const { data } = payload.id
    ? await axios.put(`${baseUrl}/notify/${payload.id}/`, payload)
    : await axios.post(`${baseUrl}/notify/`, payload);
  return data;
}

export async function deleteBackupNotify(id) {
  const { data } = await axios.delete(`${baseUrl}/notify/${id}/`);
  return data;
}

export async function sendBackupNotify(id) {
  const { data } = await axios.post(`${baseUrl}/notify/${id}/send/`);
  return data;
}

// browse + restore
export async function browseBackupStorage(storageId, payload) {
  const { data } = await axios.post(
    `${baseUrl}/storage/${storageId}/browse/`,
    payload,
  );
  return data;
}

export async function fetchBackupStorageHosts(storageId) {
  const { data } = await axios.get(`${baseUrl}/storage/${storageId}/hosts/`);
  return data;
}

export async function fetchBackupBrowse(id, params = {}) {
  const { data } = await axios.get(`${baseUrl}/browse/${id}/`, { params });
  return data;
}

// browse inside a disk image (image sessions run on a Proxmox host)
export async function fetchImageSession(id) {
  const { data } = await axios.get(`${baseUrl}/image-sessions/${id}/`, {
    skipGlobalErrorNotify: true,
  });
  return data;
}

export async function keepAliveImageSession(id) {
  const { data } = await axios.post(
    `${baseUrl}/image-sessions/${id}/keep-alive/`,
    {},
    { skipGlobalErrorNotify: true },
  );
  return data;
}

export async function cancelImageSession(id) {
  const { data } = await axios.post(`${baseUrl}/image-sessions/${id}/cancel/`);
  return data;
}

// restore files picked inside a mounted image to a chosen agent and folder
export async function restoreImageFiles(payload) {
  const { data } = await axios.post(`${baseUrl}/restores/`, {
    kind: "imagefiles",
    ...payload,
  });
  return data;
}

export async function fetchBackupRestores(params = {}) {
  const { data } = await axios.get(`${baseUrl}/restores/`, { params });
  return data;
}

export async function createBackupRestore(payload) {
  const { data } = await axios.post(`${baseUrl}/restores/`, payload);
  return data;
}

export async function fetchBackupRestore(id) {
  const { data } = await axios.get(`${baseUrl}/restores/${id}/`);
  return data;
}

// Without `offset`: the whole log (old behaviour). With it: { offset, chunk, eof, status, summary }
// holding only the bytes after `offset` (live log polling; errors are not toasted, the poller retries).
export async function fetchBackupRestoreLog(id, offset) {
  if (offset === undefined) {
    const { data } = await axios.get(`${baseUrl}/restores/${id}/log/`);
    return data;
  }
  const { data } = await axios.get(`${baseUrl}/restores/${id}/log/`, {
    params: { offset },
    skipGlobalErrorNotify: true,
  });
  return data;
}

export async function cancelBackupRestore(id) {
  const { data } = await axios.post(`${baseUrl}/restores/${id}/cancel/`);
  return data;
}

// destroy a KEPT Proxmox VM / the tagged AWS resources of a whole-server restore (superuser; typed host name)
export async function destroyBackupRestore(id, confirm) {
  const { data } = await axios.post(`${baseUrl}/restores/${id}/destroy/`, {
    confirm,
  });
  return data;
}

// cloud accounts (superuser only). The keys are write-only: the API answers has_keys, never the keys.
export async function fetchCloudAccounts(params = {}) {
  const { data } = await axios.get(`${baseUrl}/cloud-accounts/`, {
    params,
    skipGlobalErrorNotify: true,
  });
  return data;
}

export async function saveCloudAccount(payload) {
  const { data } = payload.id
    ? await axios.patch(`${baseUrl}/cloud-accounts/${payload.id}/`, payload)
    : await axios.post(`${baseUrl}/cloud-accounts/`, payload);
  return data;
}

export async function deleteCloudAccount(id) {
  const { data } = await axios.delete(`${baseUrl}/cloud-accounts/${id}/`);
  return data;
}

// restore validation (temporary Proxmox VMs)
const vUrl = `${baseUrl}/validation`;

function saveOrCreate(path, payload) {
  return payload.id
    ? axios.patch(`${vUrl}/${path}/${payload.id}/`, payload)
    : axios.post(`${vUrl}/${path}/`, payload);
}

export async function fetchValidationHosts(params = {}) {
  const { data } = await axios.get(`${vUrl}/hosts/`, { params });
  return data;
}

export async function saveValidationHost(payload) {
  const { data } = await saveOrCreate("hosts", payload);
  return data;
}

// direct (SSH) hosts: runs `pveversion` over the saved SSH settings -> {ok, output, error, offered}
export async function testValidationHost(id) {
  const { data } = await axios.post(`${vUrl}/hosts/${id}/test/`);
  return data;
}

// builds the isolation bridge + firewall table on the host without a backup: -> the queued provision run
export async function provisionValidationHost(id, rule = null) {
  const { data } = await axios.post(
    `${vUrl}/hosts/${id}/provision/`,
    rule ? { rule } : {},
  );
  return data;
}

// isolation rules: named lists of the IPs / host names / ports a validation VM may reach
export async function fetchIsolationRules(params = {}) {
  const { data } = await axios.get(`${vUrl}/isolation-rules/`, { params });
  return data;
}

export async function saveIsolationRule(payload) {
  const { data } = await saveOrCreate("isolation-rules", payload);
  return data;
}

export async function deleteIsolationRule(id) {
  const { data } = await axios.delete(`${vUrl}/isolation-rules/${id}/`);
  return data;
}

export async function deleteValidationHost(id) {
  const { data } = await axios.delete(`${vUrl}/hosts/${id}/`);
  return data;
}

// AI validation templates (advisory AI judgement of the restored VM)
export async function fetchAiTemplates(params = {}) {
  const { data } = await axios.get(`${vUrl}/ai-templates/`, { params });
  return data;
}

export async function saveAiTemplate(payload) {
  const { data } = await saveOrCreate("ai-templates", payload);
  return data;
}

export async function deleteAiTemplate(id) {
  const { data } = await axios.delete(`${vUrl}/ai-templates/${id}/`);
  return data;
}

// queue the AI evaluation of a finished run again (picked up by the scheduler tick)
export async function rerunValidationAi(id) {
  const { data } = await axios.post(`${vUrl}/runs/${id}/ai/`);
  return data;
}

export async function fetchValidationTemplates(params = {}) {
  const { data } = await axios.get(`${vUrl}/templates/`, { params });
  return data;
}

export async function saveValidationTemplate(payload) {
  const { data } = await saveOrCreate("templates", payload);
  return data;
}

export async function deleteValidationTemplate(id) {
  const { data } = await axios.delete(`${vUrl}/templates/${id}/`);
  return data;
}

export async function fetchValidationSchedules(params = {}) {
  const { data } = await axios.get(`${vUrl}/schedules/`, { params });
  return data;
}

export async function saveValidationSchedule(payload) {
  const { data } = await saveOrCreate("schedules", payload);
  return data;
}

export async function deleteValidationSchedule(id) {
  const { data } = await axios.delete(`${vUrl}/schedules/${id}/`);
  return data;
}

export async function runValidationNow(id) {
  const { data } = await axios.post(`${vUrl}/schedules/${id}/run/`);
  return data;
}

export async function fetchValidationRuns(params = {}) {
  const { data } = await axios.get(`${vUrl}/runs/`, { params });
  return data;
}

export async function fetchValidationRun(id) {
  const { data } = await axios.get(`${vUrl}/runs/${id}/`);
  return data;
}

// Without `offset`: the whole log (old behaviour). With it: { offset, chunk, eof, status, summary }
// holding only the bytes after `offset` (live log polling; errors are not toasted, the poller retries).
export async function fetchValidationRunLog(id, offset) {
  if (offset === undefined) {
    const { data } = await axios.get(`${vUrl}/runs/${id}/log/`);
    return data;
  }
  const { data } = await axios.get(`${vUrl}/runs/${id}/log/`, {
    params: { offset },
    skipGlobalErrorNotify: true,
  });
  return data;
}

export async function cancelValidationRun(id) {
  const { data } = await axios.post(`${vUrl}/runs/${id}/cancel/`);
  return data;
}
