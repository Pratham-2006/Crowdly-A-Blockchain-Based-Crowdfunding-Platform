const { expect } = require("chai");
const { ethers } = require("hardhat");
const { time, loadFixture } = require("@nomicfoundation/hardhat-toolbox/network-helpers");

describe("Crowdfunding", function () {
  const ONE_ETH = ethers.parseEther("1");
  const TWO_ETH = ethers.parseEther("2");
  const WEEK = 7 * 24 * 60 * 60;

  async function deployFixture() {
    const [creator, alice, bob, charlie] = await ethers.getSigners();
    const Crowdfunding = await ethers.getContractFactory("Crowdfunding");
    const cf = await Crowdfunding.deploy();
    await cf.waitForDeployment();
    return { cf, creator, alice, bob, charlie };
  }

  // deploys + creates campaign #0 (goal 1 ETH, 7 days) by `creator`
  async function campaignFixture() {
    const base = await deployFixture();
    await base.cf.createCampaign("Test", "Desc", "https://img.test/a.png", ONE_ETH, 7);
    return base;
  }

  // deploys + creates milestone campaign #0 (goal 2 ETH, 2 milestones: 0.8 ETH and 1.2 ETH)
  async function milestoneCampaignFixture() {
    const base = await deployFixture();
    const titles = ["Milestone 1: Prototype", "Milestone 2: Mainnet Launch"];
    const descs = ["Deliver working demo", "Deploy production contracts and UI"];
    const amounts = [ethers.parseEther("0.8"), ethers.parseEther("1.2")];
    await base.cf.createMilestoneCampaign(
      "DApp Project",
      "Building Web3 DApp",
      "Tech",
      "https://img.test/dapp.png",
      TWO_ETH,
      7,
      titles,
      descs,
      amounts
    );
    return { ...base, titles, descs, amounts };
  }

  describe("createCampaign (Standard)", function () {
    it("creates a campaign with correct data", async function () {
      const { cf, creator } = await loadFixture(campaignFixture);
      const c = await cf.getCampaign(0);
      expect(c.creator).to.equal(creator.address);
      expect(c.title).to.equal("Test");
      expect(c.goal).to.equal(ONE_ETH);
      expect(c.amountRaised).to.equal(0);
      expect(c.category).to.equal("General");
      expect(c.isMilestoneBased).to.be.false;
      expect(await cf.getCampaignCount()).to.equal(1);
    });

    it("rejects empty title", async function () {
      const { cf } = await loadFixture(deployFixture);
      await expect(cf.createCampaign("", "d", "", ONE_ETH, 7)).to.be.revertedWith("Title required");
    });

    it("rejects zero goal", async function () {
      const { cf } = await loadFixture(deployFixture);
      await expect(cf.createCampaign("T", "d", "", 0, 7)).to.be.revertedWith("Goal must be > 0");
    });
  });

  describe("createMilestoneCampaign", function () {
    it("creates a milestone campaign with custom milestones and category", async function () {
      const { cf, creator, titles, amounts } = await loadFixture(milestoneCampaignFixture);
      const c = await cf.getCampaign(0);
      expect(c.creator).to.equal(creator.address);
      expect(c.title).to.equal("DApp Project");
      expect(c.goal).to.equal(TWO_ETH);
      expect(c.category).to.equal("Tech");
      expect(c.isMilestoneBased).to.be.true;

      const milestones = await cf.getMilestones(0);
      expect(milestones.length).to.equal(2);
      expect(milestones[0].title).to.equal(titles[0]);
      expect(milestones[0].amount).to.equal(amounts[0]);
      expect(milestones[0].approved).to.be.false;
      expect(milestones[1].title).to.equal(titles[1]);
      expect(milestones[1].amount).to.equal(amounts[1]);
    });

    it("rejects when milestone amounts sum does not match goal", async function () {
      const { cf } = await loadFixture(deployFixture);
      const titles = ["M1", "M2"];
      const descs = ["D1", "D2"];
      const badAmounts = [ethers.parseEther("0.5"), ethers.parseEther("0.5")]; // sum 1 ETH != 2 ETH goal
      await expect(
        cf.createMilestoneCampaign("T", "D", "Tech", "", TWO_ETH, 7, titles, descs, badAmounts)
      ).to.be.revertedWith("Milestone amounts sum must equal goal");
    });

    it("rejects empty milestones", async function () {
      const { cf } = await loadFixture(deployFixture);
      await expect(
        cf.createMilestoneCampaign("T", "D", "Tech", "", TWO_ETH, 7, [], [], [])
      ).to.be.revertedWith("At least one milestone required");
    });
  });

  describe("contribute", function () {
    it("accepts contributions and tracks them and records unique contributors", async function () {
      const { cf, alice, bob } = await loadFixture(campaignFixture);
      await expect(cf.connect(alice).contribute(0, { value: ONE_ETH / 2n }))
        .to.emit(cf, "Contributed")
        .withArgs(0, alice.address, ONE_ETH / 2n);

      expect((await cf.getCampaign(0)).amountRaised).to.equal(ONE_ETH / 2n);
      expect(await cf.contributions(0, alice.address)).to.equal(ONE_ETH / 2n);

      await cf.connect(bob).contribute(0, { value: ONE_ETH / 2n });
      const contributors = await cf.getContributors(0);
      expect(contributors.length).to.equal(2);
      expect(contributors[0]).to.equal(alice.address);
      expect(contributors[1]).to.equal(bob.address);
    });

    it("rejects zero-value contributions", async function () {
      const { cf, alice } = await loadFixture(campaignFixture);
      await expect(cf.connect(alice).contribute(0, { value: 0 })).to.be.revertedWith("Send some ETH");
    });

    it("rejects contributions after the deadline", async function () {
      const { cf, alice } = await loadFixture(campaignFixture);
      await time.increase(WEEK + 1);
      await expect(cf.connect(alice).contribute(0, { value: ONE_ETH })).to.be.revertedWith("Campaign ended");
    });

    it("rejects unknown campaign id", async function () {
      const { cf, alice } = await loadFixture(campaignFixture);
      await expect(cf.connect(alice).contribute(99, { value: ONE_ETH })).to.be.revertedWith(
        "Campaign does not exist"
      );
    });
  });

  describe("withdraw (Standard Campaign)", function () {
    it("lets creator withdraw after deadline when goal is met", async function () {
      const { cf, creator, alice } = await loadFixture(campaignFixture);
      await cf.connect(alice).contribute(0, { value: ONE_ETH });
      await time.increase(WEEK + 1);

      await expect(cf.withdraw(0)).to.changeEtherBalances([cf, creator], [-ONE_ETH, ONE_ETH]);
    });

    it("blocks withdrawal before the deadline", async function () {
      const { cf, alice } = await loadFixture(campaignFixture);
      await cf.connect(alice).contribute(0, { value: ONE_ETH });
      await expect(cf.withdraw(0)).to.be.revertedWith("Campaign still running");
    });

    it("blocks withdrawal if goal not met", async function () {
      const { cf, alice } = await loadFixture(campaignFixture);
      await cf.connect(alice).contribute(0, { value: ONE_ETH / 2n });
      await time.increase(WEEK + 1);
      await expect(cf.withdraw(0)).to.be.revertedWith("Goal not met");
    });

    it("blocks non-creators", async function () {
      const { cf, alice } = await loadFixture(campaignFixture);
      await cf.connect(alice).contribute(0, { value: ONE_ETH });
      await time.increase(WEEK + 1);
      await expect(cf.connect(alice).withdraw(0)).to.be.revertedWith("Only creator");
    });

    it("blocks double withdrawal", async function () {
      const { cf, alice } = await loadFixture(campaignFixture);
      await cf.connect(alice).contribute(0, { value: ONE_ETH });
      await time.increase(WEEK + 1);
      await cf.withdraw(0);
      await expect(cf.withdraw(0)).to.be.revertedWith("Already withdrawn");
    });
  });

  describe("Milestone Escrow Governance & Voting", function () {
    it("orchestrates milestone release: request -> backer vote (>50%) -> creator withdraw", async function () {
      const { cf, creator, alice, bob, amounts } = await loadFixture(milestoneCampaignFixture);

      // Alice funds 1.5 ETH (75% weight), Bob funds 0.5 ETH (25% weight)
      await cf.connect(alice).contribute(0, { value: ethers.parseEther("1.5") });
      await cf.connect(bob).contribute(0, { value: ethers.parseEther("0.5") });

      // Creator requests Milestone 0 release
      await expect(cf.connect(creator).requestMilestoneRelease(0, 0, "https://github.com/pratso/demo-pr-1"))
        .to.emit(cf, "MilestoneReleaseRequested")
        .withArgs(0, 0, "https://github.com/pratso/demo-pr-1");

      // Bob votes YES (0.5 ETH = 25% weight), not yet > 50%
      await cf.connect(bob).voteMilestone(0, 0, true);
      let milestones = await cf.getMilestones(0);
      expect(milestones[0].approved).to.be.false;

      // Alice votes YES (1.5 ETH = 75% weight), total = 2.0 ETH (> 50% of 2.0 ETH) -> Approved!
      await expect(cf.connect(alice).voteMilestone(0, 0, true))
        .to.emit(cf, "MilestoneApproved")
        .withArgs(0, 0);

      milestones = await cf.getMilestones(0);
      expect(milestones[0].approved).to.be.true;

      // Creator withdraws Milestone 0 funds (0.8 ETH)
      await expect(cf.connect(creator).withdrawMilestone(0, 0)).to.changeEtherBalances(
        [cf, creator],
        [-amounts[0], amounts[0]]
      );

      // Verify second milestone cannot be requested out of order if previous wasn't approved
      await cf.connect(creator).requestMilestoneRelease(0, 1, "https://github.com/pratso/mainnet-launch");
    });

    it("prevents requesting milestone release before goal is met", async function () {
      const { cf, creator, alice } = await loadFixture(milestoneCampaignFixture);
      await cf.connect(alice).contribute(0, { value: ethers.parseEther("1.0") }); // Goal is 2 ETH

      await expect(
        cf.connect(creator).requestMilestoneRelease(0, 0, "https://github.com/proof")
      ).to.be.revertedWith("Goal not met");
    });

    it("prevents non-contributors from voting on milestones", async function () {
      const { cf, creator, alice, charlie } = await loadFixture(milestoneCampaignFixture);
      await cf.connect(alice).contribute(0, { value: TWO_ETH });
      await cf.connect(creator).requestMilestoneRelease(0, 0, "https://proof");

      await expect(cf.connect(charlie).voteMilestone(0, 0, true)).to.be.revertedWith(
        "Only contributors can vote"
      );
    });

    it("prevents double voting on the same milestone", async function () {
      const { cf, creator, alice } = await loadFixture(milestoneCampaignFixture);
      await cf.connect(alice).contribute(0, { value: TWO_ETH });
      await cf.connect(creator).requestMilestoneRelease(0, 0, "https://proof");

      await cf.connect(alice).voteMilestone(0, 0, true);
      await expect(cf.connect(alice).voteMilestone(0, 0, true)).to.be.revertedWith(
        "Already voted on this milestone"
      );
    });

    it("allows emergency pro-rata refund of unreleased milestone funds", async function () {
      const { cf, creator, alice, bob, amounts } = await loadFixture(milestoneCampaignFixture);
      // Alice contributed 1.5 ETH, Bob contributed 0.5 ETH (Total = 2 ETH)
      await cf.connect(alice).contribute(0, { value: ethers.parseEther("1.5") });
      await cf.connect(bob).contribute(0, { value: ethers.parseEther("0.5") });

      // Milestone 0 (0.8 ETH) is approved & withdrawn
      await cf.connect(creator).requestMilestoneRelease(0, 0, "https://proof1");
      await cf.connect(alice).voteMilestone(0, 0, true);
      await cf.connect(creator).withdrawMilestone(0, 0);

      // Remaining unwithdrawn funds in contract: 1.2 ETH
      // Alice's 75% share of remaining 1.2 ETH = 0.9 ETH
      // Bob's 25% share of remaining 1.2 ETH = 0.3 ETH
      await expect(cf.connect(alice).refundUnreleasedMilestones(0)).to.changeEtherBalances(
        [cf, alice],
        [-ethers.parseEther("0.9"), ethers.parseEther("0.9")]
      );

      await expect(cf.connect(bob).refundUnreleasedMilestones(0)).to.changeEtherBalances(
        [cf, bob],
        [-ethers.parseEther("0.3"), ethers.parseEther("0.3")]
      );
    });
  });

  describe("refund (Goal Missed)", function () {
    it("refunds contributors when goal is missed", async function () {
      const { cf, alice } = await loadFixture(campaignFixture);
      await cf.connect(alice).contribute(0, { value: ONE_ETH / 2n });
      await time.increase(WEEK + 1);

      await expect(cf.connect(alice).refund(0)).to.changeEtherBalances(
        [cf, alice],
        [-(ONE_ETH / 2n), ONE_ETH / 2n]
      );
    });

    it("blocks refund when goal was met", async function () {
      const { cf, alice } = await loadFixture(campaignFixture);
      await cf.connect(alice).contribute(0, { value: ONE_ETH });
      await time.increase(WEEK + 1);
      await expect(cf.connect(alice).refund(0)).to.be.revertedWith("Goal was met");
    });

    it("blocks refund before the deadline", async function () {
      const { cf, alice } = await loadFixture(campaignFixture);
      await cf.connect(alice).contribute(0, { value: ONE_ETH / 2n });
      await expect(cf.connect(alice).refund(0)).to.be.revertedWith("Campaign still running");
    });

    it("blocks double refund and non-contributors", async function () {
      const { cf, alice, bob } = await loadFixture(campaignFixture);
      await cf.connect(alice).contribute(0, { value: ONE_ETH / 2n });
      await time.increase(WEEK + 1);

      await cf.connect(alice).refund(0);
      await expect(cf.connect(alice).refund(0)).to.be.revertedWith("Nothing to refund");
      await expect(cf.connect(bob).refund(0)).to.be.revertedWith("Nothing to refund");
    });
  });

  describe("getCampaignsPaginated", function () {
    it("returns correct paginated slice and total count", async function () {
      const { cf } = await loadFixture(deployFixture);
      // Create 3 campaigns
      await cf.createCampaign("C1", "D1", "", ONE_ETH, 7);
      await cf.createCampaign("C2", "D2", "", ONE_ETH, 7);
      await cf.createCampaign("C3", "D3", "", ONE_ETH, 7);

      const [page1, total1] = await cf.getCampaignsPaginated(0, 2);
      expect(total1).to.equal(3);
      expect(page1.length).to.equal(2);
      expect(page1[0].title).to.equal("C1");
      expect(page1[1].title).to.equal("C2");

      const [page2, total2] = await cf.getCampaignsPaginated(2, 2);
      expect(total2).to.equal(3);
      expect(page2.length).to.equal(1);
      expect(page2[0].title).to.equal("C3");

      const [emptyPage, total3] = await cf.getCampaignsPaginated(5, 2);
      expect(total3).to.equal(3);
      expect(emptyPage.length).to.equal(0);
    });
  });
});
