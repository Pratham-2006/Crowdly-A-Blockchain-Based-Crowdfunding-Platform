const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
  console.log(`Starting deployment on network: ${hre.network.name}...`);
  const [deployer] = await hre.ethers.getSigners();
  console.log(`Deploying with account: ${deployer.address}`);

  const Crowdfunding = await hre.ethers.getContractFactory("Crowdfunding");
  const cf = await Crowdfunding.deploy();
  await cf.waitForDeployment();

  const address = await cf.getAddress();
  const { chainId } = await hre.ethers.provider.getNetwork();
  console.log(`✓ Crowdfunding deployed to: ${address} (Chain ID: ${chainId})`);

  // Export address + ABI so the React app can use them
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
  console.log("✓ Address + ABI saved to frontend/src/contracts/Crowdfunding.json");

  // If on Sepolia, create a starter live campaign with small achievable testnet values
  if (Number(chainId) === 11155111) {
    console.log("Seeding starter demo campaign on Sepolia...");
    try {
      const tx = await cf.createMilestoneCampaign(
        "zkLedger: Privacy Rollup Protocol",
        "A trust-minimized, zero-knowledge settlement protocol enabling confidential asset transfers on Ethereum testnets with Plonk proofs.",
        "Web3",
        "https://images.unsplash.com/photo-1639762681485-074b7f938ba0?auto=format&fit=crop&w=1000&q=80",
        hre.ethers.parseEther("0.05"), // 0.05 Sepolia ETH total goal
        14, // 14 days
        [
          "Milestone 1: ZK Circuits & Cryptographic Audit",
          "Milestone 2: Sepolia Testnet SDK & Verifier",
        ],
        [
          "Formal verification and Noir circuit implementation for privacy transfers",
          "Production deployment with audited verifier smart contracts on Sepolia",
        ],
        [hre.ethers.parseEther("0.02"), hre.ethers.parseEther("0.03")]
      );
      console.log(`Submitted demo campaign tx: ${tx.hash}`);
      await tx.wait();
      console.log("✓ Starter demo campaign seeded on Sepolia successfully!");
    } catch (err) {
      console.warn("Could not seed starter campaign, continuing:", err.message);
    }
  }

  console.log("\n=======================================================");
  console.log(`🎉 DEPLOYED SUCCESSFULLY TO SEPOLIA TESTNET!`);
  console.log(`Contract: https://sepolia.etherscan.io/address/${address}`);
  console.log("=======================================================");
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
