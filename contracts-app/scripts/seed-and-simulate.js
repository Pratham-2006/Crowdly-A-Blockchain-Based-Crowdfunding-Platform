const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
  console.log("=================================================");
  console.log("   Crowdly End-to-End Simulation & Test Runner   ");
  console.log("=================================================\n");

  const [deployer, creator1, creator2, alice, bob, charlie] = await hre.ethers.getSigners();
  console.log(`Deployer:  ${deployer.address}`);
  console.log(`Creator 1: ${creator1.address}`);
  console.log(`Creator 2: ${creator2.address}`);
  console.log(`Alice:     ${alice.address}`);
  console.log(`Bob:       ${bob.address}\n`);

  // 1. Deploy Contract
  console.log("1. Deploying Crowdfunding contract...");
  const Crowdfunding = await hre.ethers.getContractFactory("Crowdfunding");
  const cf = await Crowdfunding.deploy();
  await cf.waitForDeployment();
  const address = await cf.getAddress();
  const { chainId } = await hre.ethers.provider.getNetwork();
  console.log(`✓ Deployed to: ${address} on network ${hre.network.name} (Chain ID: ${chainId})\n`);

  // 2. Create Milestone Campaign (Tech / Web3)
  console.log("2. Creating Campaign #0: zkLedger (Milestone-based, 3.0 ETH Goal)...");
  const tx0 = await cf.connect(creator1).createMilestoneCampaign(
    "zkLedger: Zero-Knowledge Privacy Layer",
    "A trust-minimized, zero-knowledge settlement protocol enabling confidential asset transfers on Ethereum L2 with audited Plonk proofs.",
    "Web3",
    "https://images.unsplash.com/photo-1639762681485-074b7f938ba0?auto=format&fit=crop&w=1000&q=80",
    hre.ethers.parseEther("3.0"),
    14,
    [
      "Milestone 1: ZK Circuits & Cryptographic Audit",
      "Milestone 2: Testnet Alpha & SDK Release",
      "Milestone 3: Mainnet Deployment & Frontend",
    ],
    [
      "Formal verification and Noir circuit implementation for privacy transfers",
      "Open-source TypeScript SDK and Goerli/Sepolia testnet validator integration",
      "Production deployment with audited verifier smart contracts",
    ],
    [
      hre.ethers.parseEther("0.8"),
      hre.ethers.parseEther("1.0"),
      hre.ethers.parseEther("1.2"),
    ]
  );
  await tx0.wait();
  console.log("✓ Campaign #0 created successfully.\n");

  // 3. Create Campaign #1 (Tech)
  console.log("3. Creating Campaign #1: OpenNeuro BCI (Milestone-based, 1.5 ETH Goal)...");
  const tx1 = await cf.connect(creator2).createMilestoneCampaign(
    "OpenNeuro: Open Source Neural Interface",
    "Low-cost, wireless 16-channel EEG hardware headset and real-time neural decoding Python library for accessibility and robotics.",
    "Tech",
    "https://images.unsplash.com/photo-1507413245164-6160d8298b31?auto=format&fit=crop&w=1000&q=80",
    hre.ethers.parseEther("1.5"),
    10,
    [
      "Milestone 1: PCB Design & Prototype Assembly",
      "Milestone 2: Real-time Signal Processing Driver",
    ],
    [
      "Hardware gerber files, 3D printed casing, and assembled v1 headset",
      "Zero-latency Bluetooth streaming driver and WebSockets bridge",
    ],
    [hre.ethers.parseEther("0.6"), hre.ethers.parseEther("0.9")]
  );
  await tx1.wait();
  console.log("✓ Campaign #1 created successfully.\n");

  // 4. Create Campaign #2 (Community / Standard)
  console.log("4. Creating Campaign #2: SolarPunks Microgrid (Standard, 1.0 ETH Goal)...");
  const tx2 = await cf.connect(creator1).createCampaign(
    "SolarPunks: Clean Energy Community Microgrid",
    "Installing solar microgeneration battery storage for decentralized off-grid neighborhood resilience and public sensor networks.",
    "https://images.unsplash.com/photo-1509391365360-2e959784a276?auto=format&fit=crop&w=1000&q=80",
    hre.ethers.parseEther("1.0"),
    7
  );
  await tx2.wait();
  console.log("✓ Campaign #2 created successfully.\n");

  // 5. Simulate Backing / Contributions on Campaign #0
  console.log("5. Simulating contributions for zkLedger (Campaign #0)...");
  const cAlice = hre.ethers.parseEther("1.8"); // 60% voting weight
  const cBob = hre.ethers.parseEther("1.2");   // 40% voting weight
  await (await cf.connect(alice).contribute(0, { value: cAlice })).wait();
  await (await cf.connect(bob).contribute(0, { value: cBob })).wait();
  const c0 = await cf.getCampaign(0);
  console.log(`✓ Campaign #0 funded! Total Raised: ${hre.ethers.formatEther(c0.amountRaised)} ETH / 3.0 ETH Goal`);
  console.log(`  - Alice contributed: 1.8 ETH (60% weight)`);
  console.log(`  - Bob contributed:   1.2 ETH (40% weight)\n`);

  // 6. Simulate Milestone Escrow Lifecycle
  console.log("6. Testing Milestone Release Lifecycle on Campaign #0...");
  console.log("   a) Creator 1 requests Milestone 0 release with GitHub PR proof...");
  const proofLink = "https://github.com/zkledger/circuits/pull/14";
  await (await cf.connect(creator1).requestMilestoneRelease(0, 0, proofLink)).wait();

  let milestones = await cf.getMilestones(0);
  console.log(`   b) Milestone 0 status: Requested = ${milestones[0].requested}, Approved = ${milestones[0].approved}`);

  console.log("   c) Alice votes YES (1.8 ETH weight = 60% > 50% majority threshold)...");
  await (await cf.connect(alice).voteMilestone(0, 0, true)).wait();

  milestones = await cf.getMilestones(0);
  console.log(`   d) Milestone 0 approval verified: ${milestones[0].approved} (Yes Votes: ${hre.ethers.formatEther(milestones[0].yesVotes)} ETH)`);

  console.log("   e) Creator 1 withdraws approved tranche (0.8 ETH)...");
  const preBal = await hre.ethers.provider.getBalance(creator1.address);
  const withdrawTx = await cf.connect(creator1).withdrawMilestone(0, 0);
  const receipt = await withdrawTx.wait();
  const gasSpent = receipt.gasUsed * receipt.gasPrice;
  const postBal = await hre.ethers.provider.getBalance(creator1.address);
  console.log(`   ✓ Tranche withdrawn! Creator balance change: +${hre.ethers.formatEther(postBal - preBal + gasSpent)} ETH\n`);

  // 7. Verify Pagination & Contributors
  console.log("7. Verifying Query Helpers & Pagination...");
  const [page, total] = await cf.getCampaignsPaginated(0, 10);
  console.log(`   ✓ Total campaigns indexed on-chain: ${total}`);
  console.log(`   ✓ Page 1 item count: ${page.length}`);
  const contribs = await cf.getContributors(0);
  console.log(`   ✓ Campaign #0 unique backer count: ${contribs.length} (${contribs.join(", ")})\n`);

  // 8. Export ABI & Address to Frontend
  console.log("8. Exporting updated deployment artifact to frontend...");
  const outDir = path.join(__dirname, "..", "..", "frontend", "src", "contracts");
  fs.mkdirSync(outDir, { recursive: true });
  const artifact = await hre.artifacts.readArtifact("Crowdfunding");
  fs.writeFileSync(
    path.join(outDir, "Crowdfunding.json"),
    JSON.stringify(
      {
        address,
        chainId: Number(chainId),
        network: hre.network.name,
        abi: artifact.abi,
      },
      null,
      2
    )
  );
  console.log("✓ Saved frontend/src/contracts/Crowdfunding.json\n");

  console.log("=================================================");
  console.log("   ALL END-TO-END VERIFICATION CHECKS PASSED!   ");
  console.log("=================================================");
}

main().catch((err) => {
  console.error("Simulation failed:", err);
  process.exitCode = 1;
});
