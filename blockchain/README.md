# ArthaProofRegistry — Polygon Deployment Guide

`ArthaProofRegistry.sol` stores **only** zero-PII salted SHA-256 Merkle roots (`bytes32 merkleRoot`), batch IDs (`bytes32 batchId`), trade counts, schema version, and block timestamps. No user names, emails, broker IDs, or raw trade rows are ever written on-chain.

## Supported Networks & Active RPC Endpoints

> **Important:** Do **not** use deprecated `polygon-rpc.com` or `rpc-amoy.polygon.technology` endpoints. Use the active public RPC endpoints below (or your Alchemy/Infura/QuickNode URL).

| Network | Chain ID | Recommended Public RPC URL | Block Explorer |
| --- | --- | --- | --- |
| **Polygon Amoy Testnet** (Default) | `80002` | `https://polygon-amoy-bor-rpc.publicnode.com` | `https://amoy.polygonscan.com` |
| **Polygon PoS Mainnet** | `137` | `https://polygon-bor-rpc.publicnode.com` | `https://polygonscan.com` |

## Option A: Quick Deploy via Remix IDE (Zero Local Solc Setup)

1. Open [Remix IDE](https://remix.ethereum.org) and upload `blockchain/contracts/ArthaProofRegistry.sol`.
2. In **Solidity Compiler**, choose compiler `0.8.28` (or `^0.8.28`) with EVM `cancun` or `paris` and enable optimization (`200` runs).
3. Get test POL on Polygon Amoy from the Polygon Faucet if deploying to testnet (`80002`).
4. In **Deploy & Run Transactions**:
   - Select **Injected Provider - MetaMask** switched to Polygon Amoy (`chainId: 80002`) or Polygon PoS (`137`).
   - Pass your server relayer wallet address as `initialRelayer` (or `0x0000000000000000000000000000000000000000` to use the deployer address as relayer).
   - Click **Deploy**.
5. Copy the deployed contract address into Vercel / `.env` as `PROOF_CONTRACT_ADDRESS`.

## Option B: Scripted Deploy via `deploy.mjs`

1. Export the compiled artifact JSON (`abi` + `bytecode`) to `blockchain/artifacts/ArthaProofRegistry.json` (gitignored).
2. Set environment variables (never commit private keys):
   ```powershell
   $env:POLYGON_RPC_URL="https://polygon-amoy-bor-rpc.publicnode.com"
   $env:RELAYER_PRIVATE_KEY="0x..."
   ```
3. Run:
   ```powershell
   node blockchain/scripts/deploy.mjs blockchain/artifacts/ArthaProofRegistry.json
   ```
4. Set `PROOF_CONTRACT_ADDRESS`, `POLYGON_CHAIN_ID`, `POLYGON_RPC_URL`, and `RELAYER_PRIVATE_KEY` in Vercel Project Environment Variables (Server-side only — never prefix with `VITE_`).
