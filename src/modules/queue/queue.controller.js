const queueService = require('./queue.service');

async function getQueueStatus(req, res, next) {
  try {
    const queue = await queueService.getActiveQueue();
    return res.status(200).json(queue);
  } catch (err) {
    next(err);
  }
}

async function getCountersOverview(req, res, next) {
  try {
    const counters = await queueService.getCountersOverview();
    return res.status(200).json(counters);
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getQueueStatus,
  getCountersOverview
};
