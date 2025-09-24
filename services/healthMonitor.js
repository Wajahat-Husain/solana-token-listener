import logger from "../utils/logger.js";
import config from "../config/index.js";

export class HealthMonitor {
  constructor(connectionManager, tokenListener) {
    this.connectionManager = connectionManager;
    this.tokenListener = tokenListener;
    this.startTime = Date.now();
    this.lastHealthCheck = null;
    this.healthStatus = "unknown";
    this.metrics = {
      transfersProcessed: 0,
      errors: 0,
      reconnections: 0,
      uptime: 0,
    };
  }

  start() {
    if (!config.monitoring.enableHealthCheck) {
      logger.info("Health monitoring disabled");
      return;
    }

    // Periodic health checks
    setInterval(() => {
      this.performHealthCheck();
    }, config.app.healthCheckInterval);

    logger.info("✨ Health monitor started successfully", {
      interval: config.app.healthCheckInterval,
    });
  }

  async performHealthCheck() {
    try {
      const connectionHealth = await this.connectionManager.getHealthStatus();
      const listenerStatus = this.tokenListener.getStatus();

      const health = {
        status: this.determineOverallHealth(connectionHealth, listenerStatus),
        timestamp: new Date().toISOString(),
        uptime: Date.now() - this.startTime,
        services: {
          connection: connectionHealth,
          listener: listenerStatus,
        },
        metrics: this.getMetrics(),
      };

      this.lastHealthCheck = health;
      this.healthStatus = health.status;

      if (health.status !== "healthy") {
        logger.warn("Health check failed", health);
      } else {
        logger.debug("Health check passed", { status: health.status });
      }
    } catch (error) {
      logger.error("Health check error", { error: error.message });
      this.healthStatus = "unhealthy";
    }
  }

  determineOverallHealth(connectionHealth, listenerStatus) {
    if (connectionHealth.status !== "healthy") {
      return "unhealthy";
    }

    if (!listenerStatus.isListening) {
      return "degraded";
    }

    return "healthy";
  }

  getHealthStatus() {
    return {
      status: this.healthStatus,
      lastCheck: this.lastHealthCheck,
      uptime: Date.now() - this.startTime,
      metrics: this.getMetrics(),
    };
  }

  getMetrics() {
    return {
      ...this.metrics,
      uptime: Date.now() - this.startTime,
      memoryUsage: process.memoryUsage(),
      timestamp: new Date().toISOString(),
    };
  }

  updateMetric(metric, value = 1) {
    if (this.metrics.hasOwnProperty(metric)) {
      this.metrics[metric] += value;
    }
  }

  recordTransfer() {
    this.updateMetric("transfersProcessed");
  }

  recordError() {
    this.updateMetric("errors");
  }

  recordReconnection() {
    this.updateMetric("reconnections");
  }

  getDetailedHealthReport() {
    return {
      application: {
        name: config.app.name,
        version: config.app.version,
        environment: config.app.environment,
        uptime: Date.now() - this.startTime,
      },
      health: this.getHealthStatus(),
      configuration: {
        solana: {
          rpcUrl: config.solana.rpcUrl,
          commitment: config.solana.commitment,
        },
        monitoring: {
          healthCheckEnabled: config.monitoring.enableHealthCheck,
          metricsEnabled: config.monitoring.enableMetrics,
        },
      },
    };
  }
}

export default HealthMonitor;
