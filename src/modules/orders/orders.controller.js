const ordersService = require('./orders.service');

async function placeOrder(req, res, next) {
  try {
    const order = await ordersService.placeOrder(req.body);
    return res.status(201).json({
      message: 'Order placed successfully. Please confirm within 5 minutes.',
      order
    });
  } catch (err) {
    next(err);
  }
}

async function confirmOrder(req, res, next) {
  try {
    const { id } = req.params;
    const result = await ordersService.confirmOrder(id);
    return res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

async function getOrder(req, res, next) {
  try {
    const { id } = req.params;
    const result = await ordersService.getOrder(id);
    return res.status(200).json(result);
  } catch (err) {
    next(err);
  }
}

async function updateStatus(req, res, next) {
  try {
    const { id } = req.params;
    const { status } = req.body;
    const userId = req.user.id;
    const order = await ordersService.updateStatus(id, status, userId);
    return res.status(200).json({
      message: 'Order status updated successfully.',
      order
    });
  } catch (err) {
    next(err);
  }
}

async function cancelOrder(req, res, next) {
  try {
    const { id } = req.params;
    const order = await ordersService.cancelOrder(id);
    return res.status(200).json({
      message: 'Order cancelled successfully.',
      order
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  placeOrder,
  confirmOrder,
  getOrder,
  updateStatus,
  cancelOrder
};
