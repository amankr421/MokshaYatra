// Defense-in-depth against NoSQL injection via req.body fields that get
// used directly in Mongoose queries (e.g. User.findOne({ email })).
// Without this, sending {"email": {"$gt": ""}} relies on incidental
// protection (e.g. a downstream .toLowerCase() call throwing on a
// non-string) rather than an explicit, intentional check — fragile if
// that code changes later. This makes the requirement explicit: these
// fields MUST be strings, or the request is rejected before it ever
// reaches a database query.
function validateStringFields(fields) {
  return function (req, res, next) {
    for (const field of fields) {
      const value = req.body?.[field];
      if (value !== undefined && typeof value !== 'string') {
        return res.status(400).json({ success: false, message: `${field} must be a string` });
      }
    }
    next();
  };
}

module.exports = validateStringFields;
