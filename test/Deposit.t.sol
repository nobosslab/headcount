// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Test} from "forge-std/Test.sol";
import {ClonesUpgradeable} from "@openzeppelin-contracts-upgradeable/proxy/ClonesUpgradeable.sol";
import {PoseidonT3} from "poseidon-solidity/PoseidonT3.sol";
import {
    LeafAlreadyExists,
    LeafCannotBeZero,
    LeafGreaterThanSnarkScalarField
} from "@zk-kit/lean-imt.sol/InternalLeanIMT.sol";
import {MockBABT, Proof, sealFor} from "test/Headcount.t.sol";
import {ReviewTestnetTest} from "test/Review.t.sol";
import {IAccountBoundToken, PeopleRegistry} from "src/PeopleRegistry.sol";
import {HeadcountLauncher, HeadcountConfig, ISemaphoreVerifier, IPortalFloor} from "src/HeadcountLauncher.sol";

// Review of the deposit, `evict` and `leave`. `test_deposit_fixed_*` were problems, `test_deposit_finding_*`
// are limits that remain, `test_deposit_ok_*` suspicions that were wrong.
// Run one contract at a time (forge = node_modules/@foundry-rs/forge-darwin-arm64/bin/forge):
//   nice forge test --threads 2 --fuzz-runs 64 --match-path test/Deposit.t.sol --match-test "test_deposit_"

/// @dev The real BABT has no transfer. `move` stands for whatever Binance may do through its upgradeable proxy.
contract MovableBABT is MockBABT {
    function move(address from, address to) external {
        uint256 id = ids[from];
        delete ids[from];
        ids[to] = id;
        owners[id] = to;
    }
}

/// @dev Holds a BABT and cannot take BNB.
contract StubbornHolder {
    function join(PeopleRegistry r, bytes32 seal) external payable {
        r.join{value: msg.value}(seal);
    }

    function leave(PeopleRegistry r, uint256[] calldata s, address to) external {
        r.leave(s, to);
    }
}

/// @dev Comes back into the registry while it is being paid.
contract Reenterer {
    PeopleRegistry internal immutable r;
    uint256 internal id;
    uint256 internal c;
    uint256[] internal siblings;
    bool internal busy;
    bool internal rejoin;
    uint256 public refused;

    constructor(PeopleRegistry r_) {
        r = r_;
    }

    function join(uint256 id_, uint256 c_) external payable {
        (id, c) = (id_, c_);
        r.join{value: msg.value}(sealFor(c_, id_));
    }

    function leave(uint256[] calldata s, bool rejoin_) external {
        (siblings, rejoin) = (s, rejoin_);
        r.leave(s, address(this));
    }

    function evict(uint256[] calldata s) external {
        (siblings, rejoin) = (s, false);
        r.evict(id, s);
    }

    receive() external payable {
        if (busy) return;
        busy = true;
        try r.leave(siblings, address(this)) {} catch { ++refused; }
        try r.leave(new uint256[](0), address(this)) {} catch { ++refused; }
        try r.evict(id, siblings) {} catch { ++refused; }
        try r.evict(id, new uint256[](0)) {} catch { ++refused; }
        try r.admit(id, c) {} catch { ++refused; }
        if (rejoin) r.join{value: msg.value}(sealFor(4242, id));
        busy = false;
    }
}

/// @notice No fork. The tree is rebuilt here from its definition, apart from the library under test.
contract DepositLocalTest is Test {
    uint256 internal constant DELAY = 1 hours;
    uint256 internal constant DEPOSIT = 0.002 ether;
    address internal constant BURN = 0x000000000000000000000000000000000000dEaD;
    uint256 internal constant FIELD = 21888242871839275222246405745257275088548364400416034343698204186575808495617;

    MovableBABT internal card;
    PeopleRegistry internal registry;
    HeadcountLauncher internal launcher;
    uint256[] internal leaves;
    /// The commitment under the seal each token joined with last.
    mapping(uint256 id => uint256 c) internal asked;
    uint256 internal nextSecret = 1000;
    mapping(uint256 change => uint256 root) internal rootAt;

    address internal hunter = address(0xB0B);

    function setUp() public {
        vm.warp(1_800_000_000);
        card = new MovableBABT();
        registry = new PeopleRegistry(IAccountBoundToken(address(card)), DELAY, DEPOSIT);
        // The real launcher, this test plays Flap's Portal. Three people needed, six on the list, no join window.
        launcher = HeadcountLauncher(payable(ClonesUpgradeable.clone(address(new HeadcountLauncher()))));
        launcher.initialize(
            address(this),
            registry,
            ISemaphoreVerifier(address(0)),
            address(this),
            HeadcountConfig("T", "T", "", bytes32(uint256(1)), address(0), 3, 1 ether, 0, 1 days)
        );
    }

    function launchQuoteConfig(uint8, address) external pure returns (bool, uint256) {
        return (true, 1);
    }

    function graduationFloorV2(IPortalFloor.GraduationFloorParams calldata)
        external
        pure
        returns (IPortalFloor.GraduationFloorResultV2 memory r)
    {
        r.quoteUsdWad = 2;
        r.createFloorUsdWad = 1;
    }

    function SALT_LOCK_FEE() external pure returns (uint256) {
        return 0;
    }

    function lockSalt(bytes32, uint8) external payable {}

    // ───────────── fixed ─────────────

    /// Was: somebody with one BABT copied the commitment of a chosen person in the same second (the blocks of BNB Chain
    /// come faster than one a second), was admitted first, left with the deposit and did it again. Now a copied seal
    /// opens for the victim's token only, and the commitment shows in the victim's `admit`, a whole wait too late.
    function test_deposit_fixed_copiedCommitmentKeepsNobodyOffTheList() public {
        _crowd(6);
        address victim = _person(1);
        address attacker = _person(2);
        uint256 victimId = card.tokenIdOf(victim);
        uint256 attackerId = card.tokenIdOf(attacker);
        vm.deal(attacker, DEPOSIT);
        for (uint256 round; round < 3; ++round) {
            uint256 c = ++nextSecret; // a fresh secret each time
            vm.expectEmit(address(registry));
            emit PeopleRegistry.Requested(victimId, sealFor(c, victimId), block.timestamp + DELAY); // all that shows
            _ask(victim, c);
            (bytes32 seen,) = registry.requestOf(victimId);
            assertTrue(seen != bytes32(c));
            vm.prank(attacker);
            registry.join{value: DEPOSIT}(seen); // the same second
            skip(DELAY);

            // The victim's `admit` is on its way and shows the commitment. The attacker goes in front with it.
            vm.startPrank(attacker);
            vm.expectRevert(abi.encodeWithSelector(PeopleRegistry.WrongSeal.selector, seen));
            registry.admit(attackerId, c);
            registry.join(sealFor(c, attackerId)); // opens for the attacker, after a new wait
            vm.expectRevert(abi.encodeWithSelector(PeopleRegistry.TooEarly.selector, block.timestamp + DELAY));
            registry.admit(attackerId, c);
            vm.stopPrank();
            _admit(victimId);
            assertEq(registry.commitmentOf(victimId), c);

            skip(DELAY);
            vm.expectRevert(LeafAlreadyExists.selector);
            registry.admit(attackerId, c);
            vm.prank(attacker);
            registry.leave(new uint256[](0), attacker);
            if (round != 2) _leave(victim);
        }
        launcher.open();
        assertEq(launcher.peopleOnList(), 7); // with the victim
        assertEq(registry.commitmentOf(victimId), nextSecret);
        assertEq(registry.commitmentOf(attackerId), 0);
    }

    /// Was: a copy some seconds late also won, whenever the victim was not the first to call `admit`. Now the victim may
    /// be days late, the copied seal does not open for another token.
    function test_deposit_fixed_lateAdmitDoesNotLetACopyIn() public {
        address victim = _person(1);
        address attacker = _person(2);
        _ask(victim, 555);
        uint256 victimId = card.tokenIdOf(victim);
        uint256 attackerId = card.tokenIdOf(attacker);
        (bytes32 seen,) = registry.requestOf(victimId);
        skip(2);
        vm.deal(attacker, DEPOSIT);
        vm.prank(attacker);
        registry.join{value: DEPOSIT}(seen);
        skip(3 days);
        vm.expectRevert(abi.encodeWithSelector(PeopleRegistry.WrongSeal.selector, seen));
        registry.admit(attackerId, 555);
        _admit(victimId);
        assertEq(registry.commitmentOf(victimId), 555);
        assertEq(registry.people(), 1);
    }

    /// Was: the renewer evicted the own old entry in front of the hunter and had all the money back. The hunter can
    /// still come too late, but now the renewal costs half a deposit whoever evicts.
    function test_deposit_fixed_renewerWhoEvictsTheOwnEntryLosesHalf() public {
        _crowd(5);
        address cheat = _person(1);
        _join(cheat, 111);
        uint256 oldId = card.tokenIdOf(cheat);
        card.revoke(cheat);
        address again = _person(2);
        _join(again, 222);
        launcher.open();
        assertEq(launcher.peopleOnList(), 7); // six people

        uint256[] memory s = _siblings(111);
        address third = address(0xCAFE);
        vm.prank(third);
        registry.evict(oldId, s);
        vm.prank(hunter);
        vm.expectRevert(abi.encodeWithSelector(PeopleRegistry.NotOnTheList.selector, oldId));
        registry.evict(oldId, s);
        assertEq(hunter.balance, 0);
        assertEq(third.balance, DEPOSIT / 2); // the cheat's third wallet
        assertEq(BURN.balance, DEPOSIT / 2); // gone for good
    }

    /// Was: a holder that is a contract and does not take BNB got in, but could not leave or change a stolen secret.
    function test_deposit_fixed_holderThatRefusesBnbNamesAnotherPayee() public {
        StubbornHolder h = new StubbornHolder();
        uint256 id = card.mint(address(h));
        address payee = address(0xFEE);
        vm.deal(address(this), 3 * DEPOSIT);
        // While waiting.
        h.join{value: DEPOSIT}(registry, sealFor(111, id));
        vm.expectRevert(PeopleRegistry.PaymentFailed.selector);
        h.leave(registry, new uint256[](0), address(h));
        h.leave(registry, new uint256[](0), payee);
        assertEq(payee.balance, DEPOSIT);
        // On the list.
        h.join{value: DEPOSIT}(registry, sealFor(111, id));
        skip(DELAY);
        asked[id] = 111;
        _admit(id);
        vm.expectRevert(PeopleRegistry.PaymentFailed.selector);
        h.leave(registry, new uint256[](0), address(h));
        vm.expectRevert(PeopleRegistry.ZeroAddress.selector);
        h.leave(registry, new uint256[](0), address(0));
        assertEq(registry.people(), 1);
        h.leave(registry, new uint256[](0), payee); // the only entry has no siblings
        _forget(111);
        assertEq(payee.balance, 2 * DEPOSIT);
        assertEq(registry.people(), 0);
        // Back with a new secret. The end of the token still ends the entry.
        h.join{value: DEPOSIT}(registry, sealFor(222, id));
        skip(DELAY);
        asked[id] = 222;
        _admit(id);
        assertEq(registry.commitmentOf(id), 222);
        card.revoke(address(h));
        _evict(hunter, id);
        assertEq(hunter.balance, DEPOSIT / 2);
        assertEq(registry.people(), 0);
    }

    // ───────────── findings ─────────────

    /// Every change of the tree makes prepared siblings wrong. Whoever wants to keep a stale entry over the freeze can
    /// put any waiting `admit` in front of the hunter. It delays a block at a time and does not lock anything.
    function test_deposit_finding_anyAdmitInFrontMakesEvictAndLeaveFail() public {
        _crowd(5);
        address stale = _person(1);
        _join(stale, 111);
        address goes = _person(2);
        _join(goes, 333);
        address waiting = _person(3);
        _ask(waiting, 222);
        skip(DELAY);
        uint256 id = card.tokenIdOf(stale);
        card.revoke(stale);
        uint256[] memory s = _siblings(111);
        uint256[] memory s2 = _siblings(333);
        _admit(card.tokenIdOf(waiting)); // in front
        vm.expectRevert(); // WrongSiblingNodes, or too few of them
        registry.evict(id, s);
        vm.prank(goes);
        vm.expectRevert(); // WrongSiblingNodes, or too few of them
        registry.leave(s2, goes);
        _evict(hunter, id); // with fresh siblings
        _leave(goes);
        assertEq(hunter.balance, DEPOSIT / 2);
        assertEq(goes.balance, DEPOSIT);
    }

    /// A request can be admitted by a stranger in front of `leave`, which then needs siblings. The stranger has to know
    /// the commitment, for example from an `admit` of the holder that came a second too early.
    function test_deposit_finding_strangersAdmitMakesLeaveWithoutSiblingsFail() public {
        _crowd(3);
        address h = _person(1);
        uint256 id = card.tokenIdOf(h);
        _ask(h, 111);
        skip(DELAY - 1);
        vm.prank(h);
        vm.expectRevert(abi.encodeWithSelector(PeopleRegistry.TooEarly.selector, block.timestamp + 1));
        registry.admit(id, 111);
        skip(1);
        vm.prank(address(0xBAD));
        registry.admit(id, 111);
        leaves.push(111);
        vm.prank(h);
        vm.expectRevert();
        registry.leave(new uint256[](0), h);
        _leave(h);
        assertEq(h.balance, DEPOSIT);
    }

    /// Who loses the token without cheating (Binance revokes it) cannot leave any more. Half of the deposit goes to
    /// whoever is first, half is burned.
    function test_deposit_finding_revokedByBinanceCannotLeave() public {
        address h = _person(1);
        _join(h, 111);
        uint256 id = card.tokenIdOf(h);
        card.revoke(h);
        uint256[] memory s = _siblings(111);
        vm.prank(h);
        vm.expectRevert();
        registry.leave(s, h);
        _evict(hunter, id);
        assertEq(hunter.balance, DEPOSIT / 2);
        assertEq(BURN.balance, DEPOSIT / 2);
        assertEq(h.balance, 0);
    }

    /// `_exists` reads every failure of BABT as "revoked". BABT is an upgradeable proxy: while its `ownerOf` fails,
    /// anybody empties the list and takes half of all the deposits, the rest is burned.
    function test_deposit_finding_brokenBabtEmptiesTheList() public {
        _crowd(6);
        vm.mockCallRevert(address(card), abi.encodeWithSelector(MockBABT.ownerOf.selector), "maintenance");
        for (uint256 id = 1; id <= 6; ++id) _evict(hunter, id);
        assertEq(hunter.balance, 6 * (DEPOSIT / 2));
        assertEq(BURN.balance, 6 * (DEPOSIT / 2));
        assertEq(address(registry).balance, 0);
        assertEq(registry.people(), 0);
    }

    /// With no one to spare on the list, one person can leave in front of the freeze, free of charge.
    function test_deposit_finding_leavingInFrontOfTheFreezeStopsIt() public {
        address[] memory who = _crowd(6);
        _leave(who[5]);
        vm.expectRevert(abi.encodeWithSelector(HeadcountLauncher.ListTooShort.selector, 5, 6));
        launcher.open();
        assertEq(who[5].balance, DEPOSIT);
    }

    // ───────────── sound ─────────────

    /// Only the commitment and the token that were sealed open a request. A wrong try changes nothing.
    function test_deposit_ok_onlyTheSealedCommitmentOpensTheRequest() public {
        address h = _person(1);
        address other = _person(2);
        uint256 id = card.tokenIdOf(h);
        uint256 otherId = card.tokenIdOf(other);
        assertEq(registry.sealOf(111, id), sealFor(111, id));
        _ask(h, 111);
        _ask(other, 222);
        bytes memory wrong = abi.encodeWithSelector(PeopleRegistry.WrongSeal.selector, sealFor(111, id));
        vm.expectRevert(abi.encodeWithSelector(PeopleRegistry.TooEarly.selector, block.timestamp + DELAY));
        registry.admit(id, 112);
        skip(DELAY);
        uint256[4] memory bad = [uint256(0), 112, 222, uint256(sealFor(111, id))];
        for (uint256 i; i < 4; ++i) {
            vm.expectRevert(wrong);
            registry.admit(id, bad[i]);
        }
        vm.expectRevert(abi.encodeWithSelector(PeopleRegistry.WrongSeal.selector, sealFor(222, otherId)));
        registry.admit(otherId, 111);
        assertEq(registry.people(), 0);
        _admit(id);
        _admit(otherId);
        assertEq(registry.commitmentOf(id), 111);
        assertEq(registry.commitmentOf(otherId), 222);
        _sameTree();
    }

    /// `evict` pays half and burns half, for an entry and for a request. Of an odd deposit the odd wei is burned.
    function test_deposit_ok_evictPaysHalfAndBurnsHalf() public {
        uint256[5] memory deposits = [uint256(0), 1, 2, 3, DEPOSIT + 1];
        uint256[5] memory paid = [uint256(0), 0, 1, 1, DEPOSIT / 2];
        uint256[5] memory burned = [uint256(0), 1, 1, 2, DEPOSIT / 2 + 1];
        for (uint256 i; i < 5; ++i) {
            for (uint256 admitted; admitted < 2; ++admitted) {
                PeopleRegistry r = new PeopleRegistry(IAccountBoundToken(address(card)), DELAY, deposits[i]);
                address h = _person(1);
                uint256 id = card.tokenIdOf(h);
                vm.deal(h, deposits[i]);
                vm.prank(h);
                r.join{value: deposits[i]}(sealFor(111, id));
                if (admitted == 1) {
                    skip(DELAY);
                    r.admit(id, 111);
                }
                card.revoke(h);
                uint256 had = hunter.balance;
                uint256 gone = BURN.balance;
                if (paid[i] != 0) {
                    vm.expectEmit(address(r));
                    emit PeopleRegistry.DepositPaid(id, hunter, paid[i]);
                }
                if (burned[i] != 0) {
                    vm.expectEmit(address(r));
                    emit PeopleRegistry.DepositPaid(id, BURN, burned[i]);
                }
                vm.prank(hunter);
                r.evict(id, new uint256[](0)); // the only entry has no siblings
                assertEq(hunter.balance, had + paid[i]);
                assertEq(BURN.balance, gone + burned[i]);
                assertEq(address(r).balance, 0);
                assertEq(r.people(), 0);
            }
        }
    }

    /// Asking again while waiting costs nothing. The new seal counts, the old one is dead and the wait starts anew.
    function test_deposit_ok_waitingRequestIsReplacedForFree() public {
        address h = _person(1);
        uint256 id = card.tokenIdOf(h);
        _ask(h, 111);
        skip(DELAY - 1);
        vm.deal(h, DEPOSIT);
        vm.startPrank(h);
        vm.expectRevert(abi.encodeWithSelector(PeopleRegistry.WrongDeposit.selector, 0));
        registry.join{value: DEPOSIT}(sealFor(222, id));
        uint256 from = block.timestamp + DELAY;
        vm.expectEmit(address(registry));
        emit PeopleRegistry.Requested(id, sealFor(222, id), from);
        registry.join(sealFor(222, id));
        vm.stopPrank();
        asked[id] = 222;
        (bytes32 seal, uint256 admitFrom) = registry.requestOf(id);
        assertEq(seal, sealFor(222, id));
        assertEq(admitFrom, from);
        assertEq(h.balance, DEPOSIT);
        assertEq(address(registry).balance, DEPOSIT); // one, not two

        skip(DELAY - 1); // the first request would be due
        vm.expectRevert(abi.encodeWithSelector(PeopleRegistry.TooEarly.selector, from));
        registry.admit(id, 222);
        skip(1);
        vm.expectRevert(abi.encodeWithSelector(PeopleRegistry.WrongSeal.selector, sealFor(222, id)));
        registry.admit(id, 111);
        _admit(id);
        assertEq(registry.commitmentOf(id), 222);
        _leave(h);
        assertEq(h.balance, 2 * DEPOSIT);
        assertEq(address(registry).balance, 0);
    }

    /// After the token is gone its owner cannot use `leave` in front of `evict`, with a renewed token neither.
    function test_deposit_ok_leaveWithTheNewTokenDoesNotTouchTheOldEntry() public {
        _crowd(3);
        address h = _person(1);
        _join(h, 111);
        uint256 oldId = card.tokenIdOf(h);
        card.revoke(h);
        uint256 newId = card.mint(h); // the same wallet
        uint256[] memory s = _siblings(111);
        vm.startPrank(h);
        vm.expectRevert(abi.encodeWithSelector(PeopleRegistry.NotOnTheList.selector, newId));
        registry.leave(s, h);
        vm.stopPrank();
        _ask(h, 222);
        vm.prank(h);
        registry.leave(s, h); // takes back the new request only
        assertEq(h.balance, DEPOSIT);
        assertEq(registry.commitmentOf(oldId), 111);
        _evict(hunter, oldId);
        assertEq(hunter.balance, DEPOSIT / 2);
        assertEq(address(registry).balance, 3 * DEPOSIT);
    }

    /// Request, revoke, renew, request again: two deposits in, two out (half of one burned), and only the new one is admitted.
    function test_deposit_ok_renewalWhileWaiting() public {
        address h = _person(1);
        uint256 oldId = card.tokenIdOf(h);
        _ask(h, 111);
        card.revoke(h);
        uint256 newId = card.mint(h);
        _ask(h, 111); // the same secret
        skip(DELAY);
        vm.expectRevert(abi.encodeWithSelector(PeopleRegistry.TokenGone.selector, oldId));
        registry.admit(oldId, 111);
        _admit(newId);
        vm.expectRevert(abi.encodeWithSelector(PeopleRegistry.StillValid.selector, newId));
        registry.evict(newId, new uint256[](0));
        _evict(hunter, oldId);
        assertEq(registry.commitmentOf(newId), 111);
        assertEq(registry.people(), 1);
        _leave(h);
        assertEq(hunter.balance, DEPOSIT / 2);
        assertEq(BURN.balance, DEPOSIT / 2);
        assertEq(h.balance, DEPOSIT);
        assertEq(address(registry).balance, 0);
    }

    /// Should Binance move a token to another wallet, entry and deposit go with it. No second entry, nothing locked.
    function test_deposit_ok_movedTokenKeepsOneEntry() public {
        address h = _person(1);
        _join(h, 111);
        uint256 id = card.tokenIdOf(h);
        address to = address(0xD00D);
        card.move(h, to);
        vm.deal(to, DEPOSIT);
        vm.prank(to);
        vm.expectRevert(abi.encodeWithSelector(PeopleRegistry.AlreadyJoined.selector, id));
        registry.join{value: DEPOSIT}(sealFor(222, id));
        vm.prank(h);
        vm.expectRevert();
        registry.leave(new uint256[](0), h);
        _leave(to);
        assertEq(to.balance, 2 * DEPOSIT);
        assertEq(address(registry).balance, 0);
    }

    function test_deposit_ok_reentrancyFindsNothing() public {
        _crowd(4);
        for (uint256 mode; mode < 3; ++mode) {
            uint256 snap = vm.snapshotState();
            Reenterer x = new Reenterer(registry);
            uint256 id = card.mint(address(x));
            vm.deal(address(this), DEPOSIT);
            x.join{value: DEPOSIT}(id, 111);
            asked[id] = 111;
            skip(DELAY);
            _admit(id);
            uint256[] memory s = _siblings(111);
            if (mode == 2) {
                card.revoke(address(x));
                x.evict(s);
            } else {
                x.leave(s, mode == 1); // 1: joins again while being paid
            }
            assertEq(x.refused(), 5);
            leaves[4] = 0;
            _sameTree();
            assertEq(registry.people(), 4);
            assertEq(address(x).balance, mode == 0 ? DEPOSIT : mode == 1 ? 0 : DEPOSIT / 2);
            assertEq(BURN.balance, mode == 2 ? DEPOSIT / 2 : 0);
            assertEq(address(registry).balance, (mode == 1 ? 5 : 4) * DEPOSIT);
            vm.revertToState(snap);
        }
    }

    /// A request needs far less gas to remove than an entry. Still, starving `ownerOf` leaves too little for the rest.
    function test_deposit_ok_littleGasCannotTakeALiveDeposit() public {
        _ask(_person(1), 111);
        for (uint256 g = 500; g < 200_000; g += g < 40_000 ? 50 : 1_000) {
            vm.cool(address(card));
            vm.cool(address(registry));
            vm.prank(hunter);
            (bool ok,) = address(registry).call{gas: g}(abi.encodeCall(PeopleRegistry.evict, (1, new uint256[](0))));
            assertFalse(ok);
        }
        assertEq(address(registry).balance, DEPOSIT);
    }

    /// An entry that can never be admitted does not lock its deposit.
    function test_deposit_ok_unusableCommitmentsCanBeReplacedOrTakenBack() public {
        _join(_person(9), 777);
        uint256[4] memory bad = [uint256(0), FIELD, type(uint256).max, 777];
        bytes4[4] memory why = [
            LeafCannotBeZero.selector,
            LeafGreaterThanSnarkScalarField.selector,
            LeafGreaterThanSnarkScalarField.selector,
            LeafAlreadyExists.selector
        ];
        for (uint256 i; i < 4; ++i) {
            address h = _person(20 + i);
            _ask(h, bad[i]);
            uint256 id = card.tokenIdOf(h);
            skip(DELAY);
            vm.expectRevert(why[i]); // the seal opens, the tree refuses
            registry.admit(id, bad[i]);
            if (i % 2 == 0) {
                vm.prank(h);
                registry.join(sealFor(8000 + i, id));
                asked[id] = 8000 + i;
                skip(DELAY);
                _admit(id);
                _leave(h);
            } else {
                vm.prank(h);
                registry.leave(new uint256[](0), h);
            }
            assertEq(h.balance, DEPOSIT);
        }
    }

    /// Both consumers read `snapshot` once (PeopleDataModule has the same lines, read, not run here). Leaving and coming back does not touch a frozen list.
    function test_deposit_ok_frozenListStaysFrozen() public {
        address[] memory who = _crowd(6);
        launcher.open();
        uint256 frozen = launcher.root();
        _leave(who[1]);
        _join(who[1], 999);
        assertEq(launcher.root(), frozen);
        vm.expectRevert(HeadcountLauncher.AlreadyOpen.selector);
        launcher.open();
    }

    /// Random joins, repeated joins, admits, revocations, renewals, leaves and evictions. After each step the
    /// tree is the one from the definition, and the registry holds one deposit for each entry and each request.
    function testFuzz_deposit_ok_treeAndMoneyAlwaysMatch(uint256 seed) public {
        uint256 n = 7;
        for (uint256 i; i < n; ++i) card.mint(_at(i));
        uint256 lastId = n;
        for (uint256 step; step < 60; ++step) {
            seed = uint256(keccak256(abi.encode(seed)));
            address h = _at((seed >> 8) % n);
            uint256 id = 1 + (seed >> 16) % lastId;
            uint256 op = seed % 8;
            uint256 own;
            try card.tokenIdOf(h) returns (uint256 x) {
                own = x;
            } catch {}
            if (op <= 1 && own != 0 && registry.commitmentOf(own) == 0) {
                (, uint256 from) = registry.requestOf(own);
                uint256 pay = from == 0 ? DEPOSIT : 0;
                vm.deal(h, h.balance + pay);
                vm.prank(h);
                registry.join{value: pay}(sealFor(++nextSecret, own));
                asked[own] = nextSecret;
            } else if (op <= 4) {
                skip(DELAY / 2);
                try registry.admit(id, asked[id]) {
                    leaves.push(registry.commitmentOf(id));
                } catch (bytes memory err) {
                    assertTrue(bytes4(err) != PeopleRegistry.WrongSeal.selector, "seal");
                }
            } else if (op == 5) {
                if (own != 0) card.revoke(h);
                else lastId = card.mint(h);
            } else if (op == 6) {
                (, uint256 from) = registry.requestOf(own);
                if (own != 0 && (from != 0 || registry.commitmentOf(own) != 0)) _leave(h);
            } else {
                (, uint256 from) = registry.requestOf(id);
                bool alive = _alive(id);
                if (alive) {
                    vm.expectRevert(abi.encodeWithSelector(PeopleRegistry.StillValid.selector, id));
                    registry.evict(id, new uint256[](0));
                } else if (from != 0 || registry.commitmentOf(id) != 0) {
                    _evict(hunter, id);
                }
            }
            _sameTree();
            _sameMoney(lastId);
        }
        // Everybody goes, nothing stays behind.
        for (uint256 id = 1; id <= lastId; ++id) {
            (, uint256 from) = registry.requestOf(id);
            if (from == 0 && registry.commitmentOf(id) == 0) continue;
            if (_alive(id)) _leave(card.ownerOf(id));
            else _evict(hunter, id);
        }
        assertEq(address(registry).balance, 0);
        assertEq(registry.people(), 0);
    }

    /// A page rebuilds the list of an old freeze from the contract alone, without logs. Every root there ever was, in one run.
    function testFuzz_list_everyOldListCanBeRebuilt(uint256 seed) public {
        address[] memory who = _crowd(9);
        for (uint256 i; i < 12; ++i) {
            seed = uint256(keccak256(abi.encode(seed)));
            address h = who[seed % 9];
            rootAt[registry.changes()] = _root();
            if (registry.commitmentOf(card.tokenIdOf(h)) != 0) _leave(h);
            else _join(h, ++nextSecret);
        }
        rootAt[registry.changes()] = _root();
        PeopleRegistry.Entry[] memory all = registry.entriesBetween(0, type(uint256).max);
        assertEq(registry.changes(), 21);
        for (uint256 v = 9; v <= 21; ++v) {
            uint256 n;
            while (n < all.length && all[n].joined <= v) ++n;
            uint256[] memory l = new uint256[](n);
            for (uint256 i; i < n; ++i) l[i] = all[i].left != 0 && all[i].left <= v ? 0 : all[i].commitment;
            while (l.length > 1) l = _up(l);
            assertEq(l[0], rootAt[v], "old root");
        }
    }

    function test_list_partsOfTheList() public {
        assertEq(registry.entriesBetween(0, 5).length, 0);
        _crowd(5);
        assertEq(registry.entriesBetween(0, 3).length, 3);
        assertEq(registry.entriesBetween(3, 100).length, 2);
        assertEq(registry.entriesBetween(3, 100)[0].commitment, leaves[3]);
        assertEq(registry.entriesBetween(7, 9).length, 0);
        assertEq(registry.entriesBetween(4, 2).length, 0);
    }

    /// Is the deposit worth the hunter's gas?
    function test_deposit_ok_gasOfEvict() public {
        _crowd(64);
        address h = _at(20);
        uint256 id = card.tokenIdOf(h);
        uint256 c = registry.commitmentOf(id);
        card.revoke(h);
        uint256[] memory s = _siblings(c);
        vm.cool(address(registry));
        vm.prank(hunter);
        uint256 g = gasleft();
        registry.evict(id, s);
        emit log_named_uint("evict gas without the 21000, 64 people, 6 levels", g - gasleft());
    }

    // ───────────── helpers ─────────────

    function _at(uint256 i) internal pure returns (address) {
        return address(uint160(0xC0DE5000 + i));
    }

    function _person(uint256 i) internal returns (address h) {
        h = address(uint160(0xC0DE9000 + i));
        card.mint(h);
    }

    function _crowd(uint256 n) internal returns (address[] memory who) {
        who = new address[](n);
        for (uint256 i; i < n; ++i) {
            who[i] = _at(i);
            card.mint(who[i]);
            _join(who[i], ++nextSecret);
        }
    }

    function _ask(address h, uint256 c) internal {
        uint256 id = card.tokenIdOf(h);
        asked[id] = c;
        vm.deal(h, h.balance + DEPOSIT);
        vm.prank(h);
        registry.join{value: DEPOSIT}(sealFor(c, id));
    }

    function _join(address h, uint256 c) internal {
        _ask(h, c);
        skip(DELAY);
        _admit(card.tokenIdOf(h));
    }

    function _admit(uint256 id) internal {
        registry.admit(id, asked[id]);
        leaves.push(registry.commitmentOf(id));
    }

    function _leave(address h) internal {
        uint256 c = registry.commitmentOf(card.tokenIdOf(h));
        uint256[] memory s = _siblings(c);
        uint256 before = h.balance;
        vm.prank(h);
        registry.leave(s, h);
        assertEq(h.balance, before + DEPOSIT);
        _forget(c);
    }

    function _evict(address by, uint256 id) internal {
        uint256 c = registry.commitmentOf(id);
        uint256[] memory s = _siblings(c);
        uint256 before = by.balance;
        uint256 burned = BURN.balance;
        vm.prank(by);
        registry.evict(id, s);
        assertEq(by.balance, before + DEPOSIT / 2);
        assertEq(BURN.balance, burned + DEPOSIT / 2);
        _forget(c);
    }

    function _forget(uint256 c) internal {
        if (c != 0) leaves[_indexOf(c)] = 0;
    }

    function _alive(uint256 id) internal view returns (bool) {
        try card.ownerOf(id) returns (address) {
            return true;
        } catch {
            return false;
        }
    }

    function _indexOf(uint256 c) internal view returns (uint256 i) {
        while (leaves[i] != c) ++i;
    }

    function _up(uint256[] memory l) internal pure returns (uint256[] memory r) {
        r = new uint256[]((l.length + 1) / 2);
        for (uint256 i; i < r.length; ++i) {
            r[i] = 2 * i + 1 < l.length ? PoseidonT3.hash([l[2 * i], l[2 * i + 1]]) : l[2 * i];
        }
    }

    function _siblings(uint256 c) internal view returns (uint256[] memory s) {
        s = new uint256[](0);
        if (c == 0) return s;
        uint256 i = _indexOf(c);
        for (uint256[] memory l = leaves; l.length > 1; (l, i) = (_up(l), i / 2)) {
            uint256 j = i ^ 1;
            if (j >= l.length) continue;
            uint256[] memory t = new uint256[](s.length + 1);
            for (uint256 k; k < s.length; ++k) t[k] = s[k];
            t[s.length] = l[j];
            s = t;
        }
    }

    function _root() internal view returns (uint256 root) {
        (root,,) = registry.snapshot();
    }

    function _sameTree() internal view {
        (uint256 root, uint256 depth, uint256 people) = registry.snapshot();
        uint256 d;
        uint256 n;
        uint256[] memory l = leaves;
        for (uint256 i; i < l.length; ++i) if (l[i] != 0) ++n;
        for (; l.length > 1; ++d) l = _up(l);
        assertEq(root, l.length == 0 ? 0 : l[0], "root");
        assertEq(depth, d, "depth");
        assertEq(people, n, "people");
        PeopleRegistry.Entry[] memory all = registry.entriesBetween(0, type(uint256).max);
        assertEq(all.length, leaves.length, "entries");
        for (uint256 i; i < all.length; ++i) {
            assertEq(all[i].left == 0 ? all[i].commitment : 0, leaves[i], "entry");
        }
    }

    function _sameMoney(uint256 lastId) internal view {
        uint256 owed;
        for (uint256 id = 1; id <= lastId; ++id) {
            (, uint256 from) = registry.requestOf(id);
            uint256 c = registry.commitmentOf(id);
            assertFalse(from != 0 && c != 0, "entry and request at once");
            if (from != 0 || c != 0) owed += DEPOSIT;
        }
        assertEq(address(registry).balance, owed, "money");
    }
}

/// @notice With real proofs and the live Portal on a testnet fork. Use --match-test, the older tests are inherited.
contract DepositForkTest is ReviewTestnetTest {
    /// Was: one person renewed, sat on two seats of one launch and got every deposit back afterwards. The two seats are
    /// still possible when nobody evicts the old entry in time, but half of its deposit is lost.
    function test_deposit_fixed_renewerWhoSitsTwiceLosesHalfADeposit() public {
        _joinAll();
        uint256 oldId = mock.tokenIdOf(holders[1]);
        mock.revoke(holders[1]);
        address again = address(uint160(0xC0DE3000));
        mock.mint(again);
        string memory ops = _joinAs(ALL, again, 7); // same person, new secret
        vm.warp(launcher.joinDeadline());
        launcher.open();

        uint256[] memory s = _siblings(ops, 1);
        address own = address(0xCAFE);
        uint256 before = own.balance;
        uint256 burned = BURN.balance;
        vm.prank(own);
        registry.evict(oldId, s);
        assertEq(own.balance, before + DEPOSIT / 2); // half of the old deposit
        assertEq(BURN.balance, burned + DEPOSIT / 2); // the other half
        s = _siblings(string.concat(ops, " -1"), 7);
        before = again.balance;
        vm.prank(again);
        registry.leave(s, again);
        assertEq(again.balance, before + DEPOSIT); // the new one

        Proof[] memory p =
            _prove(ops, address(launcher), _w3(0, holders[0], 1, _wallet(1), 7, _wallet(2)));
        _creatorBacks(p[0]);
        _back(_wallet(1), p[1]);
        _back(_wallet(2), p[2]);
        assertTrue(launcher.launched()); // "three people", two in fact
    }

    /// Leaving after the freeze and joining with a new secret gives no second seat.
    function test_deposit_ok_leaveAndRejoinIsStillOneSeat() public {
        _joinAll();
        vm.warp(launcher.joinDeadline());
        launcher.open();
        uint256[] memory s = _siblings(ALL, 1);
        vm.prank(holders[1]);
        registry.leave(s, holders[1]);
        string memory ops = _joinAs(string.concat(ALL, " -1"), holders[1], 7);

        Proof[] memory p = _prove(ALL, address(launcher), _w3(0, holders[0], 1, _wallet(1), 2, _wallet(3)));
        Proof[] memory q = _prove(ops, address(launcher), _w3(7, _wallet(2), 0, holders[0], 2, _wallet(3)));
        _creatorBacks(p[0]);
        _back(_wallet(1), p[1]); // the frozen list still counts the old secret
        _expectBack(HeadcountLauncher.InvalidProof.selector, _wallet(2), q[0].nullifier, q[0].points);
    }
}

interface IRealBABT is IAccountBoundToken {
    function burn() external;
}

/// @notice The real BABT on a mainnet fork, with a real holder's address.
contract DepositMainnetTest is Test {
    IRealBABT internal constant BABT = IRealBABT(0x2B09d47D550061f995A3b5C6F0Fd58005215D7c8);
    uint256 internal constant DEPOSIT = 0.002 ether;

    PeopleRegistry internal registry;
    address internal holder;
    uint256 internal id;

    function setUp() public {
        string memory rpc = vm.envOr("BSC_RPC_URL", string(""));
        if (bytes(rpc).length == 0) {
            vm.skip(true);
            return;
        }
        vm.createSelectFork(rpc);
        registry = new PeopleRegistry(BABT, 1 hours, DEPOSIT);
        while (holder == address(0)) {
            try BABT.ownerOf(++id) returns (address h) {
                if (h.code.length == 0) holder = h;
            } catch {}
        }
        vm.deal(holder, DEPOSIT);
        vm.prank(holder);
        registry.join{value: DEPOSIT}(sealFor(111, id));
    }

    function test_deposit_ok_littleGasWithTheRealBabt() public {
        vm.startPrank(address(0xB0B));
        for (uint256 g = 500; g < 200_000; g += g < 60_000 ? 100 : 2_000) {
            vm.cool(address(BABT));
            vm.cool(address(registry));
            (bool ok,) = address(registry).call{gas: g}(abi.encodeCall(PeopleRegistry.evict, (id, new uint256[](0))));
            assertFalse(ok);
        }
        assertEq(address(registry).balance, DEPOSIT);
    }

    /// The holder can burn the token without Binance and evict the own entry from another wallet right away. Was: with
    /// the whole deposit back. Now half of it is lost.
    function test_deposit_fixed_holderWhoBurnsTheTokenLosesHalf() public {
        skip(1 hours);
        registry.admit(id, 111);
        vm.prank(holder);
        BABT.burn();
        address other = address(0xCAFE0001);
        uint256 before = other.balance;
        address burn = 0x000000000000000000000000000000000000dEaD;
        uint256 burned = burn.balance;
        vm.prank(other);
        registry.evict(id, new uint256[](0)); // the only entry has no siblings
        assertEq(other.balance, before + DEPOSIT / 2);
        assertEq(burn.balance, burned + DEPOSIT / 2);
        assertEq(registry.people(), 0);
    }
}
