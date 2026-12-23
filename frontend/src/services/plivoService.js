import api from './api';

export async function getPlivoConfig() {
  const res = await api.get('/plivo/config');
  return res.data;
}

export async function requestPlivoBrowserToken() {
  const res = await api.post('/plivo/token');
  return res.data;
}

export async function listLeadRecordings(leadId) {
  const res = await api.get(`/plivo/leads/${leadId}/recordings`);
  return res.data.recordings || [];
}

export async function requestLeadRecordingPlayback(leadId, recordingId, disposition = 'inline') {
  const res = await api.post(
    `/plivo/leads/${leadId}/recordings/${encodeURIComponent(recordingId)}/playback-token`,
    { disposition }
  );
  return res.data;
}
