// SPDX-License-Identifier: MIT
pragma solidity 0.8.26;

import {LibClone} from "solady/utils/LibClone.sol";
import {UpgradeableBeacon} from "solady/utils/UpgradeableBeacon.sol";
import {LauncherFactoryBase} from "src/flap/LauncherFactoryBase.sol";
import {IPortal} from "src/flap/IPortal.sol";
import {LauncherDataSchema, FieldDescriptor} from "src/flap/IVaultSchemas.sol";
import {HeadcountLauncher, HeadcountConfig, ISemaphoreVerifier} from "./HeadcountLauncher.sol";
import {PeopleRegistry} from "./PeopleRegistry.sol";

/// @title HeadcountFactory
/// @notice Deploys one HeadcountLauncher per launch, called by Flap's Pool Launch Portal. Only Flap's Guardian can
///         upgrade the implementation, as Flap requires. We keep no key to it.
contract HeadcountFactory is LauncherFactoryBase {
    PeopleRegistry public immutable registry;
    ISemaphoreVerifier public immutable verifier;
    address public immutable beacon;

    event HeadcountCreated(address indexed launcher, address indexed creator, uint256 people, uint256 ticket);

    error ZeroAddress();

    constructor(PeopleRegistry registry_, ISemaphoreVerifier verifier_) {
        if (address(registry_) == address(0) || address(verifier_) == address(0)) revert ZeroAddress();
        registry = registry_;
        verifier = verifier_;
        beacon = address(new UpgradeableBeacon(address(this), address(new HeadcountLauncher())));
    }

    function _newLauncher(address creator, bytes calldata data) internal override returns (address launcher) {
        HeadcountConfig memory config = abi.decode(data, (HeadcountConfig));
        launcher = LibClone.deployDeterministicERC1967BeaconProxy(beacon, _salt(creator, config.salt));
        HeadcountLauncher(launcher).initialize{value: msg.value}(_getHub(), registry, verifier, creator, config);
        emit HeadcountCreated(launcher, creator, config.people, config.ticket);
    }

    /// @notice Where this creator's launcher for this salt will live. Someone who copies the creation call ends up
    ///         at another address.
    function predictLauncher(address creator, bytes32 salt) external view returns (address) {
        return LibClone.predictDeterministicAddressERC1967BeaconProxy(beacon, _salt(creator, salt), address(this));
    }

    /// @notice BNB to send along with the creation. Flap's form reads this.
    function quoteCreationFee() external view returns (uint256) {
        return IPortal(_getHub()).SALT_LOCK_FEE();
    }

    function _salt(address creator, bytes32 salt) private pure returns (bytes32) {
        return keccak256(abi.encode(creator, salt));
    }

    function upgradeVaultImplementation(address newImplementation) external override onlyGuardian {
        UpgradeableBeacon(beacon).upgradeTo(newImplementation);
    }

    function launcherDataSchema() external pure override returns (LauncherDataSchema memory schema) {
        schema.description =
            "Launches when enough different people back it. People are counted through Binance Account Bound Tokens, without showing who backed.";
        FieldDescriptor[] memory f = new FieldDescriptor[](9);
        f[0] = FieldDescriptor("name", "string", "Token name", 0);
        f[1] = FieldDescriptor("symbol", "string", "Token symbol", 0);
        f[2] = FieldDescriptor("meta", "metadata", "Token details", 0);
        f[3] = FieldDescriptor("salt", "bytes32", "Launch salt, the token address must end in 7777", 0);
        f[4] = FieldDescriptor("quoteToken", "address", "Paid in: zero address for BNB, or a token Flap accepts", 0);
        f[5] = FieldDescriptor("people", "uint256", "How many people must back it", 0);
        f[6] = FieldDescriptor("ticket", "uint256", "Price of one ticket in the smallest unit, the same for everybody", 0);
        f[7] = FieldDescriptor("joinSeconds", "uint256", "Seconds to join the list before it is frozen, at most 30 days", 0);
        f[8] = FieldDescriptor("backSeconds", "uint256", "Seconds to find enough people after that, at most 30 days", 0);
        schema.fields = f;
    }
}
