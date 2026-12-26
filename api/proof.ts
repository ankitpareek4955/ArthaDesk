// Vercel Serverless Node.js Function (Fluid Compute Web API handler)
// Anchors zero-PII SHA-256 Merkle roots of canonicalized trade batches onto Polygon
// and verifies anchored proofs publicly without exposing user PII.

import { ethers } from "ethers";
import {
  checkEndpointRateLimit,
  extractCallerIp,
  getServerAdminSupabase,
  readBoundedJson,
  requireProEntitlement,
  sanitizeTextInput,
  validateSupabaseBearerJwt,
} from "./_security.js";

declare const process: {
  env: Record<string, string | undefined>;
};

const ALLOWED_ORIGINS = new Set([
  "http://localhost:5173",
  "https://localhost",
  "capacitor://localhost",
  "https://arthadesk.vercel.app",
  "https://arthadesk.in",
  "https://arthadesk.com",
]);

const DEFAULT_POLYGON_AMOY_RPC = "https://polygon-amoy-bor-rpc.publicnode.com";
const DEFAULT_POLYGON_MAINNET_RPC = "https://polygon-bor-rpc.publicnode.com";

const PROOF_REGISTRY_ABI = [
  "function anchorBatch(bytes32 batchId, bytes32 merkleRoot, uint32 tradeCount, uint16 schemaVersion) external",
  "function getAnchor(bytes32 batchId) external view returns (bytes32 merkleRoot, uint64 anchoredAt, uint32 tradeCount, uint16 schemaVersion, bool exists)",
  "function verifyBatch(bytes32 batchId, bytes32 expectedRoot) external view returns (bool matches, uint64 anchoredAt, uint32 tradeCount, uint16 schemaVersion)",
];

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface CanonicalTradeInput {
  id?: string;
  broker_name: string;
  entry_date: string;
  entry_type?: string;
  segment?: string | null;
  gross_amount: number;
  charges: number;
  net_amount: number;
  margin_used?: number;
  strategy?: string | null;
  mistake_tag?: string | null;
  is_expiry_day?: boolean;
}

interface NormalizedCanonicalTrade {
  broker_name: string;
  charges: number;
  entry_date: string;
  entry_type: string;
  gross_amount: number;
  id: string;
  is_expiry_day: boolean;
  margin_used: number;
  mistake_tag: string;
  net_amount: number;
  segment: string;
  strategy: string;
}

interface ProofAnchorRequestBody {
  periodLabel?: string;
  schemaVersion?: number;
  trades?: CanonicalTradeInput[];
}

function cleanEnv(raw: string | undefined): string {
  if (!raw) return "";
  return raw.trim().replace(/^["']|["']$/g, "");
}

function corsHeaders(request: Request): Record<string, string> {
  const origin = (request.headers.get("origin") || "").trim();
  const allowedOrigin = ALLOWED_ORIGINS.has(origin)
    ? origin
    : "https://arthadesk.vercel.app";

  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    Vary: "Origin",
  };
}

function jsonWithCors(
  request: Request,
  body: unknown,
  status = 200,
): Response {
  return Response.json(body, {
    status,
    headers: corsHeaders(request),
  });
}

function getExplorerTxUrl(chainId: number, txHash: string): string | null {
  if (!txHash || !txHash.startsWith("0x")) return null;
  if (chainId === 137) return `https://polygonscan.com/tx/${txHash}`;
  if (chainId === 80002) return `https://amoy.polygonscan.com/tx/${txHash}`;
  return null;
}

function resolveRpcUrl(chainId: number): string {
  const configured = cleanEnv(process.env.POLYGON_RPC_URL);
  if (configured) return configured;
  return chainId === 137 ? DEFAULT_POLYGON_MAINNET_RPC : DEFAULT_POLYGON_AMOY_RPC;
}

function toFixedNum(val: unknown): number {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  return Math.round(n * 100) / 100;
}

function canonicalizeTrade(
  raw: CanonicalTradeInput,
  index: number,
): NormalizedCanonicalTrade {
  return {
    broker_name: String(raw.broker_name || "Groww").trim() || "Groww",
    charges: toFixedNum(raw.charges),
    entry_date: String(raw.entry_date || "").slice(0, 10),
    entry_type: String(raw.entry_type || "TRADE").trim().toUpperCase(),
    gross_amount: toFixedNum(raw.gross_amount),
    id: String(raw.id || `row-${index}`),
    is_expiry_day: Boolean(raw.is_expiry_day),
    margin_used: toFixedNum(raw.margin_used),
    mistake_tag: String(raw.mistake_tag || "Followed Plan").trim(),
    net_amount: toFixedNum(raw.net_amount),
    segment: String(raw.segment || "").trim(),
    strategy: String(raw.strategy || "").trim(),
  };
}

function stableStringify(obj: NormalizedCanonicalTrade): string {
  // Explicitly sorted keys for cross-runtime canonical determinism
  const ordered: Record<string, unknown> = {
    broker_name: obj.broker_name,
    charges: obj.charges,
    entry_date: obj.entry_date,
    entry_type: obj.entry_type,
    gross_amount: obj.gross_amount,
    id: obj.id,
    is_expiry_day: obj.is_expiry_day,
    margin_used: obj.margin_used,
    mistake_tag: obj.mistake_tag,
    net_amount: obj.net_amount,
    segment: obj.segment,
    strategy: obj.strategy,
  };
  return JSON.stringify(ordered);
}

function bytesToHex(bytes: Uint8Array): string {
  let out = "";
  for (let i = 0; i < bytes.length; i += 1) {
    out += bytes[i].toString(16).padStart(2, "0");
  }
  return out;
}

async function sha256Bytes(data: Uint8Array): Promise<Uint8Array> {
  const digest = await globalThis.crypto.subtle.digest(
    "SHA-256",
    data as unknown as BufferSource,
  );
  return new Uint8Array(digest);
}

async function sha256Utf8(text: string): Promise<Uint8Array> {
  const encoded = new TextEncoder().encode(text);
  return sha256Bytes(encoded);
}

function compareBytes(a: Uint8Array, b: Uint8Array): number {
  const len = Math.min(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return a.length - b.length;
}

function concatBytes(a: Uint8Array, b: Uint8Array): Uint8Array {
  const combined = new Uint8Array(a.length + b.length);
  combined.set(a, 0);
  combined.set(b, a.length);
  return combined;
}

async function computeSaltedMerkleRoot(
  salt: string,
  trades: NormalizedCanonicalTrade[],
): Promise<string> {
  if (trades.length === 0) {
    throw new Error("Cannot compute Merkle root for zero trades.");
  }

  let level: Uint8Array[] = await Promise.all(
    trades.map((trade, idx) =>
      sha256Utf8(`${salt}|${idx}|${stableStringify(trade)}`),
    ),
  );

  while (level.length > 1) {
    const nextLevel: Uint8Array[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const left = level[i];
      const right = i + 1 < level.length ? level[i + 1] : level[i];
      const ordered =
        compareBytes(left, right) <= 0
          ? concatBytes(left, right)
          : concatBytes(right, left);
      nextLevel.push(await sha256Bytes(ordered));
    }
    level = nextLevel;
  }

  return `0x${bytesToHex(level[0])}`;
}

function generateSaltHex(): string {
  const arr = new Uint8Array(16);
  globalThis.crypto.getRandomValues(arr);
  return bytesToHex(arr);
}

export async function OPTIONS(request: Request) {
  return new Response(null, {
    status: 204,
    headers: corsHeaders(request),
  });
}

export async function GET(request: Request) {
  let stage = "init";
  try {
    const url = new URL(request.url);
    const proofId = (url.searchParams.get("id") || "").trim();

    const chainId = Number(cleanEnv(process.env.POLYGON_CHAIN_ID) || "80002") || 80002;
    const rpcUrl = resolveRpcUrl(chainId);
    const contractAddress = cleanEnv(process.env.PROOF_CONTRACT_ADDRESS);
    const relayerKey = cleanEnv(process.env.RELAYER_PRIVATE_KEY);
    stage = "supabase_admin_init";
    const adminSupabase = getServerAdminSupabase();

    if (!proofId) {
      return jsonWithCors(request, {
        ok: true,
        service: "arthadesk-proof-api",
        chainId,
        configured: {
          supabaseAdmin: Boolean(adminSupabase),
          rpcUrl: Boolean(rpcUrl),
          contractAddress: Boolean(contractAddress),
          relayerConfigured: Boolean(relayerKey),
        },
      });
    }

    if (!UUID_REGEX.test(proofId)) {
      return jsonWithCors(request, { error: "Invalid proof ID format.", stage }, 400);
    }

    stage = "rate_limit";
    const verifyRate = await checkEndpointRateLimit({
      bucketKey: `proof_verify:${extractCallerIp(request)}`,
      maxRequests: 60,
      windowSeconds: 60,
    });
    if (!verifyRate.allowed) {
      return Response.json(
        {
          error: `Rate limit exceeded. Retry in ${verifyRate.retryAfterSeconds}s.`,
          retryAfterSeconds: verifyRate.retryAfterSeconds,
          stage,
        },
        {
          status: 429,
          headers: {
            ...corsHeaders(request),
            "Retry-After": String(verifyRate.retryAfterSeconds),
          },
        },
      );
    }

    if (!adminSupabase) {
      return jsonWithCors(
        request,
        {
          error: "Supabase service role credentials are not configured on the server.",
          stage,
        },
        503,
      );
    }

    stage = "fetch_proof_row";
    const { data: proofRow, error: proofErr } = await adminSupabase
      .from("trade_proofs")
      .select(
        "id, period_label, trade_count, net_pnl, merkle_root, batch_id_hex, tx_hash, chain_id, contract_address, schema_version, anchored_at",
      )
      .eq("id", proofId)
      .maybeSingle();

    if (proofErr) {
      console.error("Failed to fetch trade_proofs:", proofErr);
      return jsonWithCors(request, { error: proofErr.message }, 500);
    }

    if (!proofRow) {
      return jsonWithCors(request, { error: "Proof record not found." }, 404);
    }

    const { data: snapshotRow, error: snapErr } = await adminSupabase
      .from("trade_proof_snapshots")
      .select("salt, canonical_trades")
      .eq("proof_id", proofId)
      .maybeSingle();

    if (snapErr) {
      console.error("Failed to fetch trade_proof_snapshots:", snapErr);
    }

    let snapshotPresent = false;
    let snapshotErased = true;
    let merkleMatch = true;
    let recomputedRoot = proofRow.merkle_root as string;

    if (
      snapshotRow &&
      typeof snapshotRow.salt === "string" &&
      Array.isArray(snapshotRow.canonical_trades) &&
      snapshotRow.canonical_trades.length > 0
    ) {
      snapshotPresent = true;
      snapshotErased = false;
      const normalized = (snapshotRow.canonical_trades as CanonicalTradeInput[]).map(
        (t, idx) => canonicalizeTrade(t, idx),
      );
      recomputedRoot = await computeSaltedMerkleRoot(snapshotRow.salt, normalized);
      merkleMatch =
        recomputedRoot.toLowerCase() === String(proofRow.merkle_root).toLowerCase();
    }

    const targetChainId = Number(proofRow.chain_id || chainId) || 80002;
    const targetContract =
      cleanEnv(String(proofRow.contract_address || "")) || contractAddress;
    const targetRpc = resolveRpcUrl(targetChainId);

    let onChainVerified = false;
    let onChainTimestamp: number | null = null;
    let onChainTradeCount: number | null = null;
    let onChainSchemaVersion: number | null = null;
    let verificationError: string | null = null;

    if (targetContract && ethers.isAddress(targetContract)) {
      try {
        const provider = new ethers.JsonRpcProvider(targetRpc);
        const contract = new ethers.Contract(
          targetContract,
          PROOF_REGISTRY_ABI,
          provider,
        );
        const rootToCheck = snapshotPresent ? recomputedRoot : proofRow.merkle_root;
        const result = await contract.verifyBatch(proofRow.batch_id_hex, rootToCheck);
        onChainVerified = Boolean(result[0]);
        onChainTimestamp = Number(result[1]) || null;
        onChainTradeCount = Number(result[2]) || null;
        onChainSchemaVersion = Number(result[3]) || null;
      } catch (chainErr) {
        console.error("On-chain verifyBatch error:", chainErr);
        verificationError =
          chainErr instanceof Error ? chainErr.message : "On-chain verification call failed.";
      }
    } else {
      verificationError = "Contract address not configured for on-chain lookup.";
    }

    return jsonWithCors(request, {
      ok: true,
      proofId: proofRow.id,
      periodLabel: proofRow.period_label,
      tradeCount: proofRow.trade_count,
      netPnl: Number(proofRow.net_pnl),
      schemaVersion: proofRow.schema_version,
      merkleRoot: proofRow.merkle_root,
      recomputedRoot,
      merkleMatch,
      snapshotPresent,
      snapshotErased,
      batchIdHex: proofRow.batch_id_hex,
      txHash: proofRow.tx_hash,
      chainId: targetChainId,
      contractAddress: targetContract,
      explorerUrl: getExplorerTxUrl(targetChainId, String(proofRow.tx_hash || "")),
      anchoredAt: proofRow.anchored_at,
      onChainVerified,
      onChainTimestamp,
      onChainTradeCount,
      onChainSchemaVersion,
      verificationError,
      disclaimer:
        "Zero-PII cryptographic audit proof of recorded journal entries; verifies immutability since anchor timestamp without exposing personal or broker details.",
    });
  } catch (err) {
    console.error(`GET /api/proof error [${stage}]:`, err);
    return jsonWithCors(
      request,
      {
        error: err instanceof Error ? err.message : "Failed to verify proof.",
        stage,
      },
      500,
    );
  }
}

export async function POST(request: Request) {
  let stage = "auth";
  try {
    const auth = await validateSupabaseBearerJwt(request);
    if (!auth.ok) {
      return jsonWithCors(request, { error: auth.error, stage }, auth.status);
    }

    stage = "pro_entitlement";
    const proCheck = await requireProEntitlement(
      auth.user.id,
      "Polygon Merkle integrity proof anchoring",
    );
    if (!proCheck.ok) {
      return jsonWithCors(
        request,
        {
          error: proCheck.error,
          code: proCheck.status === 403 ? "PRO_REQUIRED" : undefined,
          stage,
        },
        proCheck.status,
      );
    }

    stage = "supabase_admin_init";
    const adminSupabase = getServerAdminSupabase();
    if (!adminSupabase) {
      return jsonWithCors(
        request,
        {
          error:
            "Server missing valid SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables.",
          stage,
        },
        503,
      );
    }

    stage = "config_check";
    const chainId = Number(cleanEnv(process.env.POLYGON_CHAIN_ID) || "80002") || 80002;
    const rpcUrl = resolveRpcUrl(chainId);
    const contractAddress = cleanEnv(process.env.PROOF_CONTRACT_ADDRESS);
    const relayerKey = cleanEnv(process.env.RELAYER_PRIVATE_KEY);

    if (!contractAddress || !ethers.isAddress(contractAddress) || !relayerKey) {
      return jsonWithCors(
        request,
        {
          error:
            "Blockchain anchoring is not configured yet (PROOF_CONTRACT_ADDRESS / RELAYER_PRIVATE_KEY missing on server).",
          stage,
        },
        503,
      );
    }

    stage = "rate_limit";
    const anchorRate = await checkEndpointRateLimit({
      bucketKey: `proof_anchor:${auth.user.id}`,
      maxRequests: 10,
      windowSeconds: 60,
    });
    if (!anchorRate.allowed) {
      return Response.json(
        {
          error: `Rate limit exceeded. Wait ${anchorRate.retryAfterSeconds}s before anchoring another batch.`,
          retryAfterSeconds: anchorRate.retryAfterSeconds,
          stage,
        },
        {
          status: 429,
          headers: {
            ...corsHeaders(request),
            "Retry-After": String(anchorRate.retryAfterSeconds),
          },
        },
      );
    }

    stage = "read_body";
    const parsedBody = await readBoundedJson<ProofAnchorRequestBody>(
      request,
      512 * 1024,
    );
    if (!parsedBody.ok) {
      return jsonWithCors(request, { error: parsedBody.error, stage }, parsedBody.status);
    }

    stage = "anchor_and_persist";
    const body = parsedBody.data;
    const periodLabel =
      sanitizeTextInput(body.periodLabel, 64) || "Recent Trades";
    const schemaVersion = Math.max(
      1,
      Math.min(65535, Number(body.schemaVersion || 1)),
    );
    const rawTrades = Array.isArray(body.trades) ? body.trades : [];

    if (rawTrades.length < 1 || rawTrades.length > 500) {
      return jsonWithCors(
        request,
        { error: "Proof batch must contain between 1 and 500 trades." },
        400,
      );
    }

    const canonicalTrades = rawTrades
      .map((t, idx) => canonicalizeTrade(t, idx))
      .sort((a, b) => {
        const d = a.entry_date.localeCompare(b.entry_date);
        if (d !== 0) return d;
        return a.id.localeCompare(b.id);
      });

    const netPnl =
      Math.round(
        canonicalTrades.reduce((acc, row) => acc + Number(row.net_amount || 0), 0) * 100,
      ) / 100;

    const proofId = globalThis.crypto.randomUUID();
    const salt = generateSaltHex();
    const merkleRoot = await computeSaltedMerkleRoot(salt, canonicalTrades);
    const batchIdHex = ethers.keccak256(ethers.toUtf8Bytes(proofId));

    const provider = new ethers.JsonRpcProvider(rpcUrl);
    const wallet = new ethers.Wallet(relayerKey, provider);
    const contract = new ethers.Contract(contractAddress, PROOF_REGISTRY_ABI, wallet);

    const tx = await contract.anchorBatch(
      batchIdHex,
      merkleRoot,
      canonicalTrades.length,
      schemaVersion,
    );
    const receipt = await tx.wait(1);
    const txHash = String(receipt?.hash || tx.hash);
    const anchoredAt = new Date().toISOString();

    const { error: insertProofErr } = await adminSupabase.from("trade_proofs").insert({
      id: proofId,
      user_id: auth.user.id,
      period_label: periodLabel,
      trade_count: canonicalTrades.length,
      net_pnl: netPnl,
      merkle_root: merkleRoot,
      batch_id_hex: batchIdHex,
      tx_hash: txHash,
      chain_id: chainId,
      contract_address: contractAddress,
      schema_version: schemaVersion,
      anchored_at: anchoredAt,
    });

    if (insertProofErr) {
      console.error("Failed to insert trade_proofs after tx:", insertProofErr);
      return jsonWithCors(
        request,
        {
          error: `On-chain tx succeeded (${txHash}), but saving proof metadata failed: ${insertProofErr.message}`,
          txHash,
        },
        500,
      );
    }

    const { error: insertSnapErr } = await adminSupabase
      .from("trade_proof_snapshots")
      .insert({
        proof_id: proofId,
        user_id: auth.user.id,
        salt,
        canonical_trades: canonicalTrades,
      });

    if (insertSnapErr) {
      console.error("Failed to insert trade_proof_snapshots:", insertSnapErr);
    }

    return jsonWithCors(request, {
      ok: true,
      proofId,
      periodLabel,
      tradeCount: canonicalTrades.length,
      netPnl,
      schemaVersion,
      merkleRoot,
      batchIdHex,
      txHash,
      chainId,
      contractAddress,
      explorerUrl: getExplorerTxUrl(chainId, txHash),
      anchoredAt,
      verifyPath: `?verify=${proofId}`,
    });
  } catch (err) {
    console.error(`POST /api/proof error [${stage}]:`, err);
    return jsonWithCors(
      request,
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to anchor trade proof on Polygon.",
        stage,
      },
      500,
    );
  }
}
