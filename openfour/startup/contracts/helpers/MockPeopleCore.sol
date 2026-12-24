// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {IOpenFourCustomDataModule} from "../interfaces/IOpenFourCustomDataModule.sol";
import {IOpenFourTradeModule} from "../interfaces/IOpenFourTradeModule.sol";
import {OpenFourTypes} from "../libraries/OpenFourTypes.sol";

/// @dev The order in which Core uses our modules, without money, curve or vault. Not OpenFourCore.
contract MockPeopleCore {
    mapping(address token => bytes) private _launches;

    /// @param encoded The 20 return values of IOpenFourCore.tokens, encoded by the test.
    function setLaunch(address token, bytes calldata encoded) external {
        _launches[token] = encoded;
    }

    function tokens(address token) external view {
        bytes memory encoded = _launches[token];
        assembly ("memory-safe") {
            return(add(encoded, 0x20), mload(encoded))
        }
    }

    /// @dev Ask the trade module, pass its reason on unchanged, then record. The real Core uses its own errors.
    function trade(IOpenFourTradeModule module, IOpenFourCustomDataModule data, OpenFourTypes.TradeHookContext calldata c)
        external
    {
        OpenFourTypes.TradeContext memory asked;
        (asked.token, asked.trader, asked.amount, asked.isBuy) = (c.token, c.trader, c.requestedAmount, c.isBuy);
        asked.proof = c.proof;
        OpenFourTypes.TradeResult memory r = module.evaluate(asked);
        OpenFourTypes.revertIfDisallowed(r);
        require(c.requestedAmount <= r.maxAmount, "MockPeopleCore: over maxAmount");
        data.afterHook(c);
    }
}
