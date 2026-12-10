import axios from "axios";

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

export async function fetchBackupRunLog(id) {
  const { data } = await axios.get(`${baseUrl}/runs/${id}/log/`);
  return data;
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

export async function fetchBackupBrowse(id, params = {}) {
  const { data } = await axios.get(`${baseUrl}/browse/${id}/`, { params });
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

export async function fetchBackupRestoreLog(id) {
  const { data } = await axios.get(`${baseUrl}/restores/${id}/log/`);
  return data;
}

export async function cancelBackupRestore(id) {
  const { data } = await axios.post(`${baseUrl}/restores/${id}/cancel/`);
  return data;
}
