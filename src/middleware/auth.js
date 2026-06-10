const jwt = require('jsonwebtoken');
require('dotenv').config();

const JWT_SECRET = process.env.JWT_SECRET || 'super_secret_kiosk_key_123!';

const verifyToken = (req, res, next) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Access denied. No token provided.' });
  }

  const token = authHeader.split(' ')[1];
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired token.' });
  }
};

const verifyRole = (allowedRoles) => {
  return [
    verifyToken,
    (req, res, next) => {
      if (!allowedRoles.includes(req.user.role)) {
        return res.status(403).json({ error: 'Access forbidden. Insufficient permissions.' });
      }
      next();
    }
  ];
};

module.exports = {
  verifyToken,
  verifyAdmin: verifyRole(['admin']),
  verifyStaff: verifyRole(['admin', 'staff'])
};
