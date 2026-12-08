import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import { BrowserProvider, Contract, JsonRpcProvider, formatEther, parseEther } from "ethers";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Droplets,
  ExternalLink,
  HelpCircle,
  Info,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Shield,
  Sparkles,
  Trash2,
  Vote,
  Wallet,
  X,
} from "lucide-react";
import deployed from "./contracts/Crowdfunding.json";

const SUPPORTED_CHAIN_ID = BigInt(deployed.chainId);
const IS_SEPOLIA = deployed.chainId === 11155111;
const NETWORK_NAME = IS_SEPOLIA ? "Sepolia" : "Hardhat Local";
const EXPLORER = IS_SEPOLIA ? "https://sepolia.etherscan.io" : null;
const RPC_FALLBACK = IS_SEPOLIA
  ? "https://ethereum-sepolia-rpc.publicnode.com"
  : "http://127.0.0.1:8545";

const short = (a) => (a ? `${a.slice(0, 6)}...${a.slice(-4)}` : "");

function formatTimeLeft(s) {
  if (s <= 0) return "Ended";
  const d = Math.floor(s / 86400),
    h = Math.floor((s % 86400) / 3600),
    m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d}d ${h}h left`;
  if (h > 0) return `${h}h ${m}m left`;
  return `${Math.max(m, 1)}m left`;
}

// Neo-brutalist design tokens with smooth corner rounding
const box = "rounded-2xl border-[3px] border-black bg-white shadow-[6px_6px_0_0_#000]";
const press =
  "transition-all hover:translate-x-[2px] hover:translate-y-[2px] hover:shadow-none disabled:pointer-events-none disabled:opacity-50 cursor-pointer";
const btn = `rounded-xl border-[3px] border-black px-4 py-2 font-extrabold shadow-[4px_4px_0_0_#000] ${press}`;
const field =
  "w-full rounded-xl border-[3px] border-black bg-white px-3 py-2 text-sm font-medium outline-none focus:bg-[#FFF3B0] transition-colors";

const CATEGORIES = ["All", "Tech", "Creative", "Community", "Web3", "General"];

const css = `
body { font-family: 'Bricolage Grotesque', system-ui, sans-serif; background: #FFFDF7; color: #000; }
@keyframes toast-in { from { transform: translateY(24px); opacity: 0 } to { transform: none; opacity: 1 } }
.toast-in { animation: toast-in .2s ease-out; }
@media (prefers-reduced-motion: reduce) { .toast-in, .animate-spin, .animate-pulse { animation: none !important; } }
`;

function launchConfetti() {
  if (typeof window === "undefined") return;
  const canvas = document.createElement("canvas");
  canvas.style.position = "fixed";
  canvas.style.top = "0";
  canvas.style.left = "0";
  canvas.style.width = "100vw";
  canvas.style.height = "100vh";
  canvas.style.pointerEvents = "none";
  canvas.style.zIndex = "99999";
  document.body.appendChild(canvas);

  const ctx = canvas.getContext("2d");
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;

  const colors = ["#FFD84D", "#B6F23A", "#FF4FA3", "#3B5BFF", "#000000"];
  const pieces = Array.from({ length: 70 }, () => ({
    x: canvas.width / 2,
    y: canvas.height / 2,
    vx: (Math.random() - 0.5) * 16,
    vy: (Math.random() - 0.7) * 18,
    size: Math.random() * 8 + 6,
    color: colors[Math.floor(Math.random() * colors.length)],
    rot: Math.random() * 360,
    rotSpeed: (Math.random() - 0.5) * 10,
  }));

  let frame = 0;
  function update() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    for (const p of pieces) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.5;
      p.rot += p.rotSpeed;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate((p.rot * Math.PI) / 180);
      ctx.fillStyle = p.color;
      ctx.strokeStyle = "#000";
      ctx.lineWidth = 1.5;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size);
      ctx.strokeRect(-p.size / 2, -p.size / 2, p.size, p.size);
      ctx.restore();
    }
    frame++;
    if (frame < 80) {
      requestAnimationFrame(update);
    } else {
      canvas.remove();
    }
  }
  update();
}

export default function App() {
  const [account, setAccount] = useState(null);
  const [balance, setBalance] = useState("");
  const [provider, setProvider] = useState(null);
  const [contract, setContract] = useState(null);
  const [campaigns, setCampaigns] = useState([]);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState(null); // { type: "ok" | "err" | "pending", msg }
  const [ethPrice, setEthPrice] = useState(3200);

  // Discovery: Search, Category & Sorting Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [selectedStatus, setSelectedStatus] = useState("All");
  const [sortBy, setSortBy] = useState("newest"); // "newest", "funded", "deadline", "goal"

  // Detail Modal State
  const [activeModalCampaignId, setActiveModalCampaignId] = useState(null);
  const [modalMilestones, setModalMilestones] = useState([]);
  const [modalContributors, setModalContributors] = useState([]);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [wrongNetwork, setWrongNetwork] = useState(false);
  const [pendingVotesCount, setPendingVotesCount] = useState(0);
  const [showMobileCreate, setShowMobileCreate] = useState(false);
  const [showGuide, setShowGuide] = useState(false);
  const activeModalIdRef = useRef(null);

  const activeModalCampaign = useMemo(
    () => campaigns.find((c) => c.id === activeModalCampaignId) || null,
    [campaigns, activeModalCampaignId]
  );

  useEffect(() => {
    activeModalIdRef.current = activeModalCampaignId;
  }, [activeModalCampaignId]);

  const notify = (type, msg, txHash = null) => setToast({ type, msg, txHash });

  useEffect(() => {
    if (!toast || toast.type === "pending") return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  // Fetch ETH Price in USD for dual pricing
  useEffect(() => {
    fetch("https://api.coingecko.com/api/v3/simple/price?ids=ethereum&vs_currencies=usd")
      .then((res) => res.json())
      .then((data) => {
        if (data?.ethereum?.usd) setEthPrice(data.ethereum.usd);
      })
      .catch(() => {
        // Fallback to default $3200
      });
  }, []);

  const toUsd = (wei) => {
    if (!wei) return "";
    const eth = Number(formatEther(wei));
    return `~$${(eth * ethPrice).toLocaleString(undefined, { maximumFractionDigits: 0 })} USD`;
  };

  // Load campaigns data using either read-only RPC or connected signer contract
  const loadData = useCallback(async (c, p, acct = null) => {
    try {
      setLoading(true);
      const readProvider = new JsonRpcProvider(RPC_FALLBACK);
      let activeContract = c;
      let activeProvider = p;

      // Ensure read-only queries always hit the target Sepolia network even if wallet is on another chain
      try {
        const net = await p.getNetwork();
        if (net.chainId !== SUPPORTED_CHAIN_ID) {
          activeProvider = readProvider;
          activeContract = new Contract(deployed.address, deployed.abi, readProvider);
          if (acct) setWrongNetwork(true);
        } else {
          setWrongNetwork(false);
        }
      } catch {
        activeProvider = readProvider;
        activeContract = new Contract(deployed.address, deployed.abi, readProvider);
      }

      const [list, block] = await Promise.all([
        activeContract.getAllCampaigns(),
        activeProvider.getBlock("latest").catch(() => ({ timestamp: Math.floor(Date.now() / 1000) })),
      ]);

      let balances = [];
      let openVotes = 0;
      if (acct) {
        balances = await Promise.all(
          list.map((_, i) => activeContract.contributions(i, acct).catch(() => 0n))
        );
        const bal = await activeProvider.getBalance(acct).catch(() => 0n);
        setBalance(formatEther(bal));

        // Count pending milestone votes for backed milestone campaigns
        const backedMilestoneIds = list
          .map((x, i) => (x.isMilestoneBased && (balances[i] || 0n) > 0n ? i : -1))
          .filter((id) => id >= 0);

        if (backedMilestoneIds.length > 0) {
          const msLists = await Promise.all(
            backedMilestoneIds.map((id) => activeContract.getMilestones(id).catch(() => []))
          );
          const voteChecks = [];
          backedMilestoneIds.forEach((id, idx) => {
            msLists[idx].forEach((m, mIdx) => {
              if (m.requested && !m.approved) {
                voteChecks.push(activeContract.hasVoted(id, mIdx, acct).catch(() => true));
              }
            });
          });
          const votedResults = await Promise.all(voteChecks);
          openVotes = votedResults.filter((v) => !v).length;
        }
      }
      setPendingVotesCount(openVotes);

      const formatted = list
        .map((x, i) => ({
          id: i,
          creator: x.creator,
          title: x.title,
          description: x.description,
          imageUrl: x.imageUrl,
          goal: x.goal,
          deadline: Number(x.deadline),
          amountRaised: x.amountRaised,
          withdrawn: x.withdrawn,
          category: (x.category || "General").trim() || "General",
          totalWithdrawn: x.totalWithdrawn || 0n,
          isMilestoneBased: Boolean(x.isMilestoneBased),
          myContribution: balances[i] || 0n,
        }))
        .reverse();

      setCampaigns(formatted);
      if (block?.timestamp) setNow(Number(block.timestamp));
    } catch (e) {
      console.error("Error loading data:", e);
      notify("err", "Failed to load campaigns from Sepolia RPC. Try refreshing.");
    } finally {
      setLoading(false);
    }
  }, []);

  // Initial Read-Only load (Browse First)
  useEffect(() => {
    let cancelled = false;
    async function init() {
      const readProvider = new JsonRpcProvider(RPC_FALLBACK);
      const readContract = new Contract(deployed.address, deployed.abi, readProvider);

      if (window.ethereum) {
        try {
          const browserProvider = new BrowserProvider(window.ethereum);
          const accounts = await browserProvider.send("eth_accounts", []);
          if (!cancelled && accounts.length > 0) {
            const net = await browserProvider.getNetwork().catch(() => null);
            if (net && net.chainId === SUPPORTED_CHAIN_ID) {
              const signer = await browserProvider.getSigner();
              const signerContract = new Contract(deployed.address, deployed.abi, signer);
              setProvider(browserProvider);
              setContract(signerContract);
              setAccount(accounts[0]);
              setWrongNetwork(false);
              await loadData(signerContract, browserProvider, accounts[0]);
              return;
            }
            setProvider(readProvider);
            setContract(readContract);
            setAccount(accounts[0]);
            setWrongNetwork(true);
            await loadData(readContract, readProvider, accounts[0]);
            return;
          }
        } catch {
          // Fall back to read-only Sepolia RPC
        }
      }

      if (!cancelled) {
        setProvider(readProvider);
        setContract(readContract);
        await loadData(readContract, readProvider, null);
      }
    }
    init();
    return () => {
      cancelled = true;
    };
  }, [loadData]);

  // Keep live countdown ticking every 30s
  useEffect(() => {
    const id = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 30000);
    return () => clearInterval(id);
  }, []);

  // Account / Network changes
  useEffect(() => {
    if (!window.ethereum) return;
    const reload = () => window.location.reload();
    window.ethereum.on("accountsChanged", reload);
    window.ethereum.on("chainChanged", reload);
    return () => {
      window.ethereum.removeListener("accountsChanged", reload);
      window.ethereum.removeListener("chainChanged", reload);
    };
  }, []);

  async function switchToCorrectNetwork() {
    if (!window.ethereum) return;
    const targetChainIdHex = "0x" + Number(deployed.chainId).toString(16);
    try {
      await window.ethereum.request({
        method: "wallet_switchEthereumChain",
        params: [{ chainId: targetChainIdHex }],
      });
    } catch (switchError) {
      if (switchError.code === 4902) {
        if (Number(deployed.chainId) === 11155111) {
          await window.ethereum.request({
            method: "wallet_addEthereumChain",
            params: [
              {
                chainId: targetChainIdHex,
                chainName: "Sepolia Testnet",
                rpcUrls: ["https://rpc.sepolia.org"],
                nativeCurrency: { name: "Sepolia ETH", symbol: "ETH", decimals: 18 },
                blockExplorerUrls: ["https://sepolia.etherscan.io"],
              },
            ],
          });
        }
      }
    }
  }

  function extractErrorMessage(e) {
    if (!e) return "Transaction failed.";
    if (
      e.code === "ACTION_REJECTED" ||
      e.code === 4001 ||
      e.message?.toLowerCase().includes("user rejected") ||
      e.message?.toLowerCase().includes("user denied")
    ) {
      return "Transaction cancelled in your wallet.";
    }
    if (
      e.message?.toLowerCase().includes("insufficient funds") ||
      e.error?.message?.toLowerCase().includes("insufficient funds") ||
      e.info?.error?.message?.toLowerCase().includes("insufficient funds")
    ) {
      return "Insufficient Sepolia ETH in your wallet to cover the transaction and gas fees.";
    }
    const reason =
      e.reason ||
      e.shortMessage ||
      e.info?.error?.data?.message ||
      e.info?.error?.message ||
      e.error?.message ||
      e.message;
    if (reason && reason.includes("could not coalesce error")) {
      const inner =
        e.info?.error?.message ||
        e.error?.message ||
        e.info?.payload?.method;
      if (inner && !inner.includes("could not coalesce")) return inner;
      return `Wallet RPC error. Please ensure your wallet is set to ${NETWORK_NAME} (${deployed.chainId}) and has testnet ETH.`;
    }
    return reason || "Transaction failed.";
  }

  async function getSignerContract() {
    if (!window.ethereum) throw new Error("No browser wallet found. Install MetaMask or Rabby.");
    const p = new BrowserProvider(window.ethereum);
    const network = await p.getNetwork();

    if (network.chainId !== BigInt(deployed.chainId)) {
      await switchToCorrectNetwork();
      const updatedNet = await p.getNetwork();
      if (updatedNet.chainId !== BigInt(deployed.chainId)) {
        throw new Error(`Please switch your wallet network to ${NETWORK_NAME} (${deployed.chainId}).`);
      }
    }

    const signer = await p.getSigner();
    const c = new Contract(deployed.address, deployed.abi, signer);
    return { provider: p, signer, contract: c, account: await signer.getAddress() };
  }

  async function connectWallet() {
    if (!window.ethereum) {
      return notify("err", "No browser wallet found. Install MetaMask or Rabby.");
    }
    setLoading(true);
    try {
      const { provider: p, contract: c, account: acct } = await getSignerContract();
      setProvider(p);
      setContract(c);
      setAccount(acct);
      await loadData(c, p, acct);
      notify("ok", `Wallet connected: ${short(acct)}`);
      return acct;
    } catch (e) {
      notify("err", extractErrorMessage(e));
      return null;
    } finally {
      setLoading(false);
    }
  }

  function disconnectWallet() {
    const readProvider = new JsonRpcProvider(RPC_FALLBACK);
    const readContract = new Contract(deployed.address, deployed.abi, readProvider);
    setAccount(null);
    setBalance("");
    setWrongNetwork(false);
    setProvider(readProvider);
    setContract(readContract);
    if (selectedStatus === "Backed" || selectedStatus === "Created") {
      setSelectedStatus("All");
    }
    loadData(readContract, readProvider, null);
    notify("ok", "Wallet disconnected.");
  }

  async function refreshAll() {
    if (refreshing || !contract || !provider) return;
    setRefreshing(true);
    await loadData(contract, provider, account);
    if (activeModalCampaignId !== null) {
      await openCampaignDetails(activeModalCampaignId);
    }
    setRefreshing(false);
    notify("ok", "Synced latest on-chain state.");
  }

  async function runTx(fn, okMsg) {
    setBusy(true);
    notify("pending", "Confirm transaction in your wallet...");
    try {
      const { contract: writeContract, provider: p, account: currentAccount } = await getSignerContract();
      setContract(writeContract);
      setAccount(currentAccount);
      setWrongNetwork(false);

      const tx = await fn(writeContract);
      notify("pending", "Waiting for block confirmation...", tx.hash);
      await tx.wait();
      await loadData(writeContract, p, currentAccount);
      notify("ok", okMsg, tx.hash);
      launchConfetti();

      if (activeModalCampaignId !== null) {
        await openCampaignDetails(activeModalCampaignId, writeContract, currentAccount);
      }
      return true;
    } catch (e) {
      console.error("Transaction failed:", e);
      notify("err", extractErrorMessage(e));
      return false;
    } finally {
      setBusy(false);
    }
  }

  // Transactions
  const createCampaign = (f) =>
    runTx(
      (c) =>
        f.isMilestone
          ? c.createMilestoneCampaign(
              f.title.trim(),
              f.description.trim(),
              f.category,
              f.imageUrl.trim(),
              parseEther(f.goal.toString().trim()),
              BigInt(Math.max(1, Math.floor(Number(f.days) || 7))),
              f.milestones.map((m) => m.title.trim()),
              f.milestones.map((m) => (m.desc || m.title).trim()),
              f.milestones.map((m) => parseEther(m.amount.toString().trim()))
            )
          : c.createCampaign(
              f.title.trim(),
              f.description.trim(),
              f.imageUrl.trim(),
              parseEther(f.goal.toString().trim()),
              BigInt(Math.max(1, Math.floor(Number(f.days) || 7)))
            ),
      "Campaign launched on-chain!"
    );

  const contribute = (id, amt) =>
    runTx((c) => c.contribute(id, { value: parseEther(amt.toString().trim()) }), "Contribution sent!");

  const withdraw = (id) => runTx((c) => c.withdraw(id), "Funds withdrawn.");

  const refund = (id) => runTx((c) => c.refund(id), "Full refund received.");

  const requestMilestoneRelease = (id, mIdx, proof) =>
    runTx(
      (c) => c.requestMilestoneRelease(id, mIdx, proof.trim()),
      "Milestone release requested with proof."
    );

  const voteMilestone = (id, mIdx, approve) =>
    runTx(
      (c) => c.voteMilestone(id, mIdx, approve),
      approve ? "Voted YES on milestone release!" : "Voted NO on milestone release."
    );

  const withdrawMilestone = (id, mIdx) =>
    runTx((c) => c.withdrawMilestone(id, mIdx), "Milestone tranche withdrawn!");

  const refundUnreleasedMilestones = (id) =>
    runTx(
      (c) => c.refundUnreleasedMilestones(id),
      "Unreleased milestone escrow funds refunded!"
    );

  // Fetch campaign details for modal (always reads from Sepolia RPC if wallet is on wrong chain)
  const openCampaignDetails = useCallback(
    async (id, overrideContract = null, overrideAccount = undefined) => {
      setActiveModalCampaignId(id);
      setLoadingDetails(true);
      if (window.location.hash !== `#campaign-${id}`) {
        window.history.replaceState(null, "", `#campaign-${id}`);
      }

      try {
        const readProvider = new JsonRpcProvider(RPC_FALLBACK);
        const readContract =
          overrideContract ||
          (!wrongNetwork && contract ? contract : new Contract(deployed.address, deployed.abi, readProvider));
        const acct = overrideAccount !== undefined ? overrideAccount : account;

        const [ms, contribs] = await Promise.all([
          readContract.getMilestones(id).catch(() => []),
          readContract.getContributors(id).catch(() => []),
        ]);

        const votedFlags = acct
          ? await Promise.all(
              ms.map((_, idx) => readContract.hasVoted(id, idx, acct).catch(() => false))
            )
          : ms.map(() => false);

        const contribAmounts = await Promise.all(
          contribs.map((addr) => readContract.contributions(id, addr).catch(() => 0n))
        );

        const formattedMilestones = ms.map((m, idx) => ({
          index: idx,
          title: m.title,
          description: m.description,
          proofUrl: m.proofUrl,
          amount: m.amount,
          requested: m.requested,
          approved: m.approved,
          withdrawn: m.withdrawn,
          yesVotes: m.yesVotes,
          hasVoted: Boolean(votedFlags[idx]),
        }));

        const formattedContributors = contribs
          .map((addr, idx) => ({
            address: addr,
            amount: contribAmounts[idx] || 0n,
          }))
          .sort((a, b) => (b.amount > a.amount ? 1 : -1));

        setModalMilestones(formattedMilestones);
        setModalContributors(formattedContributors);
      } catch (e) {
        console.error(e);
      } finally {
        setLoadingDetails(false);
      }
    },
    [contract, wrongNetwork, account]
  );

  const closeCampaignDetails = useCallback(() => {
    setActiveModalCampaignId(null);
    if (window.location.hash.startsWith("#campaign-")) {
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
  }, []);

  // Support deep-link URLs like /#campaign-0
  useEffect(() => {
    if (campaigns.length === 0 || activeModalCampaignId !== null) return;
    const match = window.location.hash.match(/^#campaign-(\d+)$/);
    if (match) {
      const id = Number(match[1]);
      if (campaigns.some((c) => c.id === id)) {
        openCampaignDetails(id);
      }
    }
  }, [campaigns, activeModalCampaignId, openCampaignDetails]);

  // Real-time on-chain event listeners (debounced auto-refresh)
  useEffect(() => {
    const readProvider = new JsonRpcProvider(RPC_FALLBACK);
    const readContract = new Contract(deployed.address, deployed.abi, readProvider);
    let timer = null;

    const scheduleSync = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        if (contract && provider) {
          loadData(contract, provider, account);
        } else {
          loadData(readContract, readProvider, account);
        }
        if (activeModalIdRef.current !== null) {
          openCampaignDetails(activeModalIdRef.current);
        }
      }, 1500);
    };

    const events = [
      "CampaignCreated",
      "Contributed",
      "Withdrawn",
      "Refunded",
      "MilestoneReleaseRequested",
      "MilestoneVoted",
      "MilestoneApproved",
      "MilestoneWithdrawn",
      "MilestoneRefunded",
    ];
    events.forEach((ev) => readContract.on(ev, scheduleSync));

    return () => {
      if (timer) clearTimeout(timer);
      events.forEach((ev) => readContract.off(ev, scheduleSync));
    };
  }, [contract, provider, account, loadData, openCampaignDetails]);

  // Creator & Backer "My Activity" Summary
  const myActivity = useMemo(() => {
    if (!account) return null;
    const acctLower = account.toLowerCase();
    let totalPledged = 0n;
    let backedCount = 0;
    let createdCount = 0;
    const claimableActions = [];

    for (const c of campaigns) {
      if (c.myContribution > 0n) {
        totalPledged += c.myContribution;
        backedCount++;
      }
      if (c.creator.toLowerCase() === acctLower) {
        createdCount++;
      }
      const ended = now >= c.deadline;
      const funded = c.amountRaised >= c.goal;
      if (ended && funded && !c.isMilestoneBased && !c.withdrawn && c.creator.toLowerCase() === acctLower) {
        claimableActions.push({ id: c.id, title: c.title, type: "withdraw", amount: c.amountRaised });
      } else if (ended && !funded && c.myContribution > 0n) {
        claimableActions.push({ id: c.id, title: c.title, type: "refund", amount: c.myContribution });
      }
    }

    return {
      totalPledged,
      backedCount,
      createdCount,
      pendingVotesCount,
      claimableActions,
    };
  }, [account, campaigns, now, pendingVotesCount]);

  // Dynamic category list & counts
  const { categoryList, categoryCounts } = useMemo(() => {
    const counts = { All: campaigns.length };
    const extra = new Set();
    for (const c of campaigns) {
      const matched = CATEGORIES.find((cat) => cat !== "All" && cat.toLowerCase() === c.category.toLowerCase());
      const key = matched || c.category;
      if (!CATEGORIES.includes(key)) extra.add(key);
      counts[key] = (counts[key] || 0) + 1;
    }
    return {
      categoryList: [...CATEGORIES, ...Array.from(extra)],
      categoryCounts: counts,
    };
  }, [campaigns]);

  // Filter & Search Logic
  const filteredCampaigns = useMemo(() => {
    return campaigns
      .filter((c) => {
        // Search query
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const matchTitle = c.title.toLowerCase().includes(q);
          const matchDesc = c.description.toLowerCase().includes(q);
          const matchCategory = c.category.toLowerCase().includes(q);
          const matchCreator = c.creator.toLowerCase().includes(q);
          if (!matchTitle && !matchDesc && !matchCategory && !matchCreator) return false;
        }
        // Category filter
        if (selectedCategory !== "All" && c.category.toLowerCase() !== selectedCategory.toLowerCase()) {
          return false;
        }
        // Status filter
        const ended = now >= c.deadline;
        const funded = c.amountRaised >= c.goal;
        if (selectedStatus === "Active" && ended) return false;
        if (selectedStatus === "Funded" && !funded) return false;
        if (selectedStatus === "Missed" && (!ended || funded)) return false;
        if (selectedStatus === "Milestone" && !c.isMilestoneBased) return false;
        if (selectedStatus === "Backed" && (!account || c.myContribution === 0n)) return false;
        if (selectedStatus === "Created" && (!account || c.creator.toLowerCase() !== account.toLowerCase())) return false;

        return true;
      })
      .sort((a, b) => {
        if (sortBy === "funded") {
          return b.amountRaised > a.amountRaised ? 1 : -1;
        }
        if (sortBy === "deadline") {
          return a.deadline - b.deadline;
        }
        if (sortBy === "goal") {
          return b.goal > a.goal ? 1 : -1;
        }
        return b.id - a.id; // newest
      });
  }, [campaigns, searchQuery, selectedCategory, selectedStatus, sortBy, now, account]);

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    selectedCategory !== "All" ||
    selectedStatus !== "All" ||
    sortBy !== "newest";

  const resetFilters = () => {
    setSearchQuery("");
    setSelectedCategory("All");
    setSelectedStatus("All");
    setSortBy("newest");
  };

  const totalRaised = campaigns.reduce((sum, c) => sum + c.amountRaised, 0n);

  return (
    <MotionConfig reducedMotion="user">
    <div className="min-h-screen pb-16">
      <style>{css}</style>

      {/* Header */}
      <header className="border-b-[3px] border-black bg-white/95 backdrop-blur-sm sticky top-0 z-40">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-6 py-3.5">
          <div className="flex items-center gap-3">
            <a href="#top" className="flex items-center gap-2.5 group">
              <img
                src="/favicon.svg"
                alt="Crowdly logo"
                className="h-9 w-9 shrink-0 transition-transform group-hover:scale-105"
              />
              <span className="text-2xl font-extrabold tracking-tight">Crowdly</span>
            </a>
            <span className="hidden sm:inline-block rounded-full border-[2px] border-black bg-[#E2F1FF] px-3 py-0.5 text-xs font-black uppercase tracking-wider">
              BCT Mini-Project
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-sm font-bold">
            <button
              onClick={() => setShowGuide(true)}
              className="rounded-xl border-[3px] border-black bg-[#FFF3B0] px-3 py-1 shadow-[2px_2px_0_0_#000] hover:bg-[#FFD84D] cursor-pointer flex items-center gap-1.5"
            >
              <HelpCircle className="h-4 w-4" aria-hidden="true" />
              <span>How It Works</span>
            </button>

            <button
              onClick={refreshAll}
              disabled={refreshing || loading}
              title="Refresh on-chain data"
              aria-label="Refresh on-chain data"
              className="rounded-xl border-[3px] border-black bg-white px-2.5 py-1.5 shadow-[2px_2px_0_0_#000] hover:bg-slate-100 cursor-pointer disabled:opacity-50 flex items-center"
            >
              <RefreshCw className={`h-4 w-4 ${refreshing ? "animate-spin" : ""}`} aria-hidden="true" />
            </button>

            {wrongNetwork ? (
              <button
                onClick={switchToCorrectNetwork}
                className="rounded-xl border-[3px] border-black bg-[#FF4FA3] px-3 py-1 text-white shadow-[2px_2px_0_0_#000] cursor-pointer hover:opacity-90 flex items-center gap-1.5"
              >
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Switch to {NETWORK_NAME}</span>
              </button>
            ) : (
              <span className="rounded-xl border-[3px] border-black bg-[#B6F23A] px-3 py-1 shadow-[2px_2px_0_0_#000] flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-green-800 animate-pulse" aria-hidden="true" />
                <span>{NETWORK_NAME} Live</span>
              </span>
            )}

            {account ? (
              <>
                <span className="rounded-xl border-[3px] border-black bg-white px-3 py-1 shadow-[2px_2px_0_0_#000]">
                  {Number(balance).toFixed(3)} ETH
                </span>
                <button
                  onClick={() => {
                    navigator.clipboard.writeText(account);
                    notify("ok", "Wallet address copied!");
                  }}
                  title="Click to copy address"
                  className="rounded-xl border-[3px] border-black bg-[#3B5BFF] px-3 py-1 text-white shadow-[2px_2px_0_0_#000] cursor-pointer hover:opacity-90 flex items-center gap-1.5"
                >
                  <span>{short(account)}</span>
                  <Copy className="h-3 w-3 opacity-80" aria-hidden="true" />
                </button>
                <button
                  onClick={disconnectWallet}
                  title="Disconnect wallet"
                  className="rounded-xl border-[3px] border-black bg-slate-100 px-2.5 py-1 text-xs font-black shadow-[2px_2px_0_0_#000] hover:bg-red-100 cursor-pointer"
                >
                  Disconnect
                </button>
              </>
            ) : (
              <button
                onClick={connectWallet}
                disabled={loading}
                className={`${btn} bg-[#3B5BFF] text-white py-1.5 flex items-center gap-1.5`}
              >
                <Wallet className="h-4 w-4" aria-hidden="true" />
                <span>{loading ? "Connecting..." : "Connect Wallet"}</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Hero Banner */}
      <section
        className="relative overflow-hidden border-b-[3px] border-black bg-[#FFD84D]"
        style={{
          backgroundImage: "radial-gradient(rgba(0,0,0,0.12) 1.5px, transparent 1.5px)",
          backgroundSize: "22px 22px",
        }}
      >
        <div className="mx-auto max-w-7xl px-6 py-10 md:py-14">
          <div className="grid gap-8 lg:grid-cols-12 items-center">
            <div className="lg:col-span-8">
              <motion.div
                initial={{ opacity: 0, y: -8, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{ duration: 0.3 }}
                className="inline-flex items-center gap-2 rounded-full border-[3px] border-black bg-white px-3.5 py-1 text-xs font-black uppercase tracking-wider mb-4 shadow-[3px_3px_0_0_#000]"
              >
                <span className="h-2 w-2 rounded-full bg-[#3B5BFF] animate-pulse" aria-hidden="true" />
                <span>Decentralized Milestone Escrow & Governance</span>
              </motion.div>

              <motion.h1
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, ease: "easeOut" }}
                className="max-w-4xl text-4xl font-extrabold leading-[1.08] tracking-tight md:text-6xl"
              >
                Fund transparent ideas. Protect backers with <HeroRotatingPhrase />
              </motion.h1>

              <motion.p
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: 0.12 }}
                className="mt-4 max-w-2xl text-base md:text-lg font-semibold text-slate-900"
              >
                Smart contracts release funds in progressive tranches only after backer consensus. If a creator fails to deliver, remaining escrowed funds are refunded pro-rata.
              </motion.p>

              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.35, delay: 0.2 }}
                className="mt-7 flex flex-wrap items-center gap-4"
              >
                <Stat label="Total Campaigns" value={campaigns.length} bg="bg-white" />
                <Stat
                  label="ETH Raised"
                  value={`${Number(formatEther(totalRaised)).toFixed(2)} ETH`}
                  subvalue={toUsd(totalRaised)}
                  bg="bg-[#FF4FA3] text-white"
                />
                <Stat label="ETH Price" value={`$${ethPrice.toLocaleString()}`} bg="bg-[#B6F23A]" />
                {EXPLORER && (
                  <motion.a
                    whileHover={{ y: -2 }}
                    whileTap={{ scale: 0.98 }}
                    href={`${EXPLORER}/address/${deployed.address}`}
                    target="_blank"
                    rel="noreferrer"
                    className={`${btn} self-end bg-white flex items-center gap-1.5`}
                  >
                    <span>Contract on Etherscan</span>
                    <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  </motion.a>
                )}
                {IS_SEPOLIA && (
                  <motion.a
                    whileHover={{ y: -2 }}
                    whileTap={{ scale: 0.98 }}
                    href="https://cloud.google.com/application/web3/faucet/ethereum/sepolia"
                    target="_blank"
                    rel="noreferrer"
                    className={`${btn} self-end bg-[#E2F1FF] flex items-center gap-1.5`}
                  >
                    <Droplets className="h-4 w-4" aria-hidden="true" />
                    <span>Get Sepolia ETH</span>
                  </motion.a>
                )}
              </motion.div>
            </div>

            {/* Decorative Floating Escrow Cards (Desktop) */}
            <div className="hidden lg:flex lg:col-span-4 flex-col gap-3.5 items-end">
              {[
                {
                  icon: Shield,
                  title: "Escrow Vault",
                  sub: "Funds stay locked until milestones pass",
                  bg: "bg-white",
                  delay: 0.2,
                  floatY: [0, -6, 0],
                  dur: 3.6,
                },
                {
                  icon: Vote,
                  title: ">50% Backer Consensus",
                  sub: "Weighted on-chain YES/NO voting",
                  bg: "bg-[#B6F23A]",
                  delay: 0.35,
                  floatY: [0, 6, 0],
                  dur: 4.1,
                },
                {
                  icon: Sparkles,
                  title: "Pro-Rata Refunds",
                  sub: "Reclaim unspent ETH if projects stall",
                  bg: "bg-[#E2F1FF]",
                  delay: 0.5,
                  floatY: [0, -5, 0],
                  dur: 3.8,
                },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <motion.div
                    key={item.title}
                    initial={{ opacity: 0, x: 24 }}
                    animate={{ opacity: 1, x: 0, y: item.floatY }}
                    transition={{
                      opacity: { duration: 0.35, delay: item.delay },
                      x: { duration: 0.35, delay: item.delay },
                      y: { duration: item.dur, repeat: Infinity, ease: "easeInOut", delay: item.delay },
                    }}
                    whileHover={{ scale: 1.03, rotate: -1 }}
                    onClick={() => setShowGuide(true)}
                    className={`w-full max-w-xs rounded-2xl border-[3px] border-black p-3.5 shadow-[5px_5px_0_0_#000] cursor-pointer flex items-center gap-3 ${item.bg}`}
                  >
                    <div className="rounded-xl border-[2px] border-black bg-white p-2 shrink-0">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </div>
                    <div>
                      <div className="text-sm font-black leading-tight">{item.title}</div>
                      <div className="text-[11px] font-bold text-slate-700 mt-0.5">{item.sub}</div>
                    </div>
                  </motion.div>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Main Content: Discovery & Campaigns */}
      <main className="mx-auto max-w-7xl px-6 py-8">
        {/* Creator & Backer "My Activity" Summary Bar */}
        {myActivity && (
          <div className={`${box} p-4 mb-6 bg-[#FFF9D2]`}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="rounded-full border-[2px] border-black bg-white px-3 py-1 text-xs font-black uppercase tracking-wider flex items-center gap-1.5">
                  <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>My Activity</span>
                </span>
                <button
                  onClick={() => setSelectedStatus(selectedStatus === "Backed" ? "All" : "Backed")}
                  className={`rounded-xl border-[2px] border-black px-3 py-1 text-xs font-extrabold cursor-pointer transition-all ${
                    selectedStatus === "Backed"
                      ? "bg-black text-white shadow-[2px_2px_0_0_#000]"
                      : "bg-white hover:bg-slate-100"
                  }`}
                >
                  Pledged: {Number(formatEther(myActivity.totalPledged)).toFixed(3)} ETH ({myActivity.backedCount})
                </button>
                <button
                  onClick={() => setSelectedStatus(selectedStatus === "Created" ? "All" : "Created")}
                  className={`rounded-xl border-[2px] border-black px-3 py-1 text-xs font-extrabold cursor-pointer transition-all ${
                    selectedStatus === "Created"
                      ? "bg-black text-white shadow-[2px_2px_0_0_#000]"
                      : "bg-white hover:bg-slate-100"
                  }`}
                >
                  Created: {myActivity.createdCount}
                </button>
                {myActivity.pendingVotesCount > 0 && (
                  <button
                    onClick={() => setSelectedStatus("Backed")}
                    className="rounded-xl border-[2px] border-black bg-[#B6F23A] px-3 py-1 text-xs font-black shadow-[2px_2px_0_0_#000] cursor-pointer flex items-center gap-1"
                  >
                    <Vote className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{myActivity.pendingVotesCount} Open Milestone Vote{myActivity.pendingVotesCount > 1 ? "s" : ""}</span>
                  </button>
                )}
              </div>

              {myActivity.claimableActions.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  {myActivity.claimableActions.map((act) => (
                    <button
                      key={`${act.type}-${act.id}`}
                      onClick={() => (act.type === "withdraw" ? withdraw(act.id) : refund(act.id))}
                      disabled={busy}
                      className={`${btn} py-1 px-3 text-xs ${
                        act.type === "withdraw" ? "bg-[#B6F23A]" : "bg-[#FF4FA3] text-white"
                      }`}
                    >
                      {act.type === "withdraw" ? "Withdraw" : "Claim Refund"} #{act.id} (
                      {formatEther(act.amount)} ETH)
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Search, Category Filters & Sort Controls */}
        <div className={`${box} p-4 mb-8 bg-[#F8F9FA]`}>
          <div className="flex flex-col gap-3">
            <div className="grid gap-3 md:grid-cols-12 items-center">
              {/* Search Input */}
              <div className="md:col-span-6 relative">
                <Search
                  className="h-4 w-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  className={`${field} pl-9 pr-8`}
                  placeholder="Search campaigns by title, keywords, category, or creator..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery("")}
                    aria-label="Clear search"
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-black cursor-pointer"
                  >
                    <X className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>

              {/* Sort & Status Selectors */}
              <div className="md:col-span-6 flex flex-wrap gap-2 justify-end">
                <select
                  className={`${field} w-auto flex-1 min-w-[150px] py-1.5 text-xs font-bold cursor-pointer`}
                  value={selectedStatus}
                  onChange={(e) => setSelectedStatus(e.target.value)}
                >
                  <option value="All">All Statuses</option>
                  <option value="Active">Active Only</option>
                  <option value="Funded">Funded Only</option>
                  <option value="Missed">Missed Goal</option>
                  <option value="Milestone">Milestone Escrow Only</option>
                  {account && <option value="Backed">⭐ Backed by Me</option>}
                  {account && <option value="Created">👑 Created by Me</option>}
                </select>

                <select
                  className={`${field} w-auto flex-1 min-w-[140px] py-1.5 text-xs font-bold cursor-pointer`}
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                >
                  <option value="newest">Sort: Newest</option>
                  <option value="funded">Sort: Most Funded</option>
                  <option value="deadline">Sort: Ending Soon</option>
                  <option value="goal">Sort: Highest Goal</option>
                </select>

                {hasActiveFilters && (
                  <button
                    onClick={resetFilters}
                    className="rounded-xl border-[2px] border-black bg-[#FFD84D] px-3 py-1.5 text-xs font-black shadow-[2px_2px_0_0_#000] hover:bg-[#ffe37d] cursor-pointer"
                  >
                    Reset Filters
                  </button>
                )}
              </div>
            </div>

            {/* Category Filter Pills */}
            <div className="flex flex-wrap gap-2 items-center pt-1">
              <span className="text-xs font-black uppercase tracking-wider text-slate-600 mr-1">
                Category:
              </span>
              {categoryList.map((cat) => {
                const count = categoryCounts[cat] || 0;
                const active = selectedCategory.toLowerCase() === cat.toLowerCase();
                return (
                  <button
                    key={cat}
                    onClick={() => setSelectedCategory(cat)}
                    className={`rounded-full border-[2px] border-black px-3 py-1 text-xs font-extrabold transition-all cursor-pointer flex items-center gap-1.5 ${
                      active
                        ? "bg-black text-white shadow-[2px_2px_0_0_#000]"
                        : "bg-white hover:bg-slate-100"
                    }`}
                  >
                    <span>{cat}</span>
                    <span
                      className={`rounded-full px-1.5 py-0.2 text-[10px] font-black ${
                        active ? "bg-[#FFD84D] text-black" : "bg-slate-200 text-slate-800"
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Layout Grid: Create Form on Left (1 col), Campaigns on Right (2 cols) */}
        <div className="grid gap-8 lg:grid-cols-3">
          {/* Create Campaign Sidebar (collapsible on mobile < lg) */}
          <aside className="lg:col-span-1">
            <button
              type="button"
              onClick={() => setShowMobileCreate((v) => !v)}
              className={`${btn} lg:hidden w-full bg-[#FFD84D] flex items-center justify-between mb-3`}
            >
              <span className="flex items-center gap-2">
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>Start a Campaign</span>
              </span>
              {showMobileCreate ? (
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
            <div className={`${showMobileCreate ? "block" : "hidden"} lg:block`}>
              <CreateForm
                onCreate={createCampaign}
                busy={busy}
                account={account}
                onConnect={connectWallet}
                ethPrice={ethPrice}
                notify={notify}
              />
            </div>
          </aside>

          {/* Campaigns Section */}
          <section className="lg:col-span-2">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-2xl font-extrabold flex items-center gap-2">
                <span>Explore Campaigns</span>
                <span className="rounded-full border-[2px] border-black bg-[#FFD84D] px-2.5 py-0.5 text-xs font-bold">
                  {filteredCampaigns.length}
                </span>
              </h2>
              {hasActiveFilters && (
                <button
                  onClick={resetFilters}
                  className="text-xs font-bold underline hover:text-blue-600 cursor-pointer"
                >
                  Reset all filters
                </button>
              )}
            </div>

            {loading ? (
              <div className="grid gap-6 sm:grid-cols-2">
                {[0, 1].map((i) => (
                  <div key={i} className={`${box} h-[420px] animate-pulse bg-slate-200`} />
                ))}
              </div>
            ) : filteredCampaigns.length === 0 ? (
              <div className={`${box} p-10 text-center font-bold`}>
                <Search className="h-8 w-8 mx-auto mb-2 text-slate-500" aria-hidden="true" />
                <p className="text-lg">No campaigns found matching your filter.</p>
                <p className="text-sm text-slate-600 mt-1">Try clearing your filters or start a new campaign.</p>
                {hasActiveFilters && (
                  <button
                    onClick={resetFilters}
                    className={`${btn} mt-4 bg-[#FFD84D] text-xs`}
                  >
                    Show All Campaigns
                  </button>
                )}
              </div>
            ) : (
              <div className="grid gap-6 sm:grid-cols-2">
                <AnimatePresence mode="popLayout">
                  {filteredCampaigns.map((c, idx) => (
                    <CampaignCard
                      key={c.id}
                      c={c}
                      index={idx}
                      now={now}
                      busy={busy}
                      ethPrice={ethPrice}
                      account={account}
                      balance={balance}
                      onOpenDetails={() => openCampaignDetails(c.id)}
                      onContribute={contribute}
                      onWithdraw={withdraw}
                      onRefund={refund}
                      onConnect={connectWallet}
                    />
                  ))}
                </AnimatePresence>
              </div>
            )}
          </section>
        </div>
      </main>

      {/* Campaign Detail & Governance Modal */}
      <AnimatePresence>
        {activeModalCampaign && (
          <CampaignDetailModal
            key={activeModalCampaign.id}
            c={activeModalCampaign}
            now={now}
            busy={busy}
            account={account}
            balance={balance}
            ethPrice={ethPrice}
            milestones={modalMilestones}
            contributors={modalContributors}
            loadingDetails={loadingDetails}
            onClose={closeCampaignDetails}
            onContribute={contribute}
            onWithdraw={withdraw}
            onRefund={refund}
            onRequestMilestoneRelease={requestMilestoneRelease}
            onVoteMilestone={voteMilestone}
            onWithdrawMilestone={withdrawMilestone}
            onRefundUnreleasedMilestones={refundUnreleasedMilestones}
            onConnect={connectWallet}
          />
        )}
      </AnimatePresence>

      {/* Beginner Guide Modal */}
      <AnimatePresence>
        {showGuide && <HowItWorksModal onClose={() => setShowGuide(false)} />}
      </AnimatePresence>

      {/* Toast Notification */}
      <AnimatePresence>
        {toast && <Toast key={`${toast.type}-${toast.msg}`} toast={toast} onClose={() => setToast(null)} />}
      </AnimatePresence>
    </div>
    </MotionConfig>
  );
}

const HERO_PHRASES = [
  { text: "milestone escrow.", bg: "bg-[#B6F23A]" },
  { text: "on-chain voting.", bg: "bg-[#E2F1FF]" },
  { text: "pro-rata refunds.", bg: "bg-[#FF4FA3] text-white" },
];

function HeroRotatingPhrase() {
  const [idx, setIdx] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setIdx((i) => (i + 1) % HERO_PHRASES.length), 3200);
    return () => clearInterval(id);
  }, []);

  const current = HERO_PHRASES[idx];

  return (
    <span className="inline-grid align-baseline">
      {/* Lock width & height to the widest phrase so rotation causes zero layout shift */}
      {HERO_PHRASES.map((p) => (
        <span
          key={p.text}
          aria-hidden="true"
          className="col-start-1 row-start-1 invisible pointer-events-none rounded-2xl border-[3px] border-black px-3 py-0.5"
        >
          {p.text}
        </span>
      ))}
      <AnimatePresence mode="wait">
        <motion.span
          key={current.text}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          transition={{ duration: 0.24, ease: "easeOut" }}
          className={`col-start-1 row-start-1 inline-block text-center rounded-2xl border-[3px] border-black px-3 py-0.5 shadow-[4px_4px_0_0_#000] ${current.bg}`}
        >
          {current.text}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

function Stat({ label, value, subvalue, bg }) {
  return (
    <motion.div
      whileHover={{ y: -2 }}
      transition={{ type: "spring", stiffness: 400, damping: 25 }}
      className={`min-h-[84px] flex flex-col justify-between rounded-2xl border-[3px] border-black px-4 py-2.5 shadow-[4px_4px_0_0_#000] ${bg}`}
    >
      <div className="text-2xl font-extrabold leading-none">{value}</div>
      <div className="text-xs font-bold opacity-90 mt-0.5">{subvalue || "\u00A0"}</div>
      <div className="mt-1 text-xs font-black uppercase tracking-wider">{label}</div>
    </motion.div>
  );
}

function Spinner() {
  return (
    <span className="inline-block h-4 w-4 animate-spin rounded-full border-[3px] border-black border-t-transparent" />
  );
}

function Toast({ toast, onClose }) {
  if (!toast) return null;
  const bg = { ok: "bg-[#B6F23A]", err: "bg-[#FF4FA3] text-white", pending: "bg-[#FFD84D]" }[
    toast.type
  ];
  return (
    <motion.div
      role="status"
      initial={{ opacity: 0, y: 24, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 16, scale: 0.95 }}
      transition={{ type: "spring", stiffness: 380, damping: 26 }}
      className={`fixed bottom-6 right-6 z-50 flex max-w-sm items-center gap-3 rounded-2xl border-[3px] border-black px-4 py-3 font-bold shadow-[6px_6px_0_0_#000] ${bg}`}
    >
      {toast.type === "pending" && <Spinner />}
      <div className="flex flex-col gap-0.5 text-sm">
        <span>{toast.msg}</span>
        {EXPLORER && toast.txHash && (
          <a
            href={`${EXPLORER}/tx/${toast.txHash}`}
            target="_blank"
            rel="noreferrer"
            className="text-xs font-black underline flex items-center gap-1"
          >
            <span>View on Etherscan</span>
            <ExternalLink className="h-3 w-3" aria-hidden="true" />
          </a>
        )}
      </div>
      {toast.type !== "pending" && (
        <button
          onClick={onClose}
          aria-label="Dismiss"
          className="ml-auto rounded-lg border-[2px] border-black bg-white p-1 text-black leading-none font-black cursor-pointer"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      )}
    </motion.div>
  );
}

const DRAFT_KEY = "crowdly_create_draft_v1";
const DEFAULT_MILESTONES = [
  { title: "Milestone 1: Prototype", desc: "Initial demo and architecture", amount: "" },
  { title: "Milestone 2: Production Launch", desc: "Final deployment and deliverables", amount: "" },
];

function readSavedDraft() {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function CreateForm({ onCreate, busy, account, onConnect, ethPrice, notify }) {
  const saved = useMemo(() => readSavedDraft(), []);
  const [isMilestone, setIsMilestone] = useState(Boolean(saved?.isMilestone));
  const [category, setCategory] = useState(saved?.category || "Tech");
  const [title, setTitle] = useState(saved?.title || "");
  const [description, setDescription] = useState(saved?.description || "");
  const [imageUrl, setImageUrl] = useState(saved?.imageUrl || "");
  const [goal, setGoal] = useState(saved?.goal || "");
  const [days, setDays] = useState(saved?.days || "7");
  const [milestones, setMilestones] = useState(
    Array.isArray(saved?.milestones) && saved.milestones.length > 0
      ? saved.milestones
      : DEFAULT_MILESTONES
  );

  // Persist form draft in localStorage (debounced)
  useEffect(() => {
    const t = setTimeout(() => {
      try {
        localStorage.setItem(
          DRAFT_KEY,
          JSON.stringify({ isMilestone, category, title, description, imageUrl, goal, days, milestones })
        );
      } catch {
        // Ignore quota errors
      }
    }, 300);
    return () => clearTimeout(t);
  }, [isMilestone, category, title, description, imageUrl, goal, days, milestones]);

  const hasDraftContent = Boolean(title || description || imageUrl || goal);

  const clearDraft = () => {
    setIsMilestone(false);
    setCategory("Tech");
    setTitle("");
    setDescription("");
    setImageUrl("");
    setGoal("");
    setDays("7");
    setMilestones(DEFAULT_MILESTONES);
    try {
      localStorage.removeItem(DRAFT_KEY);
    } catch {
      // Ignore
    }
  };

  const addMilestoneRow = () => {
    setMilestones([
      ...milestones,
      { title: `Milestone ${milestones.length + 1}`, desc: "", amount: "" },
    ]);
  };

  const removeMilestoneRow = (idx) => {
    if (milestones.length <= 1) return;
    setMilestones(milestones.filter((_, i) => i !== idx));
  };

  const updateMilestone = (idx, key, val) => {
    const updated = [...milestones];
    updated[idx] = { ...updated[idx], [key]: val };
    setMilestones(updated);
  };

  const splitEqually = () => {
    if (targetGoal <= 0 || milestones.length === 0) return;
    const count = milestones.length;
    const each = Math.floor((targetGoal / count) * 10000) / 10000;
    const remainder = Number((targetGoal - each * (count - 1)).toFixed(4));
    setMilestones(
      milestones.map((m, i) => ({
        ...m,
        amount: (i === count - 1 ? remainder : each).toString(),
      }))
    );
  };

  const milestoneSum = milestones.reduce((sum, m) => sum + (parseFloat(m.amount) || 0), 0);
  const targetGoal = parseFloat(goal) || 0;
  const targetDays = parseInt(days, 10) || 0;
  const milestoneMatches = isMilestone ? Math.abs(milestoneSum - targetGoal) < 0.0001 : true;
  const trimmedImg = imageUrl.trim();
  const validImageUrl = !trimmedImg || /^https?:\/\/.+/i.test(trimmedImg);

  async function submit() {
    if (!account) {
      await onConnect();
      return;
    }
    if (!title.trim()) {
      notify?.("err", "Please enter a campaign title.");
      return;
    }
    if (!validImageUrl) {
      notify?.("err", "Image URL must start with http:// or https://");
      return;
    }
    if (!goal || targetGoal <= 0) {
      notify?.("err", "Please enter a valid funding goal > 0 ETH.");
      return;
    }
    if (targetDays <= 0) {
      notify?.("err", "Duration must be at least 1 day.");
      return;
    }
    if (isMilestone && !milestoneMatches) {
      notify?.("err", "Milestone amounts must sum up to the total goal.");
      return;
    }

    const payload = {
      isMilestone,
      category: isMilestone ? category : "General",
      title,
      description,
      imageUrl: trimmedImg,
      goal,
      days: targetDays,
      milestones,
    };

    if (await onCreate(payload)) {
      clearDraft();
    }
  }

  return (
    <div className={`${box} p-5 md:sticky md:top-20`}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-2xl font-extrabold">Start a Campaign</h2>
        {hasDraftContent && (
          <button
            type="button"
            onClick={clearDraft}
            title="Clear saved draft"
            className="rounded-lg border-[2px] border-black bg-slate-100 px-2 py-0.5 text-[11px] font-black hover:bg-red-100 cursor-pointer flex items-center gap-1"
          >
            <Trash2 className="h-3 w-3" aria-hidden="true" />
            <span>Clear</span>
          </button>
        )}
      </div>

      {/* Mode Selector */}
      <div className="mb-1.5 flex items-center justify-between">
        <span className="text-xs font-black uppercase">Funding Mode</span>
        <InfoTip
          title="Standard vs. Milestone Escrow"
          text="Standard gives the creator 100% of funds once the goal is met and the deadline passes. Milestone Escrow locks funds in a smart-contract vault and releases them one milestone at a time—only after backers vote YES (>50% of pledged ETH)."
        />
      </div>
      <div className="mb-3 flex rounded-xl border-[3px] border-black bg-slate-100 p-1 gap-1">
        <button
          type="button"
          onClick={() => setIsMilestone(false)}
          className={`flex-1 rounded-lg py-1.5 text-xs font-black cursor-pointer transition-all ${
            !isMilestone ? "bg-[#FFD84D] border-[2px] border-black shadow-[2px_2px_0_0_#000]" : "hover:bg-slate-200"
          }`}
        >
          Standard
        </button>
        <button
          type="button"
          onClick={() => setIsMilestone(true)}
          className={`flex-1 rounded-lg py-1.5 text-xs font-black cursor-pointer transition-all flex items-center justify-center gap-1 ${
            isMilestone ? "bg-[#B6F23A] border-[2px] border-black shadow-[2px_2px_0_0_#000]" : "hover:bg-slate-200"
          }`}
        >
          <span>Milestone Escrow</span>
          <Shield className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {isMilestone && (
        <div className="mb-3 rounded-xl border-[2px] border-black bg-[#E2F1FF] px-3 py-2 text-[11px] font-bold flex items-start gap-1.5">
          <Info className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
          <span>Funds stay locked in the contract and unlock per milestone only after &gt;50% backer YES votes.</span>
        </div>
      )}

      <div className="space-y-3">
        <div>
          <div className="flex justify-between items-center mb-1">
            <label className="text-xs font-black uppercase">Title</label>
            <span className="text-[10px] font-bold text-slate-500">{title.length}/80</span>
          </div>
          <input
            className={field}
            maxLength={80}
            placeholder="Campaign Title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
        </div>

        <div>
          <label className="block text-xs font-black uppercase mb-1">Category</label>
          {isMilestone ? (
            <select
              className={field}
              value={category}
              onChange={(e) => setCategory(e.target.value)}
            >
              <option value="Tech">Technology & Open Source</option>
              <option value="Web3">Web3 & DeFi</option>
              <option value="Creative">Creative Arts & Media</option>
              <option value="Community">Community & Charity</option>
              <option value="General">General</option>
            </select>
          ) : (
            <div className="rounded-xl border-[2px] border-black bg-slate-100 px-3 py-2 text-xs font-bold text-slate-700">
              General <span className="font-medium text-slate-500">(Standard campaigns default to General; use Milestone Escrow for custom categories)</span>
            </div>
          )}
        </div>

        <div>
          <div className="flex justify-between items-center mb-1">
            <label className="text-xs font-black uppercase">Description</label>
            <span className="text-[10px] font-bold text-slate-500">{description.length}/500</span>
          </div>
          <textarea
            className={field}
            rows={2}
            maxLength={500}
            placeholder="What problem does this project solve?"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </div>

        <div>
          <label className="block text-xs font-black uppercase mb-1">Image URL</label>
          <input
            className={field}
            placeholder="https://..."
            value={imageUrl}
            onChange={(e) => setImageUrl(e.target.value)}
          />
          {!validImageUrl && (
            <p className="mt-1 text-[11px] font-bold text-red-600">URL must start with http:// or https://</p>
          )}
          {trimmedImg && validImageUrl && (
            <img
              src={trimmedImg}
              alt="Preview"
              className="mt-2 h-24 w-full rounded-xl border-[2px] border-black object-cover"
              onError={(e) => (e.currentTarget.style.display = "none")}
            />
          )}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <div>
            <label className="block text-xs font-black uppercase mb-1">Goal (ETH)</label>
            <input
              type="number"
              step="any"
              min="0"
              className={field}
              placeholder="e.g. 0.5"
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
            />
            {targetGoal > 0 && (
              <span className="text-[10px] font-bold text-slate-500">
                ~${(targetGoal * ethPrice).toLocaleString(undefined, { maximumFractionDigits: 0 })} USD
              </span>
            )}
          </div>
          <div>
            <label className="block text-xs font-black uppercase mb-1">Duration (Days)</label>
            <input
              type="number"
              min="1"
              className={field}
              placeholder="7"
              value={days}
              onChange={(e) => setDays(e.target.value)}
            />
            <div className="mt-1 flex gap-1">
              {["7", "14", "30"].map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDays(d)}
                  className={`rounded-md border border-black px-1.5 py-0.5 text-[10px] font-black cursor-pointer ${
                    days === d ? "bg-[#FFD84D]" : "bg-slate-100 hover:bg-slate-200"
                  }`}
                >
                  {d}d
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Milestone Configuration Section */}
        {isMilestone && (
          <div className="rounded-xl border-[2px] border-black bg-[#FFF3B0] p-3 space-y-2 mt-2">
            <div className="flex flex-wrap items-center justify-between gap-1">
              <span className="text-xs font-black uppercase">Milestones ({milestones.length})</span>
              <div className="flex gap-1">
                {targetGoal > 0 && (
                  <button
                    type="button"
                    onClick={splitEqually}
                    className="rounded-lg border-[2px] border-black bg-[#E2F1FF] px-2 py-0.5 text-[11px] font-bold shadow-[2px_2px_0_0_#000] hover:bg-blue-100 cursor-pointer"
                  >
                    Split Equal
                  </button>
                )}
                <button
                  type="button"
                  onClick={addMilestoneRow}
                  className="rounded-lg border-[2px] border-black bg-white px-2 py-0.5 text-[11px] font-bold shadow-[2px_2px_0_0_#000] hover:bg-slate-100 cursor-pointer"
                >
                  + Add
                </button>
              </div>
            </div>

            {milestones.map((m, idx) => (
              <div key={idx} className="rounded-xl border-[2px] border-black bg-white p-2 text-xs space-y-1.5">
                <div className="flex gap-1 items-center">
                  <input
                    className={`${field} py-1 text-xs rounded-lg`}
                    placeholder={`Milestone ${idx + 1} Title`}
                    value={m.title}
                    onChange={(e) => updateMilestone(idx, "title", e.target.value)}
                  />
                  {milestones.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeMilestoneRow(idx)}
                      className="rounded-lg border-[2px] border-black bg-red-100 px-2 py-1 text-xs font-bold cursor-pointer"
                    >
                      ✕
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-1">
                  <input
                    className={`${field} py-1 text-xs rounded-lg`}
                    placeholder="Short description"
                    value={m.desc}
                    onChange={(e) => updateMilestone(idx, "desc", e.target.value)}
                  />
                  <input
                    type="number"
                    step="any"
                    min="0"
                    className={`${field} py-1 text-xs rounded-lg`}
                    placeholder="Amount (ETH)"
                    value={m.amount}
                    onChange={(e) => updateMilestone(idx, "amount", e.target.value)}
                  />
                </div>
              </div>
            ))}

            <div className="text-[11px] font-bold flex justify-between pt-1">
              <span>Allocated: {milestoneSum.toFixed(4)} ETH</span>
              <span className={milestoneMatches ? "text-green-700" : "text-red-600"}>
                {milestoneMatches ? "✓ Matches Goal" : `Must equal ${targetGoal} ETH`}
              </span>
            </div>
          </div>
        )}

        <button
          onClick={submit}
          disabled={busy || (isMilestone && !milestoneMatches)}
          className={`${btn} flex w-full items-center justify-center gap-2 bg-[#3B5BFF] text-white mt-4`}
        >
          {busy && <Spinner />}
          {!account ? "Connect Wallet & Launch" : busy ? "Launching..." : "Launch Campaign"}
        </button>
      </div>
    </div>
  );
}

function CampaignCard({
  c,
  index = 0,
  now,
  busy,
  ethPrice,
  account,
  balance,
  onOpenDetails,
  onContribute,
  onWithdraw,
  onRefund,
  onConnect,
}) {
  const [amount, setAmount] = useState("");
  const ended = now >= c.deadline;
  const funded = c.amountRaised >= c.goal;
  const pct = c.goal > 0n ? Math.min(100, Number((c.amountRaised * 10000n) / c.goal) / 100) : 0;
  const isOwner = account && c.creator.toLowerCase() === account.toLowerCase();
  const parsedAmount = parseFloat(amount) || 0;
  const walletBal = parseFloat(balance) || 0;
  const exceedsBalance = Boolean(account && parsedAmount > 0 && parsedAmount >= walletBal);

  const badge = !ended
    ? { label: "Active", cls: "bg-[#B6F23A]" }
    : funded
    ? { label: "Funded", cls: "bg-[#3B5BFF] text-white" }
    : { label: "Missed Goal", cls: "bg-[#FF4FA3] text-white" };

  async function submit() {
    if (!account) {
      await onConnect();
      return;
    }
    const parsed = parseFloat(amount);
    if (!parsed || parsed <= 0) return;
    if (await onContribute(c.id, amount)) setAmount("");
  }

  const note = "rounded-xl border-[2px] border-black bg-slate-100 px-3 py-1.5 text-center text-xs font-bold";

  return (
    <motion.article
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={{ duration: 0.22, delay: Math.min(index * 0.03, 0.15) }}
      whileHover={{ y: -3 }}
      className={`${box} relative flex flex-col justify-between overflow-hidden`}
    >
      {/* Top Badges */}
      <div className="absolute top-2.5 right-2.5 z-10 flex gap-1.5">
        {c.isMilestoneBased && (
          <span className="rounded-full border-[2px] border-black bg-[#E2F1FF] px-2.5 py-0.5 text-xs font-black shadow-[2px_2px_0_0_#000]">
            🛡️ Escrow
          </span>
        )}
        <span
          className={`rounded-full border-[2px] border-black px-2.5 py-0.5 text-xs font-black shadow-[2px_2px_0_0_#000] ${badge.cls}`}
        >
          {badge.label}
        </span>
      </div>

      <div>
        {c.imageUrl ? (
          <img
            src={c.imageUrl}
            alt={c.title}
            className="h-44 w-full border-b-[3px] border-black object-cover cursor-pointer"
            onClick={onOpenDetails}
            onError={(e) => (e.currentTarget.style.display = "none")}
          />
        ) : (
          <div
            className="h-28 w-full border-b-[3px] border-black bg-[#FFD84D] flex items-center justify-center text-3xl font-black cursor-pointer"
            onClick={onOpenDetails}
          >
            {c.title.slice(0, 1).toUpperCase()}
          </div>
        )}

        <div className="p-4">
          <div className="flex flex-wrap items-center gap-2 mb-1.5">
            <span className="rounded-full border-[2px] border-black bg-slate-100 px-2.5 py-0.5 text-[11px] font-black uppercase">
              {c.category}
            </span>
            <span className="text-xs font-semibold text-slate-600">by {short(c.creator)}</span>
            {c.myContribution > 0n && (
              <span className="rounded-full border-[2px] border-black bg-[#FFF3B0] px-2 py-0.5 text-[10px] font-black">
                ★ Pledged {formatEther(c.myContribution)} ETH
              </span>
            )}
          </div>

          <h3
            className="text-lg font-extrabold leading-tight cursor-pointer hover:underline"
            onClick={onOpenDetails}
          >
            {c.title}
          </h3>

          <p className="mt-1 line-clamp-2 text-xs font-medium text-slate-700">
            {c.description || "No description provided."}
          </p>

          {/* Progress Bar */}
          <div className="mt-4">
            <div className="h-4 overflow-hidden rounded-full border-[2px] border-black bg-white">
              <motion.div
                initial={{ width: 0 }}
                animate={{ width: `${pct}%` }}
                transition={{ duration: 0.65, ease: "easeOut" }}
                className={`h-full border-r-[2px] border-black ${
                  funded ? "bg-[#B6F23A]" : "bg-[#3B5BFF]"
                } ${pct === 0 ? "hidden" : ""}`}
              />
            </div>
            <div className="mt-1.5 flex justify-between text-xs font-extrabold">
              <span>
                {formatEther(c.amountRaised)} / {formatEther(c.goal)} ETH
              </span>
              <span>
                {pct.toFixed(0)}% • {formatTimeLeft(c.deadline - now)}
              </span>
            </div>
            <div className="text-[10px] font-bold text-slate-500">
              ~${(Number(formatEther(c.amountRaised)) * ethPrice).toFixed(0)} of ~$
              {(Number(formatEther(c.goal)) * ethPrice).toFixed(0)} USD
            </div>
          </div>
        </div>
      </div>

      {/* Card Action Footer */}
      <div className="p-4 pt-0">
        {!ended && (
          <div className="space-y-1.5">
            <div className="flex gap-1.5">
              <input
                type="number"
                step="any"
                min="0"
                className={`${field} py-1.5 text-xs`}
                placeholder="Amount (ETH)"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
              <button
                onClick={submit}
                disabled={busy || !amount || parseFloat(amount) <= 0}
                className={`${btn} shrink-0 bg-[#FFD84D] text-xs py-1.5`}
              >
                Contribute
              </button>
            </div>
            <div className="flex gap-1.5">
              {["0.01", "0.05", "0.1"].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setAmount(preset)}
                  className="rounded-lg border-[2px] border-black bg-slate-50 px-2 py-0.5 text-[10px] font-black hover:bg-[#FFF3B0] cursor-pointer"
                >
                  +{preset} ETH
                </button>
              ))}
            </div>
            {exceedsBalance && (
              <p className="text-[11px] font-bold text-red-600 flex items-center gap-1">
                <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>Exceeds wallet balance ({walletBal.toFixed(3)} ETH) — reserve ETH for gas</span>
              </p>
            )}
          </div>
        )}

        {ended && (
          <div>
            {funded ? (
              c.isMilestoneBased ? (
                <button
                  onClick={onOpenDetails}
                  className={`${btn} w-full bg-[#E2F1FF] text-xs py-1.5`}
                >
                  Inspect Milestone Governance ↗
                </button>
              ) : c.withdrawn ? (
                <p className={note}>Funds disbursed to creator.</p>
              ) : isOwner ? (
                <button
                  onClick={() => onWithdraw(c.id)}
                  disabled={busy}
                  className={`${btn} w-full bg-[#B6F23A] text-xs py-1.5`}
                >
                  Withdraw {formatEther(c.amountRaised)} ETH
                </button>
              ) : (
                <p className={note}>Goal reached! Creator withdrawal open.</p>
              )
            ) : c.myContribution > 0n ? (
              <button
                onClick={() => onRefund(c.id)}
                disabled={busy}
                className={`${btn} w-full bg-[#FF4FA3] text-white text-xs py-1.5`}
              >
                Claim Refund ({formatEther(c.myContribution)} ETH)
              </button>
            ) : (
              <p className={note}>Goal missed. Backers can claim refunds.</p>
            )}
          </div>
        )}

        {/* View Details Button */}
        <button
          onClick={onOpenDetails}
          className="mt-2.5 w-full text-center text-xs font-black text-slate-800 hover:underline cursor-pointer"
        >
          View Full Project & Governance ↗
        </button>
      </div>
    </motion.article>
  );
}

function CampaignDetailModal({
  c,
  now,
  busy,
  account,
  balance,
  ethPrice,
  milestones,
  contributors,
  loadingDetails,
  onClose,
  onContribute,
  onWithdraw,
  onRefund,
  onRequestMilestoneRelease,
  onVoteMilestone,
  onWithdrawMilestone,
  onRefundUnreleasedMilestones,
  onConnect,
}) {
  const [pledgeAmt, setPledgeAmt] = useState("");
  const [proofUrls, setProofUrls] = useState({});
  const [activeTab, setActiveTab] = useState("story"); // "story", "milestones", "backers"
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const copyLink = () => {
    navigator.clipboard.writeText(window.location.origin + "/#campaign-" + c.id);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const ended = now >= c.deadline;
  const funded = c.amountRaised >= c.goal;
  const pct = c.goal > 0n ? Math.min(100, Number((c.amountRaised * 10000n) / c.goal) / 100) : 0;
  const isOwner = account && c.creator.toLowerCase() === account.toLowerCase();
  const isContributor = c.myContribution > 0n;
  const parsedPledge = parseFloat(pledgeAmt) || 0;
  const walletBal = parseFloat(balance) || 0;
  const exceedsBalance = Boolean(account && parsedPledge > 0 && parsedPledge >= walletBal);

  async function handlePledge() {
    if (!account) {
      await onConnect();
      return;
    }
    const parsed = parseFloat(pledgeAmt);
    if (!parsed || parsed <= 0) return;
    if (await onContribute(c.id, pledgeAmt)) setPledgeAmt("");
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 12 }}
        transition={{ type: "spring", stiffness: 360, damping: 28 }}
        className={`${box} max-h-[90vh] w-full max-w-3xl overflow-y-auto bg-white p-6 relative`}
      >
        {/* Top actions */}
        <div className="absolute top-4 right-4 flex items-center gap-2">
          <button
            onClick={copyLink}
            className="rounded-xl border-[2px] border-black bg-white px-2.5 py-1 text-xs font-black shadow-[2px_2px_0_0_#000] hover:bg-slate-100 cursor-pointer flex items-center gap-1"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Share</span>
              </>
            )}
          </button>
          <button
            onClick={onClose}
            aria-label="Close modal"
            className="rounded-xl border-[2px] border-black bg-white p-1.5 text-sm font-black shadow-[2px_2px_0_0_#000] hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Modal Header */}
        <div className="flex flex-wrap items-center gap-2 mb-2 pr-28">
          <span className="rounded-full border-[2px] border-black bg-[#FFD84D] px-2.5 py-0.5 text-xs font-black uppercase">
            {c.category}
          </span>
          {c.isMilestoneBased ? (
            <span className="rounded-full border-[2px] border-black bg-[#B6F23A] px-2.5 py-0.5 text-xs font-black">
              🛡️ Milestone Escrow Governed
            </span>
          ) : (
            <span className="rounded-full border-[2px] border-black bg-slate-100 px-2.5 py-0.5 text-xs font-black">
              Standard All-or-Nothing
            </span>
          )}
          <span className="text-xs font-bold text-slate-600">ID: #{c.id}</span>
        </div>

        <h2 className="text-2xl md:text-3xl font-extrabold pr-10">{c.title}</h2>

        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-700">
          <span>Created by</span>
          {EXPLORER ? (
            <a
              href={`${EXPLORER}/address/${c.creator}`}
              target="_blank"
              rel="noreferrer"
              className="font-bold underline decoration-2 hover:bg-[#FFD84D]"
            >
              {c.creator}
            </a>
          ) : (
            <span className="font-bold">{c.creator}</span>
          )}
          {isOwner && (
            <span className="rounded-full bg-yellow-200 px-2 py-0.5 border border-black font-black">
              You
            </span>
          )}
        </div>

        {/* Progress Overview Card */}
        <div className="my-5 rounded-2xl border-[3px] border-black bg-[#F8F9FA] p-4">
          <div className="flex flex-wrap items-end justify-between gap-2 mb-2">
            <div>
              <div className="text-3xl font-extrabold">
                {formatEther(c.amountRaised)} <span className="text-lg font-bold">ETH</span>
              </div>
              <div className="text-xs font-bold text-slate-600">
                ~${(Number(formatEther(c.amountRaised)) * ethPrice).toLocaleString()} USD raised of{" "}
                {formatEther(c.goal)} ETH goal (~$
                {(Number(formatEther(c.goal)) * ethPrice).toLocaleString()} USD)
              </div>
            </div>
            <div className="text-right">
              <div className="text-xl font-black">{pct.toFixed(1)}%</div>
              <div className="text-xs font-bold">{formatTimeLeft(c.deadline - now)}</div>
            </div>
          </div>

          <div className="h-4 overflow-hidden rounded-full border-[2px] border-black bg-white">
            <motion.div
              initial={{ width: 0 }}
              animate={{ width: `${pct}%` }}
              transition={{ duration: 0.7, ease: "easeOut" }}
              className={`h-full border-r-[2px] border-black ${
                funded ? "bg-[#B6F23A]" : "bg-[#3B5BFF]"
              } ${pct === 0 ? "hidden" : ""}`}
            />
          </div>

          {/* Quick Pledge Controls */}
          {!ended ? (
            <div className="mt-4 space-y-2">
              <div className="flex flex-wrap gap-2 items-center">
                {["0.05", "0.1", "0.5"].map((chip) => (
                  <button
                    key={chip}
                    onClick={() => setPledgeAmt(chip)}
                    className="rounded-xl border-[2px] border-black bg-white px-2.5 py-1 text-xs font-black shadow-[2px_2px_0_0_#000] hover:bg-slate-100 cursor-pointer"
                  >
                    +{chip} ETH
                  </button>
                ))}
                <div className="flex-1 flex gap-1.5 min-w-[200px]">
                  <input
                    type="number"
                    step="any"
                    min="0"
                    className={`${field} py-1 text-xs`}
                    placeholder="ETH amount"
                    value={pledgeAmt}
                    onChange={(e) => setPledgeAmt(e.target.value)}
                  />
                  <button
                    onClick={handlePledge}
                    disabled={busy || !pledgeAmt || parseFloat(pledgeAmt) <= 0}
                    className={`${btn} bg-[#FFD84D] text-xs py-1`}
                  >
                    Back Project
                  </button>
                </div>
              </div>
              {exceedsBalance && (
                <p className="text-xs font-bold text-red-600 flex items-center gap-1">
                  <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Exceeds wallet balance ({walletBal.toFixed(3)} ETH) — reserve ETH for gas</span>
                </p>
              )}
            </div>
          ) : (
            <div className="mt-4 flex flex-wrap gap-2 items-center">
              {!c.isMilestoneBased && funded && isOwner && !c.withdrawn && (
                <button
                  onClick={() => onWithdraw(c.id)}
                  disabled={busy}
                  className={`${btn} bg-[#B6F23A] text-xs py-1.5`}
                >
                  Withdraw {formatEther(c.amountRaised)} ETH
                </button>
              )}
              {!funded && isContributor && (
                <button
                  onClick={() => onRefund(c.id)}
                  disabled={busy}
                  className={`${btn} bg-[#FF4FA3] text-white text-xs py-1.5`}
                >
                  Claim Refund ({formatEther(c.myContribution)} ETH)
                </button>
              )}
            </div>
          )}
        </div>

        {/* Modal Navigation Tabs */}
        <div className="flex flex-wrap gap-2 border-b-[3px] border-black pb-3 mb-4">
          {[
            { id: "story", label: "Story & Details", bg: "bg-[#FFD84D]", show: true },
            {
              id: "milestones",
              label: `Milestone Governance (${milestones.length})`,
              bg: "bg-[#B6F23A]",
              show: c.isMilestoneBased,
            },
            { id: "backers", label: `Backers (${contributors.length})`, bg: "bg-[#E2F1FF]", show: true },
          ]
            .filter((t) => t.show)
            .map((t) => (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id)}
                className="relative rounded-xl border-[2px] border-black px-4 py-1.5 text-sm font-extrabold cursor-pointer bg-white hover:bg-slate-50"
              >
                {activeTab === t.id && (
                  <motion.span
                    layoutId="modal-tab-pill"
                    transition={{ type: "spring", stiffness: 420, damping: 32 }}
                    className={`absolute inset-0 rounded-[10px] ${t.bg} shadow-[2px_2px_0_0_#000]`}
                  />
                )}
                <span className="relative z-10">{t.label}</span>
              </button>
            ))}
        </div>

        {/* Tab 1: Story */}
        {activeTab === "story" && (
          <div className="space-y-4">
            {c.imageUrl && (
              <img
                src={c.imageUrl}
                alt={c.title}
                className="max-h-64 w-full rounded-2xl border-[2px] border-black object-cover"
              />
            )}
            <div className="rounded-2xl border-[2px] border-black bg-white p-4">
              <h4 className="text-sm font-black uppercase text-slate-500 mb-2">About this project</h4>
              <p className="whitespace-pre-line text-sm leading-relaxed font-medium">
                {c.description || "The creator has not yet supplied extended documentation."}
              </p>
            </div>
          </div>
        )}

        {/* Tab 2: Milestone Governance */}
        {activeTab === "milestones" && (
          <div className="space-y-4">
            <div className="rounded-xl border-[2px] border-black bg-[#E2F1FF] p-3 text-xs font-bold flex items-center justify-between gap-2">
              <span>
                Backers vote with weight proportional to their pledge. When over 50% of the funds raised vote YES, the milestone tranche unlocks.
              </span>
              <InfoTip
                title="How Weighted Voting Works"
                text="If a campaign raised 1.0 ETH and you pledged 0.6 ETH, your YES vote counts for 60% of the total weight—enough to approve the milestone and let the creator withdraw that slice."
              />
            </div>

            {loadingDetails ? (
              <div className="p-4 text-center font-bold">Loading milestone escrow states...</div>
            ) : milestones.length === 0 ? (
              <div className="p-4 text-center font-bold">No milestones registered.</div>
            ) : (
              milestones.map((m) => {
                const isUnderVoting = m.requested && !m.approved;
                const votePct =
                  c.amountRaised > 0n
                    ? Math.min(100, Number((m.yesVotes * 10000n) / c.amountRaised) / 100)
                    : 0;
                const proofVal = proofUrls[m.index] || "";

                return (
                  <div
                    key={m.index}
                    className={`rounded-2xl border-[3px] border-black p-4 ${
                      m.approved ? "bg-[#EDFBD8]" : isUnderVoting ? "bg-[#FFF9D2]" : "bg-white"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                      <div className="flex items-center gap-2">
                        <span className="rounded-lg border-[2px] border-black bg-white px-2 py-0.5 text-xs font-black">
                          #{m.index + 1}
                        </span>
                        <h4 className="text-base font-extrabold">{m.title}</h4>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-black">
                          {formatEther(m.amount)} ETH (~$
                          {(Number(formatEther(m.amount)) * ethPrice).toFixed(0)} USD)
                        </span>
                        {m.withdrawn ? (
                          <span className="rounded-full border-[2px] border-black bg-slate-200 px-2.5 py-0.5 text-xs font-bold">
                            Withdrawn
                          </span>
                        ) : m.approved ? (
                          <span className="rounded-full border-[2px] border-black bg-[#B6F23A] px-2.5 py-0.5 text-xs font-bold">
                            Approved ✓
                          </span>
                        ) : isUnderVoting ? (
                          <span className="rounded-full border-[2px] border-black bg-[#FFD84D] px-2.5 py-0.5 text-xs font-bold">
                            Voting Active 🗳️
                          </span>
                        ) : (
                          <span className="rounded-full border-[2px] border-black bg-slate-100 px-2.5 py-0.5 text-xs font-bold">
                            Pending
                          </span>
                        )}
                      </div>
                    </div>

                    <p className="text-xs font-medium text-slate-700">{m.description}</p>

                    {m.proofUrl && (
                      <div className="mt-2 text-xs font-bold">
                        <span>Proof of Delivery: </span>
                        <a
                          href={m.proofUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-blue-700 underline break-all"
                        >
                          {m.proofUrl} ↗
                        </a>
                      </div>
                    )}

                    {/* Voting Progress if Active */}
                    {isUnderVoting && (
                      <div className="mt-3 rounded-xl border-[2px] border-black bg-white p-3">
                        <div className="flex justify-between text-xs font-bold mb-1">
                          <span>Backer Vote Progress: {votePct.toFixed(1)}% / 50% required</span>
                          <span>{formatEther(m.yesVotes)} ETH voted YES</span>
                        </div>
                        <div className="h-3 overflow-hidden rounded-full border border-black bg-slate-100">
                          <div
                            className="h-full bg-[#B6F23A]"
                            style={{ width: `${Math.min(100, votePct * 2)}%` }}
                          />
                        </div>

                        {/* Contributor Vote Button */}
                        {isContributor && (
                          <div className="mt-2.5 flex flex-wrap gap-2 items-center">
                            {m.hasVoted ? (
                              <span className="rounded-full border-[2px] border-black bg-[#E2F1FF] px-3 py-1 text-xs font-black">
                                ✓ You already voted on this milestone
                              </span>
                            ) : (
                              <>
                                <button
                                  onClick={() => onVoteMilestone(c.id, m.index, true)}
                                  disabled={busy}
                                  className={`${btn} bg-[#B6F23A] text-xs py-1`}
                                >
                                  Vote YES ({formatEther(c.myContribution)} ETH Weight)
                                </button>
                                <button
                                  onClick={() => onVoteMilestone(c.id, m.index, false)}
                                  disabled={busy}
                                  className={`${btn} bg-[#FF4FA3] text-white text-xs py-1`}
                                >
                                  Vote NO
                                </button>
                              </>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Creator Actions */}
                    {isOwner && (
                      <div className="mt-3 flex flex-wrap gap-2 items-center">
                        {!m.requested && funded && (
                          <div className="flex gap-1.5 w-full">
                            <input
                              className={`${field} py-1 text-xs`}
                              placeholder="Proof of progress URL (GitHub PR, IPFS, video...)"
                              value={proofVal}
                              onChange={(e) =>
                                setProofUrls((prev) => ({ ...prev, [m.index]: e.target.value }))
                              }
                            />
                            <button
                              onClick={() => {
                                if (proofVal.trim()) {
                                  onRequestMilestoneRelease(c.id, m.index, proofVal);
                                  setProofUrls((prev) => ({ ...prev, [m.index]: "" }));
                                }
                              }}
                              disabled={busy || !proofVal.trim()}
                              className={`${btn} bg-[#FFD84D] text-xs py-1 shrink-0`}
                            >
                              Request Release
                            </button>
                          </div>
                        )}

                        {m.approved && !m.withdrawn && (
                          <button
                            onClick={() => onWithdrawMilestone(c.id, m.index)}
                            disabled={busy}
                            className={`${btn} bg-[#B6F23A] text-xs py-1`}
                          >
                            Withdraw {formatEther(m.amount)} ETH Tranche
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {/* Emergency Refund Button for Abandoned Milestone Projects */}
            {funded && isContributor && c.amountRaised > c.totalWithdrawn && (
              <div className="mt-4 rounded-2xl border-[2px] border-red-500 bg-red-50 p-3">
                <div className="text-xs font-bold text-red-800 mb-1">
                  🚨 Project Stalled / Abandoned?
                </div>
                <p className="text-xs text-red-700 mb-2">
                  If the creator has halted progress, contributors can reclaim their pro-rata share of remaining unreleased escrow funds.
                </p>
                <button
                  onClick={() => onRefundUnreleasedMilestones(c.id)}
                  disabled={busy}
                  className={`${btn} bg-[#FF4FA3] text-white text-xs py-1`}
                >
                  Claim Unreleased Escrow Refund
                </button>
              </div>
            )}
          </div>
        )}

        {/* Tab 3: Backers */}
        {activeTab === "backers" && (
          <div className="space-y-3">
            <h4 className="text-sm font-black uppercase text-slate-600">
              Unique Backers ({contributors.length})
            </h4>
            {loadingDetails ? (
              <div className="p-4 text-center text-xs font-bold">Loading backer ledger...</div>
            ) : contributors.length === 0 ? (
              <div className="rounded-2xl border-[2px] border-black bg-slate-50 p-6 text-center text-xs font-bold">
                No contributors yet. Be the first to back this vision!
              </div>
            ) : (
              <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                {contributors.map((item, i) => {
                  const addr = typeof item === "string" ? item : item.address;
                  const amt = typeof item === "string" ? 0n : item.amount;
                  const share =
                    c.amountRaised > 0n ? Number((amt * 10000n) / c.amountRaised) / 100 : 0;

                  return (
                    <div
                      key={addr}
                      className="flex items-center justify-between rounded-xl border-[2px] border-black bg-white px-3 py-2 text-xs font-bold"
                    >
                      <div className="flex items-center gap-2">
                        <span className="rounded-md bg-slate-100 border border-black px-1.5 py-0.5 text-[10px]">
                          #{i + 1}
                        </span>
                        <span>{short(addr)}</span>
                        {account && addr.toLowerCase() === account.toLowerCase() && (
                          <span className="rounded-full bg-[#FFD84D] border border-black px-1.5 py-0.2 text-[10px]">
                            You
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-3">
                        {amt > 0n && (
                          <span className="font-black">
                            {formatEther(amt)} ETH{" "}
                            <span className="text-slate-500 font-semibold">({share.toFixed(1)}%)</span>
                          </span>
                        )}
                        {EXPLORER && (
                          <a
                            href={`${EXPLORER}/address/${addr}`}
                            target="_blank"
                            rel="noreferrer"
                            className="text-blue-700 underline"
                          >
                            Explorer ↗
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </motion.div>
    </motion.div>
  );
}

function InfoTip({ title, text }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={`Explain: ${title}`}
        className="rounded-full border-[2px] border-black bg-white px-1.5 py-0.5 text-[10px] font-black hover:bg-[#FFD84D] cursor-pointer flex items-center gap-0.5"
      >
        <HelpCircle className="h-3 w-3" aria-hidden="true" />
        <span>What&apos;s this?</span>
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, y: 6, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 4, scale: 0.96 }}
            transition={{ duration: 0.15 }}
            className="absolute right-0 top-7 z-50 w-72 rounded-2xl border-[3px] border-black bg-[#FFFDF7] p-3 text-left shadow-[4px_4px_0_0_#000]"
          >
            <div className="flex items-center justify-between gap-2 mb-1">
              <span className="text-xs font-black">{title}</span>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close explanation"
                className="rounded-md border border-black bg-white p-0.5 cursor-pointer"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
            <p className="text-[11px] font-medium leading-relaxed text-slate-800">{text}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function HowItWorksModal({ onClose }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const glossary = [
    {
      term: "Milestone Escrow (Safety Vault)",
      desc: "Instead of handing 100% of raised money to a creator on day one, the smart contract holds it in escrow. The creator breaks the project into milestones (e.g., Prototype, Launch) and only unlocks each slice after backers vote YES.",
      bg: "bg-[#EDFBD8]",
    },
    {
      term: "Weighted Backer Voting (>50%)",
      desc: "Your voting power matches how much ETH you contributed. Once backers holding over 50% of the campaign's total funds vote YES on a milestone's proof of work, that tranche unlocks.",
      bg: "bg-[#FFF9D2]",
    },
    {
      term: "Pro-Rata Emergency Refund",
      desc: "If a creator stops delivering after a milestone campaign is funded, backers can claim back their fair share of any funds still locked in the vault.",
      bg: "bg-[#FFE6F2]",
    },
    {
      term: "Smart Contract & Sepolia Testnet",
      desc: "A smart contract is public code on Ethereum that automatically enforces the rules—no middleman can run away with funds. Sepolia is a free practice network, so Sepolia ETH has no real-world monetary value.",
      bg: "bg-[#E2F1FF]",
    },
    {
      term: "Wallet & Gas Fees",
      desc: "A browser wallet (like MetaMask or Rabby) is your account for signing transactions. Every on-chain action (creating, backing, voting) costs a tiny 'gas' fee in Sepolia ETH to pay the network.",
      bg: "bg-white",
    },
  ];

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.18 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.94, y: 16 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 12 }}
        transition={{ type: "spring", stiffness: 360, damping: 28 }}
        className={`${box} max-h-[90vh] w-full max-w-2xl overflow-y-auto bg-white p-6 relative`}
      >
        <button
          onClick={onClose}
          aria-label="Close guide"
          className="absolute top-4 right-4 rounded-xl border-[2px] border-black bg-white p-1.5 shadow-[2px_2px_0_0_#000] hover:bg-slate-100 cursor-pointer"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>

        <div className="inline-block rounded-full border-[2px] border-black bg-[#FFD84D] px-3 py-0.5 text-xs font-black uppercase mb-2">
          Beginner&apos;s Guide
        </div>
        <h2 className="text-2xl md:text-3xl font-extrabold pr-10">How Crowdly Works</h2>
        <p className="mt-1 text-sm font-medium text-slate-700">
          New to blockchain or crowdfunding? Here&apos;s everything in plain English—no crypto jargon required.
        </p>

        {/* Step-by-step Milestone Escrow Flow */}
        <div className="my-5 rounded-2xl border-[3px] border-black bg-[#F8F9FA] p-4">
          <h3 className="text-sm font-black uppercase mb-3">How Milestone Escrow Protects Backers</h3>
          <div className="grid gap-2 sm:grid-cols-4 text-xs font-bold">
            {[
              { step: "1. Pledge", text: "Backers send ETH into the contract vault before the deadline." },
              { step: "2. Proof", text: "Goal met! Creator finishes a milestone & posts a proof link." },
              { step: "3. Vote", text: "Backers vote YES/NO. Over 50% YES unlocks that slice." },
              { step: "4. Safe", text: "If goal is missed or creator stalls, backers claim refunds." },
            ].map((s) => (
              <div key={s.step} className="rounded-xl border-[2px] border-black bg-white p-2.5">
                <div className="font-black text-sm mb-1">{s.step}</div>
                <p className="text-[11px] font-medium text-slate-700">{s.text}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Plain-English Glossary */}
        <h3 className="text-sm font-black uppercase mb-2.5">Key Terms Explained</h3>
        <div className="space-y-2.5">
          {glossary.map((g) => (
            <div key={g.term} className={`rounded-2xl border-[2px] border-black p-3.5 ${g.bg}`}>
              <div className="text-sm font-extrabold">{g.term}</div>
              <p className="mt-1 text-xs font-medium leading-relaxed text-slate-800">{g.desc}</p>
            </div>
          ))}
        </div>

        <div className="mt-5 flex justify-end">
          <button onClick={onClose} className={`${btn} bg-[#B6F23A] text-sm`}>
            Got it, let&apos;s explore!
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}
