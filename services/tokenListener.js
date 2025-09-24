import { PublicKey } from "@solana/web3.js";
import logger from "../utils/logger.js";
import { retry } from "../utils/retry.js";
import config from "../config/index.js";

export class TokenListener {
    constructor(connectionManager) {
        this.connectionManager = connectionManager;
        this.processedSignatures = new Set();
        this.isListening = false;
        this.subscriptionId = null;
    }

    async startListening() {
        try {
            logger.info("Starting token listener...", {
                version: config.app.version,
                environment: config.app.environment,
                mint: config.tokens.mint.toBase58(),
                name: config.tokens.name,
                symbol: config.tokens.symbol,
                decimals: config.tokens.decimals,
            });

            // --- Set up WebSocket subscription ---
            await this.setupWebSocketSubscription();

            this.isListening = true;
            logger.info("✨ Token listener started successfully");
        } catch (error) {
            logger.error("Failed to start token listener", { error: error.message });
            throw error;
        }
    }

    async setupWebSocketSubscription() {
        const subscribeRequest = {
            jsonrpc: "2.0",
            id: 1,
            method: "programSubscribe",
            params: [
                config.splTokenProgram.toBase58(),
                {
                    commitment: config.solana.commitment,
                    encoding: "base64",
                    filters: [
                        {
                            memcmp: {
                                offset: 0,
                                bytes: config.tokens.mint.toBase58(),
                            },
                        },
                    ],
                },
            ],
        };

        await this.connectionManager.sendMessage(subscribeRequest);
    }

    async handleMessage(event) {
        try {
            const data = JSON.parse(event.data);

            if (
                data.method !== "programNotification" ||
                !data.params?.result?.value
            ) {
                return;
            }

            const { pubkey: ataStr, account } = data.params.result.value;
            const slot = data.params.result.context.slot;

            logger.debug("Received program notification", {
                ata: ataStr,
                slot,
            });

            await this.processTokenTransfer(ataStr, slot);
        } catch (error) {
            logger.error("Error handling WebSocket message", {
                error: error.message,
                event: event.data,
            });
        }
    }

    async processTokenTransfer(ataStr, slot) {
        try {
            const ata = new PublicKey(ataStr);
            const connection = await this.connectionManager.getConnection();

            // --- Get the latest signature for this ATA ---
            const signatures = await retry(
                () => connection.getSignaturesForAddress(ata, { limit: 1 }),
                { maxRetries: 3, baseDelay: 1000 }
            );

            if (!signatures.length) {
                logger.debug("No signatures found for ATA", { ata: ataStr });
                return;
            }

            const signature = signatures[0].signature;

            // --- Check if we've already processed this signature ---
            if (this.processedSignatures.has(signature)) {
                logger.debug("Signature already processed", { signature });
                return;
            }

            // --- Add to processed signatures (with size limit) ---
            this.processedSignatures.add(signature);
            if (this.processedSignatures.size > config.app.maxProcessedSignatures) {
                const firstSignature = this.processedSignatures.values().next().value;
                this.processedSignatures.delete(firstSignature);
            }

            // --- Get transaction details ---
            const transferData = await this.getTransferData(connection, signature);
            if (transferData) {
                await this.handleTransfer(transferData);
            }
        } catch (error) {
            logger.error("Error processing token transfer", {
                error: error.message,
                ata: ataStr,
                slot,
            });
        }
    }

    async getTransferData(connection, signature) {
        try {
            const tx = await retry(
                () =>
                    connection.getParsedTransaction(signature, {
                        commitment: config.solana.commitment,
                        maxSupportedTransactionVersion: 0,
                    }),
                { maxRetries: 3, baseDelay: 1000 }
            );

            if (!tx) {
                logger.warn("Transaction not found", { signature });
                return null;
            }

            // Collect all instructions
            const allInstrs = [...tx.transaction.message.instructions];
            if (tx.meta?.innerInstructions) {
                tx.meta.innerInstructions.forEach((grp) => {
                    allInstrs.push(...grp.instructions);
                });
            }

            // Look for transfer/transferChecked instructions
            for (const instr of allInstrs) {
                if (!instr.programId.equals(config.splTokenProgram)) continue;

                const parsed = instr.parsed;
                if (!parsed) continue;

                if (parsed.type === "transfer" || parsed.type === "transferChecked") {
                    // For transferChecked, verify it's our mint
                    if (
                        parsed.type === "transferChecked" &&
                        parsed.info.mint !== config.tokens.mint.toBase58()
                    ) {
                        continue;
                    }

                    return await this.extractTransferInfo(
                        connection,
                        parsed,
                        signature,
                        tx.slot
                    );
                }
            }

            return null;
        } catch (error) {
            logger.error("Error getting transfer data", {
                error: error.message,
                signature,
            });
            return null;
        }
    }

    async extractTransferInfo(connection, parsed, signature, slot) {
        try {
            const { info, type } = parsed;

            // --- Get source and destination wallet addresses ---
            const [fromWallet, toWallet] = await Promise.all([
                this.getWalletAddress(connection, info.source),
                this.getWalletAddress(connection, info.destination),
            ]);

            // --- Calculate amount ---
            const amountRaw = info?.amount ?? info?.tokenAmount?.amount ?? "0";
            const decimals = config.tokens.decimals;
            const amountUi = Number(amountRaw) / Math.pow(10, decimals);

            return {
                signature,
                slot,
                from: fromWallet,
                to: toWallet,
                amount: amountUi,
                amountRaw,
                mint: config.tokens.mint.toBase58(),
                type,
                source: info.source,
                destination: info.destination,
            };
        } catch (error) {
            logger.error("Error extracting transfer info", {
                error: error.message,
                signature,
            });
            return null;
        }
    }

    async getWalletAddress(connection, ataAddress) {
        try {
            const ataInfo = await connection.getParsedAccountInfo(
                new PublicKey(ataAddress)
            );
            return ataInfo.value?.data.parsed?.info?.owner || "Unknown";
        } catch (error) {
            logger.warn("Failed to get wallet address", {
                error: error.message,
                ata: ataAddress,
            });
            return "Unknown";
        }
    }

    async handleTransfer(transferData) {
        try {
            // Log the transfer
            logger.logTransfer(transferData);

            //TODO: Here you can add additional processing:
            // - Store in database
            // - Send notifications
            // - Update metrics
            // - Trigger business logic

            console.log("=== Transfer Detected ===");
            console.log("Signature:", transferData.signature);
            console.log("Slot:", transferData.slot);
            console.log("From:", transferData.from);
            console.log("To:", transferData.to);
            console.log("Amount:", transferData.amount);
            console.log("Mint:", transferData.mint);
            console.log("========================");
        } catch (error) {
            logger.error("Error handling transfer", {
                error: error.message,
                transferData,
            });
        }
    }

    async stopListening() {
        this.isListening = false;
        logger.info("Token listener stopped");
    }

    getStatus() {
        return {
            isListening: this.isListening,
            processedSignatures: this.processedSignatures.size,
            maxProcessedSignatures: config.app.maxProcessedSignatures,
        };
    }
}

export default TokenListener;
