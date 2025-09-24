import { Connection } from "@solana/web3.js";
import { retry, CircuitBreaker } from "../utils/retry.js";
import logger from "../utils/logger.js";
import config from "../config/index.js";

export class ConnectionManager {
  constructor() {
    this.connection = null;
    this.wsConnection = null;
    this.circuitBreaker = new CircuitBreaker({
      failureThreshold: 5,
      resetTimeout: 60000,
    });
    this.isConnected = false;
    this.reconnectAttempts = 0;
    this.maxReconnectAttempts = 10;
  }

  async initializeConnection() {
    try {
      this.connection = await retry(
        () => {
          const conn = new Connection(
            config.solana.rpcUrl,
            config.solana.commitment
          );
          logger.info("✨ RPC connection initialized successfully");
          return conn;
        },
        {
          maxRetries: config.solana.maxRetries,
          baseDelay: config.solana.retryDelay,
          shouldRetry: (error) => {
            // Retry on network errors, but not on authentication errors
            return (
              !error.message.includes("401") && !error.message.includes("403")
            );
          },
        }
      );
      return this.connection;
    } catch (error) {
      logger.error("Failed to initialize RPC connection", {
        error: error.message,
      });
      throw error;
    }
  }

  async getConnection() {
    if (!this.connection) {
      await this.initializeConnection();
    }

    return this.circuitBreaker.execute(async () => {
      // --- Test connection health ---
      await this.connection.getSlot();
      return this.connection;
    });
  }

  async initializeWebSocket(onMessage, onError, onClose) {
    return new Promise((resolve, reject) => {
      try {
        this.wsConnection = new WebSocket(config.solana.wsUrl);

        this.wsConnection.onopen = () => {
          this.isConnected = true;
          this.reconnectAttempts = 0;
          //   logger.logConnectionEvent("connected", { url: config.solana.wsUrl });
          resolve(this.wsConnection);
        };

        this.wsConnection.onmessage = onMessage;

        this.wsConnection.onerror = (error) => {
          logger.error("WebSocket error", { error: error.message });
          this.isConnected = false;
          onError?.(error);
        };

        this.wsConnection.onclose = (event) => {
          this.isConnected = false;
          //   logger.logConnectionEvent("closed", {
          //     code: event.code,
          //     reason: event.reason,
          //     wasClean: event.wasClean,
          //   });
          onClose?.(event);
        };

        // Connection timeout
        setTimeout(() => {
          if (!this.isConnected) {
            reject(new Error("WebSocket connection timeout"));
          }
        }, 10000);
      } catch (error) {
        logger.error("Failed to create WebSocket connection", {
          error: error.message,
        });
        reject(error);
      }
    });
  }

  async sendMessage(message) {
    if (!this.wsConnection || this.wsConnection.readyState !== WebSocket.OPEN)
      throw new Error("WebSocket not connected");

    try {
      this.wsConnection.send(JSON.stringify(message));
      logger.debug("Message sent via WebSocket", { message });
    } catch (error) {
      logger.error("Failed to send WebSocket message", {
        error: error.message,
      });
      throw error;
    }
  }

  async reconnect(onMessage, onError, onClose) {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      logger.error("Max reconnection attempts reached", {
        attempts: this.reconnectAttempts,
        maxAttempts: this.maxReconnectAttempts,
      });
      throw new Error("Max reconnection attempts reached");
    }

    this.reconnectAttempts++;
    const delay = Math.min(1000 * Math.pow(2, this.reconnectAttempts), 30000);

    logger.info("Attempting to reconnect", {
      attempt: this.reconnectAttempts,
      delay,
    });

    await new Promise((resolve) => setTimeout(resolve, delay));

    try {
      await this.initializeWebSocket(onMessage, onError, onClose);
    } catch (error) {
      logger.error("Reconnection failed", { error: error.message });
      // Continue trying to reconnect
      return this.reconnect(onMessage, onError, onClose);
    }
  }

  async close() {
    logger.info("Closing connections");

    if (this.wsConnection) {
      this.wsConnection.close();
      this.wsConnection = null;
    }

    this.isConnected = false;
    this.connection = null;
  }

  async getHealthStatus() {
    try {
      if (!this.connection) {
        return { status: "unhealthy", reason: "No connection" };
      }

      const slot = await this.connection.getSlot();
      const wsStatus = this.isConnected ? "connected" : "disconnected";

      return {
        status: "healthy",
        rpc: { connected: true, slot },
        websocket: { connected: this.isConnected, status: wsStatus },
      };
    } catch (error) {
      return {
        status: "unhealthy",
        reason: error.message,
        rpc: { connected: false },
        websocket: { connected: this.isConnected },
      };
    }
  }
}

export default ConnectionManager;
