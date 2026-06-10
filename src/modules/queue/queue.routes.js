const express = require('express');
const queueController = require('./queue.controller');
const { verifyStaff } = require('../../middleware/auth');

const router = express.Router();

router.get('/status', queueController.getQueueStatus);
router.get('/counters', verifyStaff, queueController.getCountersOverview);

module.exports = router;
