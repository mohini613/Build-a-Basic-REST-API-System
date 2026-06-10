const validate = (schema, source = 'body') => {
  return (req, res, next) => {
    const { error, value } = schema.validate(req[source], { abortEarly: false, stripUnknown: true });
    if (error) {
      const details = error.details.map((detail) => detail.message);
      return res.status(400).json({ error: 'Validation failed', details });
    }
    req[source] = value;
    next();
  };
};

module.exports = validate;
