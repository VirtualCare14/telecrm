const express = require('express');
const router = express.Router();
const { authenticate } = require('../middlewares/auth');
const controller = require('../controllers/plivoController');

router.get('/config', authenticate, controller.getConfig);
router.post('/token', authenticate, controller.issueBrowserToken);
router.all('/answer', controller.answer);
router.post('/webhook/recording', controller.recordingWebhook);
router.get('/leads/:leadId/recordings', authenticate, controller.listRecordings);
router.post('/leads/:leadId/recordings/:recordingId/playback-token', authenticate, controller.issuePlaybackToken);
router.get('/leads/:leadId/recordings/:recordingId/stream', controller.streamRecording);

module.exports = router;
