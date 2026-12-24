// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {IPeopleRegistry} from "../interfaces/IPeople.sol";

/// @dev Stands in for PeopleRegistry in unit tests: a list whose length and root the test sets.
contract MockPeopleList is IPeopleRegistry {
    uint256 public constant admitDelay = 1 hours;
    uint256 private _root;
    uint256 private _depth;
    uint256 private _people;

    function set(uint256 root, uint256 depth, uint256 people) external {
        (_root, _depth, _people) = (root, depth, people);
    }

    function snapshot() external view returns (uint256 root, uint256 depth, uint256 people) {
        return (_root, _depth, _people);
    }
}
