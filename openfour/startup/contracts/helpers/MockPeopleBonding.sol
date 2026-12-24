// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {IOpenFourPresetValidator} from "../interfaces/IOpenFourPresetValidator.sol";
import {OpenFourTypes} from "../libraries/OpenFourTypes.sol";

/// @dev Stands in for the validator of the Bonding preset: accepts exactly one form.
contract MockPeopleBonding is IOpenFourPresetValidator {
    bytes32 private _accepted;

    function accept(uint256 presetId, OpenFourTypes.TokenInitParams calldata params) external {
        _accepted = keccak256(abi.encode(presetId, params));
    }

    function validate(uint256 presetId, OpenFourTypes.TokenInitParams calldata params) external view {
        require(keccak256(abi.encode(presetId, params)) == _accepted, "MockPeopleBonding: refused");
    }
}
