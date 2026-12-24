// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {ClonesUpgradeable} from "@openzeppelin-contracts-upgradeable/proxy/ClonesUpgradeable.sol";
import {SemaphoreVerifier} from "@semaphore-protocol/contracts/base/SemaphoreVerifier.sol";
import {IPortal} from "src/flap/IPortal.sol";
import {ForkAddresses} from "test/ForkAddresses.sol";
import {PeopleRegistry, IAccountBoundToken} from "src/PeopleRegistry.sol";
import {HeadcountLauncher, HeadcountConfig, ISemaphoreVerifier} from "src/HeadcountLauncher.sol";
import {HeadcountFactory} from "src/HeadcountFactory.sol";

interface IERC20Like {
    function balanceOf(address) external view returns (uint256);
}

interface ITestDollar {
    function mint(address to, uint256 amount) external;
    function approve(address spender, uint256 amount) external returns (bool);
    function balanceOf(address) external view returns (uint256);
}

interface IOwned {
    function owner() external view returns (address);
}

/// @dev What `join` takes. Worked out here: calling the registry's `sealOf` would use up a `vm.prank`.
function sealFor(uint256 commitment, uint256 tokenId) pure returns (bytes32) {
    return keccak256(abi.encode(commitment, tokenId));
}

/// @dev Same answers as the real BABT, read on mainnet on Dec 22, 2026: unknown ids and wallets revert.
contract MockBABT {
    mapping(address => uint256) internal ids;
    mapping(uint256 => address) internal owners;
    uint256 internal next = 1;

    function mint(address to) external returns (uint256 id) {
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

struct Proof {
    uint256 nullifier;
    uint256[8] points;
}

/// @notice Every scenario against the live Portal on a fork, with real Semaphore proofs.
abstract contract HeadcountTest is Test {
    uint256 internal constant PEOPLE = 3;
    uint256 internal constant ON_LIST = 6;
    uint256 internal constant TICKET = 1 ether;
    uint256 internal constant ADMIT_DELAY = 1 hours;
    uint256 internal constant DEPOSIT = 0.002 ether;
    address internal constant BURN = 0x000000000000000000000000000000000000dEaD;
    uint256 internal constant FIELD = 21888242871839275222246405745257275088548364400416034343698204186575808495617;

    ForkAddresses.Addrs internal a;
    IPortal internal portal;
    PeopleRegistry internal registry;
    HeadcountFactory internal factory;
    HeadcountLauncher internal launcher;
    address[] internal holders;
    uint256[] internal commitments;
    address internal payer = address(uint160(0xC0DE0009));

    /// The tests evict too, and earn half of the deposit.
    receive() external payable {}

    function _addrs() internal pure virtual returns (ForkAddresses.Addrs memory);
    function _babt() internal virtual returns (IAccountBoundToken);
    function _holder(uint256 i) internal virtual returns (address);

    function setUp() public {
        a = _addrs();
        string memory rpc = vm.envOr(a.rpcEnv, string(""));
        if (bytes(rpc).length == 0) {
            vm.skip(true);
            return;
        }
        vm.createSelectFork(rpc);
        portal = IPortal(a.portal);
        registry = new PeopleRegistry(_babt(), ADMIT_DELAY, DEPOSIT);
        factory = new HeadcountFactory(registry, ISemaphoreVerifier(address(new SemaphoreVerifier())));
        for (uint256 i; i < ON_LIST; ++i) holders.push(_holder(i));
        commitments = abi.decode(_ffi("commitments", ""), (uint256[]));
        vm.deal(payer, 100 ether);

        vm.prank(IOwned(a.proxyAdmin).owner());
        portal.setLauncherFactoryMultiplier(address(factory), 10_000, true);

        address creator = holders[0];
        HeadcountConfig memory c = HeadcountConfig({
            name: "Headcount Test",
            symbol: "HEADS",
            meta: "",
            salt: _mineSalt(),
            quoteToken: address(0),
            people: PEOPLE,
            ticket: TICKET,
            joinSeconds: 1 days,
            backSeconds: 3 days
        });
        uint256 fee = portal.SALT_LOCK_FEE();
        vm.deal(creator, 10 ether);
        vm.prank(creator);
        launcher = HeadcountLauncher(portal.newLauncher{value: fee}(address(factory), abi.encode(c)));
    }

    // ── the whole way ──

    function test_launchesWhenEnoughPeopleBackIt() public {
        assertEq(address(launcher), factory.predictLauncher(holders[0], launcher.launchSalt()));
        Proof[] memory p = _openWithProofs();
        _creatorBacks(p[0]);
        _back(_wallet(1), p[1]);
        assertFalse(launcher.launched());
        _back(_wallet(2), p[2]);

        assertTrue(launcher.launched());
        assertEq(address(launcher).balance, 0);
        uint256 share = uint256(500_000 ether) / PEOPLE;
        launcher.claim(holders[0]);
        launcher.claim(_wallet(1));
        launcher.claim(_wallet(2));
        IERC20Like t = IERC20Like(launcher.token());
        assertEq(t.balanceOf(holders[0]), share);
        assertEq(t.balanceOf(_wallet(1)), share);
        assertEq(t.balanceOf(_wallet(2)), share);
        assertGt(t.balanceOf(launcher.pool()), 0);
        vm.expectRevert(HeadcountLauncher.NothingToClaim.selector);
        launcher.claim(_wallet(1));
    }

    function test_tooFewPeopleEverybodyGetsTheTicketBack() public {
        Proof[] memory p = _openWithProofs();
        _creatorBacks(p[0]);
        _back(_wallet(1), p[1]);
        vm.expectRevert(HeadcountLauncher.RefundUnavailable.selector);
        launcher.refund(_wallet(1));

        vm.warp(launcher.backDeadline());
        vm.prank(payer);
        vm.expectRevert(HeadcountLauncher.NotOpen.selector);
        launcher.back{value: TICKET}(_wallet(2), p[2].nullifier, p[2].points);
        launcher.refund(_wallet(1));
        assertEq(_wallet(1).balance, TICKET);
        vm.expectRevert(HeadcountLauncher.NothingToClaim.selector);
        launcher.refund(_wallet(1));
    }

    // ── cheating ──

    function test_onePersonCannotBackTwice() public {
        _joinAllAndOpen();
        // Person 1 proves for two wallets. The nullifier is the same.
        Proof[] memory p = _proofs(string.concat(" 0:", vm.toString(holders[0]), _arg(1, _wallet(1)), _arg(1, _wallet(2))));
        assertEq(p[1].nullifier, p[2].nullifier);
        _creatorBacks(p[0]);
        _back(_wallet(1), p[1]);
        _expectBack(HeadcountLauncher.AlreadyBacked.selector, _wallet(2), p[2].nullifier, p[2].points);
        // The same number written differently must not pass either.
        uint256 alias_ = p[2].nullifier + FIELD;
        _expectBack(HeadcountLauncher.InvalidProof.selector, _wallet(2), alias_, p[2].points);
    }

    function test_creatorCannotComeBackAsSomebodyElse() public {
        _joinAllAndOpen();
        Proof[] memory p = _proofs(string.concat(" 0:", vm.toString(holders[0]), _arg(0, _wallet(1))));
        _creatorBacks(p[0]);
        _expectBack(HeadcountLauncher.AlreadyBacked.selector, _wallet(1), p[1].nullifier, p[1].points);
    }

    function test_creatorHasToGoFirstAndInPublic() public {
        Proof[] memory p = _openWithProofs();
        _expectBack(HeadcountLauncher.CreatorFirst.selector, _wallet(1), p[1].nullifier, p[1].points);
        vm.prank(payer);
        vm.expectRevert(HeadcountLauncher.NotCreator.selector);
        launcher.backAsCreator{value: TICKET}(p[0].nullifier, p[0].points);
    }

    function test_copiedProofPaysOnlyItsOwner() public {
        Proof[] memory p = _openWithProofs();
        _creatorBacks(p[0]);
        _expectBack(HeadcountLauncher.InvalidProof.selector, payer, p[1].nullifier, p[1].points);
    }

    function test_proofForAnotherLaunchIsWorthless() public {
        _joinAllAndOpen();
        _creatorBacks(_proofs(string.concat(" 0:", vm.toString(holders[0])))[0]);
        Proof[] memory p = abi.decode(
            _ffi("proofs", string.concat(" ", vm.toString(address(0xBEEF)), _arg(1, _wallet(1)))), (Proof[])
        );
        _expectBack(HeadcountLauncher.InvalidProof.selector, _wallet(1), p[0].nullifier, p[0].points);
    }

    function test_wrongTicketIsRefused() public {
        Proof[] memory p = _openWithProofs();
        _creatorBacks(p[0]);
        vm.prank(payer);
        vm.expectRevert(HeadcountLauncher.WrongTicket.selector);
        launcher.back{value: TICKET - 1}(_wallet(1), p[1].nullifier, p[1].points);
    }

    // ── the list ──

    function test_joinNeedsATokenAndWorksOnce() public {
        vm.prank(payer);
        vm.expectRevert();
        registry.join{value: DEPOSIT}(sealFor(123, 1));
        _join(1);
        uint256 id = registry.babt().tokenIdOf(holders[1]);
        vm.deal(holders[1], DEPOSIT);
        vm.prank(holders[1]);
        vm.expectRevert(abi.encodeWithSelector(PeopleRegistry.AlreadyJoined.selector, id));
        registry.join{value: DEPOSIT}(sealFor(456, id));
    }

    function test_listFreezesWhenItOpens() public {
        for (uint256 i; i < ON_LIST; ++i) _join(i);
        vm.expectRevert(HeadcountLauncher.TooEarly.selector);
        launcher.open();
        vm.warp(launcher.joinDeadline());
        launcher.open();
        uint256 frozen = launcher.root();
        _joinOneMore();
        (uint256 now_,,) = registry.snapshot();
        assertTrue(now_ != frozen);
        assertEq(launcher.root(), frozen);
        vm.expectRevert(HeadcountLauncher.AlreadyOpen.selector);
        launcher.open();
    }

    function test_shortListCannotOpen() public {
        for (uint256 i; i < 5; ++i) _join(i);
        vm.warp(launcher.joinDeadline());
        vm.expectRevert(abi.encodeWithSelector(HeadcountLauncher.ListTooShort.selector, 5, 2 * PEOPLE));
        launcher.open();
    }

    function test_validEntryCannotBeEvicted() public {
        for (uint256 i; i < ON_LIST; ++i) _join(i);
        uint256 id = registry.babt().tokenIdOf(holders[1]);
        uint256[] memory s = abi.decode(_ffi("siblings", " 1"), (uint256[]));
        vm.expectRevert(abi.encodeWithSelector(PeopleRegistry.StillValid.selector, id));
        registry.evict(id, s);
    }

    function test_newcomersWaitBeforeTheyCount() public {
        uint256 id = registry.babt().tokenIdOf(holders[1]);
        vm.deal(holders[1], DEPOSIT);
        vm.prank(holders[1]);
        registry.join{value: DEPOSIT}(sealFor(commitments[1], id));
        vm.expectRevert(abi.encodeWithSelector(PeopleRegistry.TooEarly.selector, block.timestamp + ADMIT_DELAY));
        registry.admit(id, commitments[1]);
        assertEq(registry.people(), 0);
        skip(ADMIT_DELAY);
        registry.admit(id, commitments[1]);
        assertEq(registry.people(), 1);
        vm.expectRevert(abi.encodeWithSelector(PeopleRegistry.NoRequest.selector, id));
        registry.admit(id, commitments[1]);
    }

    function test_depositIsAskedOnceAndComesBackToWhoLeaves() public {
        address h = holders[1];
        uint256 id = registry.babt().tokenIdOf(h);
        vm.deal(h, 1 ether);
        vm.startPrank(h);
        vm.expectRevert(abi.encodeWithSelector(PeopleRegistry.WrongDeposit.selector, DEPOSIT));
        registry.join(sealFor(commitments[1], id));
        registry.join{value: DEPOSIT}(sealFor(commitments[2], id));
        vm.expectRevert(abi.encodeWithSelector(PeopleRegistry.WrongDeposit.selector, 0));
        registry.join{value: DEPOSIT}(sealFor(commitments[1], id));
        registry.join(sealFor(commitments[1], id));
        registry.leave(new uint256[](0), h); // while waiting
        assertEq(h.balance, 1 ether);
        vm.expectRevert(abi.encodeWithSelector(PeopleRegistry.NotOnTheList.selector, id));
        registry.leave(new uint256[](0), h);
        vm.stopPrank();

        for (uint256 i; i < ON_LIST; ++i) _join(i);
        assertEq(address(registry).balance, ON_LIST * DEPOSIT);
        uint256 before = h.balance;
        uint256[] memory s = abi.decode(_ffi("siblings", " 1"), (uint256[]));
        vm.prank(holders[2]);
        vm.expectRevert(); // not their place in the tree
        registry.leave(s, holders[2]);
        vm.prank(h);
        registry.leave(s, h);
        assertEq(h.balance, before + DEPOSIT);
        assertEq(registry.people(), ON_LIST - 1);
        vm.expectRevert(HeadcountLauncher.TooEarly.selector);
        launcher.open();
    }

    // ── helpers ──

    function _joinOneMore() internal {
        _joinFrom(_holder(ON_LIST), 777);
    }

    function _joinAllAndOpen() internal {
        for (uint256 i; i < ON_LIST; ++i) _join(i);
        vm.warp(launcher.joinDeadline());
        launcher.open();
    }

    function _openWithProofs() internal returns (Proof[] memory) {
        _joinAllAndOpen();
        return _proofs(string.concat(" 0:", vm.toString(holders[0]), _arg(1, _wallet(1)), _arg(2, _wallet(2))));
    }

    function _join(uint256 i) internal {
        _joinFrom(holders[i], commitments[i]);
    }

    function _joinFrom(address holder, uint256 commitment) internal {
        uint256 id = registry.babt().tokenIdOf(holder);
        vm.deal(holder, holder.balance + DEPOSIT);
        vm.prank(holder);
        registry.join{value: DEPOSIT}(sealFor(commitment, id));
        skip(ADMIT_DELAY);
        registry.admit(id, commitment);
    }

    function _creatorBacks(Proof memory p) internal {
        vm.prank(holders[0]);
        launcher.backAsCreator{value: TICKET}(p.nullifier, p.points);
    }

    function _back(address wallet, Proof memory p) internal {
        vm.prank(payer);
        launcher.back{value: TICKET}(wallet, p.nullifier, p.points);
    }

    function _expectBack(bytes4 err, address wallet, uint256 nullifier, uint256[8] memory points) internal {
        vm.prank(payer);
        vm.expectRevert(err);
        launcher.back{value: TICKET}(wallet, nullifier, points);
    }

    function _wallet(uint256 i) internal pure returns (address) {
        return address(uint160(0xC0DE1000 + i));
    }

    function _arg(uint256 i, address wallet) internal pure returns (string memory) {
        return string.concat(" ", vm.toString(i), ":", vm.toString(wallet));
    }

    function _proofs(string memory who) internal returns (Proof[] memory) {
        return abi.decode(_ffi("proofs", string.concat(" ", vm.toString(address(launcher)), who)), (Proof[]));
    }

    function _ffi(string memory op, string memory rest) internal returns (bytes memory) {
        string[] memory cmd = new string[](3);
        cmd[0] = "sh";
        cmd[1] = "-c";
        cmd[2] = string.concat("node script/prove.ts ", op, " ", vm.toString(ON_LIST), rest);
        return vm.ffi(cmd);
    }

    function _mineSalt() internal view returns (bytes32) {
        return _mineSalt(0);
    }

    function _mineSalt(uint256 from) internal view returns (bytes32 salt) {
        for (uint256 i = from;; ++i) {
            assembly ("memory-safe") {
                mstore(0x00, "headcount")
                mstore(0x20, i)
                salt := keccak256(0x00, 0x40)
            }
            if (uint16(uint160(ClonesUpgradeable.predictDeterministicAddress(a.tokenImpl, salt, a.portal))) == 0x7777) {
                return salt;
            }
        }
    }
}

contract HeadcountTestnetForkTest is HeadcountTest {
    MockBABT internal mock;

    function _addrs() internal pure override returns (ForkAddresses.Addrs memory) {
        return ForkAddresses.bscTest();
    }

    function _babt() internal override returns (IAccountBoundToken) {
        mock = new MockBABT();
        return IAccountBoundToken(address(mock));
    }

    function _holder(uint256 i) internal override returns (address h) {
        h = address(uint160(0xC0DE2000 + i));
        mock.mint(h);
    }

    function test_revokedEntryIsEvictedAndTheNewTokenJoins() public {
        for (uint256 i; i < ON_LIST; ++i) _join(i);
        uint256 oldId = mock.tokenIdOf(holders[1]);
        uint256[] memory s = abi.decode(_ffi("siblings", " 1"), (uint256[]));
        mock.revoke(holders[1]);
        registry.evict(oldId, s);
        assertEq(registry.people(), ON_LIST - 1);

        address again = address(uint160(0xC0DE3000));
        mock.mint(again);
        _joinFrom(again, commitments[1]);
        assertEq(registry.people(), ON_LIST);
    }

    /// The same way with tickets in Flap's free test dollar, which our real testnet launch uses.
    function test_ticketsInATokenLaunchOrComeBack() public {
        ITestDollar usd = ITestDollar(0x190C989D5665a0e404B444b53CAE9AbCfb600157);
        uint256 price = 600 ether;
        HeadcountConfig memory c = HeadcountConfig({
            name: "In dollars", symbol: "HEADS", meta: "", salt: _mineSalt(1 << 64), quoteToken: address(usd), people: PEOPLE,
            ticket: price, joinSeconds: 1 days, backSeconds: 3 days
        });
        uint256 fee = factory.quoteCreationFee();
        vm.prank(holders[0]);
        launcher = HeadcountLauncher(portal.newLauncher{value: fee}(address(factory), abi.encode(c)));
        Proof[] memory p = _openWithProofs();
        address[2] memory from = [holders[0], payer];
        for (uint256 i; i < 2; ++i) {
            usd.mint(from[i], 10 * price);
            vm.prank(from[i]);
            usd.approve(address(launcher), type(uint256).max);
        }
        vm.prank(holders[0]);
        launcher.backAsCreator(p[0].nullifier, p[0].points);
        vm.startPrank(payer);
        vm.expectRevert(HeadcountLauncher.WrongTicket.selector);
        launcher.back{value: 1}(_wallet(1), p[1].nullifier, p[1].points);
        launcher.back(_wallet(1), p[1].nullifier, p[1].points);
        uint256 snap = vm.snapshotState();

        launcher.back(_wallet(2), p[2].nullifier, p[2].points);
        vm.stopPrank();
        assertTrue(launcher.launched());
        assertEq(usd.balanceOf(address(launcher)), 0);
        assertEq(usd.balanceOf(launcher.pool()), PEOPLE * price);
        launcher.claim(_wallet(2));
        assertEq(IERC20Like(launcher.token()).balanceOf(_wallet(2)), uint256(500_000 ether) / PEOPLE);

        vm.revertToState(snap);
        vm.stopPrank();
        vm.warp(launcher.backDeadline());
        launcher.refund(_wallet(1));
        assertEq(usd.balanceOf(_wallet(1)), price);
    }
}

/// @notice The same scenarios with the real BABT contract and real holders, impersonated on a fork.
contract HeadcountMainnetForkTest is HeadcountTest {
    IAccountBoundToken internal constant BABT = IAccountBoundToken(0x2B09d47D550061f995A3b5C6F0Fd58005215D7c8);
    uint256 internal nextId = 1;

    function _addrs() internal pure override returns (ForkAddresses.Addrs memory) {
        return ForkAddresses.bsc();
    }

    function _babt() internal pure override returns (IAccountBoundToken) {
        return BABT;
    }

    function _holder(uint256) internal override returns (address) {
        while (true) {
            try BABT.ownerOf(nextId++) returns (address h) {
                if (h.code.length == 0) return h;
            } catch {}
        }
        revert();
    }
}
