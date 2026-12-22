import React, { useCallback, useEffect, useRef, useState } from 'react';
import Plivo from 'plivo-browser-sdk';
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  IconButton,
  Paper,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import {
  CallEnd,
  Download,
  Mic,
  MicOff,
  PhoneInTalk,
  PlayArrow,
  Refresh,
} from '@mui/icons-material';
import {
  getPlivoConfig,
  listLeadRecordings,
  requestLeadRecordingPlayback,
  requestPlivoBrowserToken,
} from '../services/plivoService';

function getPlivoConstructor() {
  const mod = Plivo;
  return mod.default || mod;
}

function normalizePhone(raw) {
  const value = String(raw || '').trim();
  const digits = value.replace(/\D/g, '');
  if (!digits) return '';
  if (value.startsWith('+')) return `+${digits}`;
  if (digits.length === 10) return `+91${digits}`;
  if (digits.length === 12 && digits.startsWith('91')) return `+${digits}`;
  return `+${digits}`;
}

function formatElapsed(seconds) {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function formatDuration(seconds) {
  const value = Number(seconds) || 0;
  const mins = Math.floor(value / 60);
  const secs = value % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function PlivoLeadDialer({ leadId, phone }) {
  const sdkRef = useRef(null);
  const pendingDialRef = useRef(null);
  const timerRef = useRef(null);
  const callPhaseRef = useRef('idle');
  const [config, setConfig] = useState(null);
  const [phase, setPhase] = useState('idle');
  const [muted, setMuted] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState('');
  const [connecting, setConnecting] = useState(false);

  callPhaseRef.current = phase;

  const stopTimer = useCallback(() => {
    if (timerRef.current) clearInterval(timerRef.current);
    timerRef.current = null;
  }, []);

  const startTimer = useCallback(() => {
    stopTimer();
    setElapsed(0);
    timerRef.current = setInterval(() => setElapsed((value) => value + 1), 1000);
  }, [stopTimer]);

  const notifyRecordingRefresh = useCallback(() => {
    window.dispatchEvent(new CustomEvent('telecrm:plivo-recordings-updated', { detail: { leadId } }));
  }, [leadId]);

  const executeDial = useCallback((destination) => {
    const sdk = sdkRef.current;
    if (!sdk) {
      setError('Browser phone is not initialized.');
      return;
    }
    const normalized = normalizePhone(destination);
    const digits = normalized.replace(/\D/g, '');
    const extraHeaders = {
      'X-PH-Direction': 'outbound',
      'X-PH-LeadId': String(leadId),
      'X-PH-CustomerPhone': digits,
    };
    const started = sdk.client.call(normalized, extraHeaders);
    if (!started) {
      setPhase('idle');
      setError('Unable to start the call. Please retry.');
    }
  }, [leadId]);

  const ensureSdkInitialized = useCallback(() => {
    if (sdkRef.current) return sdkRef.current;
    const PlivoCtor = getPlivoConstructor();
    const instance = new PlivoCtor({
      debug: 'ERROR',
      permOnClick: true,
      enableTracking: false,
      closeProtection: false,
    });

    instance.client.on('onLogin', () => {
      setConnecting(false);
      setError('');
      if (pendingDialRef.current) {
        const destination = pendingDialRef.current;
        pendingDialRef.current = null;
        executeDial(destination);
      }
    });
    instance.client.on('onLoginFailed', (reason) => {
      pendingDialRef.current = null;
      setConnecting(false);
      setError(`Plivo login failed: ${typeof reason === 'string' ? reason : 'authentication rejected'}`);
    });
    instance.client.on('onLoginFailedWithError', (reason) => {
      pendingDialRef.current = null;
      setConnecting(false);
      const message =
        reason && typeof reason === 'object'
          ? reason.message || reason.cause || 'authentication rejected'
          : reason || 'authentication rejected';
      setError(`Plivo login failed: ${message}`);
    });
    instance.client.on('onCalling', () => setPhase('dialing'));
    instance.client.on('onCallRemoteRinging', () => setPhase('ringing'));
    instance.client.on('onCallAnswered', () => {
      setPhase('connected');
      startTimer();
    });
    instance.client.on('onCallTerminated', () => {
      stopTimer();
      setPhase('idle');
      setMuted(false);
      setElapsed(0);
      notifyRecordingRefresh();
    });
    instance.client.on('onCallFailed', (reason) => {
      stopTimer();
      setPhase('idle');
      setError(`Call failed: ${typeof reason === 'string' ? reason : 'not answered'}`);
    });
    instance.client.on('onPermissionDenied', () => {
      setConnecting(false);
      setError('Microphone permission was denied.');
    });

    sdkRef.current = instance;
    return instance;
  }, [executeDial, notifyRecordingRefresh, startTimer, stopTimer]);

  useEffect(() => {
    getPlivoConfig()
      .then(setConfig)
      .catch(() => setError('Unable to load Plivo configuration.'));
  }, []);

  useEffect(() => {
    return () => {
      stopTimer();
      const sdk = sdkRef.current;
      if (sdk) {
        try {
          if (callPhaseRef.current !== 'idle') sdk.client.hangup();
          sdk.client.logout();
          sdk.client.removeAllListeners?.();
        } catch {
          // Cleanup should never block drawer close.
        }
      }
      sdkRef.current = null;
    };
  }, [stopTimer]);

  const handleCall = async () => {
    const destination = normalizePhone(phone);
    if (!destination) {
      setError('Lead does not have a valid phone number.');
      return;
    }
    if (!config?.configured) {
      setError('Plivo is not configured on the server.');
      return;
    }
    if (phase !== 'idle' || connecting) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Browser calling requires HTTPS or localhost.');
      return;
    }

    setError('');
    setConnecting(true);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      stream.getTracks().forEach((track) => track.stop());
      const minted = await requestPlivoBrowserToken();
      const sdk = ensureSdkInitialized();
      pendingDialRef.current = destination;
      if (sdk.client.isLoggedIn) {
        pendingDialRef.current = null;
        executeDial(destination);
      } else {
        sdk.client.loginWithAccessToken(minted.token);
      }
    } catch (err) {
      pendingDialRef.current = null;
      setConnecting(false);
      setError(err?.response?.data?.message || err?.message || 'Unable to start browser call.');
    }
  };

  const handleHangup = () => {
    pendingDialRef.current = null;
    try {
      sdkRef.current?.client.hangup();
    } catch {
      // Ignore SDK hangup races.
    }
    stopTimer();
    setPhase('idle');
    setElapsed(0);
  };

  const handleMute = () => {
    const sdk = sdkRef.current;
    if (!sdk || phase === 'idle') return;
    if (muted) sdk.client.unmute();
    else sdk.client.mute();
    setMuted((value) => !value);
  };

  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75 }}>
      {phase !== 'idle' ? (
        <>
          <Chip
            size="small"
            label={phase === 'connected' ? `Connected ${formatElapsed(elapsed)}` : phase}
            sx={{ fontWeight: 700, textTransform: 'capitalize' }}
          />
          <Tooltip title={muted ? 'Unmute' : 'Mute'}>
            <IconButton size="small" onClick={handleMute}>
              {muted ? <MicOff sx={{ fontSize: 18 }} /> : <Mic sx={{ fontSize: 18 }} />}
            </IconButton>
          </Tooltip>
          <Tooltip title="Hang up">
            <IconButton size="small" color="error" onClick={handleHangup}>
              <CallEnd sx={{ fontSize: 18 }} />
            </IconButton>
          </Tooltip>
        </>
      ) : (
        <Tooltip title={error || 'Call lead number through Plivo'}>
          <span>
            <Button
              size="small"
              variant="contained"
              disabled={!phone || connecting}
              onClick={handleCall}
              startIcon={connecting ? <CircularProgress size={14} color="inherit" /> : <PhoneInTalk sx={{ fontSize: 16 }} />}
              sx={{ textTransform: 'none', borderRadius: 2, fontWeight: 700 }}
            >
              {connecting ? 'Connecting...' : 'Call Now'}
            </Button>
          </span>
        </Tooltip>
      )}
      {error && phase === 'idle' && (
        <Typography variant="caption" color="error" sx={{ maxWidth: 220 }}>
          {error}
        </Typography>
      )}
    </Box>
  );
}

export function PlivoLeadRecordingList({ leadId }) {
  const [recordings, setRecordings] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [activeRecordingId, setActiveRecordingId] = useState(null);
  const [activeSource, setActiveSource] = useState('');

  const refresh = useCallback(async () => {
    if (!leadId) return;
    setLoading(true);
    setError('');
    try {
      setRecordings(await listLeadRecordings(leadId));
    } catch (err) {
      setError(err?.response?.data?.message || 'Unable to load call recordings.');
    } finally {
      setLoading(false);
    }
  }, [leadId]);

  useEffect(() => {
    refresh();
    const handler = (event) => {
      if (!event.detail?.leadId || event.detail.leadId === leadId) refresh();
    };
    window.addEventListener('telecrm:plivo-recordings-updated', handler);
    return () => window.removeEventListener('telecrm:plivo-recordings-updated', handler);
  }, [leadId, refresh]);

  const handlePlay = async (recording) => {
    try {
      setError('');
      const data = await requestLeadRecordingPlayback(leadId, recording.recordingId, 'inline');
      setActiveRecordingId(recording.recordingId);
      setActiveSource(data.streamUrl);
    } catch (err) {
      setError(err?.response?.data?.message || 'Unable to prepare recording playback.');
    }
  };

  const handleDownload = async (recording) => {
    try {
      setError('');
      const data = await requestLeadRecordingPlayback(leadId, recording.recordingId, 'attachment');
      window.open(data.streamUrl, '_blank', 'noopener,noreferrer');
    } catch (err) {
      setError(err?.response?.data?.message || 'Unable to prepare recording download.');
    }
  };

  return (
    <Paper elevation={0} sx={{ p: 2, borderRadius: 2.5, border: '1px solid #e2e8f0' }}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', mb: 1.5 }}>
        <Typography variant="subtitle2" fontWeight={700}>Plivo Call Recordings</Typography>
        <Tooltip title="Refresh recordings">
          <IconButton size="small" onClick={refresh} disabled={loading}>
            <Refresh sx={{ fontSize: 17 }} />
          </IconButton>
        </Tooltip>
      </Box>
      {error && <Alert severity="error" sx={{ mb: 1.5 }}>{error}</Alert>}
      {loading ? (
        <Box sx={{ py: 2, textAlign: 'center' }}><CircularProgress size={24} /></Box>
      ) : recordings.length === 0 ? (
        <Typography variant="caption" color="text.secondary">
          No call recordings for this lead yet.
        </Typography>
      ) : (
        <Stack spacing={1.5}>
          {recordings.map((recording) => (
            <Box
              key={recording.recordingId}
              sx={{ p: 1.25, borderRadius: 2, bgcolor: '#f8fafc', border: '1px solid #e2e8f0' }}
            >
              <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
                <Box>
                  <Typography variant="caption" fontWeight={700}>
                    {new Date(recording.recordedAt).toLocaleString()}
                  </Typography>
                  <Typography variant="caption" color="text.secondary" display="block">
                    {formatDuration(recording.durationSeconds)} · {recording.format?.toUpperCase()}
                  </Typography>
                </Box>
                <Box sx={{ display: 'flex', gap: 0.5 }}>
                  <Button
                    size="small"
                    onClick={() => handlePlay(recording)}
                    startIcon={<PlayArrow sx={{ fontSize: 16 }} />}
                    sx={{ textTransform: 'none' }}
                  >
                    Play
                  </Button>
                  <Button
                    size="small"
                    onClick={() => handleDownload(recording)}
                    startIcon={<Download sx={{ fontSize: 16 }} />}
                    sx={{ textTransform: 'none' }}
                  >
                    Download
                  </Button>
                </Box>
              </Box>
              {activeRecordingId === recording.recordingId && activeSource && (
                <audio
                  controls
                  src={activeSource}
                  style={{ width: '100%', marginTop: 8 }}
                  onError={() => setError('Recording playback failed.')}
                />
              )}
            </Box>
          ))}
        </Stack>
      )}
    </Paper>
  );
}
