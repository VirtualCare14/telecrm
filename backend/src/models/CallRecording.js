const mongoose = require('mongoose');

const callRecordingSchema = new mongoose.Schema({
  lead: { type: mongoose.Schema.Types.ObjectId, ref: 'Lead', required: true },
  recordingId: { type: String, required: true, trim: true },
  callUuid: { type: String, default: '', trim: true },
  recordingUrl: { type: String, required: true, trim: true },
  durationSeconds: { type: Number, default: 0 },
  durationMs: { type: Number, default: 0 },
  recordingStatus: {
    type: String,
    enum: ['recording', 'processing', 'completed', 'failed'],
    default: 'completed',
  },
  format: { type: String, enum: ['mp3', 'wav'], default: 'mp3' },
  customerPhone: { type: String, default: '', trim: true },
  fromNumber: { type: String, default: '', trim: true },
  toNumber: { type: String, default: '', trim: true },
  direction: { type: String, enum: ['outbound', 'inbound'], default: 'outbound' },
  recordedAt: { type: Date, default: Date.now },
}, { timestamps: true });

callRecordingSchema.index({ lead: 1, recordingId: 1 }, { unique: true });
callRecordingSchema.index({ lead: 1, recordedAt: -1 });

module.exports = mongoose.model('CallRecording', callRecordingSchema);
