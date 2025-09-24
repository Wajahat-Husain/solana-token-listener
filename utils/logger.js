const LOG_LEVELS = {
  ERROR: 0,
  WARN: 1,
  INFO: 2,
  DEBUG: 3,
};

class Logger {
  constructor(level = "info", service = "solana-listener") {
    this.level = LOG_LEVELS[level.toUpperCase()] || LOG_LEVELS.INFO;
    this.service = service;
  }

  _log(level, message, meta = {}) {
    if (LOG_LEVELS[level] > this.level) return;

    const timestamp = new Date().toISOString();
    const logEntry = {
      timestamp,
      level: level.toLowerCase(),
      service: this.service,
      message,
      ...meta,
    };

    // In production, you might want to use a proper logging service
    console.log(JSON.stringify(logEntry));
  }

  error(message, meta = {}) {
    this._log("ERROR", message, meta);
  }

  warn(message, meta = {}) {
    this._log("WARN", message, meta);
  }

  info(message, meta = {}) {
    this._log("INFO", message, meta);
  }

  debug(message, meta = {}) {
    this._log("DEBUG", message, meta);
  }

  logTransfer(transferData) {
    this.info("Token transfer detected", {
      event: "transfer",
      signature: transferData.signature,
      from: transferData.from,
      to: transferData.to,
      amount: transferData.amount,
      mint: transferData.mint,
      slot: transferData.slot,
    });
  }

  logConnectionEvent(event, details = {}) {
    this.info(`WebSocket ${event}`, {
      event: "connection",
      type: event,
      ...details,
    });
  }

  logError(error, context = {}) {
    this.error("Application error", {
      event: "error",
      error: error.message,
      stack: error.stack,
      ...context,
    });
  }
}

const logger = new Logger(process.env.LOG_LEVEL, "solana-listener");

export default logger;
export { Logger };
