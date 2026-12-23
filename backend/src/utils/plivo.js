const crypto = require('crypto');
const dns = require('dns').promises;
const net = require('net');

function getPlivoConfig() {
  return {
    authId: (process.env.PLIVO_AUTH_ID || '').trim(),
    authToken: (process.env.PLIVO_AUTH_TOKEN || '').trim(),
    endpointUsername: (process.env.PLIVO_ENDPOINT_USERNAME || '').trim(),
    applicationId: (process.env.PLIVO_APPLICATION_ID || '').trim(),
    defaultCallerId: (process.env.PLIVO_DEFAULT_CALLER_ID || '').trim(),
    webhookBaseUrl: (process.env.PLIVO_WEBHOOK_BASE_URL || '').trim().replace(/\/+$/, ''),
  };
}

function isPlivoConfigured(config = getPlivoConfig()) {
  return Boolean(config.authId && config.authToken);
}

function getBasicAuthHeader(config = getPlivoConfig()) {
  if (!config.authId || !config.authToken) return null;
  return `Basic ${Buffer.from(`${config.authId}:${config.authToken}`).toString('base64')}`;
}

async function resolvePlivoEndpoint(config = getPlivoConfig()) {
  if (config.endpointUsername) {
    return { username: config.endpointUsername, appId: config.applicationId || null };
  }

  const authHeader = getBasicAuthHeader(config);
  if (!authHeader) return null;

  const response = await fetch(
    `https://api.plivo.com/v1/Account/${encodeURIComponent(config.authId)}/Endpoint/?limit=20`,
    {
      headers: {
        Authorization: authHeader,
        Accept: 'application/json',
      },
    }
  );
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload.error || 'Unable to list Plivo endpoints.');
  }

  const endpoint = (payload.objects || []).find((item) => item?.username);
  if (endpoint) {
    const applicationMatch = String(endpoint.application || '').match(/\/Application\/([^/]+)\/?$/i);
    return {
      username: String(endpoint.username),
      appId: config.applicationId || applicationMatch?.[1] || null,
    };
  }

  let appId = config.applicationId || null;
  if (!appId) {
    const appResponse = await fetch(
      `https://api.plivo.com/v1/Account/${encodeURIComponent(config.authId)}/Application/?limit=20`,
      {
        headers: {
          Authorization: authHeader,
          Accept: 'application/json',
        },
      }
    );
    const appPayload = await appResponse.json().catch(() => ({}));
    if (!appResponse.ok) {
      throw new Error(appPayload.error || 'Unable to list Plivo applications.');
    }
    const answerApp = (appPayload.objects || []).find((item) =>
      String(item?.answer_url || '').includes('/api/plivo/answer')
    );
    appId = answerApp?.app_id ? String(answerApp.app_id) : null;
  }
  if (!appId) return null;

  const username = `telecrm${crypto.randomBytes(5).toString('hex')}`;
  const password = `Tc!${crypto.randomBytes(18).toString('base64url')}9a`;
  const createResponse = await fetch(
    `https://api.plivo.com/v1/Account/${encodeURIComponent(config.authId)}/Endpoint/`,
    {
      method: 'POST',
      headers: {
        Authorization: authHeader,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        username,
        password,
        alias: 'TeleCRM-Browser-Phone',
        app_id: appId,
      }),
    }
  );
  const createPayload = await createResponse.json().catch(() => ({}));
  if (!createResponse.ok || !createPayload.username) {
    const createError =
      typeof createPayload.error === 'string'
        ? createPayload.error
        : JSON.stringify(createPayload.error || {});
    throw new Error(createError || 'Unable to create Plivo browser endpoint.');
  }

  return {
    username: String(createPayload.username),
    appId,
  };
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function normalizeAnswerDestination(raw) {
  const value = String(raw || '').trim();
  if (!value) return '';
  if (/^sip:/i.test(value)) {
    const user = value.replace(/^sip:/i, '').split('@')[0].split(';')[0].trim();
    if (/^\+?\d{7,15}$/.test(user)) {
      return user.startsWith('+') ? user : `+${user}`;
    }
    return value;
  }
  const digits = value.replace(/\D/g, '');
  return /^\d{7,15}$/.test(digits) ? `+${digits}` : value;
}

function buildAnswerXml({ to, callerId, leadId, customerPhone, callbackUrl, direction }) {
  const callback = new URL(callbackUrl);
  callback.searchParams.set('lead_id', leadId);
  callback.searchParams.set('customer_phone', customerPhone.replace(/\D/g, '').slice(0, 15));
  callback.searchParams.set('direction', direction);

  const lines = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<Response>',
    `  <Record startOnDialAnswer="true" recordSession="true" redirect="false" fileFormat="mp3" recordChannelType="single" callbackUrl="${escapeXml(callback.toString())}" callbackMethod="POST" />`,
  ];

  if (to) {
    const callerAttr = callerId ? ` callerId="${escapeXml(callerId)}"` : '';
    lines.push(`  <Dial${callerAttr}>`);
    lines.push(`    <Number>${escapeXml(to)}</Number>`);
    lines.push('  </Dial>');
  } else {
    lines.push('  <Speak>No destination number was provided.</Speak>');
  }

  lines.push('</Response>');
  return lines.join('\n');
}

function timingSafeEqual(a, b) {
  const left = Buffer.from(String(a || '').trim());
  const right = Buffer.from(String(b || '').trim());
  return left.length > 0 && left.length === right.length && crypto.timingSafeEqual(left, right);
}

function sortedPostParams(params) {
  return Object.keys(params)
    .sort()
    .map((key) => {
      const value = params[key];
      if (Array.isArray(value)) {
        return value.map(String).sort().map((item) => `${key}${item}`).join('');
      }
      return `${key}${value == null ? '' : String(value)}`;
    })
    .join('');
}

function canonicalUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    const grouped = new Map();
    for (const [key, value] of parsed.searchParams.entries()) {
      const values = grouped.get(key) || [];
      values.push(value);
      grouped.set(key, values);
    }
    const query = [...grouped.keys()].sort().flatMap((key) =>
      (grouped.get(key) || []).sort().map((value) => `${key}=${value}`)
    );
    return `${parsed.protocol}//${parsed.host}${parsed.pathname}${query.length ? `?${query.join('&')}` : ''}`;
  } catch {
    return rawUrl;
  }
}

function computeV3Signature(method, fullUrl, nonce, authToken, postParams) {
  let base = canonicalUrl(fullUrl);
  if (method.toUpperCase() === 'POST') {
    const params = sortedPostParams(postParams);
    if (params) base += base.includes('?') ? `.${params}` : params;
  }
  return crypto.createHmac('sha256', authToken).update(`${base}.${nonce}`).digest('base64');
}

function verifyWebhookSignature({ method, fullUrl, body, signatureV3, nonceV3, signatureV2, nonceV2, authToken }) {
  if (!authToken) return false;

  if (signatureV3 && nonceV3) {
    const expected = computeV3Signature(method, fullUrl, nonceV3, authToken, body);
    return signatureV3.split(',').some((candidate) => timingSafeEqual(candidate, expected));
  }

  if (signatureV2 && nonceV2) {
    try {
      const parsed = new URL(fullUrl);
      const base = `${parsed.protocol}//${parsed.host}${parsed.pathname}`;
      const expected = crypto.createHmac('sha256', authToken).update(`${base}${nonceV2}`).digest('base64');
      return timingSafeEqual(signatureV2, expected);
    } catch {
      return false;
    }
  }

  return false;
}

function pickCaseInsensitive(source, keys) {
  const map = new Map(Object.keys(source || {}).map((key) => [key.toLowerCase(), source[key]]));
  for (const key of keys) {
    const value = map.get(key.toLowerCase());
    if (value !== undefined && value !== null && String(value).trim()) return String(value).trim();
  }
  return '';
}

function parseRecordingPayload(body, query) {
  const source = { ...(body || {}), ...(query || {}) };
  const recordingId = pickCaseInsensitive(source, ['RecordingID', 'RecordingId', 'recording_id']);
  const recordingUrl = pickCaseInsensitive(source, ['RecordingUrl', 'RecordUrl', 'recording_url']);
  if (!recordingId || !recordingUrl) {
    return { ok: false, error: 'Recording ID and Recording URL are required.' };
  }

  const rawStatus = pickCaseInsensitive(source, ['RecordingStatus', 'recording_status']).toLowerCase();
  let recordingStatus = 'completed';
  if (rawStatus.includes('record') && !rawStatus.includes('complete')) recordingStatus = 'recording';
  else if (rawStatus.includes('process') || rawStatus.includes('pending')) recordingStatus = 'processing';
  else if (rawStatus.includes('fail')) recordingStatus = 'failed';

  const durationMs = Number(pickCaseInsensitive(source, ['RecordingDurationMs', 'recording_duration_ms'])) || 0;
  const durationSeconds = Number(pickCaseInsensitive(source, ['RecordingDuration', 'recording_duration'])) || 0;
  const rawFormat = pickCaseInsensitive(source, ['RecordingFormat', 'file_format']).toLowerCase();
  const rawStartMs = Number(pickCaseInsensitive(source, ['RecordingStartMs', 'recording_start_ms'])) || 0;
  const rawStartTime = pickCaseInsensitive(source, ['RecordingStartTime', 'recording_start_time']);
  let recordedAt = new Date();
  if (rawStartMs) {
    const date = new Date(rawStartMs);
    if (!Number.isNaN(date.getTime())) recordedAt = date;
  } else if (rawStartTime) {
    const date = new Date(rawStartTime);
    if (!Number.isNaN(date.getTime())) recordedAt = date;
  }

  return {
    ok: true,
    data: {
      recordingId,
      recordingUrl,
      callUuid: pickCaseInsensitive(source, ['CallUUID', 'CallUuid', 'call_uuid']),
      durationSeconds: durationMs ? Math.round(durationMs / 1000) : durationSeconds,
      durationMs,
      recordingStatus,
      format: rawFormat === 'wav' ? 'wav' : 'mp3',
      recordedAt,
      customerPhone: pickCaseInsensitive(source, ['CustomerPhone', 'customer_phone']),
      fromNumber: pickCaseInsensitive(source, ['From', 'from_number']),
      toNumber: pickCaseInsensitive(source, ['To', 'to_number']),
      direction: pickCaseInsensitive(source, ['Direction', 'direction']).toLowerCase() === 'inbound' ? 'inbound' : 'outbound',
    },
  };
}

function isPrivateIp(ip) {
  const value = ip.trim().toLowerCase();
  if (value.startsWith('::ffff:')) return isPrivateIp(value.slice(7));
  if (net.isIP(value) === 4) {
    const [a, b] = value.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  if (net.isIP(value) === 6) {
    return value === '::' || value === '::1' || value.startsWith('fc') ||
      value.startsWith('fd') || value.startsWith('fe8') || value.startsWith('fe9') ||
      value.startsWith('fea') || value.startsWith('feb') || value.startsWith('ff');
  }
  return true;
}

async function validateMediaUrl(rawUrl, requirePlivoHost) {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new Error('Invalid recording URL.');
  }
  if (parsed.protocol !== 'https:' || parsed.username || parsed.password || (parsed.port && parsed.port !== '443')) {
    throw new Error('Recording URL must use HTTPS without embedded credentials.');
  }
  if (requirePlivoHost && !(/(^|\.)plivo\.com$/i.test(parsed.hostname))) {
    throw new Error('Recording URL host is not allowed.');
  }
  if (net.isIP(parsed.hostname)) throw new Error('Direct IP recording URLs are not allowed.');
  const records = await dns.lookup(parsed.hostname, { all: true });
  if (!records.length || records.some((record) => isPrivateIp(record.address))) {
    throw new Error('Recording URL resolved to a restricted network.');
  }
  return parsed;
}

async function fetchPlivoMedia(rawUrl, { rangeHeader, timeoutMs = 15000, config = getPlivoConfig() } = {}) {
  let currentUrl = rawUrl;
  let requirePlivoHost = true;
  const authHeader = getBasicAuthHeader(config);

  for (let hop = 0; hop <= 3; hop += 1) {
    const parsed = await validateMediaUrl(currentUrl, requirePlivoHost);
    const headers = new Headers();
    headers.set('Accept', 'audio/*,application/octet-stream');
    if (authHeader && /(^|\.)plivo\.com$/i.test(parsed.hostname)) headers.set('Authorization', authHeader);
    if (rangeHeader && /^bytes=\d*-\d*(,\s*\d*-\d*)*$/.test(rangeHeader)) headers.set('Range', rangeHeader);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    let response;
    try {
      response = await fetch(parsed.toString(), {
        method: 'GET',
        headers,
        redirect: 'manual',
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }

    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get('location');
      if (!location || hop === 3) throw new Error('Recording URL redirect chain is invalid.');
      await response.body?.cancel().catch(() => undefined);
      currentUrl = new URL(location, parsed).toString();
      requirePlivoHost = false;
      continue;
    }
    return response;
  }
  throw new Error('Recording URL redirect chain exceeded the limit.');
}

module.exports = {
  getPlivoConfig,
  isPlivoConfigured,
  getBasicAuthHeader,
  resolvePlivoEndpoint,
  escapeXml,
  normalizeAnswerDestination,
  buildAnswerXml,
  verifyWebhookSignature,
  pickCaseInsensitive,
  parseRecordingPayload,
  fetchPlivoMedia,
};
