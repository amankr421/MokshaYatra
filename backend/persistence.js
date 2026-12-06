// The Worker bundle selects D1 at build time. Local Node development can still use MongoDB.
module.exports = typeof MOKSHAYATRA_D1 !== 'undefined' && MOKSHAYATRA_D1 ? require('./d1/models') : {
  Admin: require('./models/Admin'),
  Booking: require('./models/Booking'),
  Enquiry: require('./models/Enquiry'),
  PaymentSettings: require('./models/PaymentSettings'),
  PilgrimReview: require('./models/PilgrimReview'),
  RetiredPaymentReference: require('./models/RetiredPaymentReference'),
  SiteContent: require('./models/SiteContent'),
  User: require('./models/User'),
  ...require('./models/tourism'),
};
