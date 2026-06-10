const express = require('express');
const Joi = require('joi');
const menuController = require('./menu.controller');
const validate = require('../../middleware/validate');
const { verifyAdmin, verifyStaff } = require('../../middleware/auth');

const router = express.Router();

const addMenuItemSchema = Joi.object({
  name: Joi.string().max(100).required(),
  description: Joi.string().allow('', null).optional(),
  price: Joi.number().positive().precision(2).required(),
  category: Joi.string().max(50).required(),
  is_available: Joi.boolean().optional()
});

const toggleAvailabilitySchema = Joi.object({
  is_available: Joi.boolean().required()
});

router.get('/', menuController.getMenu);
router.post('/', verifyAdmin, validate(addMenuItemSchema), menuController.addMenuItem);
router.patch('/:id/availability', verifyStaff, validate(toggleAvailabilitySchema), menuController.toggleAvailability);

module.exports = router;
