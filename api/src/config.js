module.exports = {
  port: process.env.PORT || 8443,
  jwtSecret: process.env.JWT_SECRET || 'nexus-dev-secret-change-in-prod',
  jwtExpiresIn: '8h',
};
