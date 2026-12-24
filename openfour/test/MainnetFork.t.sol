// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

// Our preset in OpenFour's official Core, with real holders of Binance's BABT, on a local fork of BNB Chain's main
// network. Nothing is sent to any network. The node must keep old state, without the variable the tests are skipped.
//
//   BSC_ARCHIVE_RPC_URL=https://bsc-mainnet.public.blastapi.io FOUNDRY_PROFILE=openfour npx forge test --threads 1 --match-contract MainnetForkTest

import {Test} from "forge-std/Test.sol";
import {SemaphoreVerifier} from "@semaphore-protocol/contracts/base/SemaphoreVerifier.sol";
import {PeopleRegistry, IAccountBoundToken} from "src/PeopleRegistry.sol";
import {OpenFourTypes} from "@openfour/libraries/OpenFourTypes.sol";
import {IOpenFourCore} from "@openfour/interfaces/IOpenFourCore.sol";
import {IOpenFourRegistry} from "@openfour/interfaces/IOpenFourRegistry.sol";
import {IOpenFourPresetValidator} from "@openfour/interfaces/IOpenFourPresetValidator.sol";
import {IOpenFourVault} from "@openfour/interfaces/IOpenFourVault.sol";
import {IPeopleRegistry, ISemaphoreVerifier} from "@openfour/interfaces/IPeople.sol";
import {PeopleDataModule} from "@openfour/modules/data/PeopleDataModule.sol";
import {PeopleTradeModule} from "@openfour/modules/trade/PeopleTradeModule.sol";
import {PeoplePresetValidator} from "@openfour/validators/PeoplePresetValidator.sol";

/// @dev What only OpenFour may call: its Registry and Core have the same owner, a Safe that needs three signatures.
interface IOpenFourAdmin {
    function owner() external view returns (address);
    function signer() external view returns (address);
    function setSigner(address) external;
    function upsertModule(bytes32 key, address impl, uint8 kind, OpenFourTypes.ModuleMetadata calldata m, bool active) external;
    function upsertPreset(OpenFourTypes.Preset calldata p) external;
}

interface IToken {
    function balanceOf(address) external view returns (uint256);
    function approve(address, uint256) external returns (bool);
    function transfer(address, uint256) external returns (bool);
    function customData() external view returns (address);
    function vault() external view returns (address);
}

interface IPancakeFactory {
    function getPair(address, address) external view returns (address);
}

contract MainnetForkTest is Test {
    struct Proof {
        uint256 nullifier;
        uint256[8] points;
    }

    uint256 internal constant BLOCK = 141230000; // Dec 24, 2026, 14:08:32 UTC

    // OpenFour's integration guide, "2. Address Discovery":
    // https://github.com/four-meme-community/openfour-docs/blob/079a45e9c3358c9f357c84f336c7d915c9f0e9fc/docs/integration-guide.md#2-address-discovery
    IOpenFourCore internal constant CORE = IOpenFourCore(0xebe7b6C1089D9F72aD07f34E36d898e44E5e27f3);
    IOpenFourRegistry internal constant REGISTRY = IOpenFourRegistry(0x912CEf0C3aE9Ab6eB3Ec87cab69371cFb317Ab94);
    // The code behind Core's proxy at BLOCK, there since block 139870912 (Dec 17, 2026). Read from the chain.
    address internal constant CORE_CODE = 0x7EEfCa3BBE5a91eb3551ec3B64432e6b21EF9F75;
    bytes32 internal constant IMPLEMENTATION_SLOT = bytes32(uint256(keccak256("eip1967.proxy.implementation")) - 1);
    // "Bonding V1" in getPresetIds() of that Registry.
    uint256 internal constant BONDING = 1778027615722;
    // Binance's own page, table "Mainnet": https://developers.binance.com/docs/babt/apis-spec
    IAccountBoundToken internal constant BABT = IAccountBoundToken(0x2B09d47D550061f995A3b5C6F0Fd58005215D7c8);
    // https://developer.pancakeswap.finance/contracts/v2/addresses
    IPancakeFactory internal constant PANCAKE = IPancakeFactory(0xcA143Ce32Fe78f1f7019d7d551a6402fC5350c73);

    uint256 internal constant PEOPLE = 3;
    uint256 internal constant ON_LIST = 6;
    uint256 internal constant SALE = 800_000_000 ether;
    uint256 internal constant RAISE = 18 ether; // OpenFour's default for BNB
    uint256 internal constant PRESET = 77001;
    uint256 internal constant OUR_SIGNER = 0xA11CE;

    address internal officialSigner;
    address[] internal holders;
    PeopleRegistry internal list;
    IToken internal token;
    PeopleDataModule internal seats;
    IOpenFourVault internal vault;

    function setUp() public {
        string memory rpc = vm.envOr("BSC_ARCHIVE_RPC_URL", string(""));
        if (bytes(rpc).length == 0) {
            vm.skip(true);
            return;
        }
        vm.createSelectFork(rpc, BLOCK);
        assertEq(block.chainid, 56);
        assertEq(REGISTRY.openFourCore(), address(CORE));
        assertEq(address(uint160(uint256(vm.load(address(CORE), IMPLEMENTATION_SLOT)))), CORE_CODE);
        assertGt(CORE_CODE.code.length, 0);
        officialSigner = IOpenFourAdmin(address(CORE)).signer();
        list = new PeopleRegistry(BABT, 1 hours, 0.002 ether);
        _register();
    }

    /// The whole way: join, create, freeze, buy, be refused, sell, sell out, move to PancakeSwap.
    function test_realPeopleThroughTheOfficialCore() public {
        // 1. A token through the official Core.
        address creator = _wallet(0);
        token = IToken(_create(creator));
        seats = PeopleDataModule(token.customData());
        vault = IOpenFourVault(token.vault());
        assertEq(seats.fourCore(), address(CORE));
        assertEq(vault.remainingForSale(), SALE);

        // 2. The first six wallets that hold a BABT join the list. A wallet without one cannot.
        uint256[] memory commitments = abi.decode(_prove("commitments", ""), (uint256[]));
        uint256[] memory ids = _joinRealHolders(commitments);
        address nobody = makeAddr("no BABT");
        vm.deal(nobody, 1 ether);
        vm.prank(nobody);
        vm.expectRevert("The wallet has not attested any SBT"); // Binance's own answer
        list.join{value: 0.002 ether}(bytes32(uint256(1)));
        skip(1 hours);
        for (uint256 i; i < ON_LIST; ++i) list.admit(ids[i], commitments[i]);
        assertEq(list.people(), ON_LIST);

        // Persons 0, 1 and 2, each in a new wallet, and person 1 once more in a second one.
        Proof[] memory p = _proofs(creator);

        // 3. Nobody buys before the list is frozen.
        _refused(creator, _bytes(p[0]), abi.encodeWithSelector(PeopleDataModule.PeopleNotFrozen.selector, seats.joinDeadline()));
        skip(1 days);
        seats.freeze();
        assertEq(seats.peopleOnList(), ON_LIST);
        uint256 cap = seats.cap();

        // 4. The creator, then a person with a valid proof.
        _buy(creator, 1000 ether, p[0]);
        address buyer = _wallet(1);
        _buy(buyer, 1_000_000 ether, p[1]);
        assertEq(token.balanceOf(buyer), 1_000_000 ether);
        assertEq(seats.people(), 2);

        // 5. The same person from another wallet, a listed BABT holder without a proof, and a copied proof.
        _refused(_wallet(3), _bytes(p[3]), abi.encodeWithSelector(PeopleDataModule.PeopleAlreadySeated.selector, p[1].nullifier));
        _refused(holders[2], "", abi.encodeWithSelector(PeopleDataModule.PeopleProofMissing.selector));
        _refused(_wallet(4), _bytes(p[2]), abi.encodeWithSelector(PeopleDataModule.PeopleInvalidProof.selector));
        assertEq(seats.people(), 2);

        // 6. Selling needs no proof, pays BNB and makes room in the seat.
        uint256 before = buyer.balance;
        vm.startPrank(buyer);
        token.approve(address(CORE), 400_000 ether);
        CORE.sell(address(token), 400_000 ether, 0, 0, "");
        vm.stopPrank();
        assertGt(buyer.balance, before);
        assertEq(token.balanceOf(buyer), 600_000 ether);
        assertEq(seats.held(buyer), 600_000 ether);

        // 7. Nobody gets more than a seat: too much at once is refused, a big budget stops at the edge.
        assertEq(_answer(buyer, cap, ""), abi.encodeWithSignature("CoreErrTradeMax()"));
        vm.deal(creator, 50 ether);
        vm.prank(creator);
        CORE.buyByBudget{value: 50 ether}(address(token), 50 ether, 0, 0, "");
        assertLe(token.balanceOf(creator), cap);
        assertApproxEqRel(token.balanceOf(creator), cap, 0.0001e18);

        // 8. Two full seats cannot sell the token out. The third person can.
        Proof memory none;
        if (token.balanceOf(creator) < cap) _buy(creator, cap - token.balanceOf(creator), none);
        _buy(buyer, cap - 600_000 ether, none);
        _refused(buyer, "", abi.encodeWithSelector(PeopleDataModule.PeopleSeatFull.selector, buyer, cap));
        assertEq(vault.remainingForSale(), SALE - 2 * cap);
        assertEq(uint8(vault.phase()), uint8(OpenFourTypes.Phase.Trading));
        _buy(_wallet(2), SALE - 2 * cap, p[2]);
        assertEq(seats.people(), PEOPLE);
        assertEq(vault.remainingForSale(), 0);

        // 9. The official Core moved it to the real PancakeSwap in the same transaction.
        assertEq(uint8(vault.phase()), uint8(OpenFourTypes.Phase.Migrated));
        address wbnb = CORE.wrappedNative();
        address pair = PANCAKE.getPair(address(token), wbnb);
        assertTrue(pair != address(0));
        assertGt(token.balanceOf(pair), 0);
        assertGt(IToken(wbnb).balanceOf(pair), 10 ether);
        vm.prank(buyer);
        token.transfer(address(0xBEEF), 1 ether);
        emit log_named_decimal_uint("BNB in the PancakeSwap pool", IToken(wbnb).balanceOf(pair), 18);
        emit log_named_decimal_uint("tokens in the PancakeSwap pool", token.balanceOf(pair), 18);
    }

    /// What this file plays for OpenFour cannot be done without OpenFour: list our modules and sign a creation.
    function test_onlyOpenFourCanListAndSign() public {
        OpenFourTypes.Preset memory preset = REGISTRY.getPreset(PRESET);
        vm.expectRevert("Ownable: caller is not the owner");
        IOpenFourAdmin(address(REGISTRY)).upsertPreset(preset);

        vm.prank(IOpenFourAdmin(address(CORE)).owner());
        IOpenFourAdmin(address(CORE)).setSigner(officialSigner);
        (bytes memory args, bytes memory signature) = _signed(_wallet(0));
        vm.prank(_wallet(0));
        vm.expectRevert("SignatureVerifier: invalid signature");
        CORE.createToken(args, signature);
    }

    // ── played for OpenFour ──

    /// @dev Bonding V1 as OpenFour runs it, with two of our modules and our validator in front of theirs.
    function _register() private {
        PeopleDataModule data = new PeopleDataModule(IPeopleRegistry(address(list)), ISemaphoreVerifier(address(new SemaphoreVerifier())));
        PeopleTradeModule trade = new PeopleTradeModule();
        OpenFourTypes.Preset memory preset = REGISTRY.getPreset(BONDING);
        PeoplePresetValidator validator = new PeoplePresetValidator(IOpenFourPresetValidator(preset.validator));
        vm.startPrank(IOpenFourAdmin(address(REGISTRY)).owner());
        preset.tradeModuleId = _module("module.trade.people", address(trade), 3);
        preset.customDataId = _module("module.data.people", address(data), 5);
        preset.id = PRESET;
        preset.name = "Headcount";
        preset.validator = address(validator);
        IOpenFourAdmin(address(REGISTRY)).upsertPreset(preset);
        vm.stopPrank();
        vm.prank(IOpenFourAdmin(address(CORE)).owner());
        IOpenFourAdmin(address(CORE)).setSigner(vm.addr(OUR_SIGNER));
    }

    function _module(string memory tag, address impl, uint8 kind) private returns (bytes32 key) {
        key = keccak256(bytes(tag));
        IOpenFourAdmin(address(REGISTRY)).upsertModule(key, impl, kind, OpenFourTypes.ModuleMetadata(key, "1.0.0", tag, tag, address(this), 0), true);
    }

    function _create(address creator) private returns (address) {
        (bytes memory args, bytes memory signature) = _signed(creator);
        vm.prank(creator);
        return CORE.createToken(args, signature);
    }

    function _signed(address creator) private view returns (bytes memory args, bytes memory signature) {
        OpenFourTypes.CreateTokenArgs memory c;
        c.requestId = uint256(keccak256("headcount on a mainnet fork"));
        c.presetId = PRESET;
        c.validTimestamp = block.timestamp + 1 hours;
        c.initParams.name = "Headcount Test";
        c.initParams.symbol = "HEADS";
        c.initParams.maxSupply = 1_000_000_000 ether;
        c.initParams.saleAmount = SALE;
        c.initParams.raiseAmount = RAISE;
        c.initParams.quoteAsset = CORE.wrappedNative();
        c.initParams.customDataParams = abi.encode(PEOPLE, 1 days);
        args = abi.encode(c);
        bytes32 digest = keccak256(abi.encodePacked("createOpenFourToken", block.chainid, creator, keccak256(args)));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(OUR_SIGNER, keccak256(abi.encodePacked("\x19Ethereum Signed Message:\n32", digest)));
        signature = abi.encodePacked(r, s, v);
    }

    // ── people ──

    /// @dev Looked up in the BABT contract from token 1 on, so no person's address stands in this file.
    function _joinRealHolders(uint256[] memory commitments) private returns (uint256[] memory ids) {
        ids = new uint256[](ON_LIST);
        for (uint256 id = 1; holders.length < ON_LIST; ++id) {
            try BABT.ownerOf(id) returns (address h) {
                if (h.code.length != 0) continue;
                assertEq(BABT.tokenIdOf(h), id);
                ids[holders.length] = id;
                bytes32 seal = keccak256(abi.encode(commitments[holders.length], id));
                holders.push(h);
                vm.deal(h, 1 ether);
                vm.prank(h);
                list.join{value: 0.002 ether}(seal);
            } catch {}
        }
    }

    function _proofs(address creator) private returns (Proof[] memory) {
        return abi.decode(
            _prove(
                "proofs",
                string.concat(
                    vm.toString(address(token)),
                    string.concat(" 0:", vm.toString(creator), " 1:", vm.toString(_wallet(1))),
                    string.concat(" 2:", vm.toString(_wallet(2)), " 1:", vm.toString(_wallet(3)))
                )
            ),
            (Proof[])
        );
    }

    function _prove(string memory op, string memory rest) private returns (bytes memory) {
        string[] memory cmd = new string[](3);
        cmd[0] = "sh";
        cmd[1] = "-c";
        cmd[2] = string.concat("node script/prove.ts ", op, " ", vm.toString(ON_LIST), " ", rest);
        return vm.ffi(cmd);
    }

    /// @dev An empty `p` sends no proof.
    function _buy(address w, uint256 amount, Proof memory p) private {
        vm.deal(w, 50 ether);
        vm.prank(w);
        CORE.buy{value: 50 ether}(address(token), amount, 50 ether, 0, p.nullifier == 0 ? bytes("") : _bytes(p));
    }

    /// @dev The official Core passes our module's reason on. The one on the test network answers CoreErrTradeRejected().
    function _refused(address w, bytes memory proof, bytes memory why) private {
        (uint256 room, bytes memory reason) = seats.admission(w, proof);
        assertEq(room, 0);
        assertEq(reason, why);
        assertEq(_answer(w, 1 ether, proof), why, "Core's answer");
    }

    /// @dev Core's answer to a purchase it must not let through.
    function _answer(address w, uint256 amount, bytes memory proof) private returns (bytes memory answer) {
        bool ok;
        vm.deal(w, 50 ether);
        vm.prank(w);
        (ok, answer) = address(CORE).call{value: 50 ether}(abi.encodeCall(IOpenFourCore.buy, (address(token), amount, 50 ether, 0, proof)));
        assertFalse(ok);
    }

    function _bytes(Proof memory p) private pure returns (bytes memory) {
        return abi.encode(p.nullifier, p.points);
    }

    function _wallet(uint256 i) private pure returns (address) {
        return address(uint160(0xC0DE0000 + i));
    }
}
