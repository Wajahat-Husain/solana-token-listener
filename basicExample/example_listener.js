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

const connection = new Connection(rpcUrl, "confirmed");
const processedSignatures = new Set();

const main = async () => {
  const mintInfo = await connection.getParsedAccountInfo(OUTLAW_ACCOUNT);
  const decimals = mintInfo.value?.data.parsed.info.decimals || 0;

  console.log("Connecting...");
  console.log(`Listening for transfers of mint: ${OUTLAW_ACCOUNT.toBase58()}`);

  // Helius transactionSubscribe method
  const subscribeRequest = {
    jsonrpc: "2.0",
    id: 1,
    method: "programSubscribe",
    params: [
      SPL_TOKEN_PROGRAM_ID.toBase58(),
      {
        commitment: "confirmed",
        encoding: "base64",
        filters: [
          {
            memcmp: {
              offset: 0,
              bytes: OUTLAW_ACCOUNT.toBase58(),
            },
          },
        ],
      },
    ],
  };

  const ws = new WebSocket(wsUrl);

  ws.onopen = () => {
    console.log("WebSocket connection opened.");
    ws.send(JSON.stringify(subscribeRequest));
  };

  ws.onmessage = async (event) => {
    const data = JSON.parse(event.data);
    if (data.method !== "programNotification" || !data.params?.result?.value)
      return;
    const { pubkey: ataStr, account } = data.params.result.value;
    const slot = data.params.result.context.slot;

    const ata = new PublicKey(ataStr);

    // Get the latest signature for this ATA
    const signatures = await connection.getSignaturesForAddress(ata, {
      limit: 1,
    });
    if (!signatures.length) return;

    const signature = signatures[0].signature;
    if (processedSignatures.has(signature)) return;
    processedSignatures.add(signature);

    console.log("New change for ATA:", ataStr, "in tx:", signature);

    const tx = await connection.getParsedTransaction(signature, {
      commitment: "confirmed",
      maxSupportedTransactionVersion: 0,
    });
    if (!tx) return;

    // Collect instructions
    const allInstrs = [...tx.transaction.message.instructions];
    if (tx.meta?.innerInstructions) {
      tx.meta.innerInstructions.forEach((grp) => {
        allInstrs.push(...grp.instructions);
      });
    }

    // Look for transfer/transferChecked with your mint
    for (const instr of allInstrs) {
      if (!instr.programId.equals(SPL_TOKEN_PROGRAM_ID)) continue;
      const parsed = instr.parsed;
      if (!parsed) continue;

      if (parsed.type === "transfer" || parsed.type === "transferChecked") {
        if (
          parsed.type === "transferChecked" &&
          parsed.info.mint !== OUTLAW_ACCOUNT.toBase58()
        )
          continue;

        // Fetch owners
        let fromWallet = parsed.info.authority || "Unknown";
        let toWallet = "Unknown";
        try {
          const sourceInfo = await connection.getParsedAccountInfo(
            new PublicKey(parsed.info.source)
          );
          if (sourceInfo.value?.data.parsed?.info?.owner) {
            fromWallet = sourceInfo.value.data.parsed.info.owner;
          }

          const destInfo = await connection.getParsedAccountInfo(
            new PublicKey(parsed.info.destination)
          );
          if (destInfo.value?.data.parsed?.info?.owner) {
            toWallet = destInfo.value.data.parsed.info.owner;
          }
        } catch (e) {
          console.error("Error fetching ATA owners:", e);
          continue;
        }

        const amountRaw =
          parsed.info.amount ?? parsed.info.tokenAmount?.amount ?? "0";
        const txDecimals =
          parsed.type === "transferChecked"
            ? parsed.info.tokenAmount?.decimals ?? decimals
            : decimals;
        const amountUi = Number(amountRaw) / Math.pow(10, txDecimals);

        console.log("=== Transfer Found ===");
        console.log("Signature:", signature);
        console.log("Slot:", slot);
        console.log("From wallet:", fromWallet);
        console.log("To wallet:", toWallet);
        console.log("Amount:", amountUi, `(raw=${amountRaw})`);
        console.log("======================");
      }
    }
  };

  ws.onclose = () => {
    console.log("WebSocket connection closed. Reconnecting...");
    setTimeout(() => main(), 1000); // Attempt to reconnect
  };

  ws.onerror = (err) => {
    console.error("WebSocket error:", err);
  };
};

main().catch(console.error);
