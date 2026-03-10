const pino = require('pino');

// Simple structured logger with environment-based level
// Levels: fatal, error, warn, info, debug, trace
// NOTE: In Jest, modules may be reloaded repeatedly (resetModules). Creating a new
// pino-pretty transport each time registers process exit listeners and can trigger
// MaxListenersExceededWarning. Use a per-process singleton.

const globalKey = '__system_wa_logger__';

/** @type {import('pino').Logger} */
let logger = process[globalKey];
if (!logger) {
  const env = process.env.NODE_ENV || 'development';
  const level = process.env.LOG_LEVEL || (env === 'production' ? 'info' : 'debug');

  // In tests, keep logger minimal and synchronous (no transport threads).
  const transport = (env === 'production' || env === 'test')
    ? undefined
    : {
        target: 'pino-pretty',
        options: {
          colorize: true,
          translateTime: 'SYS:standard',
          ignore: 'pid,hostname'
        }
      };

  logger = pino({ level, transport });
  process[globalKey] = logger;
}

module.exports = logger;
