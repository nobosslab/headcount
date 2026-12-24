// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @notice The list of people. One entry per Binance Account Bound Token, see PeopleRegistry.
interface IPeopleRegistry {
    /// @notice Seconds a newcomer waits before they count.
    function admitDelay() external view returns (uint256);
    function snapshot() external view returns (uint256 root, uint256 depth, uint256 people);
}

interface ISemaphoreVerifier {
    function verifyProof(
        uint256[2] calldata a,
        uint256[2][2] calldata b,
        uint256[2] calldata c,
        uint256[4] calldata pubSignals,
        uint256 merkleTreeDepth
    ) external view returns (bool);
}

/// @notice What PeopleTradeModule asks PeopleDataModule before every buy.
interface IPeopleData {
    /// @return room       Tokens this person may still buy.
    /// @return revertData Why not, ABI-encoded. Empty when the buy may go ahead.
    function admission(address trader, bytes calldata proof) external view returns (uint256 room, bytes memory revertData);
}
