// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {ISemaphoreVerifier} from "../interfaces/IPeople.sol";

/// @dev NOT a verifier. Accepts every proof except one whose first number is BAD. After `expectCall` it accepts only
///      that exact question, so a test can check what the module asks.
contract MockPeopleVerifier is ISemaphoreVerifier {
    uint256 public constant BAD = 0xbad;
    bytes32 private _expected;

    function expectCall(bytes calldata data) external {
        _expected = keccak256(data);
    }

    function verifyProof(uint256[2] calldata a, uint256[2][2] calldata, uint256[2] calldata, uint256[4] calldata, uint256)
        external
        view
        returns (bool)
    {
        return a[0] != BAD && (_expected == 0 || _expected == keccak256(msg.data));
    }
}
