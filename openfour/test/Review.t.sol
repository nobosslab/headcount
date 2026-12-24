// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {SemaphoreVerifier} from "@semaphore-protocol/contracts/base/SemaphoreVerifier.sol";
import {PeopleRegistry, IAccountBoundToken} from "src/PeopleRegistry.sol";
import {OpenFourTypes} from "@openfour/libraries/OpenFourTypes.sol";
import {IOpenFourCore} from "@openfour/interfaces/IOpenFourCore.sol";
import {IOpenFourRegistry} from "@openfour/interfaces/IOpenFourRegistry.sol";
import {IOpenFourTools} from "@openfour/interfaces/IOpenFourTools.sol";
import {IOpenFourPresetValidator} from "@openfour/interfaces/IOpenFourPresetValidator.sol";
import {IOpenFourMigrateModule} from "@openfour/interfaces/IOpenFourMigrateModule.sol";
import {IPeopleRegistry, ISemaphoreVerifier} from "@openfour/interfaces/IPeople.sol";
import {PeopleDataModule} from "@openfour/modules/data/PeopleDataModule.sol";
import {PeopleTradeModule} from "@openfour/modules/trade/PeopleTradeModule.sol";
import {PeoplePresetValidator} from "@openfour/validators/PeoplePresetValidator.sol";
import {IRegistryAdmin, ICoreAdmin, IVaultView, ILaunchToken, Proof, sealFor} from "./People.t.sol";

interface ICorePause {
    function setTokenPaused(address token, bool paused) external;
}

interface ITokenModules {
    function migrateModule() external view returns (address);
    function vault() external view returns (address);
}

/// @dev Same answers as the real BABT, and a holder can revoke and get a new one.
contract RenewableCard {
    mapping(address => uint256) internal ids;
    mapping(uint256 => address) internal owners;
    uint256 internal next = 1;

    function mint(address to) external returns (uint256 id) {
        require(ids[to] == 0, "one per wallet");
        id = next++;
        ids[to] = id;
        owners[id] = to;
    }

    function revoke(address from) external {
        delete owners[ids[from]];
        delete ids[from];
    }

    function tokenIdOf(address a) external view returns (uint256) {
        require(ids[a] != 0, "no token");
        return ids[a];
    }

    function ownerOf(uint256 id) external view returns (address) {
        require(owners[id] != address(0), "no token");
        return owners[id];
    }
}

/// @dev An aggregator: Core sees the router as the trader, the tokens go on to the caller.
contract Router {
    function buy(IOpenFourCore core, address token, uint256 amount, bytes calldata proof) external payable {
        core.buy{value: msg.value}(token, amount, msg.value, 0, proof);
        ILaunchToken(token).transfer(msg.sender, amount);
    }

    receive() external payable {}
}

/// @dev One person, two contract wallets: the second one buys while Core pays back the first.
contract Twin {
    IOpenFourCore internal core;
    address internal token;
    Twin internal other;
    bytes internal otherProof;
    bool public tried;
    bool public secondSeatWorked;
    bytes public reason;

    constructor(IOpenFourCore core_, address token_) payable {
        core = core_;
        token = token_;
    }

    function go(Twin other_, bytes calldata mine, bytes calldata others) external {
        (other, otherProof) = (other_, others);
        core.buy{value: 10 ether}(token, 1000 ether, 10 ether, 0, mine);
    }

    function buy(bytes calldata proof) external {
        core.buy{value: 10 ether}(token, 1000 ether, 10 ether, 0, proof);
    }

    receive() external payable {
        if (address(other) == address(0) || tried) return;
        tried = true;
        try other.buy(otherProof) {
            secondSeatWorked = true;
        } catch (bytes memory why) {
            reason = why;
        }
    }
}

/// @notice Review of Dec 22, 2026 of the OpenFour door. `test_finding_*` show a fault or a claim that is not true as
///         written and pass while it is there. `test_ok_*` are attacks that did not work. `test_fixed_*` were findings.
contract OpenFourReview is Test {
    uint256 internal constant PEOPLE = 3;
    uint256 internal constant ON_LIST = 6;
    uint256 internal constant SALE = 800_000_000 ether;
    uint256 internal constant BONDING = 1778027615722;
    uint256 internal constant PRESET = 77002;
    uint8 internal constant TRADING = uint8(OpenFourTypes.Phase.Trading);
    uint8 internal constant MIGRATED = uint8(OpenFourTypes.Phase.Migrated);

    IRegistryAdmin internal hub = IRegistryAdmin(0xE5014c0616e528B0ABF7CC120A58032c1FbE7060);
    IOpenFourCore internal core = IOpenFourCore(0xd6DAC7815A3B007822E0829bcDB3f193041285Db);
    RenewableCard internal card;
    PeopleRegistry internal list;
    PeoplePresetValidator internal validator;
    SemaphoreVerifier internal verifier;
    PeopleDataModule internal data;
    ILaunchToken internal token;
    uint256[] internal commitments;
    address internal creator = _wallet(0);
    uint256 internal cap = SALE / PEOPLE + 1;
    uint256 internal signerKey = 0xA11CE;
    uint256 internal sale = SALE;

    function setUp() public {
        string memory rpc = vm.envOr("BSC_TESTNET_RPC_URL", string(""));
        if (bytes(rpc).length == 0) {
            vm.skip(true);
            return;
        }
        vm.createSelectFork(rpc);
        card = new RenewableCard();
        list = new PeopleRegistry(IAccountBoundToken(address(card)), 1 hours, 0.002 ether);
        commitments = abi.decode(_prove("commitments", 8, ""), (uint256[]));
        for (uint256 i; i < ON_LIST; ++i) {
            card.mint(_holder(i));
            _join(_holder(i), i);
        }
        skip(1 hours);
        for (uint256 i; i < ON_LIST; ++i) list.admit(i + 1, commitments[i]);
        _register();
        for (uint256 i; i < 10; ++i) vm.deal(_wallet(i), 100 ether);
        _use(_create(PEOPLE, 1 days));
    }

    // ── how many people ──

    /// The registry lets the same Binance user come back with a new token. If nobody evicts the old entry
    /// in an hour, every renewal is one more person. Here one human fills all three seats and the token graduates.
    function test_finding_oneHumanWithRenewedCardsGraduatesAlone() public {
        for (uint256 i; i < 2; ++i) {
            card.revoke(_holder(0));
            uint256 id = card.mint(_holder(0));
            _join(_holder(0), 6 + i);
            skip(1 hours);
            list.admit(id, commitments[6 + i]);
        }
        assertEq(list.people(), 8);
        skip(1 days);
        data.freeze();
        Proof[] memory p = _proofs(8, string.concat(_who(0, _wallet(0)), _who(6, _wallet(1)), _who(7, _wallet(2))));
        _buy(_wallet(0), cap, p[0]);
        _buy(_wallet(1), cap, p[1]);
        _buy(_wallet(2), SALE - 2 * cap, p[2]);
        assertEq(IVaultView(token.vault()).phase(), MIGRATED);
    }

    /// The answer: whoever removes the old entry earns half of the deposit, and has the newcomer's whole hour for it.
    function test_fixed_aStrangerIsPaidToRemoveTheOldEntry() public {
        uint256 old = card.tokenIdOf(_holder(5));
        card.revoke(_holder(5));
        uint256 id = card.mint(_holder(5));
        _join(_holder(5), 6);
        address hunter = address(0xB0B);
        uint256[] memory s = abi.decode(_prove("siblings", 6, "5"), (uint256[]));
        uint256 burned = address(0xdEaD).balance;
        vm.prank(hunter);
        list.evict(old, s);
        assertEq(hunter.balance, 0.001 ether);
        assertEq(address(0xdEaD).balance, burned + 0.001 ether); // the renewer does not get it either
        skip(1 hours);
        list.admit(id, commitments[6]);
        assertEq(list.people(), 6);
    }

    /// The vault calls itself sold out at one token left, so with one token a seat everybody but one is enough. The
    /// validator took one token a seat, now it wants two.
    function test_fixed_aSeatHoldsAtLeastTwoTokens() public {
        sale = 100_000 ether;
        (bytes memory args, bytes memory signature) = _args(50_001, 0);
        vm.prank(creator);
        (bool ok, bytes memory why) = address(core).call(abi.encodeCall(IOpenFourCore.createToken, (args, signature)));
        assertFalse(ok);
        assertEq(why, abi.encodeWithSignature("Error(string)", "PeopleValidator: bad people"));
        _use(_create(50_000, 0));
        assertGt(sale - 49_999 * ((sale + 49_999) / 50_000), 1 ether);
    }

    function test_ok_smallerSalesAreRefusedByBonding() public {
        sale = 100_000 ether - 1;
        (bytes memory args, bytes memory signature) = _args(PEOPLE, 0);
        vm.prank(creator);
        (bool ok, bytes memory why) = address(core).call(abi.encodeCall(IOpenFourCore.createToken, (args, signature)));
        assertFalse(ok);
        assertEq(why, abi.encodeWithSignature("Error(string)", "Validator: initial sale out of range"));
    }

    // ── launches that never start ──

    /// Was: without a creator on the list nobody could ever buy. Now the first seat is kept for a day.
    function test_fixed_aMissingCreatorCannotStopTheLaunch() public {
        skip(1 days);
        data.freeze();
        Proof[] memory p = _proofs(6, string.concat(_who(1, _wallet(1)), _who(2, _wallet(2)), _who(3, _wallet(3))));
        skip(1 days - 1);
        _isRefused(_wallet(1), p[0], PeopleDataModule.PeopleCreatorFirst.selector);
        skip(1);
        _buy(_wallet(1), cap, p[0]);
        _buy(_wallet(2), cap, p[1]);
        _buy(_wallet(3), SALE - 2 * cap, p[2]);
        assertEq(IVaultView(token.vault()).phase(), MIGRATED);
    }

    /// Was: a window as long as the wait let whoever calls freeze() first shut out everybody. Now it is twice as long.
    function test_fixed_whoJoinsInTheFirstHalfHasTimeToBeAdmitted() public {
        (bytes memory args, bytes memory signature) = _args(PEOPLE, 2 hours - 1);
        vm.prank(creator);
        vm.expectRevert();
        core.createToken(args, signature);
        _use(_create(PEOPLE, 2 hours));
        uint256 id = card.mint(_holder(6));
        _join(_holder(6), 6);
        skip(1 hours);
        vm.expectRevert();
        data.freeze();
        list.admit(id, commitments[6]);
        skip(1 hours);
        data.freeze();
        assertEq(data.peopleOnList(), 7);
    }

    /// "Then it is frozen" (Params.joinSeconds): it is not, somebody has to call freeze(). Until then people join.
    function test_finding_theListStaysOpenUntilSomebodyFreezesIt() public {
        skip(10 days);
        uint256 id = card.mint(_holder(6));
        _join(_holder(6), 6);
        skip(1 hours);
        list.admit(id, commitments[6]);
        data.freeze();
        assertEq(data.peopleOnList(), 7);
    }

    // ── launches that never end ──

    /// Buy with the seat, pass the tokens to another wallet, sell there: the tokens are back on the curve, the seat
    /// stays full. After four of six people did that, the two others can fill their seats and it never sells out.
    function test_finding_sellingFromAnotherWalletBurnsSeatsUntilNobodyCanFinish() public {
        skip(1 days);
        data.freeze();
        string memory who;
        for (uint256 i; i < ON_LIST; ++i) who = string.concat(who, _who(i, _wallet(i)));
        Proof[] memory p = _proofs(6, who);
        address exit = _wallet(9);
        for (uint256 i; i < 4; ++i) {
            _buy(_wallet(i), cap, p[i]);
            vm.prank(_wallet(i));
            token.transfer(exit, cap);
            _sell(exit, cap);
        }
        assertEq(IVaultView(token.vault()).remainingForSale(), SALE);
        _buy(_wallet(4), cap, p[4]);
        _buy(_wallet(5), cap, p[5]);
        assertEq(data.people(), 6); // twice the people needed, all took part
        for (uint256 i; i < ON_LIST; ++i) {
            (uint256 room, bytes memory why) = data.admission(_wallet(i), "");
            assertEq(room, 0);
            assertEq(bytes4(why), PeopleDataModule.PeopleSeatFull.selector);
        }
        skip(3650 days);
        assertEq(IVaultView(token.vault()).phase(), TRADING);
        assertEq(IVaultView(token.vault()).remainingForSale(), SALE - 2 * cap);
    }

    // ── the cap ──

    /// The form says "One person can hold at most sale amount / people". Transfers are open during the sale.
    function test_finding_onePersonHoldsTwoCapsBeforeGraduation() public {
        Proof[] memory p = _frozen();
        _buy(_wallet(0), cap, p[0]);
        _buy(_wallet(1), cap, p[1]);
        vm.prank(_wallet(1));
        token.transfer(_wallet(0), cap);
        assertEq(token.balanceOf(_wallet(0)), 2 * cap);
        assertEq(data.held(_wallet(0)), cap);
        assertEq(IVaultView(token.vault()).phase(), TRADING);
    }

    /// Somebody else's tokens, sold through a full seat, make room for its person again: twice the cap bought.
    function test_finding_onePersonBuysTwoCapsWithAnothersTokens() public {
        Proof[] memory p = _frozen();
        _buy(_wallet(0), cap, p[0]);
        _buy(_wallet(1), cap - 1 ether, p[1]);
        vm.prank(_wallet(1));
        token.transfer(_wallet(0), cap - 1 ether);
        _sell(_wallet(0), cap - 1 ether);
        vm.prank(_wallet(0));
        core.buy{value: 50 ether}(address(token), cap - 1 ether, 50 ether, 0, "");
        assertEq(data.held(_wallet(0)), cap);
        // the sum is still safe: what is out is not more than seats times cap
        assertLe(SALE - IVaultView(token.vault()).remainingForSale(), data.people() * cap);
    }

    /// "Their one nullifier is spent under their own address": the creator's seat takes anybody's proof.
    function test_finding_aFriendSeatsTheCreatorAndTheCreatorSitsDownQuietly() public {
        skip(1 days);
        data.freeze();
        Proof[] memory p = _proofs(6, string.concat(_who(3, creator), _who(0, _wallet(7))));
        _buy(creator, 1 ether, p[0]);
        _buy(_wallet(7), 1 ether, p[1]); // person 0 is the creator
        assertEq(data.people(), 2);
    }

    // ── what others can do ──

    /// Core's trader is whoever calls. A router needs one proof, then serves everybody, on the list or not.
    function test_finding_aRouterIsOneSeatForEverybodyBehindIt() public {
        Router router = new Router();
        skip(1 days);
        data.freeze();
        Proof[] memory p = _proofs(6, string.concat(_who(0, creator), _who(1, address(router))));
        _buy(creator, 1 ether, p[0]);
        vm.prank(_wallet(1));
        router.buy{value: 1 ether}(core, address(token), 1 ether, _bytes(p[1]));
        address outsider = _wallet(8);
        vm.prank(outsider);
        router.buy{value: 1 ether}(core, address(token), 1000 ether, "");
        assertEq(token.balanceOf(outsider), 1000 ether);
        assertEq(data.people(), 2);
        assertEq(data.held(address(router)), 1001 ether);
        vm.prank(_wallet(1));
        router.buy{value: 50 ether}(core, address(token), cap - 1001 ether, "");
        vm.expectRevert(); // full for everybody
        vm.prank(outsider);
        router.buy{value: 1 ether}(core, address(token), 1 ether, "");
    }

    /// "Selling is always open": not while OpenFour pauses the token.
    function test_finding_openFourCanStopSelling() public {
        Proof[] memory p = _frozen();
        _buy(creator, 1000 ether, p[0]);
        vm.prank(ICoreAdmin(address(core)).owner());
        ICorePause(address(core)).setTokenPaused(address(token), true);
        vm.startPrank(creator);
        token.approve(address(core), 1000 ether);
        vm.expectRevert(abi.encodeWithSignature("CoreErrTokenPaused()"));
        core.sell(address(token), 1000 ether, 0, 0, "");
        vm.stopPrank();
    }

    /// A module upgrade in OpenFour's registry changes the people list and the verifier of running launches.
    function test_finding_openFourCanReplaceListAndVerifierOfARunningLaunch() public {
        Proof[] memory p = _frozen();
        _buy(creator, 1 ether, p[0]);
        PeopleRegistry otherList = new PeopleRegistry(IAccountBoundToken(address(card)), 0, 0);
        PeopleDataModule d = new PeopleDataModule(IPeopleRegistry(address(otherList)), ISemaphoreVerifier(address(verifier)));
        assertEq(address(data.registry()), address(list));
        vm.prank(hub.owner());
        _module("module.data.people", address(d), 5);
        assertEq(address(data.registry()), address(otherList));
        assertEq(data.people(), 1); // the seats stay
    }

    /// README: "Core answers every refusal with CoreErrTradeRejected()".
    function test_finding_tooMuchAtOnceHasAnotherError() public {
        Proof[] memory p = _frozen();
        vm.prank(creator);
        (bool ok, bytes memory why) = address(core).call{value: 50 ether}(
            abi.encodeCall(IOpenFourCore.buy, (address(token), cap + 1, 50 ether, 0, _bytes(p[0])))
        );
        assertFalse(ok);
        assertEq(bytes4(why), bytes4(keccak256("CoreErrTradeMax()")));
    }

    // ── attacks that do not work ──

    function test_ok_onePersonTwoWalletsReentrant() public {
        Twin a = new Twin{value: 20 ether}(core, address(token));
        Twin b = new Twin{value: 20 ether}(core, address(token));
        skip(1 days);
        data.freeze();
        Proof[] memory p = _proofs(6, string.concat(_who(0, creator), _who(1, address(a)), _who(1, address(b))));
        _buy(creator, 1 ether, p[0]);
        a.go(b, _bytes(p[1]), _bytes(p[2]));
        assertTrue(a.tried());
        assertFalse(a.secondSeatWorked());
        assertEq(a.reason(), abi.encodeWithSignature("Error(string)", "ReentrancyGuard: reentrant call")); // Core's own
        assertEq(data.people(), 2);
        assertEq(token.balanceOf(address(b)), 0);
    }

    /// The curve rounds budgets down, so nobody reaches the cap exactly with one. The rest can still be bought.
    function test_ok_budgetBuyersCanFinishTheSale() public {
        Proof[] memory p = _frozen();
        for (uint256 i; i < PEOPLE; ++i) {
            vm.prank(_wallet(i));
            core.buyByBudget{value: 90 ether}(address(token), 90 ether, 0, 0, _bytes(p[i]));
        }
        for (uint256 i; i < PEOPLE && IVaultView(token.vault()).phase() != MIGRATED; ++i) {
            uint256 room = cap - data.held(_wallet(i));
            uint256 left = IVaultView(token.vault()).remainingForSale();
            vm.prank(_wallet(i));
            core.buy{value: 1 ether}(address(token), room < left ? room : left, 1 ether, 0, "");
        }
        assertEq(IVaultView(token.vault()).phase(), MIGRATED);
    }

    /// The last seat: someone sells just before the last buy. It does not finish then, but nobody is stuck.
    function test_ok_sellingBeforeTheLastBuyOnlyDelays() public {
        Proof[] memory p = _frozen();
        _buy(_wallet(0), cap, p[0]);
        _buy(_wallet(1), cap, p[1]);
        _sell(_wallet(1), 1000 ether);
        _buy(_wallet(2), SALE - 2 * cap, p[2]);
        assertEq(IVaultView(token.vault()).phase(), TRADING);
        vm.prank(_wallet(1));
        core.buy{value: 1 ether}(address(token), 1000 ether, 1 ether, 0, "");
        assertEq(IVaultView(token.vault()).phase(), MIGRATED);
    }

    /// If OpenFour's migration fails, the last buy fails with it. The phase stays Trading and selling works.
    function test_ok_failedMigrationLeavesSellingOpen() public {
        Proof[] memory p = _frozen();
        _buy(_wallet(0), cap, p[0]);
        _buy(_wallet(1), cap, p[1]);
        address m = ITokenModules(address(token)).migrateModule();
        vm.mockCallRevert(m, abi.encodeWithSelector(IOpenFourMigrateModule.executeMigration.selector), "no");
        vm.prank(_wallet(2));
        (bool ok,) = address(core).call{value: 50 ether}(
            abi.encodeCall(IOpenFourCore.buy, (address(token), SALE - 2 * cap, 50 ether, 0, _bytes(p[2])))
        );
        assertFalse(ok);
        assertEq(IVaultView(token.vault()).phase(), TRADING);
        _sell(_wallet(0), 1000 ether);
    }

    /// OpenFour's estimates, which their pages call before every buy, work with the proof and give nothing without it.
    function test_ok_theirEstimatesUnderstandTheProof() public {
        Proof[] memory p = _frozen();
        IOpenFourTools tools = IOpenFourTools(IOpenFourRegistry(address(hub)).openFourTool());
        assertEq(tools.estimateBuy(address(token), creator, 1000 ether, 0, _bytes(p[0])).tokenAmount, 1000 ether);
        assertEq(tools.estimateBuy(address(token), creator, 1000 ether, 0, "").tokenAmount, 0);
    }

    function test_ok_gasOfFirstAndLaterBuys() public {
        Proof[] memory p = _frozen();
        uint256 g = gasleft();
        _buy(creator, 1000 ether, p[0]);
        assertLt(g - gasleft(), 1_100_000); // about 950,000 on Dec 22
        vm.prank(creator);
        g = gasleft();
        core.buy{value: 1 ether}(address(token), 1000 ether, 1 ether, 0, "");
        assertLt(g - gasleft(), 250_000);
    }

    /// Wrong or absurd points never make the module revert, and never seat anybody.
    function testFuzz_ok_garbageProofsAreRefusedWithoutRevert(uint256 n, uint256[8] calldata points) public {
        skip(1 days);
        data.freeze();
        (uint256 room, bytes memory why) = data.admission(creator, abi.encode(n, points));
        assertEq(room, 0);
        assertEq(bytes4(why), PeopleDataModule.PeopleInvalidProof.selector);
    }

    /// Nothing in a proof names the chain. Wallet, token and list bind it, so it helps only the same wallet.
    function test_ok_proofIsNotBoundToTheChainOnlyToWalletTokenAndList() public {
        Proof[] memory p = _frozen();
        vm.chainId(12345);
        (uint256 room,) = data.admission(creator, _bytes(p[0]));
        assertEq(room, cap);
        (room,) = data.admission(_wallet(1), _bytes(p[0]));
        assertEq(room, 0);
    }

    function test_ok_moduleRulesOfOpenFour() public {
        OpenFourTypes.TradeContext memory c;
        c.token = address(1);
        PeopleTradeModule t = PeopleTradeModule(_tradeModule());
        vm.expectRevert("PeopleTrade: wrong token");
        t.evaluate(c);
        vm.expectRevert("Initializable: contract is already initialized");
        t.init(address(token), address(this), "", "1");
        (bytes8 id, string memory tag, string memory version) = data.descriptor();
        assertEq(id, bytes8(keccak256(bytes(tag))));
        assertEq(version, "1.0.0");
        assertEq(data.getInitParams(), abi.encode(PEOPLE, 1 days));
        OpenFourTypes.TradeHookContext memory h;
        h.token = address(1);
        vm.prank(address(core));
        vm.expectRevert("People: wrong token");
        data.afterHook(h);
    }

    // ── helpers ──

    function _tradeModule() private view returns (address) {
        (bool ok, bytes memory out) = address(token).staticcall(abi.encodeWithSignature("tradeModule()"));
        require(ok);
        return abi.decode(out, (address));
    }

    function _slotOf(address where, uint256 value) private view returns (bool, uint256) {
        // remainingForSale follows initialSaleAmount, both hold the sale amount after creation
        for (uint256 s; s < 40; ++s) {
            if (uint256(vm.load(where, bytes32(s))) == value && uint256(vm.load(where, bytes32(s + 1))) == value) return (true, s + 1);
        }
        return (false, 0);
    }

    function _register() private {
        verifier = new SemaphoreVerifier();
        PeopleDataModule d = new PeopleDataModule(IPeopleRegistry(address(list)), ISemaphoreVerifier(address(verifier)));
        PeopleTradeModule t = new PeopleTradeModule();
        OpenFourTypes.Preset memory preset = IOpenFourRegistry(address(hub)).getPreset(BONDING);
        validator = new PeoplePresetValidator(IOpenFourPresetValidator(preset.validator));
        address admin = hub.owner();
        vm.startPrank(admin);
        preset.tradeModuleId = _module("module.trade.people", address(t), 3);
        preset.customDataId = _module("module.data.people", address(d), 5);
        preset.id = PRESET;
        preset.name = "Headcount review";
        preset.validator = address(validator);
        hub.upsertPreset(preset);
        vm.stopPrank();
        vm.prank(ICoreAdmin(address(core)).owner());
        ICoreAdmin(address(core)).setSigner(vm.addr(signerKey));
    }

    function _module(string memory tag, address impl, uint8 kind) private returns (bytes32 key) {
        key = keccak256(bytes(tag));
        hub.upsertModule(key, impl, kind, OpenFourTypes.ModuleMetadata(key, "1.0.0", tag, tag, address(this), 0), true);
    }

    uint256 private requests;

    function _args(uint256 people, uint256 joinSeconds) private returns (bytes memory args, bytes memory signature) {
        OpenFourTypes.CreateTokenArgs memory c;
        c.requestId = uint256(keccak256(abi.encode("headcount review", ++requests)));
        c.presetId = PRESET;
        c.validTimestamp = block.timestamp + 1 hours;
        c.initParams.name = "Headcount Review";
        c.initParams.symbol = "HEADS";
        c.initParams.maxSupply = sale * 5 / 4;
        c.initParams.saleAmount = sale;
        c.initParams.raiseAmount = 18 ether;
        c.initParams.quoteAsset = core.wrappedNative();
        c.initParams.customDataParams = abi.encode(people, joinSeconds);
        args = abi.encode(c);
        bytes32 digest = keccak256(abi.encodePacked("createOpenFourToken", block.chainid, creator, keccak256(args)));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(signerKey, keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", digest)));
        signature = abi.encodePacked(r, s, v);
    }

    function _create(uint256 people, uint256 joinSeconds) private returns (address) {
        (bytes memory args, bytes memory signature) = _args(people, joinSeconds);
        vm.prank(creator);
        return core.createToken(args, signature);
    }

    function _use(address t) private {
        token = ILaunchToken(t);
        data = PeopleDataModule(token.customData());
    }

    function _join(address holder, uint256 person) private {
        uint256 id = card.tokenIdOf(holder);
        vm.deal(holder, 0.002 ether);
        vm.prank(holder);
        list.join{value: 0.002 ether}(sealFor(commitments[person], id));
    }

    function _frozen() private returns (Proof[] memory) {
        skip(1 days);
        data.freeze();
        return _proofs(6, string.concat(_who(0, _wallet(0)), _who(1, _wallet(1)), _who(2, _wallet(2))));
    }

    function _who(uint256 person, address wallet) private pure returns (string memory) {
        return string.concat(" ", vm.toString(person), ":", vm.toString(wallet));
    }

    function _proofs(uint256 onList, string memory who) private returns (Proof[] memory) {
        return abi.decode(_prove("proofs", onList, string.concat(vm.toString(address(token)), who)), (Proof[]));
    }

    function _prove(string memory op, uint256 onList, string memory rest) private returns (bytes memory) {
        string[] memory cmd = new string[](3);
        cmd[0] = "sh";
        cmd[1] = "-c";
        cmd[2] = string.concat("node script/prove.ts ", op, " ", vm.toString(onList), " ", rest);
        return vm.ffi(cmd);
    }

    function _buy(address w, uint256 amount, Proof memory p) private {
        vm.prank(w);
        core.buy{value: 50 ether}(address(token), amount, 50 ether, 0, _bytes(p));
    }

    function _sell(address w, uint256 amount) private {
        vm.startPrank(w);
        token.approve(address(core), amount);
        core.sell(address(token), amount, 0, 0, "");
        vm.stopPrank();
    }

    function _isRefused(address w, Proof memory p, bytes4 why) private {
        (uint256 room, bytes memory reason) = data.admission(w, _bytes(p));
        assertEq(room, 0);
        assertEq(bytes4(reason), why);
        vm.expectRevert(abi.encodeWithSignature("CoreErrTradeRejected()"));
        vm.prank(w);
        core.buy{value: 1 ether}(address(token), 1 ether, 1 ether, 0, _bytes(p));
    }

    function _bytes(Proof memory p) private pure returns (bytes memory) {
        return abi.encode(p.nullifier, p.points);
    }

    function _wallet(uint256 i) private pure returns (address) {
        return address(uint160(0xC0DE0000 + i));
    }

    function _holder(uint256 i) private pure returns (address) {
        return address(uint160(0xBAB70000 + i));
    }
}
