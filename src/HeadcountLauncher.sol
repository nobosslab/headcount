// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {IPortalTypes, IPortal} from "src/flap/IPortal.sol";
import {Initializable} from "@openzeppelin-contracts-upgradeable/proxy/utils/Initializable.sol";
import {LauncherBase} from "src/flap/LauncherBase.sol";
import {LauncherDescription} from "src/flap/LauncherHelper.sol";
import {Distribution, DistributionTarget} from "src/flap/Distribution.sol";
import {IStrategy} from "src/flap/IStrategy.sol";
import {LaunchExtensionHelper} from "src/flap/LaunchExtensionHelper.sol";
import {SafeTransferLib} from "solady/utils/SafeTransferLib.sol";
import {PeopleRegistry} from "./PeopleRegistry.sol";

interface ISemaphoreVerifier {
    function verifyProof(
        uint256[2] calldata a,
        uint256[2][2] calldata b,
        uint256[2] calldata c,
        uint256[4] calldata pubSignals,
        uint256 merkleTreeDepth
    ) external view returns (bool);
}

interface IERC20Decimals {
    function decimals() external view returns (uint8);
}

/// @dev The Portal's own checks, from Flap's docs ("Build an Indexer").
interface IPortalFloor {
    struct GraduationFloorParams {
        address quoteToken;
        uint256 quotePriceUsd;
        uint256 poolQuote;
        uint256 poolToken;
        uint256 totalSupply;
        address vaultFactory;
    }

    struct GraduationFloorResultV2 {
        bool meetsFloor;
        uint256 floorUsdWad;
        uint256 quoteUsdWad;
        uint16 multiplierBps;
        bool meetsCreateFloor;
        uint256 createFloorUsdWad;
    }

    function launchQuoteConfig(uint8 kind, address quoteToken) external view returns (bool enabled, uint256 usd);
    function graduationFloorV2(GraduationFloorParams calldata p) external view returns (GraduationFloorResultV2 memory);
}

/// @param quoteToken    What tickets are paid in: address(0) for BNB, or a token Flap accepts as a pool quote.
/// @param people        Different people needed. Reaching this number launches the token.
/// @param ticket        What each of them pays. people * ticket goes into the pool.
/// @param joinSeconds   How long the registry stays open for newcomers before the list is frozen.
/// @param backSeconds   How long people can back the launch after the freeze.
struct HeadcountConfig {
    string name;
    string symbol;
    string meta;
    bytes32 salt;
    address quoteToken;
    uint256 people;
    uint256 ticket;
    uint256 joinSeconds;
    uint256 backSeconds;
}

/// @title HeadcountLauncher
/// @notice A Flap launch that fires when enough different PEOPLE back it, not enough wallets or BNB.
///
///         1. Join window. Anyone with a BABT can add themselves to the PeopleRegistry.
///         2. `open()` freezes the list. From here nobody can become a second person.
///         3. The creator takes the first seat in public (`backAsCreator`). Their proof spends their one seat, so
///            the same person cannot come back under another wallet.
///         4. Everybody else sends one ticket with a zero-knowledge proof (`back`). The nullifier allows one
///            ticket per person and launch. The proof names the receiving wallet, so a copied one is useless.
///         5. The last ticket launches the token. Everybody gets the same number of tokens.
///         6. Too few people by the deadline: every ticket goes back.
///
///         Not hidden: the wallet that sends the ticket, the receiving wallet, time and amount.
contract HeadcountLauncher is LauncherBase, Initializable, IStrategy {
    using SafeTransferLib for address;

    uint256 public constant TOTAL_SUPPLY = 1_000_000 ether;
    uint256 public constant POOL_TOKEN = TOTAL_SUPPLY / 2;
    uint256 internal constant SHARED_TOKEN = TOTAL_SUPPLY - POOL_TOKEN;
    /// @notice Below three people a proof hides nothing.
    uint256 public constant MIN_PEOPLE = 3;
    /// @notice The frozen list must be this many times longer than the people needed. Otherwise a launch would
    ///         show that everybody on the list backed it, and one person staying away would stop it.
    uint256 public constant LIST_FACTOR = 2;
    /// @notice Longest join window and longest backing window, so tickets cannot be locked for years.
    uint256 public constant MAX_WINDOW = 30 days;
    uint16 internal constant TAX_BPS = 100;

    address public hub;
    PeopleRegistry public registry;
    ISemaphoreVerifier public verifier;
    address public creator;
    bytes32 public launchSalt;
    address public quoteToken;
    uint256 public peopleNeeded;
    uint256 public ticket;
    uint256 public joinDeadline;
    uint256 public backSeconds;

    string public name;
    string public symbol;
    string public meta;

    /// @notice Frozen by `open()`. Zero before.
    uint256 public root;
    uint256 public depth;
    uint256 public peopleOnList;
    uint256 public backDeadline;

    uint256 public backers;
    bool public creatorSeated;
    mapping(uint256 nullifier => bool used) public nullifierUsed;
    /// @notice Tickets that pay out to this wallet. Several people may name the same one.
    mapping(address wallet => uint256 count) public tickets;

    bool public launched;
    bool internal launching;
    address public token;
    address public pool;

    event Opened(uint256 root, uint256 depth, uint256 peopleOnList, uint256 backDeadline);
    event Backed(uint256 indexed number, uint256 nullifier, address indexed wallet, bool isCreator);
    event Launched(address indexed token, address indexed pool, uint256 people, uint256 poolQuote);
    event Claimed(address indexed wallet, uint256 amount);
    event Refunded(address indexed wallet, uint256 amount);

    error InvalidConfig();
    error QuoteNotAccepted(address quoteToken);
    error BelowFlapsFloor(uint256 raiseUsd, uint256 floorUsd);
    error TooEarly();
    error AlreadyOpen();
    error ListTooShort(uint256 onList, uint256 needed);
    error NotOpen();
    error CreatorFirst();
    error NotCreator();
    error AlreadyBacked();
    error WrongTicket();
    error InvalidProof();
    error InvalidWallet();
    error UnauthorizedDistribution();
    error NothingToClaim();
    error RefundUnavailable();

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function initialize(
        address hub_,
        PeopleRegistry registry_,
        ISemaphoreVerifier verifier_,
        address creator_,
        HeadcountConfig calldata c
    ) external payable initializer {
        if (hub_ == address(0) || creator_ == address(0)) revert InvalidConfig();
        if (c.salt == bytes32(0) || c.ticket == 0 || c.people < MIN_PEOPLE || c.backSeconds == 0) {
            revert InvalidConfig();
        }
        if (c.joinSeconds > MAX_WINDOW || c.backSeconds > MAX_WINDOW) revert InvalidConfig();
        if (bytes(c.name).length > 64 || bytes(c.symbol).length > 16 || bytes(c.meta).length > 256) {
            revert InvalidConfig();
        }
        _checkFloor(hub_, c.quoteToken, c.people * c.ticket);

        hub = hub_;
        registry = registry_;
        verifier = verifier_;
        creator = creator_;
        launchSalt = c.salt;
        quoteToken = c.quoteToken;
        peopleNeeded = c.people;
        ticket = c.ticket;
        joinDeadline = block.timestamp + c.joinSeconds;
        backSeconds = c.backSeconds;
        name = c.name;
        symbol = c.symbol;
        meta = c.meta;

        uint256 fee = IPortal(hub_).SALT_LOCK_FEE();
        if (msg.value != fee) revert InvalidConfig();
        IPortal(hub_).lockSalt{value: fee}(c.salt, uint8(IPortalTypes.LaunchKind.DIRECT_V2_POOL_TAX));
    }

    /// @dev Refuse a launch whose last ticket would always revert at the Portal. 10% spare, since the Portal can
    ///      change the price it counts with. If it moves further, the last ticket fails and everybody gets a refund.
    function _checkFloor(address hub_, address quote, uint256 raise) private view {
        (bool enabled, uint256 usd) =
            IPortalFloor(hub_).launchQuoteConfig(uint8(IPortalTypes.LaunchKind.DIRECT_V2_POOL_TAX), quote);
        if (!enabled) revert QuoteNotAccepted(quote);
        IPortalFloor.GraduationFloorResultV2 memory r = IPortalFloor(hub_).graduationFloorV2(
            IPortalFloor.GraduationFloorParams(quote, usd, raise, POOL_TOKEN, TOTAL_SUPPLY, address(0))
        );
        if (r.quoteUsdWad * 10 < r.createFloorUsdWad * 11) revert BelowFlapsFloor(r.quoteUsdWad, r.createFloorUsdWad);
    }

    // ───────────────────────────── The list ─────────────────────────────

    /// @notice Freeze the list of people. Open to everybody once the join window is over.
    function open() external {
        if (root != 0) revert AlreadyOpen();
        if (block.timestamp < joinDeadline) revert TooEarly();
        (uint256 root_, uint256 depth_, uint256 onList) = registry.snapshot();
        if (onList < LIST_FACTOR * peopleNeeded) revert ListTooShort(onList, LIST_FACTOR * peopleNeeded);

        root = root_;
        depth = depth_;
        peopleOnList = onList;
        backDeadline = block.timestamp + backSeconds;
        emit Opened(root_, depth_, onList, backDeadline);
    }

    // ───────────────────────────── Tickets ─────────────────────────────

    /// @notice The creator's own ticket, always the first and always public.
    function backAsCreator(uint256 nullifier, uint256[8] calldata points) external payable {
        if (msg.sender != creator) revert NotCreator();
        creatorSeated = true;
        _back(creator, nullifier, points, true);
    }

    /// @notice One ticket for one person. Any wallet may send it. Tokens or the refund go to `wallet`.
    function back(address wallet, uint256 nullifier, uint256[8] calldata points) external payable {
        if (!creatorSeated) revert CreatorFirst();
        _back(wallet, nullifier, points, false);
    }

    function _back(address wallet, uint256 nullifier, uint256[8] calldata points, bool isCreator) private {
        if (root == 0 || launched || launching || block.timestamp >= backDeadline) revert NotOpen();
        if (msg.value != (quoteToken == address(0) ? ticket : 0)) revert WrongTicket();
        if (wallet == address(0) || wallet == address(this)) revert InvalidWallet();
        if (nullifierUsed[nullifier]) revert AlreadyBacked();
        if (!_proves(wallet, nullifier, points)) revert InvalidProof();

        nullifierUsed[nullifier] = true;
        ++tickets[wallet];
        uint256 number = ++backers;
        emit Backed(number, nullifier, wallet, isCreator);
        if (quoteToken != address(0)) quoteToken.safeTransferFrom(msg.sender, address(this), ticket);

        if (number == peopleNeeded) _launch();
    }

    /// @dev Semaphore v4: message = receiving wallet, scope = this launcher. The depth is the frozen one for all, so
    ///      a proof does not hint at a position in the tree.
    function _proves(address wallet, uint256 nullifier, uint256[8] calldata p) private view returns (bool) {
        return verifier.verifyProof(
            [p[0], p[1]],
            [[p[2], p[3]], [p[4], p[5]]],
            [p[6], p[7]],
            [root, nullifier, _hash(uint160(wallet)), _hash(uint160(address(this)))],
            depth
        );
    }

    function _hash(uint256 value) private pure returns (uint256) {
        return uint256(keccak256(abi.encodePacked(value))) >> 8;
    }

    // ───────────────────────────── After ─────────────────────────────

    /// @notice Pay out the equal shares of `wallet`. Open to everybody, the tokens go to `wallet`.
    function claim(address wallet) external {
        uint256 count = tickets[wallet];
        if (!launched || count == 0) revert NothingToClaim();
        tickets[wallet] = 0;
        uint256 amount = count * (SHARED_TOKEN / peopleNeeded);
        token.safeTransfer(wallet, amount);
        emit Claimed(wallet, amount);
    }

    /// @notice Return the tickets of `wallet` after a launch that did not find enough people.
    function refund(address wallet) external {
        if (launched || root == 0 || block.timestamp < backDeadline) revert RefundUnavailable();
        uint256 count = tickets[wallet];
        if (count == 0) revert NothingToClaim();
        tickets[wallet] = 0;
        uint256 amount = count * ticket;
        // Forced, so a contract that rejects BNB still gets its refund.
        if (quoteToken == address(0)) wallet.forceSafeTransferETH(amount);
        else quoteToken.safeTransfer(wallet, amount);
        emit Refunded(wallet, amount);
    }

    function _launch() private {
        uint256 poolQuote = peopleNeeded * ticket;
        IPortalTypes.CreatorBuyParams memory noBuy;
        Distribution memory dist = Distribution({
            target: DistributionTarget.EXPLICIT,
            strategy: address(this),
            amount: uint128(SHARED_TOKEN),
            configData: ""
        });

        launching = true;
        if (quoteToken != address(0)) quoteToken.safeApprove(hub, poolQuote);
        (address token_, address pool_) =
            IPortal(hub).launchTaxTokenV2{value: quoteToken == address(0) ? poolQuote : 0}(_params(poolQuote), dist, noBuy);
        launching = false;

        launched = true;
        token = token_;
        pool = pool_;
        emit Launched(token_, pool_, peopleNeeded, poolQuote);
    }

    /// @inheritdoc IStrategy
    function initializeDistribution(address token_, uint256 amount, bytes calldata, bytes32) external override onlyHub {
        if (!launching || token != address(0) || token_ == address(0) || amount != SHARED_TOKEN) {
            revert UnauthorizedDistribution();
        }
        token = token_;
        token_.safeTransferFrom(msg.sender, address(this), amount);
        emit FlapDistributionInitialized(token_, amount);
    }

    /// @dev 1% tax each way for 30 days: half to the creator, half into the burned liquidity.
    function _params(uint256 poolQuote) private view returns (IPortalTypes.CreateTaxTokenParams memory p) {
        p.name = name;
        p.symbol = symbol;
        p.meta = meta;
        p.totalSupply = TOTAL_SUPPLY;
        p.salt = launchSalt;
        p.quoteToken = quoteToken;
        p.poolQuote = poolQuote;
        p.poolToken = POOL_TOKEN;
        p.buyTaxRate = TAX_BPS;
        p.sellTaxRate = TAX_BPS;
        p.taxDuration = 30 days;
        p.antiFarmerDuration = 1 days;
        p.exemptAddrs = new address[](0);
        p.feeConfigs = new IPortalTypes.FeeConfig[](2);
        p.feeConfigs[0] = IPortalTypes.FeeConfig({
            feeType: IPortalTypes.FeeSlotType.MARKETING,
            bps: 5000,
            configData: abi.encode(creator)
        });
        p.feeConfigs[1] =
            IPortalTypes.FeeConfig({feeType: IPortalTypes.FeeSlotType.LP_BPS, bps: 5000, configData: ""});
        (p.extensionID, p.extensionData) = LaunchExtensionHelper.encodeCreator(creator);
    }

    function _getHub() internal view override returns (address) {
        return hub;
    }

    function _description() internal view override returns (LauncherDescription memory d) {
        d.name = name;
        d.symbol = symbol;
        d.quoteToken = quoteToken;
        d.targetRaise = peopleNeeded * ticket;
        // Flap wants the target with 18 decimals whatever the token uses.
        if (quoteToken != address(0)) d.targetRaise = d.targetRaise * 1e18 / 10 ** IERC20Decimals(quoteToken).decimals();
        d.poolTokenRatio = (POOL_TOKEN * 1e18) / TOTAL_SUPPLY;
        d.titleEn = "Headcount: launches when enough people back it";
        d.titleZh = unicode"人数发射：足够多的真人支持才会发射";
        d.summaryEn =
            "Counts people, not wallets. Each backer proves they hold a Binance Account Bound Token without showing which one, pays one equal ticket and gets one equal share. The creator's ticket is public. Too few people by the deadline: every ticket is refunded.";
        d.summaryZh =
            unicode"按人数计算，而不是按钱包。每位支持者用零知识证明自己持有币安账户绑定代币，但不透露是哪一个；每人一张等额门票，获得等额代币。创建者的门票公开。若截止时人数不足，全部退款。";
    }
}
