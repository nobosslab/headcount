// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {SemaphoreVerifier} from "@semaphore-protocol/contracts/base/SemaphoreVerifier.sol";
import {PeopleRegistry, IAccountBoundToken} from "src/PeopleRegistry.sol";
import {OpenFourTypes} from "@openfour/libraries/OpenFourTypes.sol";
import {IOpenFourCore} from "@openfour/interfaces/IOpenFourCore.sol";
import {IOpenFourRegistry} from "@openfour/interfaces/IOpenFourRegistry.sol";
import {IOpenFourPresetValidator} from "@openfour/interfaces/IOpenFourPresetValidator.sol";
import {IPeopleRegistry, ISemaphoreVerifier} from "@openfour/interfaces/IPeople.sol";
import {PeopleDataModule} from "@openfour/modules/data/PeopleDataModule.sol";
import {PeopleTradeModule} from "@openfour/modules/trade/PeopleTradeModule.sol";
import {PeoplePresetValidator} from "@openfour/validators/PeoplePresetValidator.sol";

interface IRegistryAdmin {
    function owner() external view returns (address);
    function upsertModule(bytes32 key, address impl, uint8 kind, OpenFourTypes.ModuleMetadata calldata m, bool active) external;
    function upsertPreset(OpenFourTypes.Preset calldata p) external;
}

interface ICoreAdmin {
    function owner() external view returns (address);
    function setSigner(address) external;
    function migrate(address token) external;
}

interface IVaultView {
    function remainingForSale() external view returns (uint256);
    function phase() external view returns (uint8);
}

interface ILaunchToken {
    function balanceOf(address) external view returns (uint256);
    function approve(address, uint256) external returns (bool);
    function transfer(address, uint256) external returns (bool);
    function customData() external view returns (address);
    function vault() external view returns (address);
    function tokenPhase() external view returns (uint8);
}

/// @dev What `join` takes. Worked out here: calling the registry's `sealOf` would use up a `vm.prank`.
function sealFor(uint256 commitment, uint256 tokenId) pure returns (bytes32) {
    return keccak256(abi.encode(commitment, tokenId));
}

/// @dev Same answers as the real BABT: unknown ids and wallets revert.
contract TestCard {
    mapping(address => uint256) internal ids;
    mapping(uint256 => address) internal owners;
    uint256 internal next = 1;

    function mint(address to) external {
        ids[to] = next;
        owners[next++] = to;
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

/// @dev Buys again while Core pays back what the first buy did not need.
contract GreedyBuyer {
    IOpenFourCore internal core;
    address internal token;
    bytes internal proof;
    uint256 internal again;
    bool public triedAgain;

    constructor(IOpenFourCore core_, address token_) payable {
        core = core_;
        token = token_;
    }

    function go(uint256 amount, bytes calldata proof_) external {
        proof = proof_;
        again = amount;
        core.buy{value: address(this).balance / 2}(token, amount, address(this).balance / 2, 0, proof_);
    }

    receive() external payable {
        if (again == 0) return;
        uint256 amount = again;
        again = 0;
        triedAgain = true;
        try core.buy{value: address(this).balance}(token, amount, address(this).balance, 0, proof) {} catch {}
    }
}

struct Proof {
    uint256 nullifier;
    uint256[8] points;
}

/// @notice Every scenario against OpenFour's own test network contracts on a fork, with real Semaphore proofs.
contract PeopleTest is Test {
    uint256 internal constant PEOPLE = 3;
    uint256 internal constant ON_LIST = 6;
    uint256 internal constant SALE = 800_000_000 ether;
    uint256 internal constant FIELD = 21888242871839275222246405745257275088548364400416034343698204186575808495617;
    uint256 internal constant BONDING = 1778027615722;
    uint256 internal constant PRESET = 77001;
    uint8 internal constant MIGRATED = uint8(OpenFourTypes.Phase.Migrated);

    IRegistryAdmin internal hub = IRegistryAdmin(0xE5014c0616e528B0ABF7CC120A58032c1FbE7060);
    IOpenFourCore internal core = IOpenFourCore(0xd6DAC7815A3B007822E0829bcDB3f193041285Db);
    PeopleRegistry internal list;
    PeoplePresetValidator internal validator;
    PeopleDataModule internal data;
    ILaunchToken internal token;
    address internal creator = _wallet(0);
    uint256 internal cap = SALE / PEOPLE + 1;
    uint256 internal signerKey = 0xA11CE;

    function setUp() public {
        string memory rpc = vm.envOr("BSC_TESTNET_RPC_URL", string(""));
        if (bytes(rpc).length == 0) {
            vm.skip(true);
            return;
        }
        vm.createSelectFork(rpc);
        TestCard card = new TestCard();
        list = new PeopleRegistry(IAccountBoundToken(address(card)), 1 hours, 0.002 ether);
        uint256[] memory commitments = abi.decode(_prove("commitments", ""), (uint256[]));
        for (uint256 i; i < ON_LIST; ++i) {
            address holder = address(uint160(0xBAB70000 + i));
            card.mint(holder);
            vm.deal(holder, 0.002 ether);
            vm.prank(holder);
            list.join{value: 0.002 ether}(sealFor(commitments[i], i + 1));
        }
        skip(1 hours);
        for (uint256 i; i < ON_LIST; ++i) list.admit(i + 1, commitments[i]);

        _register();
        token = ILaunchToken(_create(PEOPLE, 1 days, 0));
        data = PeopleDataModule(token.customData());
        for (uint256 i; i < ON_LIST; ++i) vm.deal(_wallet(i), 100 ether);
    }

    // ── the whole way ──

    function test_sellsOutOnlyWithEnoughPeopleAndGraduates() public {
        Proof[] memory p = _frozenWithProofs();
        assertEq(data.cap(), cap);
        _buy(_wallet(0), cap, p[0]);
        _buy(_wallet(1), cap, p[1]);
        assertEq(IVaultView(token.vault()).remainingForSale(), SALE - 2 * cap);
        assertEq(data.people(), 2);

        _buy(_wallet(2), SALE - 2 * cap, p[2]);
        assertEq(data.people(), 3);
        assertEq(IVaultView(token.vault()).remainingForSale(), 0);
        assertEq(IVaultView(token.vault()).phase(), MIGRATED);
        assertEq(token.balanceOf(_wallet(1)), cap);
        vm.prank(_wallet(1));
        token.transfer(address(0xBEEF), 1 ether);
    }

    function test_twoPeopleCannotSellItOut() public {
        Proof[] memory p = _frozenWithProofs();
        _buy(_wallet(0), cap, p[0]);
        _buy(_wallet(1), cap, p[1]);
        for (uint256 i; i < 2; ++i) {
            _refused(_wallet(i), 1 ether, "", abi.encodeWithSelector(PeopleDataModule.PeopleSeatFull.selector, _wallet(i), cap));
        }
        uint256 left = IVaultView(token.vault()).remainingForSale();
        assertGt(left, 0);
        uint8 before = IVaultView(token.vault()).phase();
        ICoreAdmin(address(core)).migrate(address(token)); // open to everybody, does nothing until sold out
        assertEq(IVaultView(token.vault()).phase(), before);
        assertTrue(before != MIGRATED);
        assertEq(IVaultView(token.vault()).remainingForSale(), left);
    }

    function test_laterBuysNeedNoProofAndBudgetBuysWork() public {
        Proof[] memory p = _frozenWithProofs();
        address w = _wallet(0);
        vm.prank(w);
        core.buyByBudget{value: 0.01 ether}(address(token), 0.01 ether, 0, 0, _bytes(p[0]));
        uint256 first = token.balanceOf(w);
        assertGt(first, 0);
        vm.prank(w);
        core.buy{value: 1 ether}(address(token), 1000 ether, 1 ether, 0, "");
        assertEq(token.balanceOf(w), first + 1000 ether);
        assertEq(data.held(w), first + 1000 ether);
        assertEq(data.people(), 1);
    }

    function test_aHugeBudgetStopsAtTheCap() public {
        Proof[] memory p = _frozenWithProofs();
        vm.prank(creator);
        core.buyByBudget{value: 90 ether}(address(token), 90 ether, 0, 0, _bytes(p[0]));
        assertLe(token.balanceOf(creator), cap);
        assertApproxEqRel(token.balanceOf(creator), cap, 0.0001e18); // the curve rounds a budget down
        assertEq(data.held(creator), token.balanceOf(creator));
        assertGt(creator.balance, 80 ether); // the rest came back
    }

    // ── who may sit down ──

    function test_nobodyBuysBeforeTheFreeze() public {
        Proof[] memory p = _proofs();
        _refused(creator, 1 ether, _bytes(p[0]), abi.encodeWithSelector(PeopleDataModule.PeopleNotFrozen.selector, data.joinDeadline()));
    }

    function test_creatorSitsDownFirst() public {
        Proof[] memory p = _frozenWithProofs();
        _refused(_wallet(1), 1 ether, _bytes(p[1]), abi.encodeWithSelector(PeopleDataModule.PeopleCreatorFirst.selector, creator));
    }

    function test_noProofNoSeat() public {
        Proof[] memory p = _frozenWithProofs();
        _buy(creator, 1 ether, p[0]);
        bytes memory no = abi.encodeWithSelector(PeopleDataModule.PeopleProofMissing.selector);
        _refused(_wallet(1), 1 ether, "", no);
        _refused(_wallet(1), 1 ether, hex"1234", no);
    }

    function test_onePersonGetsOneSeat() public {
        _frozenWithProofs();
        // Persons 0 (the creator) and 1, each with two wallets.
        Proof[] memory p = _proofsFor(
            string.concat(" 0:", vm.toString(_wallet(0)), " 0:", vm.toString(_wallet(4)), " 1:", vm.toString(_wallet(1)), " 1:", vm.toString(_wallet(5)))
        );
        _buy(_wallet(0), 1 ether, p[0]);
        _refused(_wallet(4), 1 ether, _bytes(p[1]), abi.encodeWithSelector(PeopleDataModule.PeopleAlreadySeated.selector, p[0].nullifier));
        _buy(_wallet(1), 1 ether, p[2]);
        _refused(_wallet(5), 1 ether, _bytes(p[3]), abi.encodeWithSelector(PeopleDataModule.PeopleAlreadySeated.selector, p[2].nullifier));
        assertEq(data.people(), 2);
    }

    function test_aCopiedOrChangedProofIsUseless() public {
        Proof[] memory p = _frozenWithProofs();
        _buy(creator, 1 ether, p[0]);
        bytes memory no = abi.encodeWithSelector(PeopleDataModule.PeopleInvalidProof.selector);
        _refused(_wallet(5), 1 ether, _bytes(p[1]), no);
        Proof memory other = p[1];
        other.nullifier += 1;
        _refused(_wallet(1), 1 ether, _bytes(other), no);
        other.nullifier = other.nullifier - 1 + FIELD;
        _refused(_wallet(1), 1 ether, _bytes(other), no);
    }

    function test_aProofForAnotherTokenIsUseless() public {
        address second = _create(PEOPLE, 0, 0);
        PeopleDataModule d = PeopleDataModule(ILaunchToken(second).customData());
        d.freeze();
        Proof[] memory p = _frozenWithProofs();
        _refusedAt(second, d, creator, 1 ether, _bytes(p[0]), abi.encodeWithSelector(PeopleDataModule.PeopleInvalidProof.selector));
    }

    // ── the cap ──

    function test_sellingMakesRoomAgain() public {
        Proof[] memory p = _frozenWithProofs();
        _buy(creator, cap, p[0]);
        _sell(creator, 1000 ether);
        assertEq(data.held(creator), cap - 1000 ether);
        vm.prank(creator);
        core.buy{value: 1 ether}(address(token), 1000 ether, 1 ether, 0, "");
        assertEq(data.held(creator), cap);
    }

    function test_sellingThroughAnotherWalletMakesNoRoom() public {
        Proof[] memory p = _frozenWithProofs();
        _buy(creator, cap, p[0]);
        address other = _wallet(5);
        vm.prank(creator);
        try token.transfer(other, cap) {
            _sell(other, cap);
            _refused(creator, 1 ether, "", abi.encodeWithSelector(PeopleDataModule.PeopleSeatFull.selector, creator, cap));
        } catch {} // no transfers on the curve is fine too
        assertEq(data.held(creator), cap);
    }

    function test_reentrantBuyerStaysUnderTheCap() public {
        _frozenWithProofs();
        GreedyBuyer greedy = new GreedyBuyer{value: 90 ether}(core, address(token));
        Proof[] memory p = _proofsFor(string.concat(" 0:", vm.toString(creator), " 1:", vm.toString(address(greedy))));
        _buy(creator, 1 ether, p[0]);
        greedy.go(cap * 2 / 3, _bytes(p[1]));
        assertTrue(greedy.triedAgain());
        assertGt(token.balanceOf(address(greedy)), 0);
        assertLe(token.balanceOf(address(greedy)), cap);
        assertEq(token.balanceOf(address(greedy)), data.held(address(greedy)));
    }

    /// @dev Whatever three seated people do, what is out never exceeds seats times cap.
    function testFuzz_outstandingNeverExceedsSeatsTimesCap(uint256[8] calldata moves) public {
        Proof[] memory p = _frozenWithProofs();
        for (uint256 i; i < PEOPLE; ++i) _buy(_wallet(i), 1 ether, p[i]);
        for (uint256 i; i < moves.length; ++i) {
            address w = _wallet(moves[i] % PEOPLE);
            uint256 amount = bound(moves[i] >> 8, 1 ether, cap);
            if (moves[i] & 4 == 0) {
                vm.prank(w);
                try core.buy{value: 50 ether}(address(token), amount, 50 ether, 0, "") {} catch {}
            } else {
                uint256 has = token.balanceOf(w);
                if (IVaultView(token.vault()).phase() != MIGRATED && has > 0) _sell(w, amount < has ? amount : has);
            }
            assertLe(data.held(w), cap);
            assertLe(SALE - IVaultView(token.vault()).remainingForSale(), data.people() * cap);
        }
    }

    // ── the freeze, the hooks, the form ──

    function test_freezeRules() public {
        vm.expectRevert(abi.encodeWithSelector(PeopleDataModule.PeopleNotFrozen.selector, data.joinDeadline()));
        data.freeze();
        skip(1 days);
        data.freeze();
        vm.expectRevert(PeopleDataModule.PeopleAlreadyFrozen.selector);
        data.freeze();
        PeopleDataModule big = PeopleDataModule(ILaunchToken(_create(4, 0, 0)).customData());
        vm.expectRevert(abi.encodeWithSelector(PeopleDataModule.PeopleListTooShort.selector, 6, 8));
        big.freeze();
    }

    function test_onlyCoreWritesAndInitRunsOnce() public {
        OpenFourTypes.TradeHookContext memory h;
        h.token = address(token);
        vm.expectRevert("People: only fourCore");
        data.afterHook(h);
        OpenFourTypes.MigrateHookContext memory m;
        vm.expectRevert("People: only fourCore");
        data.onMigrate(m);
        vm.expectRevert("Initializable: contract is already initialized");
        data.init(address(token), address(this), abi.encode(PEOPLE, 0), "1");
    }

    function test_badFormsAreRefused() public {
        _refusedForm(2, 0, 0);
        _refusedForm(0, 0, 0);
        _refusedForm(PEOPLE, 30 days + 1, 0);
        _refusedForm(SALE, 0, 0);
        _refusedForm(PEOPLE, 2 hours - 1, 0); // newcomers would not have the time to count
        _refusedForm(PEOPLE, 0, 0.01 ether); // the creator buys like everybody else, not while creating
    }

    // ── helpers ──

    function _register() private {
        SemaphoreVerifier verifier = new SemaphoreVerifier();
        PeopleDataModule d = new PeopleDataModule(IPeopleRegistry(address(list)), ISemaphoreVerifier(address(verifier)));
        PeopleTradeModule t = new PeopleTradeModule();
        OpenFourTypes.Preset memory preset = IOpenFourRegistry(address(hub)).getPreset(BONDING);
        validator = new PeoplePresetValidator(IOpenFourPresetValidator(preset.validator));
        address admin = hub.owner();
        vm.startPrank(admin);
        preset.tradeModuleId = _module("module.trade.people", address(t), 3);
        preset.customDataId = _module("module.data.people", address(d), 5);
        preset.id = PRESET;
        preset.name = "Headcount";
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

    function _args(uint256 people, uint256 joinSeconds, uint256 presale) private returns (bytes memory args, bytes memory signature) {
        OpenFourTypes.CreateTokenArgs memory c;
        c.requestId = uint256(keccak256(abi.encode("headcount", ++requests)));
        c.presetId = PRESET;
        c.validTimestamp = block.timestamp + 1 hours;
        c.presaleQuote = presale;
        c.initParams.name = "Headcount Test";
        c.initParams.symbol = "HEADS";
        c.initParams.maxSupply = 1_000_000_000 ether;
        c.initParams.saleAmount = SALE;
        c.initParams.raiseAmount = 18 ether;
        c.initParams.quoteAsset = core.wrappedNative();
        c.initParams.customDataParams = abi.encode(people, joinSeconds);
        args = abi.encode(c);
        bytes32 digest = keccak256(abi.encodePacked("createOpenFourToken", block.chainid, creator, keccak256(args)));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(signerKey, keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", digest)));
        signature = abi.encodePacked(r, s, v);
    }

    function _create(uint256 people, uint256 joinSeconds, uint256 presale) private returns (address) {
        (bytes memory args, bytes memory signature) = _args(people, joinSeconds, presale);
        vm.deal(creator, 100 ether);
        vm.prank(creator);
        return core.createToken{value: presale}(args, signature);
    }

    function _refusedForm(uint256 people, uint256 joinSeconds, uint256 presale) private {
        (bytes memory args, bytes memory signature) = _args(people, joinSeconds, presale);
        vm.expectRevert();
        vm.prank(creator);
        core.createToken{value: presale}(args, signature);
    }

    function _frozenWithProofs() private returns (Proof[] memory) {
        skip(1 days);
        data.freeze();
        return _proofs();
    }

    function _proofs() private returns (Proof[] memory) {
        string memory who;
        for (uint256 i; i < PEOPLE; ++i) who = string.concat(who, " ", vm.toString(i), ":", vm.toString(_wallet(i)));
        return _proofsFor(who);
    }

    function _proofsFor(string memory who) private returns (Proof[] memory) {
        return abi.decode(_prove("proofs", string.concat(vm.toString(address(token)), who)), (Proof[]));
    }

    function _prove(string memory op, string memory rest) private returns (bytes memory) {
        string[] memory cmd = new string[](3);
        cmd[0] = "sh";
        cmd[1] = "-c";
        cmd[2] = string.concat("node script/prove.ts ", op, " ", vm.toString(ON_LIST), " ", rest);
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

    /// @dev The Core on the test network (Dec 22, 2026) answers every refusal with CoreErrTradeRejected(). The guide says
    ///      the module's own reason is passed on, so the reason is checked at the module and the refusal at Core.
    function _refused(address w, uint256 amount, bytes memory proof, bytes memory why) private {
        _refusedAt(address(token), data, w, amount, proof, why);
    }

    function _refusedAt(address t, PeopleDataModule d, address w, uint256 amount, bytes memory proof, bytes memory why) private {
        (uint256 room, bytes memory reason) = d.admission(w, proof);
        assertEq(room, 0);
        assertEq(reason, why);
        vm.expectRevert(abi.encodeWithSignature("CoreErrTradeRejected()"));
        vm.prank(w);
        core.buy{value: 1 ether}(t, amount, 1 ether, 0, proof);
    }

    function _bytes(Proof memory p) private pure returns (bytes memory) {
        return abi.encode(p.nullifier, p.points);
    }

    function _wallet(uint256 i) private pure returns (address) {
        return address(uint160(0xC0DE0000 + i));
    }
}
