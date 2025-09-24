import { Connection, PublicKey } from "@solana/web3.js";
import dotenv from "dotenv";
dotenv.config();

// --- Outlaw Token Address ---
const OUTLAW_ACCOUNT = new PublicKey(process.env.SOLANA_TOKEN_MINT);
const SPL_TOKEN_PROGRAM_ID = new PublicKey(
  process.env.SOLANA_SPL_TOKEN_PROGRAM
);

const heliusApiKey = process.env.HELIUS_API_KEY;
const rpcUrl = process.env.SOLANA_RPC_URL;
const wsUrl = process.env.SOLANA_WS_URL;

const main = async () => {
  const connection = new Connection(rpcUrl, {
    commitment: "confirmed",
    wsEndpoint: wsUrl,
  });

  console.log("Connecting...");
  console.log(`Listening for transfers of mint: ${OUTLAW_ACCOUNT.toBase58()}`);

  const subId = connection.onLogs(
    OUTLAW_ACCOUNT,
    async (logs) => {
      const { signature, logs: txLogs } = logs;
      console.log(signature, ": signature");
      if (!signature) return;

      if (!txLogs.some((log) => log.includes("Instruction: Transfer"))) return;

      const tx = await connection.getParsedTransaction(signature, {
        commitment: "confirmed",
        maxSupportedTransactionVersion: 0,
      });
      if (!tx) return;

      // Collect instructions
      const allInstrs = [...tx.transaction.message.instructions];
      if (tx.meta?.innerInstructions) {
        for (const grp of tx.meta.innerInstructions) {
          allInstrs.push(...grp.instructions);
        }
      }

      // Look for transfer/transferChecked with your mint
      for (const instr of allInstrs) {
        const parsed = instr.parsed;
        if (!parsed) continue;

        if (
          (parsed.type === "transfer" || parsed.type === "transferChecked") &&
          parsed.info.mint === OUTLAW_ACCOUNT.toBase58()
        ) {
          const amount =
            parsed.info.amount ?? parsed.info.tokenAmount?.amount ?? "0";
          const decimals =
            parsed.info.tokenAmount?.decimals ?? parsed.info.decimals ?? 0;

          console.log("=== Transfer Found ===");
          console.log("Signature:", signature);
          console.log("Slot:", tx.slot);
          console.log("From (ATA):", parsed.info.source);
          console.log("To (ATA):", parsed.info.destination);
          console.log(
            "Amount:",
            Number(amount) / Math.pow(10, decimals),
            `(raw=${amount})`
          );
          console.log("======================");
        }
      }
    },
    "confirmed"
  );

  console.log(`Subscribed with ID: ${subId}`);
  process.stdin.resume(); // keep alive
};

main().catch((err) => {
  console.error("Error in listener:", err);
});
