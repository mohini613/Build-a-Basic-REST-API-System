const menuService = require('./menu.service');

async function getMenu(req, res, next) {
  try {
    const menu = await menuService.getMenuItemsGrouped();
    return res.status(200).json(menu);
  } catch (err) {
    next(err);
  }
}

async function addMenuItem(req, res, next) {
  try {
    const menuItem = await menuService.addMenuItem(req.body);
    return res.status(201).json({
      message: 'Menu item added successfully.',
      menuItem
    });
  } catch (err) {
    next(err);
  }
}

async function toggleAvailability(req, res, next) {
  try {
    const { id } = req.params;
    const { is_available } = req.body;
    const menuItem = await menuService.updateAvailability(id, is_available);
    return res.status(200).json({
      message: 'Menu item availability updated successfully.',
      menuItem
    });
  } catch (err) {
    next(err);
  }
}

module.exports = {
  getMenu,
  addMenuItem,
  toggleAvailability
};
