// Security scans API. Mirrors the Backup tab: everything is filtered by the dashboard's
// selected client/site (params { client } or { site }).
import axios from "axios";

const base = "/security";
const get = (url, params) => axios.get(`${base}${url}`, { params }).then((r) => r.data);

export const fetchSecurityOverview = (params) => get("/overview/", params);
export const fetchSecuritySites = (params) => get("/sites/", params);
export const fetchRanges = (params) => get("/ranges/", params);
export const fetchHostAgents = (params) => get("/host-agents/", params);

export const fetchPlans = (params) => get("/plans/", params);
export const fetchPlan = (id) => get(`/plans/${id}/`);
export const createPlan = (body) => axios.post(`${base}/plans/`, body).then((r) => r.data);
export const updatePlan = (id, body) => axios.put(`${base}/plans/${id}/`, body).then((r) => r.data);
export const deletePlan = (id) => axios.delete(`${base}/plans/${id}/`).then((r) => r.data);
export const duplicatePlan = (id) => axios.post(`${base}/plans/${id}/duplicate/`).then((r) => r.data);
export const runPlan = (id, stepId = null) =>
  axios.post(`${base}/plans/${id}/run/`, stepId ? { step_id: stepId } : {}).then((r) => r.data);

export const fetchFindings = (params) => get("/findings/", params);
export const updateFindingStatus = (id, status) =>
  axios.patch(`${base}/findings/${id}/`, { status }).then((r) => r.data);

export const fetchRuns = (params) => get("/runs/", params);
export const fetchRun = (id) => get(`/scans/${id}/`);

export const saveScope = (payload) => axios.post(`${base}/scope/`, payload).then((r) => r.data);

export const getAiModels = () => get("/ai/models/");
export const buildAiPrompt = (goal, provider = "", model_id = "") =>
  axios.post(`${base}/ai/prompt/`, { goal, provider, model_id }).then((r) => r.data);
export const getRelay = () => get("/ai/relay/");

export const getCveSources = () => get("/cve-sources/");
export const addCveSource = (payload) => axios.post(`${base}/cve-sources/`, payload).then((r) => r.data);
export const deleteCveSource = (id) => axios.delete(`${base}/cve-sources/${id}/`).then((r) => r.data);
export const searchKev = (q) => get("/cve/search/", { q });

// Queued runs (security worker) and reports
export const queuePlan = (id, stepId = null) =>
  axios.post(`${base}/plans/${id}/queue/`, stepId ? { step_id: stepId } : {}).then((r) => r.data);
export const fetchPlanRuns = (params) => get("/plan-runs/", params);
export const fetchPlanRun = (runId) => get(`/plan-runs/${runId}/`);
export const cancelPlanRun = (runId) => axios.post(`${base}/plan-runs/${runId}/cancel/`).then((r) => r.data);

export const fetchReports = (params) => get("/reports/", params);
export const fetchReport = (id) => get(`/reports/${id}/`);
export const fetchReportText = (id) =>
  axios.get(`${base}/reports/${id}/text/`, { responseType: "text", transformResponse: (d) => d }).then((r) => r.data);
export const downloadReportMarkdown = (id) =>
  axios.get(`${base}/reports/${id}/markdown/`, { responseType: "blob" }).then((r) => {
    const url = URL.createObjectURL(new Blob([r.data], { type: "text/markdown" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `security-report-${id}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

// Talk-to-it scan chat
const chatPost = (url, body) =>
  axios
    .post(`${base}${url}`, body)
    .then((r) => r.data)
    .catch((e) => {
      const d = e && e.response && e.response.data;
      const msg = d && (d.error || d.detail);
      throw new Error(msg || (e && e.message) || "The request failed");
    });

export const chatScan = (siteId, message, clientId) =>
  chatPost("/chat/", { site_id: siteId || null, client_id: clientId || null, message });
export const fetchChatRun = (runId) =>
  axios
    .get(`${base}/chat/run/${runId}/`)
    .then((r) => r.data)
    .catch((e) => {
      const d = e && e.response && e.response.data;
      throw new Error((d && d.error) || (e && e.message) || "The request failed");
    });
export const chatAnswer = (runId, question) => chatPost("/chat/answer/", { run_id: runId, question });
