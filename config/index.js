import { PublicKey } from "@solana/web3.js";
import dotenv from "dotenv";
dotenv.config();

export const config = {
  app: {
    name: process.env.APP_NAME,
    version: process.env.APP_VERSION,
    environment: process.env.NODE_ENV || "local",
    logLevel: process.env.LOG_LEVEL || "info",
    maxProcessedSignatures:
      parseInt(process.env.MAX_PROCESSED_SIGNATURES) || 10000,
    reconnectDelay: parseInt(process.env.RECONNECT_DELAY) || 5000,
    healthCheckInterval: parseInt(process.env.HEALTH_CHECK_INTERVAL) || 30000,
  },
  solana: {
    rpcUrl: process.env.SOLANA_RPC_URL,
    wsUrl: process.env.SOLANA_WS_URL,
    commitment: "confirmed",
    maxRetries: parseInt(process.env.SOLANA_MAX_RETRIES) || 3,
    retryDelay: parseInt(process.env.SOLANA_RETRY_DELAY) || 1000,
  },
  splTokenProgram: new PublicKey(process.env.SOLANA_SPL_TOKEN_PROGRAM),
  tokens: {
    mint: new PublicKey(process.env.SOLANA_TOKEN_MINT),
    name: process.env.SOLANA_TOKEN_NAME || "Unknown",
    symbol: process.env.SOLANA_TOKEN_SYMBOL || "Unknown",
    decimals: parseInt(process.env.SOLANA_TOKEN_DECIMAL || 9),
  },
  monitoring: {
    enableMetrics: process.env.ENABLE_METRICS === "true",
    metricsPort: parseInt(process.env.METRICS_PORT) || 9090,
    enableHealthCheck: process.env.ENABLE_HEALTH_CHECK === "true",
    healthCheckPort: parseInt(process.env.HEALTH_CHECK_PORT) || 3001,
  },
};

export default config;
