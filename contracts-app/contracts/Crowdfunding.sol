// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @title Crowdfunding
/// @notice Multi-campaign crowdfunding with milestone-based escrow and backer governance.
///         Funds are held by the contract until the deadline.
///         - If goal is missed, backers claim full refunds.
///         - For standard campaigns, creator withdraws 100% upon success.
///         - For milestone campaigns, funds are unlocked in tranches via backer voting (>50% weighted consensus).
contract Crowdfunding {
    struct Milestone {
        string title;
        string description;
        string proofUrl;
        uint256 amount;       // in wei
        bool requested;       // creator requested tranche release
        bool approved;        // approved by backer voting (>50% voting weight)
        bool withdrawn;       // funds disbursed to creator
        uint256 yesVotes;     // sum of contributor weights voting YES
    }

    struct Campaign {
        address payable creator;
        string title;
        string description;
        string imageUrl;
        uint256 goal;          // in wei
        uint256 deadline;      // unix timestamp
        uint256 amountRaised;  // in wei
        bool withdrawn;
        string category;       // e.g. "Tech", "Creative", "Community", "Web3"
        uint256 totalWithdrawn;
        bool isMilestoneBased;
    }

    Campaign[] private campaigns;

    // campaignId => Milestone[]
    mapping(uint256 => Milestone[]) private campaignMilestones;

    // campaignId => contributor => amount (wei)
    mapping(uint256 => mapping(address => uint256)) public contributions;

    // campaignId => array of unique contributor addresses
    mapping(uint256 => address[]) private campaignContributors;
    mapping(uint256 => mapping(address => bool)) private isContributor;

    // campaignId => milestoneIndex => backerAddress => hasVoted
    mapping(uint256 => mapping(uint256 => mapping(address => bool))) public hasVoted;

    event CampaignCreated(uint256 indexed id, address indexed creator, uint256 goal, uint256 deadline);
    event Contributed(uint256 indexed id, address indexed contributor, uint256 amount);
    event Withdrawn(uint256 indexed id, address indexed creator, uint256 amount);
    event Refunded(uint256 indexed id, address indexed contributor, uint256 amount);

    event MilestoneReleaseRequested(uint256 indexed id, uint256 indexed milestoneIndex, string proofUrl);
    event MilestoneVoted(
        uint256 indexed id,
        uint256 indexed milestoneIndex,
        address indexed voter,
        bool approve,
        uint256 voteWeight
    );
    event MilestoneApproved(uint256 indexed id, uint256 indexed milestoneIndex);
    event MilestoneWithdrawn(uint256 indexed id, uint256 indexed milestoneIndex, address indexed creator, uint256 amount);
    event MilestoneRefunded(uint256 indexed id, address indexed contributor, uint256 amount);

    modifier campaignExists(uint256 _id) {
        require(_id < campaigns.length, "Campaign does not exist");
        _;
    }

    /// @notice Standard single-tranche campaign (backward compatible)
    function createCampaign(
        string calldata _title,
        string calldata _description,
        string calldata _imageUrl,
        uint256 _goal,
        uint256 _durationInDays
    ) external returns (uint256 id) {
        require(bytes(_title).length > 0, "Title required");
        require(_goal > 0, "Goal must be > 0");
        require(_durationInDays > 0, "Duration must be > 0");

        uint256 deadline = block.timestamp + (_durationInDays * 1 days);

        campaigns.push(
            Campaign({
                creator: payable(msg.sender),
                title: _title,
                description: _description,
                imageUrl: _imageUrl,
                goal: _goal,
                deadline: deadline,
                amountRaised: 0,
                withdrawn: false,
                category: "General",
                totalWithdrawn: 0,
                isMilestoneBased: false
            })
        );

        id = campaigns.length - 1;

        campaignMilestones[id].push(
            Milestone({
                title: "Project Completion",
                description: "Full campaign funding disbursement upon reaching target goal.",
                proofUrl: "",
                amount: _goal,
                requested: true,
                approved: true,
                withdrawn: false,
                yesVotes: 0
            })
        );

        emit CampaignCreated(id, msg.sender, _goal, deadline);
    }

    /// @notice Advanced milestone-based campaign with backer governance escrow
    function createMilestoneCampaign(
        string calldata _title,
        string calldata _description,
        string calldata _category,
        string calldata _imageUrl,
        uint256 _goal,
        uint256 _durationInDays,
        string[] calldata _milestoneTitles,
        string[] calldata _milestoneDescriptions,
        uint256[] calldata _milestoneAmounts
    ) external returns (uint256 id) {
        require(bytes(_title).length > 0, "Title required");
        require(_goal > 0, "Goal must be > 0");
        require(_durationInDays > 0, "Duration must be > 0");
        require(_milestoneTitles.length > 0, "At least one milestone required");
        require(
            _milestoneTitles.length == _milestoneDescriptions.length &&
            _milestoneTitles.length == _milestoneAmounts.length,
            "Milestone data length mismatch"
        );

        uint256 totalMilestoneAmount = 0;
        for (uint256 i = 0; i < _milestoneAmounts.length; i++) {
            require(_milestoneAmounts[i] > 0, "Milestone amount must be > 0");
            totalMilestoneAmount += _milestoneAmounts[i];
        }
        require(totalMilestoneAmount == _goal, "Milestone amounts sum must equal goal");

        uint256 deadline = block.timestamp + (_durationInDays * 1 days);

        campaigns.push(
            Campaign({
                creator: payable(msg.sender),
                title: _title,
                description: _description,
                imageUrl: _imageUrl,
                goal: _goal,
                deadline: deadline,
                amountRaised: 0,
                withdrawn: false,
                category: bytes(_category).length > 0 ? _category : "General",
                totalWithdrawn: 0,
                isMilestoneBased: true
            })
        );

        id = campaigns.length - 1;

        for (uint256 i = 0; i < _milestoneTitles.length; i++) {
            campaignMilestones[id].push(
                Milestone({
                    title: _milestoneTitles[i],
                    description: _milestoneDescriptions[i],
                    proofUrl: "",
                    amount: _milestoneAmounts[i],
                    requested: false,
                    approved: false,
                    withdrawn: false,
                    yesVotes: 0
                })
            );
        }

        emit CampaignCreated(id, msg.sender, _goal, deadline);
    }

    function contribute(uint256 _id) external payable campaignExists(_id) {
        Campaign storage c = campaigns[_id];
        require(block.timestamp < c.deadline, "Campaign ended");
        require(msg.value > 0, "Send some ETH");

        c.amountRaised += msg.value;
        contributions[_id][msg.sender] += msg.value;

        if (!isContributor[_id][msg.sender]) {
            isContributor[_id][msg.sender] = true;
            campaignContributors[_id].push(msg.sender);
        }

        emit Contributed(_id, msg.sender, msg.value);
    }

    /// @notice Standard withdrawal for single-tranche campaigns once goal is reached
    function withdraw(uint256 _id) external campaignExists(_id) {
        Campaign storage c = campaigns[_id];
        require(msg.sender == c.creator, "Only creator");
        require(block.timestamp >= c.deadline, "Campaign still running");
        require(c.amountRaised >= c.goal, "Goal not met");
        require(!c.withdrawn, "Already withdrawn");

        if (c.isMilestoneBased) {
            revert("Use withdrawMilestone for milestone campaigns");
        }

        c.withdrawn = true;
        c.totalWithdrawn = c.amountRaised;
        if (campaignMilestones[_id].length > 0) {
            campaignMilestones[_id][0].withdrawn = true;
        }

        uint256 amount = c.amountRaised;
        (bool ok, ) = c.creator.call{value: amount}("");
        require(ok, "Transfer failed");

        emit Withdrawn(_id, c.creator, amount);
    }

    // ---------- Milestone Escrow & Governance ----------

    /// @notice Creator requests release of a milestone tranche with proof of progress
    function requestMilestoneRelease(
        uint256 _id,
        uint256 _milestoneIndex,
        string calldata _proofUrl
    ) external campaignExists(_id) {
        Campaign storage c = campaigns[_id];
        require(msg.sender == c.creator, "Only creator");
        require(c.amountRaised >= c.goal, "Goal not met");
        require(_milestoneIndex < campaignMilestones[_id].length, "Invalid milestone index");

        Milestone storage m = campaignMilestones[_id][_milestoneIndex];
        require(!m.requested, "Milestone already requested");
        require(!m.approved, "Milestone already approved");

        if (_milestoneIndex > 0) {
            require(campaignMilestones[_id][_milestoneIndex - 1].approved, "Previous milestone not approved yet");
        }

        m.requested = true;
        m.proofUrl = _proofUrl;

        emit MilestoneReleaseRequested(_id, _milestoneIndex, _proofUrl);
    }

    /// @notice Backers vote with weight proportional to their contribution
    function voteMilestone(
        uint256 _id,
        uint256 _milestoneIndex,
        bool _approve
    ) external campaignExists(_id) {
        Campaign storage c = campaigns[_id];
        require(_milestoneIndex < campaignMilestones[_id].length, "Invalid milestone index");

        uint256 weight = contributions[_id][msg.sender];
        require(weight > 0, "Only contributors can vote");
        require(!hasVoted[_id][_milestoneIndex][msg.sender], "Already voted on this milestone");

        Milestone storage m = campaignMilestones[_id][_milestoneIndex];
        require(m.requested, "Milestone release not requested yet");
        require(!m.approved, "Milestone already approved");

        hasVoted[_id][_milestoneIndex][msg.sender] = true;

        if (_approve) {
            m.yesVotes += weight;
            // Approval threshold: strict majority (>50%) of total funds raised
            if (m.yesVotes * 2 > c.amountRaised) {
                m.approved = true;
                emit MilestoneApproved(_id, _milestoneIndex);
            }
        }

        emit MilestoneVoted(_id, _milestoneIndex, msg.sender, _approve, weight);
    }

    /// @notice Creator withdraws approved milestone funds
    function withdrawMilestone(uint256 _id, uint256 _milestoneIndex) external campaignExists(_id) {
        Campaign storage c = campaigns[_id];
        require(msg.sender == c.creator, "Only creator");
        require(_milestoneIndex < campaignMilestones[_id].length, "Invalid milestone index");

        Milestone storage m = campaignMilestones[_id][_milestoneIndex];
        require(m.approved, "Milestone not approved");
        require(!m.withdrawn, "Milestone already withdrawn");

        m.withdrawn = true;
        c.totalWithdrawn += m.amount;

        if (c.totalWithdrawn >= c.amountRaised || _milestoneIndex == campaignMilestones[_id].length - 1) {
            c.withdrawn = true;
        }

        (bool ok, ) = c.creator.call{value: m.amount}("");
        require(ok, "Transfer failed");

        emit MilestoneWithdrawn(_id, _milestoneIndex, c.creator, m.amount);
    }

    /// @notice Reclaim full refund if the campaign missed its funding goal
    function refund(uint256 _id) external campaignExists(_id) {
        Campaign storage c = campaigns[_id];
        require(block.timestamp >= c.deadline, "Campaign still running");
        require(c.amountRaised < c.goal, "Goal was met");

        uint256 amount = contributions[_id][msg.sender];
        require(amount > 0, "Nothing to refund");

        contributions[_id][msg.sender] = 0;

        (bool ok, ) = payable(msg.sender).call{value: amount}("");
        require(ok, "Refund failed");

        emit Refunded(_id, msg.sender, amount);
    }

    /// @notice Emergency refund for unreleased milestone funds if project is abandoned
    function refundUnreleasedMilestones(uint256 _id) external campaignExists(_id) {
        Campaign storage c = campaigns[_id];
        require(c.isMilestoneBased, "Only for milestone campaigns");
        require(c.amountRaised >= c.goal, "Goal was not met");
        require(c.amountRaised > c.totalWithdrawn, "All funds already disbursed");

        uint256 contributorTotal = contributions[_id][msg.sender];
        require(contributorTotal > 0, "Nothing to refund");

        uint256 unreleasedFunds = c.amountRaised - c.totalWithdrawn;
        uint256 refundAmount = (contributorTotal * unreleasedFunds) / c.amountRaised;
        require(refundAmount > 0, "No refundable balance");

        contributions[_id][msg.sender] = 0;

        (bool ok, ) = payable(msg.sender).call{value: refundAmount}("");
        require(ok, "Milestone refund failed");

        emit MilestoneRefunded(_id, msg.sender, refundAmount);
    }

    // ---------- View helpers ----------

    function getCampaignCount() external view returns (uint256) {
        return campaigns.length;
    }

    function getCampaign(uint256 _id) external view campaignExists(_id) returns (Campaign memory) {
        return campaigns[_id];
    }

    function getAllCampaigns() external view returns (Campaign[] memory) {
        return campaigns;
    }

    /// @notice Paginated getter for gas-efficient and responsive frontend fetching
    function getCampaignsPaginated(uint256 _offset, uint256 _limit)
        external
        view
        returns (Campaign[] memory page, uint256 total)
    {
        total = campaigns.length;
        if (_offset >= total) {
            return (new Campaign[](0), total);
        }
        uint256 end = _offset + _limit;
        if (end > total) {
            end = total;
        }
        uint256 size = end - _offset;
        page = new Campaign[](size);
        for (uint256 i = 0; i < size; i++) {
            page[i] = campaigns[_offset + i];
        }
    }

    function getMilestones(uint256 _id) external view campaignExists(_id) returns (Milestone[] memory) {
        return campaignMilestones[_id];
    }

    function getContributors(uint256 _id) external view campaignExists(_id) returns (address[] memory) {
        return campaignContributors[_id];
    }
}
