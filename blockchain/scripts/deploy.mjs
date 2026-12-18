import fs from "node:fs";
import path from "node:path";
import { ethers } from "ethers";

/**
 * Standalone ethers v6 deployment script for ArthaProofRegistry.
 *
 * Usage:
 *   node blockchain/scripts/deploy.mjs [path/to/compiled-artifact.json]
 *
 * Required env vars:
 *   POLYGON_RPC_URL        (e.g. https://polygon-amoy-bor-rpc.publicnode.com)
 *   RELAYER_PRIVATE_KEY    (0x-prefixed funded deployer/relayer private key)
 * Optional:
 *   INITIAL_RELAYER        (defaults to deployer wallet address)
 */
async function main() {
  const rpcUrl = (process.env.POLYGON_RPC_URL || "https://polygon-amoy-bor-rpc.publicnode.com").trim();
  const privateKey = (process.env.RELAYER_PRIVATE_KEY || "").trim().replace(/^["']|["']$/g, "");
  const artifactArg = process.argv[2] || "blockchain/artifacts/ArthaProofRegistry.json";
  const artifactPath = path.resolve(process.cwd(), artifactArg);

  if (!privateKey) {
    throw new Error("Missing RELAYER_PRIVATE_KEY environment variable.");
  }
  if (!fs.existsSync(artifactPath)) {
    throw new Error(
      `Compiled artifact JSON not found at ${artifactPath}. Compile ArthaProofRegistry.sol first (via Remix or solc) and pass the JSON path.`
    );
  }

  const rawArtifact = JSON.parse(fs.readFileSync(artifactPath, "utf8"));
  const abi = rawArtifact.abi;
  const bytecode =
    typeof rawArtifact.bytecode === "string"
      ? rawArtifact.bytecode
      : rawArtifact.bytecode?.object || rawArtifact.data?.bytecode?.object;

  if (!Array.isArray(abi) || !bytecode) {
    throw new Error("Artifact JSON must include valid `abi` and `bytecode`.");
  }

  const provider = new ethers.JsonRpcProvider(rpcUrl);
  const wallet = new ethers.Wallet(privateKey, provider);
  const network = await provider.getNetwork();
  const initialRelayer = (process.env.INITIAL_RELAYER || wallet.address).trim();

  console.log(`Deploying ArthaProofRegistry to chainId=${network.chainId.toString()} from ${wallet.address}...`);
  const factory = new ethers.ContractFactory(abi, bytecode, wallet);
  const contract = await factory.deploy(initialRelayer);
  await contract.waitForDeployment();

  const deployedAddress = await contract.getAddress();
  const deployTx = contract.deploymentTransaction();

  console.log("Deployment successful:");
  console.log(`  PROOF_CONTRACT_ADDRESS=${deployedAddress}`);
  console.log(`  POLYGON_CHAIN_ID=${network.chainId.toString()}`);
  console.log(`  INITIAL_RELAYER=${initialRelayer}`);
  if (deployTx) {
    console.log(`  TX_HASH=${deployTx.hash}`);
  }
}

main().catch((err) => {
  console.error("Deployment failed:", err instanceof Error ? err.message : err);
  process.exit(1);
});
