// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {IOpenFourPresetValidator} from "../interfaces/IOpenFourPresetValidator.sol";
import {OpenFourTypes} from "../libraries/OpenFourTypes.sol";

/// @title PeoplePresetValidator
/// @notice OpenFour's own Bonding rules first, then the ones for people.
contract PeoplePresetValidator is IOpenFourPresetValidator {
    /// @notice Validator of the Bonding preset whose token, vault, curve and migrate modules we reuse.
    IOpenFourPresetValidator public immutable bonding;

    constructor(IOpenFourPresetValidator bonding_) {
        require(address(bonding_).code.length > 0, "PeopleValidator: no code");
        bonding = bonding_;
    }

    function validate(uint256 presetId, OpenFourTypes.TokenInitParams calldata params) external view override {
        require(params.tradeParams.length == 0, "PeopleValidator: tradeParams not empty");
        require(params.customDataParams.length == 64, "PeopleValidator: bad customDataParams");
        (uint256 people, uint256 joinSeconds) = abi.decode(params.customDataParams, (uint256, uint256));
        require(people >= 3 && people <= params.saleAmount / 2 ether, "PeopleValidator: bad people");
        require(joinSeconds <= 30 days, "PeopleValidator: join window too long");

        OpenFourTypes.TokenInitParams memory rest = params;
        rest.customDataParams = "";
        bonding.validate(presetId, rest);
    }
}
