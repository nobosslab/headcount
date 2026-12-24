// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Initializable} from "@openzeppelin/contracts/proxy/utils/Initializable.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {IOpenFourCustomDataModule} from "../../interfaces/IOpenFourCustomDataModule.sol";
import {IOpenFourModuleSchema} from "../../interfaces/IOpenFourModuleSchema.sol";
import {IPeopleRegistry, ISemaphoreVerifier, IPeopleData} from "../../interfaces/IPeople.sol";
import {OpenFourTypes, ParamDescriptor, ModuleEncodeSchema} from "../../libraries/OpenFourTypes.sol";

/// @title PeopleDataModule
/// @notice Seats people, not wallets. The first buy of a wallet carries a zero-knowledge proof in OpenFour's `proof`
///         field: "I am on the list of people and have no seat in this launch". It does not say who.
///
///         - One person, one seat, one wallet. The nullifier stops the same person from sitting down twice.
///         - One seat holds at most `cap` = saleAmount / people, rounded up. So the curve cannot sell out, and the
///           token cannot graduate, before `people` different people have bought.
///         - The creator's wallet sits down first, in public. If it has not a day after the freeze, everybody may buy,
///           so a missing creator cannot stop a launch.
///
///         Not hidden: the buying wallet, time and amount. Anybody may sell, no proof needed.
///         Not prevented: tokens can be sent on, so a person can hold more than they may buy. A seat has room again only
///         when its own wallet sells. There is no deadline: with too few people the token stays on the curve.
contract PeopleDataModule is Initializable, IOpenFourCustomDataModule, IOpenFourModuleSchema, IPeopleData {
    /// @param people      Different people needed before the curve can sell out.
    /// @param joinSeconds How long nobody can freeze the list after creation, so newcomers can still join. Zero, or at
    ///                    least twice the time a newcomer waits before they count.
    struct Params {
        uint256 people;
        uint256 joinSeconds;
    }

    /// @notice Below three people a proof hides nothing.
    uint256 public constant MIN_PEOPLE = 3;
    /// @notice The frozen list must be this many times longer than the people needed.
    uint256 public constant LIST_FACTOR = 2;
    uint256 public constant MAX_JOIN_SECONDS = 30 days;
    /// @notice How long after the freeze the first seat is kept for the creator.
    uint256 public constant CREATOR_FIRST = 1 days;
    /// @dev abi.encode(uint256 nullifier, uint256[8] points)
    uint256 private constant PROOF_LENGTH = 288;

    IPeopleRegistry public immutable registry;
    ISemaphoreVerifier public immutable verifier;

    address public token;
    address public fourCore;
    uint256 public peopleNeeded;
    uint256 public joinDeadline;

    /// @notice Set once by `freeze()`. `root` is zero before.
    uint256 public root;
    uint256 public depth;
    uint256 public peopleOnList;
    uint256 public cap;
    uint256 public frozenAt;
    address public creator;

    /// @notice People who sat down.
    uint256 public people;
    mapping(address wallet => bool) public seated;
    /// @notice Bought minus sold through the curve, never below zero.
    mapping(address wallet => uint256) public held;
    mapping(uint256 nullifier => bool) public nullifierUsed;

    bytes private _initParams;
    string private _moduleVersion;

    event Frozen(uint256 root, uint256 depth, uint256 peopleOnList, uint256 cap);
    event Seated(uint256 indexed number, address indexed wallet, uint256 nullifier, bool isCreator);

    error PeopleNotFrozen(uint256 joinDeadline);
    error PeopleListTooShort(uint256 onList, uint256 needed);
    error PeopleAlreadyFrozen();
    error PeopleCreatorFirst(address creator);
    error PeopleProofMissing();
    error PeopleAlreadySeated(uint256 nullifier);
    error PeopleInvalidProof();
    error PeopleSeatFull(address wallet, uint256 cap);

    modifier onlyFourCore() {
        require(msg.sender == fourCore, "People: only fourCore");
        _;
    }

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor(IPeopleRegistry registry_, ISemaphoreVerifier verifier_) {
        require(address(registry_).code.length > 0 && address(verifier_).code.length > 0, "People: no code");
        registry = registry_;
        verifier = verifier_;
        _disableInitializers();
    }

    function init(address token_, address fourCore_, bytes calldata rawParams, string calldata moduleVersion_)
        external
        override
        initializer
    {
        require(token_ != address(0) && fourCore_ != address(0), "People: zero address");
        Params memory p = abi.decode(rawParams, (Params));
        require(p.people >= MIN_PEOPLE, "People: too few people");
        require(p.joinSeconds <= MAX_JOIN_SECONDS, "People: join window too long");
        require(p.joinSeconds == 0 || p.joinSeconds >= 2 * registry.admitDelay(), "People: join window too short");
        token = token_;
        fourCore = fourCore_;
        peopleNeeded = p.people;
        joinDeadline = block.timestamp + p.joinSeconds;
        _initParams = rawParams;
        _moduleVersion = moduleVersion_;
    }

    /// @notice Fix the list of people. Open to everybody once the join window is over. Nobody can buy before.
    function freeze() external {
        if (root != 0) revert PeopleAlreadyFrozen();
        if (block.timestamp < joinDeadline) revert PeopleNotFrozen(joinDeadline);
        (uint256 root_, uint256 depth_, uint256 onList) = registry.snapshot();
        if (onList < LIST_FACTOR * peopleNeeded) revert PeopleListTooShort(onList, LIST_FACTOR * peopleNeeded);

        (address creator_, uint256 saleAmount) = _launch();
        root = root_;
        depth = depth_;
        peopleOnList = onList;
        frozenAt = block.timestamp;
        creator = creator_;
        cap = Math.ceilDiv(saleAmount, peopleNeeded);
        emit Frozen(root_, depth_, onList, cap);
    }

    /// @inheritdoc IPeopleData
    function admission(address trader, bytes calldata proof) external view returns (uint256 room, bytes memory) {
        if (root == 0) return (0, abi.encodeWithSelector(PeopleNotFrozen.selector, joinDeadline));
        if (!seated[trader]) {
            if (people == 0 && trader != creator && block.timestamp < frozenAt + CREATOR_FIRST) {
                return (0, abi.encodeWithSelector(PeopleCreatorFirst.selector, creator));
            }
            if (proof.length != PROOF_LENGTH) return (0, abi.encodeWithSelector(PeopleProofMissing.selector));
            (uint256 nullifier, uint256[8] memory p) = abi.decode(proof, (uint256, uint256[8]));
            if (nullifierUsed[nullifier]) return (0, abi.encodeWithSelector(PeopleAlreadySeated.selector, nullifier));
            if (!_proves(trader, nullifier, p)) return (0, abi.encodeWithSelector(PeopleInvalidProof.selector));
        }
        uint256 has = held[trader];
        if (has >= cap) return (0, abi.encodeWithSelector(PeopleSeatFull.selector, trader, cap));
        return (cap - has, "");
    }

    /// @notice Records what happened. Core calls this after the trade module let the buy through `admission`.
    function afterHook(OpenFourTypes.TradeHookContext calldata ctx) external override onlyFourCore {
        require(ctx.token == token, "People: wrong token");
        if (ctx.executedAmount == 0) return;
        if (!ctx.isBuy) {
            uint256 has = held[ctx.trader];
            held[ctx.trader] = has > ctx.executedAmount ? has - ctx.executedAmount : 0;
            return;
        }
        if (!seated[ctx.trader]) {
            (uint256 nullifier,) = abi.decode(ctx.proof, (uint256, uint256[8]));
            if (nullifierUsed[nullifier]) revert PeopleAlreadySeated(nullifier);
            nullifierUsed[nullifier] = true;
            seated[ctx.trader] = true;
            emit Seated(++people, ctx.trader, nullifier, ctx.trader == creator);
        }
        held[ctx.trader] += ctx.executedAmount;
        if (held[ctx.trader] > cap) revert PeopleSeatFull(ctx.trader, cap);
    }

    function onMigrate(OpenFourTypes.MigrateHookContext calldata ctx) external view override onlyFourCore {
        require(ctx.token == token, "People: wrong token");
    }

    function descriptor() external view override returns (bytes8, string memory, string memory) {
        string memory tag = "module.data.people";
        return (bytes8(keccak256(bytes(tag))), tag, _moduleVersion);
    }

    function getInitParams() external view returns (bytes memory) {
        return _initParams;
    }

    function moduleEncodeSchema() external pure override returns (ModuleEncodeSchema memory) {
        ParamDescriptor[] memory p = new ParamDescriptor[](2);
        p[0] = ParamDescriptor({
            name: "people",
            abiType: "uint256",
            decimals: 0,
            optional: false,
            title: "People needed",
            defaultValue: "100",
            hint: "The curve cannot sell out before this many different people bought. One person can buy at most sale amount / people, minus what they sold.",
            minValue: "3",
            maxValue: ""
        });
        p[1] = ParamDescriptor({
            name: "joinSeconds",
            abiType: "uint256",
            decimals: 0,
            optional: false,
            title: "Time to join the list (seconds)",
            defaultValue: "86400",
            hint: "After that anybody can freeze the list and buying starts. Newcomers wait an hour before they count. Zero, or two hours to 30 days.",
            minValue: "0",
            maxValue: "2592000"
        });
        return ModuleEncodeSchema("customData", 1, p);
    }

    /// @dev Semaphore v4: message = buying wallet, scope = this token. The depth is the frozen one for all, so a proof
    ///      does not hint at a position in the tree.
    function _proves(address trader, uint256 nullifier, uint256[8] memory p) private view returns (bool) {
        return verifier.verifyProof(
            [p[0], p[1]],
            [[p[2], p[3]], [p[4], p[5]]],
            [p[6], p[7]],
            [root, nullifier, _hash(uint160(trader)), _hash(uint160(token))],
            depth
        );
    }

    function _hash(uint256 value) private pure returns (uint256) {
        return uint256(keccak256(abi.encodePacked(value))) >> 8;
    }

    /// @dev Core returns 20 separate values. Only the words we need are decoded, the two strings stay offsets.
    function _launch() private view returns (address creator_, uint256 saleAmount) {
        (bool ok, bytes memory data) = fourCore.staticcall(abi.encodeWithSignature("tokens(address)", token));
        require(ok && data.length >= 640, "People: Core.tokens failed");
        (, creator_,,,,,, saleAmount) =
            abi.decode(data, (uint32, address, uint256, address, uint256, uint256, uint256, uint256));
        require(creator_ != address(0) && saleAmount != 0, "People: unknown token");
    }
}
