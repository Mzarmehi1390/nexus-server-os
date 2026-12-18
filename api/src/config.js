const isProd = process.env.NODE_ENV === 'production';

module.exports = {
  port: process.env.PORT || 8443,
  nodeEnv: process.env.NODE_ENV || 'development',
  isProd,
  jwtSecret: process.env.JWT_SECRET || (isProd ? '' : 'nexus-dev-secret-change-in-prod'),
  jwtExpiresIn: '8h',
  agentSecret: process.env.NEXUS_AGENT_SECRET || '',
  agentPort: process.env.NEXUS_AGENT_PORT || 9443,
  corsOrigin: process.env.CORS_ORIGIN,
  fileRoot: process.env.NEXUS_FILE_ROOT || '/tmp/nexus-files',
  passwordPolicy: {
    minLength: 8,
    requireLetter: true,
    requireNumber: true,
  },
  backup: {
    dir: process.env.NEXUS_BACKUP_DIR || '/var/backups/nexus',
    retention: parseInt(process.env.NEXUS_BACKUP_RETENTION || '7', 10),
    s3Target: process.env.NEXUS_BACKUP_S3_TARGET || '',
  },
};