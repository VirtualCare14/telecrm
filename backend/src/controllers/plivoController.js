const mongoose = require('mongoose');
const jwt = require('jsonwebtoken');
const { Readable } = require('stream');
const { pipeline } = require('stream/promises');
const Lead = require('../models/Lead');
const CallRecording = require('../models/CallRecording');
const { canAccessLead } = require('../utils/leadPermissions');
const {
  getPlivoConfig,
  isPlivoConfigured,
  getBasicAuthHeader,
  resolvePlivoEndpoint,
  normalizeAnswerDestination,
  buildAnswerXml,
  verifyWebhookSignature,
  pickCaseInsensitive,
  parseRecordingPayload,
  fetchPlivoMedia,
} = require('../utils/plivo');

function getRequestOrigin(req) {
  const protoHeader = req.headers['x-forwarded-proto'];
  const proto = Array.isArray(protoHeader)
    ? protoHeader[0]
    : (protoHeader || req.protocol || 'http').split(',')[0].trim();
  const hostHeader = req.headers['x-forwarded-host'] || req.headers.host;
  const host = Array.isArray(hostHeader) ? hostHeader[0] : hostHeader || 'localhost';
  return `${proto}://${host}`;
}

function getWebhookBase(req) {
  const config = getPlivoConfig();
  return config.webhookBaseUrl || getRequestOrigin(req);
}

async function getAccessibleLead(req, leadId) {
  if (!mongoose.Types.ObjectId.isValid(leadId)) return null;
  const lead = await Lead.findById(leadId);
  if (!lead) return null;
  const allowed = await canAccessLead(lead, req.userId, req.userRole, req.agentRole);
  return allowed ? lead : null;
}

exports.getConfig = (req, res) => {
  const config = getPlivoConfig();
  res.json({
    configured: isPlivoConfigured(config),
    endpointUsername: config.endpointUsername,
    applicationId: config.applicationId,
    defaultCallerId: config.defaultCallerId,
    webhookBaseUrl: config.webhookBaseUrl,
  });
};

exports.issueBrowserToken = async (req, res, next) => {
  try {
    const config = getPlivoConfig();
    const authHeader = getBasicAuthHeader(config);
    if (!isPlivoConfigured(config) || !authHeader) {
      return res.status(400).json({ message: 'Plivo Auth ID and Auth Token are not configured.' });
    }

    const endpoint = await resolvePlivoEndpoint(config);
    if (!endpoint) {
      return res.status(400).json({
        message: 'No Plivo browser endpoint found. Create one in Plivo Console or set PLIVO_ENDPOINT_USERNAME.',
      });
    }

    const now = Math.floor(Date.now() / 1000);
    const ttl = 3600;
    const body = {
      iss: config.authId,
      sub: endpoint.username,
      exp: now + ttl,
      per: { voice: { incoming_allow: true, outgoing_allow: true } },
    };
    if (endpoint.appId) body.app = endpoint.appId;

    const response = await fetch(
      `https://api.plivo.com/v1/Account/${encodeURIComponent(config.authId)}/JWT/Token/`,
      {
        method: 'POST',
        headers: {
          Authorization: authHeader,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(body),
      }
    );
    const payload = await response.json().catch(() => ({}));
    if (!response.ok || typeof payload.token !== 'string') {
      return res.status(502).json({ message: payload.error || 'Unable to issue Plivo browser token.' });
    }

    res.json({ token: payload.token, username: endpoint.username, expiresAt: new Date((now + ttl) * 1000).toISOString() });
  } catch (err) {
    next(err);
  }
};

exports.answer = async (req, res, next) => {
  const config = getPlivoConfig();
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  const query = req.query && typeof req.query === 'object' ? req.query : {};
  const leadId = String(query.lead_id || pickCaseInsensitive(body, ['X-PH-LeadId']) || '').trim();
  const rawTo = String(query.to || pickCaseInsensitive(body, ['To']) || '').trim();
  const to = normalizeAnswerDestination(rawTo);
  const rawCaller = String(query.from || pickCaseInsensitive(body, ['X-PH-CallerId']) || '').trim();
  const callerId = /^sip:/i.test(rawCaller) ? config.defaultCallerId : (rawCaller || config.defaultCallerId);
  const customerPhone = String(
    query.customer_phone || pickCaseInsensitive(body, ['X-PH-CustomerPhone']) || to
  ).trim();
  const direction = String(query.direction || pickCaseInsensitive(body, ['X-PH-Direction']) || 'outbound').toLowerCase();
  const callbackUrl = `${getWebhookBase(req)}/api/plivo/webhook/recording`;

  if (!leadId || !mongoose.Types.ObjectId.isValid(leadId)) {
    return res.status(400).set('Content-Type', 'application/xml').send(
      '<?xml version="1.0" encoding="UTF-8"?><Response><Speak>Invalid lead context.</Speak></Response>'
    );
  }

  try {
    const leadExists = await Lead.exists({ _id: leadId });
    if (!leadExists) {
      return res.status(400).set('Content-Type', 'application/xml').send(
        '<?xml version="1.0" encoding="UTF-8"?><Response><Speak>Lead context was not found.</Speak></Response>'
      );
    }
    const xml = buildAnswerXml({
      to,
      callerId,
      leadId,
      customerPhone,
      callbackUrl,
      direction: direction === 'inbound' ? 'inbound' : 'outbound',
    });
    res.set('Content-Type', 'application/xml; charset=utf-8').send(xml);
  } catch (err) {
    next(err);
  }
};

exports.recordingWebhook = async (req, res, next) => {
  try {
    const config = getPlivoConfig();
    if (!config.authToken) {
      return res.status(503).json({ message: 'PLIVO_AUTH_TOKEN is not configured.' });
    }
    const fullUrl = `${getWebhookBase(req)}${req.originalUrl}`;
    const verified = verifyWebhookSignature({
      method: req.method,
      fullUrl,
      body: req.body || {},
      signatureV3: req.get('x-plivo-signature-v3'),
      nonceV3: req.get('x-plivo-signature-v3-nonce'),
      signatureV2: req.get('x-plivo-signature-v2'),
      nonceV2: req.get('x-plivo-signature-v2-nonce'),
      authToken: config.authToken,
    });
    if (!verified) return res.status(403).json({ message: 'Invalid Plivo webhook signature.' });

    const leadId = String(req.query.lead_id || pickCaseInsensitive(req.body || {}, ['LeadId', 'LeadID']) || '').trim();
    if (!mongoose.Types.ObjectId.isValid(leadId)) {
      return res.status(400).json({ message: 'Invalid lead context.' });
    }
    const parsed = parseRecordingPayload(req.body || {}, req.query || {});
    if (!parsed.ok) return res.status(400).json({ message: parsed.error });

    const lead = await Lead.findById(leadId).select('_id');
    if (!lead) return res.status(404).json({ message: 'Lead not found.' });

    await CallRecording.findOneAndUpdate(
      { lead: leadId, recordingId: parsed.data.recordingId },
      {
        $set: {
          ...parsed.data,
          lead: leadId,
          customerPhone: parsed.data.customerPhone || String(req.query.customer_phone || ''),
          direction: String(req.query.direction || parsed.data.direction || 'outbound').toLowerCase() === 'inbound'
            ? 'inbound'
            : 'outbound',
        },
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    res.json({ received: true, recordingId: parsed.data.recordingId });
  } catch (err) {
    next(err);
  }
};

exports.listRecordings = async (req, res, next) => {
  try {
    const lead = await getAccessibleLead(req, req.params.leadId);
    if (!lead) return res.status(404).json({ message: 'Lead not found or inaccessible.' });
    const recordings = await CallRecording.find({ lead: lead._id }).sort({ recordedAt: -1 }).lean();
    res.json({ recordings });
  } catch (err) {
    next(err);
  }
};

exports.issuePlaybackToken = async (req, res, next) => {
  try {
    const lead = await getAccessibleLead(req, req.params.leadId);
    if (!lead) return res.status(404).json({ message: 'Lead not found or inaccessible.' });
    const recording = await CallRecording.findOne({
      lead: lead._id,
      recordingId: req.params.recordingId,
    }).lean();
    if (!recording) return res.status(404).json({ message: 'Recording not found.' });

    const disposition = req.body?.disposition === 'attachment' ? 'attachment' : 'inline';
    const ticket = jwt.sign(
      { leadId: lead._id.toString(), recordingId: recording.recordingId, disposition },
      process.env.JWT_SECRET || 'changeme',
      { expiresIn: '5m' }
    );
    const streamUrl = `/api/plivo/leads/${lead._id}/recordings/${encodeURIComponent(recording.recordingId)}/stream?ticket=${encodeURIComponent(ticket)}`;
    res.json({ streamUrl, expiresIn: 300 });
  } catch (err) {
    next(err);
  }
};

exports.streamRecording = async (req, res, next) => {
  try {
    let payload;
    try {
      payload = jwt.verify(req.query.ticket || '', process.env.JWT_SECRET || 'changeme');
    } catch {
      return res.status(401).json({ message: 'Invalid or expired playback ticket.' });
    }
    if (
      payload.leadId !== req.params.leadId ||
      payload.recordingId !== req.params.recordingId
    ) {
      return res.status(403).json({ message: 'Playback ticket does not match this recording.' });
    }

    const recording = await CallRecording.findOne({
      lead: req.params.leadId,
      recordingId: req.params.recordingId,
    }).lean();
    if (!recording) return res.status(404).json({ message: 'Recording not found.' });

    const upstream = await fetchPlivoMedia(recording.recordingUrl, {
      rangeHeader: req.headers.range,
      config: getPlivoConfig(),
    });
    if (!upstream.ok) {
      return res.status(upstream.status === 404 ? 404 : 502).json({
        message: upstream.status === 404 ? 'Recording file was not found.' : 'Unable to stream recording.',
      });
    }

    const safeId = recording.recordingId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) || 'call';
    const disposition = payload.disposition === 'attachment' ? 'attachment' : 'inline';
    res.status(upstream.status);
    res.set({
      'Content-Type': upstream.headers.get('content-type') || 'audio/mpeg',
      'Content-Disposition': `${disposition}; filename="recording-${safeId}.${recording.format}"`,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, no-store',
    });
    const contentLength = upstream.headers.get('content-length');
    if (contentLength) res.set('Content-Length', contentLength);
    await pipeline(Readable.fromWeb(upstream.body), res);
  } catch (err) {
    next(err);
  }
};
