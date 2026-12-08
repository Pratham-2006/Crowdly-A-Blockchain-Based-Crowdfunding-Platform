const hre = require("hardhat");

async function main() {
  const address = "0x10eE6C13eE0FAdA86F40cdaD459F62A6d52d0dd4";
  const code = await hre.ethers.provider.getCode(address);
  console.log("Sepolia Code Length at", address, ":", code.length);

  const Crowdfunding = await hre.ethers.getContractFactory("Crowdfunding");
  const cf = Crowdfunding.attach(address);
  const count = await cf.getCampaignCount();
  console.log("Campaign count on Sepolia:", count.toString());
  if (count > 0) {
    const c0 = await cf.getCampaign(0);
    console.log("Campaign 0 Title:", c0.title);
  }
}

main().catch(console.error);
