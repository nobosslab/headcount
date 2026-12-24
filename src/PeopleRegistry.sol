// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {InternalLeanIMT, LeanIMTData} from "@zk-kit/lean-imt.sol/InternalLeanIMT.sol";

/// @notice The part of Binance's Account Bound Token (BABT) we read. One token per verified Binance user.
interface IAccountBoundToken {
    function tokenIdOf(address holder) external view returns (uint256);
    function ownerOf(uint256 tokenId) external view returns (address);
}

/// @title PeopleRegistry
/// @notice A public list of people. Each BABT adds exactly one secret-backed entry (a Semaphore identity
///         commitment). Launches later accept a proof "I am on this list and have not backed this launch", which
///         does not say which entry it was.
///
///         Joining takes two steps. `join` shows only a seal, `admit` opens it after the wait. So nobody can copy a
///         waiting commitment onto a token of their own and keep its owner off the list, where each counts once.
///
///         Public:  which BABT wallet joined, when, and with which commitment.
///         Hidden:  which launches that person backs, and from which wallet.
///
///         Binance warns that a user can revoke a token and mint a new one with another id. Three rules answer that:
///         a newcomer waits `admitDelay` before they count, anyone may remove an entry whose token no longer exists
///         (`evict`), and whoever does so earns half of the `deposit` its owner left when joining. The other half is
///         burned, so a renewal costs something even when people evict themselves. A renewed token can only join
///         after the old one is gone, so there is at least `admitDelay` to evict the old entry. If nobody does in
///         time, the person counts once more for every renewal.
///
///         `evict` and `leave` need the entry's siblings in the tree of that moment. Another change in the same block
///         makes them stale, then try again. If BABT's `ownerOf` ever failed for living tokens, everybody could be
///         evicted: the list trusts Binance's contract, which Binance can upgrade.
contract PeopleRegistry {
    using InternalLeanIMT for LeanIMTData;

    struct Request {
        bytes32 seal;
        uint256 admitFrom;
    }

    /// @dev `joined` and `left` count changes of the list, not seconds. `left` is 0 while the person is on it.
    struct Entry {
        uint256 commitment;
        uint128 joined;
        uint128 left;
    }

    IAccountBoundToken public immutable babt;
    /// @notice Seconds between `join` and `admit`.
    uint256 public immutable admitDelay;
    /// @notice BNB left when joining. All of it goes back to who leaves, half of it to who evicts a stale entry.
    uint256 public immutable deposit;

    address internal constant BURN = 0x000000000000000000000000000000000000dEaD;

    LeanIMTData internal tree;
    /// @notice The entry a BABT stands for, 0 if none.
    mapping(uint256 tokenId => uint256 commitment) public commitmentOf;
    /// @notice People who asked to join and wait for `admit`.
    mapping(uint256 tokenId => Request) public requestOf;
    /// @notice People on the list now.
    uint256 public people;
    /// @notice Joins, evictions and leavings so far. The list after change `v` has, in this order, every entry with
    ///         `joined <= v`, and a zero in place of those with `0 < left <= v`. So whoever wants to prove a seat can
    ///         rebuild the list of an older freeze from one call, without a node that keeps old logs.
    uint256 public changes;
    Entry[] internal entries;

    event Requested(uint256 indexed tokenId, bytes32 seal, uint256 admitFrom);
    event Joined(uint256 indexed tokenId, uint256 indexed index, uint256 commitment, uint256 root);
    event Evicted(uint256 indexed tokenId, uint256 commitment, uint256 root);
    event DepositPaid(uint256 indexed tokenId, address indexed to, uint256 amount);

    error AlreadyJoined(uint256 tokenId);
    error NotOnTheList(uint256 tokenId);
    error StillValid(uint256 tokenId);
    error NoRequest(uint256 tokenId);
    error TooEarly(uint256 admitFrom);
    error WrongSeal(bytes32 seal);
    error TokenGone(uint256 tokenId);
    error ZeroAddress();
    error WrongDeposit(uint256 needed);
    error PaymentFailed();

    constructor(IAccountBoundToken babt_, uint256 admitDelay_, uint256 deposit_) {
        if (address(babt_) == address(0)) revert ZeroAddress();
        babt = babt_;
        admitDelay = admitDelay_;
        deposit = deposit_;
    }

    /// @notice What `join` takes. Work it out at home: asking a node shows it your commitment too early.
    function sealOf(uint256 commitment, uint256 tokenId) public pure returns (bytes32) {
        return keccak256(abi.encode(commitment, tokenId));
    }

    /// @notice Ask to be added. Must be sent by the wallet that holds the BABT, `tokenIdOf` reverts without one.
    ///         Asking again before `admit` replaces the seal, starts the wait anew and costs no second deposit.
    function join(bytes32 seal) external payable {
        uint256 tokenId = babt.tokenIdOf(msg.sender);
        if (commitmentOf[tokenId] != 0) revert AlreadyJoined(tokenId);
        uint256 needed = requestOf[tokenId].admitFrom == 0 ? deposit : 0;
        if (msg.value != needed) revert WrongDeposit(needed);
        uint256 admitFrom = block.timestamp + admitDelay;
        requestOf[tokenId] = Request(seal, admitFrom);
        emit Requested(tokenId, seal, admitFrom);
    }

    /// @notice Open the seal and put a waiting person on the list. Whoever knows the commitment may send it.
    function admit(uint256 tokenId, uint256 commitment) external {
        Request memory r = requestOf[tokenId];
        if (r.admitFrom == 0) revert NoRequest(tokenId);
        if (block.timestamp < r.admitFrom) revert TooEarly(r.admitFrom);
        if (sealOf(commitment, tokenId) != r.seal) revert WrongSeal(r.seal);
        if (!_exists(tokenId)) revert TokenGone(tokenId);

        delete requestOf[tokenId];
        commitmentOf[tokenId] = commitment;
        ++people;
        uint256 index = tree.size;
        entries.push(Entry(commitment, uint128(++changes), 0));
        uint256 newRoot = tree._insert(commitment); // rejects 0, duplicates and values outside the field
        emit Joined(tokenId, index, commitment, newRoot);
    }

    /// @notice Remove an entry or a request whose BABT was revoked, and earn half of its deposit. Open to everybody.
    /// @param siblings Merkle siblings of the entry in the current tree. Empty for a request.
    function evict(uint256 tokenId, uint256[] calldata siblings) external {
        if (_exists(tokenId)) revert StillValid(tokenId);
        _remove(tokenId, siblings);
        _pay(tokenId, msg.sender, deposit / 2);
        _pay(tokenId, BURN, deposit - deposit / 2);
    }

    /// @notice Leave the list and take the whole deposit back. Launches that are frozen already still count you.
    ///         Joining again later, with a new secret, waits `admitDelay` like the first time.
    ///         Without a BABT there is no way to leave, only `evict`.
    /// @param to Who gets the deposit, for holders that cannot take BNB themselves.
    function leave(uint256[] calldata siblings, address to) external {
        if (to == address(0)) revert ZeroAddress();
        uint256 tokenId = babt.tokenIdOf(msg.sender);
        _remove(tokenId, siblings);
        _pay(tokenId, to, deposit);
    }

    function _remove(uint256 tokenId, uint256[] calldata siblings) private {
        uint256 commitment = commitmentOf[tokenId];
        if (commitment != 0) {
            delete commitmentOf[tokenId];
            --people;
            entries[tree._indexOf(commitment)].left = uint128(++changes);
            uint256 newRoot = tree._remove(commitment, siblings);
            emit Evicted(tokenId, commitment, newRoot);
        } else {
            if (requestOf[tokenId].admitFrom == 0) revert NotOnTheList(tokenId);
            delete requestOf[tokenId];
        }
    }

    /// @dev Called last, after the entry is gone.
    function _pay(uint256 tokenId, address to, uint256 amount) private {
        if (amount == 0) return;
        emit DepositPaid(tokenId, to, amount);
        (bool paid,) = to.call{value: amount}("");
        if (!paid) revert PaymentFailed();
    }

    /// @notice What a launch freezes: the root, the tree depth every proof must use, and the number of people.
    function snapshot() external view returns (uint256 root, uint256 depth, uint256 people_) {
        return (tree._root(), tree.depth, people);
    }

    /// @notice Entries `from` to `to`, the last one not included, in the order of the tree. Gone ones stay in it.
    function entriesBetween(uint256 from, uint256 to) external view returns (Entry[] memory part) {
        if (to > entries.length) to = entries.length;
        if (from > to) from = to;
        part = new Entry[](to - from);
        for (uint256 i; i < part.length; ++i) part[i] = entries[from + i];
    }

    function _exists(uint256 tokenId) private view returns (bool) {
        try babt.ownerOf(tokenId) returns (address owner) {
            return owner != address(0);
        } catch {
            return false;
        }
    }
}
