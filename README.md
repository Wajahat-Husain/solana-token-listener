# Solana Token Listener
Enterprise-grade Solana token transfer listener with production-ready features including robust error handling, connection management, health monitoring, and graceful shutdown.

## Features

- 🔄 **Automatic Reconnection**: Handles WebSocket disconnections with exponential backoff
- 🛡️ **Circuit Breaker**: Prevents cascading failures with intelligent retry logic
- 📊 **Health Monitoring**: Built-in health checks and metrics collection
- 🔧 **Configuration Management**: Environment-based configuration with sensible defaults
- 📝 **Structured Logging**: JSON-formatted logs with multiple levels
- 🚀 **Production Ready**: Graceful shutdown, error handling, and process management
- 🔍 **Token Transfer Detection**: Monitors specific token transfers with detailed information

## Quick Start

1. **Install Dependencies**

   ```bash
   npm install
   ```

2. **Configure Environment**

   ```bash
   cp env.example .env
   # Edit .env with your configuration
   ```

3. **Run the Application**

   ```bash
   # Development
   npm run dev

   # Production
   npm start
   ```

## Configuration

The application uses environment variables for configuration. See `env.example` for all available options.

### Key Configuration Options

- `SOLANA_RPC_URL`: Solana RPC endpoint
- `SOLANA_WS_URL`: Solana WebSocket endpoint
- `LOG_LEVEL`: Logging level (error, warn, info, debug)
- `NODE_ENV`: Environment (development, production)
- `MAX_PROCESSED_SIGNATURES`: Maximum signatures to keep in memory

## Architecture

```
├── app.js                 # Main application entry point
├── config/
│   └── index.js          # Configuration management
├── services/
│   ├── connectionManager.js  # RPC/WebSocket connection management
│   ├── tokenListener.js      # Token transfer detection
│   └── healthMonitor.js      # Health monitoring and metrics
├── utils/
│   ├── logger.js            # Structured logging
│   └── retry.js              # Retry logic and circuit breaker
└── package.json
```

## Services

### ConnectionManager

- Manages RPC and WebSocket connections
- Implements circuit breaker pattern
- Handles automatic reconnection
- Provides connection health monitoring

### TokenListener

- Monitors token transfers for specific mints
- Processes transfer data with retry logic
- Prevents duplicate processing
- Extracts wallet addresses from ATAs

### HealthMonitor

- Tracks application health and metrics
- Monitors connection status
- Provides health check endpoints
- Records performance metrics

## Production Considerations

### Environment Variables

Set appropriate environment variables for production:

- Use secure RPC endpoints
- Configure appropriate log levels
- Set up monitoring and alerting
- Configure database connections if needed

### Monitoring

- Health checks available at `/health` (if enabled)
- Metrics collection for performance monitoring
- Structured logging for log aggregation
- Automatic reconnection with backoff

### Scaling

- Stateless design allows horizontal scaling
- Process multiple instances with different token mints
- Use load balancers for high availability
- Consider database persistence for large deployments

## Error Handling

The application includes comprehensive error handling:

- Automatic retry with exponential backoff
- Circuit breaker for failing services
- Graceful degradation on errors
- Detailed error logging and monitoring

## Development

### Scripts

- `npm start`: Run in production mode
- `npm run dev`: Run in development mode
- `npm run lint`: Run ESLint
- `npm run lint:fix`: Fix ESLint issues

### Logging

Logs are structured JSON format with levels:

- `ERROR`: Critical errors requiring attention
- `WARN`: Warning conditions
- `INFO`: General information
- `DEBUG`: Detailed debugging information

## License

ISC
