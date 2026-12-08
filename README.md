# Crowdly: Decentralized Crowdfunding & Milestone Escrow on Ethereum

A blockchain mini project (BCT) implementing transparent, decentralized crowdfunding with **milestone-based escrow** and **on-chain backer governance**.

Backers contribute ETH to a smart contract that holds funds in escrow. Instead of releasing 100% of the funds upfront to creators upon reaching a goal (which introduces exit-scam / rug-pull risks), funds are disbursed in progressive tranches upon backer consensus. If a creator abandons a project or fails to deliver, backers can claim emergency pro-rata refunds of remaining escrowed funds.

**Live App:** [https://crowdly-smoky.vercel.app](https://crowdly-smoky.vercel.app)  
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
- **"Browse First, Connect Later":** Anyone can explore active campaigns, stats, and project details in read-only mode via public Sepolia RPC without connecting a wallet first.
- **Search, Category & Status Filtering:** Real-time search across titles, descriptions, categories (`Tech`, `Creative`, `Community`, `Web3`, `General`) with live campaign counts, status filters (`Active`, `Funded`, `Missed Goal`, `Milestone Escrow`, `Backed by Me`, `Created by Me`), and sorting (`Newest`, `Most Funded`, `Ending Soon`, `Highest Goal`).
- **"My Activity" Dashboard:** Connected wallets see total ETH pledged, backed/created counts, open milestone votes awaiting decision, and one-click claimable withdrawals or refunds.
- **Real-Time On-Chain Sync & Tx Feedback:** Subscribes to contract events (`Contributed`, `CampaignCreated`, `MilestoneVoted`, etc.) for automatic updates, includes clickable Etherscan transaction links in toasts, and warns before submitting pledges that exceed wallet balance.
- **Form Draft Persistence & Mobile Polish:** Auto-saves campaign drafts to `localStorage`, provides duration presets (`7d`, `14d`, `30d`), equal-split milestone calculation, live image previews, and a collapsible mobile campaign launcher.
- **Beginner Onboarding:** Built-in **How It Works** guide modal and contextual **"What's this?"** explainers covering Milestone Escrow, weighted voting, pro-rata refunds, and Sepolia test ETH.
- **Dual Currency Valuation & Interactive Modal:** Real-time ETH/USD conversions, shareable deep-links (`/#campaign-<id>`), visual milestone roadmap, proof-of-work links, backer ledger with contribution shares, and live voting controls.

---

## Tech Stack

| Layer | Tools |
| :--- | :--- |
| **Smart Contract** | Solidity 0.8.28 with `viaIR` & optimization (200 runs) |
| **Testing & Dev** | Hardhat 2, Chai, Hardhat Network Helpers (25 passing unit tests) |
| **Frontend** | React 19, Vite, Tailwind CSS, `motion`, `lucide-react` (Neo-Brutalist design) |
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
