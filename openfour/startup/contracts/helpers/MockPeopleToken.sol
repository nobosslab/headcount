// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @dev The one getter of OpenFourToken that PeopleTradeModule reads.
contract MockPeopleToken {
    address public customData;

    function setCustomData(address customData_) external {
        customData = customData_;
    }
}
