// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {Vm} from "forge-std/Vm.sol";
import {ClonesUpgradeable} from "@openzeppelin-contracts-upgradeable/proxy/ClonesUpgradeable.sol";
import {ForkAddresses} from "test/ForkAddresses.sol";
import {HeadcountTest, MockBABT, Proof, IERC20Like, IOwned, sealFor} from "test/Headcount.t.sol";
import {LeafAlreadyExists} from "@zk-kit/lean-imt.sol/InternalLeanIMT.sol";
import {IAccountBoundToken, PeopleRegistry} from "src/PeopleRegistry.sol";
import {HeadcountLauncher, HeadcountConfig} from "src/HeadcountLauncher.sol";
import {IPortal} from "src/flap/IPortal.sol";

interface IRouter {
    function factory() external view returns (address);
    function swapExactETHForTokensSupportingFeeOnTransferTokens(uint256, address[] calldata, address, uint256)
        external
        payable;
    function swapExactTokensForETHSupportingFeeOnTransferTokens(
        uint256,
        uint256,
        address[] calldata,
        address,
        uint256
    ) external;
}

interface IPairFactory {
    function createPair(address, address) external returns (address);
}

interface IWBNB {
    function deposit() external payable;
    function transfer(address, uint256) external returns (bool);
    function approve(address, uint256) external returns (bool);
}

/// @dev A creator that is a contract and does not take BNB.
contract NoBnbCreator {
    function create(address portal, address factory, uint256 fee, bytes calldata data) external returns (address) {
        (bool ok, bytes memory r) =
            portal.call{value: fee}(abi.encodeWithSignature("newLauncher(address,bytes)", factory, data));
        require(ok, "create");
        return abi.decode(r, (address));
    }

    function seat(HeadcountLauncher l, uint256 value, Proof calldata p) external {
        l.backAsCreator{value: value}(p.nullifier, p.points);
    }
}

/// @notice Review of Dec 22, 2026. `test_fixed_*` guard the five problems it found.
///         `test_ok_*` are attacks that did not work, or facts about the live Portal.
contract ReviewTestnetTest is HeadcountTest {
    MockBABT internal mock;
    uint256 internal saltFrom = 1 << 128;

    string internal constant JS =
        "import{Identity}from'@semaphore-protocol/identity';import{Group}from'@semaphore-protocol/group';import{generateProof}from'@semaphore-protocol/proof';import{encodeAbiParameters as e,parseAbiParameters as t}from'viem';"
        "const[mode,ops,...r]=process.argv.slice(1);const P=i=>new Identity('person-'+i);const g=new Group();"
        "for(const o of ops.split(' ').filter(Boolean)){const c=P(o.slice(1)).commitment;if(o[0]=='+')g.addMember(c);else g.removeMember(g.indexOf(c));}"
        "let out;if(mode=='commitment')out=e(t('uint256'),[P(r[0]).commitment]);"
        "if(mode=='root')out=e(t('uint256,uint256'),[g.root,BigInt(g.depth)]);"
        "if(mode=='siblings')out=e(t('uint256[]'),[g.generateMerkleProof(g.indexOf(P(r[0]).commitment)).siblings.map(BigInt)]);"
        "if(mode=='proofs'){const ps=[];for(const w of r.slice(1)){const[i,a]=w.split(':');const p=await generateProof(P(i),g,BigInt(a),BigInt(r[0]),g.depth);ps.push([BigInt(p.nullifier),p.points.map(BigInt)]);}"
        "out=e(t('(uint256,uint256[8])[]'),[ps]);}process.stdout.write(out);process.exit(0)";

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

    // ───────────── one person, one ticket ─────────────

    /// Was: the second join and open() fit into one block. Now a newcomer waits, so the old entry can be evicted.
    function test_fixed_renewedTokenHasToWait() public {
        _joinAll();
        uint256 oldId = mock.tokenIdOf(holders[1]);
        vm.warp(launcher.joinDeadline() - 1);
        mock.revoke(holders[1]);
        address again = address(uint160(0xC0DE3000));
        uint256 newId = mock.mint(again);
        vm.deal(again, DEPOSIT);
        vm.prank(again);
        registry.join{value: DEPOSIT}(sealFor(777, newId));
        skip(1);
        vm.expectRevert(abi.encodeWithSelector(PeopleRegistry.TooEarly.selector, block.timestamp - 1 + ADMIT_DELAY));
        registry.admit(newId, 777);

        address hunter = address(0xB0B);
        uint256[] memory s = _siblings(ALL, 1);
        uint256 burned = BURN.balance;
        vm.prank(hunter);
        registry.evict(oldId, s);
        assertEq(hunter.balance, DEPOSIT / 2); // paid by the person who renewed
        assertEq(BURN.balance, burned + DEPOSIT / 2); // who loses the other half too
        vm.expectRevert(abi.encodeWithSelector(HeadcountLauncher.ListTooShort.selector, 5, 2 * PEOPLE));
        launcher.open();
        skip(ADMIT_DELAY);
        registry.admit(newId, 777);
        launcher.open();
        assertEq(launcher.peopleOnList(), ON_LIST);
    }

    function test_fixed_tokenRevokedWhileWaitingIsNotAdmitted() public {
        uint256 id = mock.tokenIdOf(holders[1]);
        vm.deal(holders[1], DEPOSIT);
        vm.prank(holders[1]);
        registry.join{value: DEPOSIT}(sealFor(commitments[1], id));
        mock.revoke(holders[1]);
        skip(ADMIT_DELAY);
        vm.expectRevert(abi.encodeWithSelector(PeopleRegistry.TokenGone.selector, id));
        registry.admit(id, commitments[1]);
        address hunter = address(0xB0B);
        uint256 burned = BURN.balance;
        vm.startPrank(hunter);
        registry.evict(id, new uint256[](0));
        assertEq(hunter.balance, DEPOSIT / 2);
        assertEq(BURN.balance, burned + DEPOSIT / 2);
        vm.expectRevert(abi.encodeWithSelector(PeopleRegistry.NotOnTheList.selector, id));
        registry.evict(id, new uint256[](0));
        vm.stopPrank();
    }

    // ───────────── the freeze ─────────────

    /// The first block in which the list has exactly `people` entries, any outsider can freeze it. The launch then
    /// needs every single person on the global list, and a launch proves that every one of them backed it.
    function test_fixed_outsiderCannotFreezeAListWithNobodyToSpare() public {
        vm.warp(launcher.joinDeadline() + 1);
        _join(0);
        _join(1);
        _join(2);
        vm.prank(address(0xBAD));
        vm.expectRevert(abi.encodeWithSelector(HeadcountLauncher.ListTooShort.selector, 3, 2 * PEOPLE));
        launcher.open();
    }

    // ───────────── creation accepts launches that can never happen ─────────────

    function test_fixed_ticketBelowFlapsFloorIsRefusedAtCreation() public {
        HeadcountConfig memory c = _config();
        c.ticket = 0.01 ether;
        assertEq(address(_tryCreate(c)), address(0));
        c.ticket = uint256(2.5 ether) / PEOPLE + 1; // Flap's floor itself, without the 10% we keep spare
        assertEq(address(_tryCreate(c)), address(0));
        c.ticket = uint256(2.76 ether) / PEOPLE;
        assertTrue(address(_tryCreate(c)) != address(0));
    }

    function test_fixed_quoteThatFlapDoesNotAcceptIsRefused() public {
        HeadcountConfig memory c = _config();
        c.quoteToken = a.wbnb;
        assertEq(address(_tryCreate(c)), address(0));
    }

    /// Flap raises the price floor after creation: the last ticket fails, everybody gets the money back.
    function test_ok_refundsWhenThePortalRefusesTheLastTicket() public {
        vm.mockCallRevert(a.portal, abi.encodeWithSelector(IPortal.launchTaxTokenV2.selector), "refused");
        (bool ok,) = _runToTheLastTicket(launcher);
        assertFalse(ok);
        _refundsWork(launcher);
    }

    function test_ok_wrongSaltIsRefusedAtCreation() public {
        HeadcountConfig memory c = _config();
        c.salt = bytes32(uint256(12345));
        assertEq(address(_tryCreate(c)), address(0));
    }

    function test_fixed_windowsHaveALimit() public {
        HeadcountConfig memory c = _config();
        c.backSeconds = 30 days + 1;
        assertEq(address(_tryCreate(c)), address(0));
        c.backSeconds = 30 days;
        c.joinSeconds = 30 days + 1;
        assertEq(address(_tryCreate(c)), address(0));
        c.joinSeconds = 30 days;
        assertTrue(address(_tryCreate(c)) != address(0));
    }

    function test_ok_longNamesStillLaunch() public {
        uint256[4] memory len = [uint256(0), 32, 64, 65];
        for (uint256 i; i < 4; ++i) {
            HeadcountConfig memory c = _config();
            c.name = _long(len[i]);
            c.symbol = i == 0 ? "" : "HEADS";
            uint256 snap = vm.snapshotState();
            vm.recordLogs();
            HeadcountLauncher l = _tryCreate(c);
            emit log_named_uint("name bytes", len[i]);
            if (address(l) == address(0)) {
                assertEq(len[i], 65);
                continue;
            }
            _logDescription(l);
            (bool ok, bytes memory err) = _runToTheLastTicket(l);
            emit log_named_string("  launch", ok ? "ok" : vm.toString(err));
            assertTrue(ok && len[i] <= 64);
            vm.revertToState(snap);
        }
    }

    // ───────────── creator ─────────────

    /// newLauncher can be copied from the mempool. The copy still takes the token's salt, so the creator has to try
    /// again with another one, but nobody is led to the thief's launcher.
    function test_fixed_copiedCreationLandsAtAnotherAddress() public {
        HeadcountConfig memory c = _config();
        address predicted = factory.predictLauncher(holders[0], c.salt);
        address thief = address(0xBAD);
        vm.deal(thief, 1 ether);
        uint256 fee = portal.SALT_LOCK_FEE();
        vm.prank(thief);
        portal.newLauncher{value: fee}(address(factory), abi.encode(c));
        vm.deal(holders[0], 1 ether);
        vm.prank(holders[0]);
        (bool ok,) = address(portal).call{value: fee}(
            abi.encodeWithSignature("newLauncher(address,bytes)", address(factory), abi.encode(c))
        );
        emit log_named_string("creator's own transaction", ok ? "ok" : "reverted");
        assertFalse(ok);
        assertEq(predicted.code.length, 0);
    }

    function test_ok_contractCreatorWithoutReceive() public {
        NoBnbCreator nb = new NoBnbCreator();
        vm.deal(address(nb), 10 ether);
        HeadcountConfig memory c = _config();
        HeadcountLauncher l =
            HeadcountLauncher(nb.create(address(portal), address(factory), portal.SALT_LOCK_FEE(), abi.encode(c)));
        _joinAll();
        vm.warp(l.joinDeadline());
        l.open();
        Proof[] memory p = _prove(ALL, address(l), _w3(0, address(nb), 1, _wallet(1), 2, _wallet(2)));
        nb.seat(l, TICKET, p[0]);
        uint256 snap = vm.snapshotState();
        vm.warp(l.backDeadline());
        uint256 had = address(nb).balance;
        l.refund(address(nb)); // forced, the contract would reject a plain transfer
        assertEq(address(nb).balance, had + TICKET);
        vm.revertToState(snap);
        vm.startPrank(payer);
        l.back{value: TICKET}(_wallet(1), p[1].nullifier, p[1].points);
        l.back{value: TICKET}(_wallet(2), p[2].nullifier, p[2].points);
        vm.stopPrank();
        assertTrue(l.launched());
        l.claim(_wallet(1));
        l.claim(address(nb));
        _tradeALot(l);
        emit log_named_uint("creator WBNB after trades", IERC20Like(a.wbnb).balanceOf(address(nb)));
        emit log_named_uint("creator BNB after trades", address(nb).balance);
    }

    // ───────────── the last ticket ─────────────

    /// The token address is known from the salt, so the pair can exist and hold WBNB before the launch.
    function test_ok_pairCreatedAndFundedBeforeTheLaunch() public {
        address t = ClonesUpgradeable.predictDeterministicAddress(a.tokenImpl, launcher.launchSalt(), a.portal);
        address pair = IPairFactory(IRouter(a.v2Router).factory()).createPair(t, a.wbnb);
        IWBNB(a.wbnb).deposit{value: 1 ether}();
        IWBNB(a.wbnb).transfer(pair, 0.3 ether);
        (bool synced,) = pair.call(abi.encodeWithSignature("sync()"));
        emit log_named_string("sync before the token exists", synced ? "ok" : "reverts");
        vm.deal(address(launcher), 7); // BNB forced in
        (bool ok, bytes memory err) = _runToTheLastTicket(launcher);
        if (!ok) emit log_named_bytes("reverted with", err);
        assertTrue(ok, "launch blocked by a funded pair");
        emit log_named_string("pool is that pair", launcher.pool() == pair ? "yes" : "no");
    }

    function test_ok_gasOfTheLastTicket() public {
        (bool ok,) = _runToTheLastTicket(launcher);
        assertTrue(ok);
        emit log_named_uint("gas of the last ticket", lastGas);
        assertLt(lastGas, 16_000_000);
    }

    /// On the testnet fork this combination does not stop a launch. Refunds after a Portal revert are covered by
    /// test_ok_refundsWhenThePortalRefusesTheLastTicket.
    function test_ok_flapDisablesFactoryAndPauses() public {
        address flap = IOwned(a.proxyAdmin).owner();
        vm.startPrank(flap);
        portal.setLauncherFactoryMultiplier(address(factory), 10_000, false);
        portal.setCreationPaused(true);
        vm.stopPrank();
        emit log_named_uint("feature flags", portal.featureFlags());
        (bool ok, bytes memory err) = _runToTheLastTicket(launcher);
        emit log_named_string("launch", ok ? "ok" : vm.toString(err));
        if (!ok) _refundsWork(launcher);
    }

    /// Reference for test_ok_contractCreatorWithoutReceive.
    function test_ok_tradesWithAnOrdinaryCreator() public {
        (bool ok,) = _runToTheLastTicket(launcher);
        assertTrue(ok);
        uint256 before = holders[0].balance;
        launcher.claim(_wallet(1));
        _tradeALot(launcher);
        emit log_named_uint("creator BNB earned", holders[0].balance - before);
        emit log_named_uint("creator WBNB earned", IERC20Like(a.wbnb).balanceOf(holders[0]));
    }

    // ───────────── the tree ─────────────

    function test_ok_treeMatchesSemaphoreAfterRemovalsAndProofsStillPass() public {
        address[] memory who = new address[](11);
        for (uint256 i; i < 11; ++i) {
            who[i] = i < ON_LIST ? holders[i] : address(uint160(0xC0DE4000 + i));
            if (i >= ON_LIST) mock.mint(who[i]);
        }
        string memory ops;
        for (uint256 i; i < 7; ++i) ops = _joinAs(ops, who[i], i);
        ops = _evict(ops, who[6], 6); // last leaf, no sibling at level 0
        ops = _evict(ops, who[2], 2);
        ops = _evict(ops, who[3], 3); // its sibling is already empty
        ops = _joinAs(ops, who[7], 7); // sits next to the emptied last leaf
        ops = _joinAs(ops, who[8], 8); // depth 3 to 4
        ops = _evict(ops, who[8], 8);
        ops = _joinAs(ops, who[9], 9);
        ops = _joinAs(ops, who[10], 10);
        assertEq(registry.people(), 7);

        vm.warp(launcher.joinDeadline());
        launcher.open();
        Proof[] memory p = _prove(ops, address(launcher), _w3(0, holders[0], 7, _wallet(1), 1, _wallet(2)));
        _creatorBacks(p[0]);
        _back(_wallet(1), p[1]);
        _back(_wallet(2), p[2]);
        assertTrue(launcher.launched());
    }

    /// Little gas must not make a valid token look revoked.
    function test_ok_evictWithLittleGasCannotRemoveAValidEntry() public {
        _joinAll();
        uint256 id = mock.tokenIdOf(holders[1]);
        bytes memory data = abi.encodeCall(PeopleRegistry.evict, (id, _siblings(ALL, 1)));
        for (uint256 g = 3_000; g < 400_000; g += g < 30_000 ? 100 : 5_000) {
            (bool ok,) = address(registry).call{gas: g}(data);
            assertFalse(ok);
        }
        assertEq(registry.people(), ON_LIST);
    }

    /// The seal hides the commitment while it waits. A member who learned it earlier some other way, say from a node
    /// that was asked for `sealOf`, can still spend the own seat on it. That delays the owner by one wait, no more.
    function test_ok_copiedCommitmentOnlyDelaysTheJoin() public {
        uint256 id = mock.tokenIdOf(holders[1]);
        vm.deal(holders[1], DEPOSIT);
        vm.prank(holders[1]);
        registry.join{value: DEPOSIT}(sealFor(commitments[1], id));
        _joinFrom(holders[4], commitments[1]);
        vm.expectRevert(LeafAlreadyExists.selector);
        registry.admit(id, commitments[1]);
        vm.prank(holders[1]);
        registry.join(sealFor(commitments[3], id)); // no second deposit
        skip(ADMIT_DELAY);
        registry.admit(id, commitments[3]);
        assertEq(registry.people(), 2);
    }

    /// The point (-A, -B, C) is another valid proof for the same statement. The nullifier stays the same.
    function test_ok_malleatedProofIsTheSameTicket() public {
        Proof[] memory p = _openWithProofs();
        _creatorBacks(p[0]);
        _back(_wallet(1), p[1]);
        uint256 q = 21888242871839275222246405745257275088696311157297823662689037894645226208583;
        uint256[8] memory m = p[2].points;
        m[1] = q - m[1];
        m[4] = q - m[4];
        m[5] = q - m[5];
        uint256 snap = vm.snapshotState();
        vm.prank(payer);
        launcher.back{value: TICKET}(_wallet(2), p[2].nullifier, m); // valid
        vm.revertToState(snap);
        m = p[1].points;
        m[1] = q - m[1];
        m[4] = q - m[4];
        m[5] = q - m[5];
        _expectBack(HeadcountLauncher.AlreadyBacked.selector, _wallet(1), p[1].nullifier, m);
    }

    // ───────────── helpers ─────────────

    string internal constant ALL = "+0 +1 +2 +3 +4 +5";
    uint256 internal lastGas;

    function _config() internal returns (HeadcountConfig memory c) {
        c = HeadcountConfig("Review", "REV", "", _salt(), address(0), PEOPLE, TICKET, 1 days, 3 days);
    }

    function _tryCreate(HeadcountConfig memory c) internal returns (HeadcountLauncher) {
        uint256 fee = portal.SALT_LOCK_FEE();
        vm.deal(holders[0], 100 ether);
        vm.prank(holders[0]);
        (bool ok, bytes memory r) = address(portal).call{value: fee}(
            abi.encodeWithSignature("newLauncher(address,bytes)", address(factory), abi.encode(c))
        );
        if (!ok) {
            emit log_named_bytes("creation reverted with", r);
            return HeadcountLauncher(address(0));
        }
        return HeadcountLauncher(abi.decode(r, (address)));
    }

    function _joinAll() internal {
        for (uint256 i; i < ON_LIST; ++i) _join(i);
    }

    function _runToTheLastTicket(HeadcountLauncher l) internal returns (bool ok, bytes memory err) {
        _joinAll();
        vm.warp(l.joinDeadline());
        l.open();
        Proof[] memory p = _prove(ALL, address(l), _w3(0, holders[0], 1, _wallet(1), 2, _wallet(2)));
        uint256 t = l.ticket();
        vm.prank(holders[0]);
        l.backAsCreator{value: t}(p[0].nullifier, p[0].points);
        vm.prank(payer);
        l.back{value: t}(_wallet(1), p[1].nullifier, p[1].points);
        bytes memory data = abi.encodeCall(HeadcountLauncher.back, (_wallet(2), p[2].nullifier, p[2].points));
        vm.prank(payer);
        uint256 g = gasleft();
        (ok, err) = address(l).call{value: t}(data);
        lastGas = g - gasleft();
    }

    function _refundsWork(HeadcountLauncher l) internal {
        vm.warp(l.backDeadline());
        uint256 before = holders[0].balance;
        l.refund(_wallet(1));
        l.refund(holders[0]);
        assertEq(_wallet(1).balance, l.ticket());
        assertEq(holders[0].balance, before + l.ticket());
        assertEq(address(l).balance, 0);
    }

    function _tradeALot(HeadcountLauncher l) internal {
        address t = l.token();
        address[] memory buy = new address[](2);
        (buy[0], buy[1]) = (a.wbnb, t);
        address[] memory sell = new address[](2);
        (sell[0], sell[1]) = (t, a.wbnb);
        vm.startPrank(payer);
        IWBNB(t).approve(a.v2Router, type(uint256).max);
        for (uint256 i; i < 5; ++i) {
            vm.warp(block.timestamp + 1 days);
            vm.roll(block.number + 1000);
            IRouter(a.v2Router).swapExactETHForTokensSupportingFeeOnTransferTokens{value: 5 ether}(
                0, buy, payer, block.timestamp
            );
            IRouter(a.v2Router).swapExactTokensForETHSupportingFeeOnTransferTokens(
                IERC20Like(t).balanceOf(payer), 0, sell, payer, block.timestamp
            );
        }
        vm.stopPrank();
        // The tax waits in Flap's processor until somebody dispatches it.
        (, bytes memory r) = t.call(abi.encodeWithSignature("taxProcessor()"));
        (bool ok, bytes memory err) = abi.decode(r, (address)).call(abi.encodeWithSignature("dispatch()"));
        emit log_named_string("dispatch", ok ? "ok" : vm.toString(err));
    }

    function _logDescription(HeadcountLauncher l) internal {
        Vm.Log[] memory logs = vm.getRecordedLogs();
        uint256 biggest;
        for (uint256 i; i < logs.length; ++i) {
            if (logs[i].emitter == a.portal && logs[i].data.length > biggest) biggest = logs[i].data.length;
        }
        uint256 g = gasleft();
        string memory d = l.description();
        emit log_named_uint("  description gas, warm", g - gasleft());
        emit log_named_uint("  description bytes", bytes(d).length);
        emit log_named_uint("  largest Portal event at creation, bytes", biggest);
    }

    function _long(uint256 n) internal pure returns (string memory) {
        bytes memory b = new bytes(n);
        for (uint256 i; i < n; ++i) b[i] = "a";
        return string(b);
    }

    function _joinAs(string memory ops, address who, uint256 person) internal returns (string memory) {
        uint256 c = abi.decode(_js("commitment", "", _s1(vm.toString(person))), (uint256));
        _joinFrom(who, c);
        return _sameRoot(string.concat(ops, " +", vm.toString(person)));
    }

    function _evict(string memory ops, address who, uint256 person) internal returns (string memory) {
        uint256 id = mock.tokenIdOf(who);
        mock.revoke(who);
        registry.evict(id, _siblings(ops, person));
        return _sameRoot(string.concat(ops, " -", vm.toString(person)));
    }

    function _sameRoot(string memory ops) internal returns (string memory) {
        (uint256 r, uint256 d) = abi.decode(_js("root", ops, new string[](0)), (uint256, uint256));
        (uint256 root, uint256 depth,) = registry.snapshot();
        assertEq(root, r, ops);
        assertEq(depth, d, ops);
        return ops;
    }

    function _siblings(string memory ops, uint256 person) internal returns (uint256[] memory) {
        return abi.decode(_js("siblings", ops, _s1(vm.toString(person))), (uint256[]));
    }

    function _prove(string memory ops, address scope, string[] memory who) internal returns (Proof[] memory) {
        string[] memory r = new string[](who.length + 1);
        r[0] = vm.toString(scope);
        for (uint256 i; i < who.length; ++i) r[i + 1] = who[i];
        return abi.decode(_js("proofs", ops, r), (Proof[]));
    }

    function _w3(uint256 i, address x, uint256 j, address y, uint256 k, address z)
        internal
        pure
        returns (string[] memory w)
    {
        w = new string[](3);
        w[0] = string.concat(vm.toString(i), ":", vm.toString(x));
        w[1] = string.concat(vm.toString(j), ":", vm.toString(y));
        w[2] = string.concat(vm.toString(k), ":", vm.toString(z));
    }

    function _s1(string memory s) internal pure returns (string[] memory r) {
        r = new string[](1);
        r[0] = s;
    }

    function _js(string memory mode, string memory ops, string[] memory rest) internal returns (bytes memory) {
        string[] memory cmd = new string[](6 + rest.length);
        cmd[0] = "node";
        cmd[1] = "--input-type=module";
        cmd[2] = "-e";
        cmd[3] = JS;
        cmd[4] = mode;
        cmd[5] = ops;
        for (uint256 i; i < rest.length; ++i) cmd[6 + i] = rest[i];
        return vm.ffi(cmd);
    }

    function _salt() internal returns (bytes32 salt) {
        for (uint256 i = saltFrom;; ++i) {
            salt = keccak256(abi.encode(i));
            if (uint16(uint160(ClonesUpgradeable.predictDeterministicAddress(a.tokenImpl, salt, a.portal))) == 0x7777) {
                saltFrom = i + 1;
                return salt;
            }
        }
    }
}
