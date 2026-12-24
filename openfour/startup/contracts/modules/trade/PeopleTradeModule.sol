// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Initializable} from "@openzeppelin/contracts/proxy/utils/Initializable.sol";
import {IOpenFourTradeModule} from "../../interfaces/IOpenFourTradeModule.sol";
import {IOpenFourModuleSchema} from "../../interfaces/IOpenFourModuleSchema.sol";
import {IOpenFourToken} from "../../interfaces/IOpenFourToken.sol";
import {IPeopleData} from "../../interfaces/IPeople.sol";
import {OpenFourTypes, ParamDescriptor, ModuleEncodeSchema} from "../../libraries/OpenFourTypes.sol";

/// @title PeopleTradeModule
/// @notice "Max per person" instead of "max per wallet". Hands OpenFour's `proof` field to PeopleDataModule, which
///         knows who sits where. This module never refuses a sale. OpenFour itself can pause a token.
contract PeopleTradeModule is Initializable, IOpenFourTradeModule, IOpenFourModuleSchema {
    address public boundToken;
    address public fourCore;
    bytes private _initParams;
    string private _moduleVersion;

    error PeopleMissingCustomData(address token);

    /// @custom:oz-upgrades-unsafe-allow constructor
    constructor() {
        _disableInitializers();
    }

    function init(address token, address fourCore_, bytes calldata rawParams, string calldata moduleVersion_)
        external
        override
        initializer
    {
        require(token != address(0) && fourCore_ != address(0), "PeopleTrade: zero address");
        require(rawParams.length == 0, "PeopleTrade: params not empty");
        boundToken = token;
        fourCore = fourCore_;
        _initParams = rawParams;
        _moduleVersion = moduleVersion_;
    }

    function evaluate(OpenFourTypes.TradeContext calldata ctx)
        external
        view
        override
        returns (OpenFourTypes.TradeResult memory r)
    {
        require(ctx.token == boundToken && ctx.token != address(0), "PeopleTrade: wrong token");
        if (!ctx.isBuy) {
            r.allowed = true;
            r.maxAmount = type(uint256).max;
            return r;
        }
        address data = IOpenFourToken(ctx.token).customData();
        if (data == address(0)) {
            r.revertData = abi.encodeWithSelector(PeopleMissingCustomData.selector, ctx.token);
            return r;
        }
        (r.maxAmount, r.revertData) = IPeopleData(data).admission(ctx.trader, ctx.proof);
        r.allowed = r.revertData.length == 0;
    }

    function descriptor() external view override returns (bytes8, string memory, string memory) {
        string memory tag = "module.trade.people";
        return (bytes8(keccak256(bytes(tag))), tag, _moduleVersion);
    }

    function getInitParams() external view override returns (bytes memory) {
        return _initParams;
    }

    function moduleEncodeSchema() external pure override returns (ModuleEncodeSchema memory) {
        return ModuleEncodeSchema("trade", 1, new ParamDescriptor[](0));
    }
}
