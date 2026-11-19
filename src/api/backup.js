import axios from "axios";

const baseUrl = "/backup";

export async function fetchBackupSummary(params = {}) {
  const { data } = await axios.get(`${baseUrl}/summary/`, { params });
  return data;
}

export async function fetchBackupRuns(params = {}) {
  const { data } = await axios.get(`${baseUrl}/runs/`, { params });
  return data;
}

export async function fetchBackupPolicies(params = {}) {
  const { data } = await axios.get(`${baseUrl}/policies/`, { params });
  return data;
}

export async function fetchBackupStorage(params = {}) {
  const { data } = await axios.get(`${baseUrl}/storage/`, { params });
  return data;
}
