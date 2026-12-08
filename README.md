# Crowdly: Decentralized Crowdfunding & Milestone Escrow on Ethereum

A blockchain mini project (BCT) implementing transparent, decentralized crowdfunding with **milestone-based escrow** and **on-chain backer governance**.

Backers contribute ETH to a smart contract that holds funds in escrow. Instead of releasing 100% of the funds upfront to creators upon reaching a goal (which introduces exit-scam / rug-pull risks), funds are disbursed in progressive tranches upon backer consensus. If a creator abandons a project or fails to deliver, backers can claim emergency pro-rata refunds of remaining escrowed funds.

**Network:** Ethereum Sepolia testnet  
**Contract:** `0x10eE6C13eE0FAdA86F40cdaD459F62A6d52d0dd4`  
**Explorer:** [https://sepolia.etherscan.io/address/0x10eE6C13eE0FAdA86F40cdaD459F62A6d52d0dd4](https://sepolia.etherscan.io/address/0x10eE6C13eE0FAdA86F40cdaD459F62A6d52d0dd4)

---

## 🌟 Key Features

### 1. Smart Contract & Governance Architecture
- **Dual Campaign Modes:**
  - **Standard Campaign:** All-or-nothing funding with lump-sum withdrawal upon reaching goal.
  - **Milestone Escrow Campaign:** Multi-tranche funding with custom milestone targets and deliverables.
- **On-Chain Backer Governance:**
  - Creators submit proof of delivery (e.g. GitHub PR, audit report, live demo link).
  - Backers vote with weight proportional to their contributed ETH.
  - Strict majority (>50% weighted consensus) unlocks the milestone tranche.
- **Emergency Investor Protection:** Backers can trigger pro-rata refunds of unreleased escrow funds if a project is abandoned after reaching its goal.
- **Scalable Pagination:** `getCampaignsPaginated(offset, limit)` for gas-efficient querying.

### 2. Frontend & User Experience (UX)
- **"Browse First, Connect Later":** Anyone can explore active campaigns, stats, and project details in read-only mode without being forced to connect a wallet first.
- **Search & Category Navigation:** Real-time search across titles, descriptions, categories (`Tech`, `Creative`, `Community`, `Web3`), and creators.
- **Sorting Options:** Sort by `Newest`, `Most Funded`, `Ending Soon`, and `Highest Goal`.
- **Dual Currency Valuation:** Real-time ETH and USD conversions (e.g., `0.5 ETH (~$1,600 USD)`).
- **Interactive Project Modal:** Deep project inspection view featuring high-res media, full pitch narrative, visual milestone roadmap, proof-of-work links, backer feed, and live voting controls.

---

## Tech Stack

| Layer | Tools |
| :--- | :--- |
| **Smart Contract** | Solidity 0.8.28 with `viaIR` & optimization (200 runs) |
| **Testing & Dev** | Hardhat 2, Chai, Hardhat Network Helpers (25 passing unit tests) |
| **Frontend** | React 19, Vite, Tailwind CSS (Neo-Brutalist design) |
| **Web3 Client** | Ethers.js v6, Browser Wallet (MetaMask, Rabby) + Public RPC fallback |
| **Network** | Hardhat local node, Sepolia testnet |

---

## Smart Contract Functions

| Function | Access | Purpose |
| :--- | :--- | :--- |
| `createCampaign` | Anyone | Create standard single-tranche campaign |
| `createMilestoneCampaign` | Anyone | Create multi-tranche milestone escrow campaign |
| `contribute` | Anyone | Pledge ETH before campaign deadline |
| `requestMilestoneRelease` | Creator | Submit proof of delivery to request tranche payout |
| `voteMilestone` | Contributors | Cast weighted YES/NO vote on milestone release |
| `withdrawMilestone` | Creator | Withdraw approved milestone tranche |
| `withdraw` | Creator | Withdraw 100% funds for standard campaign (after deadline & goal met) |
| `refund` | Contributor | Reclaim full contribution if campaign missed funding goal |
| `refundUnreleasedMilestones`| Contributor | Reclaim pro-rata share of remaining escrow if project stalls |

---

## Running Locally

Requirements: Node.js (18 to 22 LTS or newer), browser wallet.

```bash
# 1. Smart Contract tests and deployment
cd contracts-app
npm install
npx hardhat test                                            # Runs 25 unit tests
npx hardhat node                                           # Terminal 1: local Ethereum node
npx hardhat run scripts/deploy.js --network localhost      # Terminal 2: deploy contract

# 2. Frontend Application
cd ../frontend
npm install
npm run dev
```

Connect your browser wallet to `http://127.0.0.1:8545` (Chain ID `31337`).

To skip a campaign deadline on your local node:
```bash
npx hardhat run scripts/skip-time.js --network localhost
```
