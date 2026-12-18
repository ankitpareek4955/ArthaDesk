// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/**
 * @title ArthaProofRegistry
 * @notice Minimal immutable registry for zero-PII trade-journal Merkle roots.
 *         Stores ONLY cryptographic commitments + aggregate metadata (no user PII,
 *         no broker IDs, no raw trade data).
 */
contract ArthaProofRegistry {
    struct AnchorRecord {
        bytes32 merkleRoot;
        uint64 anchoredAt;
        uint32 tradeCount;
        uint16 schemaVersion;
        bool exists;
    }

    address public owner;
    address public relayer;

    mapping(bytes32 => AnchorRecord) private _anchors;

    event ProofAnchored(
        bytes32 indexed batchId,
        bytes32 indexed merkleRoot,
        uint32 tradeCount,
        uint16 schemaVersion,
        uint64 anchoredAt,
        address indexed submittedBy
    );

    event RelayerUpdated(address indexed previousRelayer, address indexed newRelayer);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    error Unauthorized();
    error InvalidAddress();
    error InvalidMerkleRoot();
    error InvalidTradeCount();
    error AlreadyAnchored();

    modifier onlyOwner() {
        if (msg.sender != owner) revert Unauthorized();
        _;
    }

    modifier onlyOwnerOrRelayer() {
        if (msg.sender != owner && msg.sender != relayer) revert Unauthorized();
        _;
    }

    constructor(address initialRelayer) {
        owner = msg.sender;
        relayer = initialRelayer == address(0) ? msg.sender : initialRelayer;
        emit RelayerUpdated(address(0), relayer);
    }

    function setRelayer(address newRelayer) external onlyOwner {
        if (newRelayer == address(0)) revert InvalidAddress();
        address prev = relayer;
        relayer = newRelayer;
        emit RelayerUpdated(prev, newRelayer);
    }

    function transferOwnership(address newOwner) external onlyOwner {
        if (newOwner == address(0)) revert InvalidAddress();
        address prev = owner;
        owner = newOwner;
        emit OwnershipTransferred(prev, newOwner);
    }

    function anchorBatch(
        bytes32 batchId,
        bytes32 merkleRoot,
        uint32 tradeCount,
        uint16 schemaVersion
    ) external onlyOwnerOrRelayer {
        if (merkleRoot == bytes32(0)) revert InvalidMerkleRoot();
        if (tradeCount == 0) revert InvalidTradeCount();
        if (_anchors[batchId].exists) revert AlreadyAnchored();

        uint64 ts = uint64(block.timestamp);
        _anchors[batchId] = AnchorRecord({
            merkleRoot: merkleRoot,
            anchoredAt: ts,
            tradeCount: tradeCount,
            schemaVersion: schemaVersion,
            exists: true
        });

        emit ProofAnchored(batchId, merkleRoot, tradeCount, schemaVersion, ts, msg.sender);
    }

    function getAnchor(bytes32 batchId)
        external
        view
        returns (
            bytes32 merkleRoot,
            uint64 anchoredAt,
            uint32 tradeCount,
            uint16 schemaVersion,
            bool exists
        )
    {
        AnchorRecord memory rec = _anchors[batchId];
        return (rec.merkleRoot, rec.anchoredAt, rec.tradeCount, rec.schemaVersion, rec.exists);
    }

    function verifyBatch(bytes32 batchId, bytes32 expectedRoot)
        external
        view
        returns (
            bool matches,
            uint64 anchoredAt,
            uint32 tradeCount,
            uint16 schemaVersion
        )
    {
        AnchorRecord memory rec = _anchors[batchId];
        if (!rec.exists || expectedRoot == bytes32(0)) {
            return (false, 0, 0, 0);
        }
        return (rec.merkleRoot == expectedRoot, rec.anchoredAt, rec.tradeCount, rec.schemaVersion);
    }
}
