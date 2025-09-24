import ConnectionManager from "./services/connectionManager.js";
import TokenListener from "./services/tokenListener.js";
import HealthMonitor from "./services/healthMonitor.js";
import logger from "./utils/logger.js";
import config from "./config/index.js";

class SolanaTokenListener {
  constructor() {
    this.connectionManager = new ConnectionManager();
    this.tokenListener = new TokenListener(this.connectionManager);
    this.healthMonitor = new HealthMonitor(
      this.connectionManager,
      this.tokenListener
    );
    this.isShuttingDown = false;
  }

  async initialize() {
    try {
      logger.info("Initializing Solana Token Listener...");

      // --- Initialize connection manager ---
      await this.connectionManager.initializeConnection();
      logger.info("✨ Connection manager initialized successfully");

      // --- Set up WebSocket connection with handlers ---
      await this.setupWebSocketHandlers();

      // --- Start health monitoring ---
      this.healthMonitor.start();

      // --- Set up graceful shutdown handlers ---
      this.setupGracefulShutdown();

      logger.info("✨ Application initialized successfully");
    } catch (error) {
      logger.error("Failed to initialize application", {
        error: error.message,
      });
      throw error;
    }
  }

  async setupWebSocketHandlers() {
    const onMessage = (event) => {
      this.tokenListener.handleMessage(event);
    };

    const onError = (error) => {
      logger.error("WebSocket error", { error: error.message });
      this.healthMonitor.recordError();
    };

    const onClose = (event) => {
      logger.warn("WebSocket connection closed", {
        code: event.code,
        reason: event.reason,
      });
      this.healthMonitor.recordReconnection();

      if (!this.isShuttingDown) {
        this.handleReconnection(onMessage, onError, onClose);
      }
    };

    await this.connectionManager.initializeWebSocket(
      onMessage,
      onError,
      onClose
    );
  }

  async handleReconnection(onMessage, onError, onClose) {
    try {
      logger.info("Attempting to reconnect WebSocket");
      await this.connectionManager.reconnect(onMessage, onError, onClose);

      // Restart token listener
      await this.tokenListener.startListening();
      logger.info("Reconnection successful");
    } catch (error) {
      logger.error("Reconnection failed", { error: error.message });
      this.healthMonitor.recordError();

      // Schedule another reconnection attempt
      setTimeout(() => {
        if (!this.isShuttingDown) {
          this.handleReconnection(onMessage, onError, onClose);
        }
      }, config.app.reconnectDelay);
    }
  }

  async start() {
    try {
      await this.initialize();
      await this.tokenListener.startListening();

      // --- Keep the process alive ---
      this.keepAlive();
    } catch (error) {
      logger.error("Failed to start application", { error: error.message });
      process.exit(1);
    }
  }

  keepAlive() {
    // --- Handle uncaught exceptions ---
    process.on("uncaughtException", (error) => {
      logger.error("Uncaught exception", {
        error: error.message,
        stack: error.stack,
      });
      this.shutdown(1);
    });

    // --- Handle unhandled promise rejections ---
    process.on("unhandledRejection", (reason, promise) => {
      logger.error("Unhandled promise rejection", { reason, promise });
      this.shutdown(1);
    });

    // --- Handle SIGTERM ---
    process.on("SIGTERM", () => {
      logger.info("SIGTERM received, shutting down gracefully");
      this.shutdown(0);
    });

    // --- Handle SIGINT (Ctrl+C) ---
    process.on("SIGINT", () => {
      logger.info("SIGINT received, shutting down gracefully");
      this.shutdown(0);
    });
  }

  setupGracefulShutdown() {
    // Handle process termination signals
    const shutdownSignals = ["SIGTERM", "SIGINT", "SIGUSR2"];

    shutdownSignals.forEach((signal) => {
      process.on(signal, () => {
        logger.info(`Received ${signal}, initiating graceful shutdown`);
        this.shutdown(0);
      });
    });
  }

  async shutdown(exitCode = 0) {
    if (this.isShuttingDown) {
      logger.warn("Shutdown already in progress");
      return;
    }

    this.isShuttingDown = true;
    logger.info("Starting graceful shutdown");

    try {
      // --- Stop token listener ---
      await this.tokenListener.stopListening();
      logger.info("Token listener stopped");

      // --- Close connections ---
      await this.connectionManager.close();
      logger.info("Connections closed");

      // --- Final health report ---
      const healthReport = this.healthMonitor.getDetailedHealthReport();
      logger.info("Final health report", healthReport);

      logger.info("Graceful shutdown completed");
      process.exit(exitCode);
    } catch (error) {
      logger.error("Error during shutdown", { error: error.message });
      process.exit(1);
    }
  }

  getStatus() {
    return {
      application: {
        name: config.app.name,
        version: config.app.version,
        uptime: Date.now() - this.startTime,
      },
      health: this.healthMonitor.getHealthStatus(),
      listener: this.tokenListener.getStatus(),
    };
  }
}

// --- Application startup ---
const app = new SolanaTokenListener();

// --- Start the application ---
app.start().catch((error) => {
  logger.error("Application startup failed", { error: error.message });
  process.exit(1);
});

export default SolanaTokenListener;
