// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.34;

contract DataLicensing {
    struct DataAsset {
        uint256 id;
        address owner;
        bytes32 dataHash;
        string category;
        uint256 createdAt;
    }

    uint256 public nextDataAssetId = 1;

    mapping(uint256 => DataAsset) public dataAssets;

    event DataAssetRegistered(
        uint256 indexed id,
        address indexed owner,
        bytes32 dataHash,
        string category
    );

    function registerDataAsset(
        bytes32 dataHash,
        string calldata category
    ) external returns (uint256) {
        uint256 dataAssetId = nextDataAssetId;

        dataAssets[dataAssetId] = DataAsset({
            id: dataAssetId,
            owner: msg.sender,
            dataHash: dataHash,
            category: category,
            createdAt: block.timestamp
        });

        nextDataAssetId++;

        emit DataAssetRegistered(
            dataAssetId,
            msg.sender,
            dataHash,
            category
        );

        return dataAssetId;
    }
}