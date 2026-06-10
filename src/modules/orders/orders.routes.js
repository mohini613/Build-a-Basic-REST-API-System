const express = require('express');
const Joi = require('joi');
const ordersController = require('./orders.controller');
const validate = require('../../middleware/validate');
const { verifyStaff } = require('../../middleware/auth');
const rateLimiter = require('../../middleware/rateLimiter');

const router = express.Router();

const placeOrderSchema = Joi.object({
  customer_name: Joi.string().min(2).max(100).required(),
  items: Joi.array().items(
    Joi.object({
      menu_item_id: Joi.number().integer().positive().required(),
      quantity: Joi.number().integer().positive().required()
    })
  ).min(1).required()
});

const updateStatusSchema = Joi.object({
  status: Joi.string().valid('unconfirmed', 'pending', 'preparing', 'completed', 'cancelled').required()
});

router.post('/', rateLimiter, validate(placeOrderSchema), ordersController.placeOrder);
router.post('/:id/confirm', rateLimiter, ordersController.confirmOrder);
router.get('/:id', ordersController.getOrder);
router.patch('/:id/status', verifyStaff, validate(updateStatusSchema), ordersController.updateStatus);
router.delete('/:id/cancel', rateLimiter, ordersController.cancelOrder);

module.exports = router;
