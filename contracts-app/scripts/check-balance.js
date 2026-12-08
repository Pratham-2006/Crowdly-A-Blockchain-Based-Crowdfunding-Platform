const hre = require("hardhat");

async function main() {
  const [signer] = await hre.ethers.getSigners();
  if (!signer) {
    console.error("No signer found. Check PRIVATE_KEY in .env");
    return;
  }
  const bal = await hre.ethers.provider.getBalance(signer.address);
  console.log("Network:", hre.network.name);
  console.log("Deployer Address:", signer.address);
  console.log("Sepolia Balance:", hre.ethers.formatEther(bal), "ETH");
}

main().catch(console.error);
