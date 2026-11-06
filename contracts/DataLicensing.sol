// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.34;

/// This class provides functionality to register a data set
contract DataLicensing {
    enum Purpose {
        RESEARCH,
        EDUCATIONAL,
        COMMERCIAL
    }

    enum RequestStatus {
        PENDING,
        APPROVED,
        REJECTED
    }

    struct DataAsset {
        uint256 id;
        address owner;
        bytes32 dataHash;
        string category;
        uint256 createdAt;
    }

    struct LicenseRequest {
        uint256 id;
        uint256 dataAssetId;
        address requester;
        Purpose purpose;
        uint256 requestedDuration;
        RequestStatus status;
        uint256 createdAt;
    }

    uint256 public nextDataAssetId = 1;
    mapping(uint256 => DataAsset) public dataAssets;

    uint256 public nextRequestId = 1;
    mapping(uint256 => LicenseRequest) public licenseRequests;

    event DataAssetRegistered(
        uint256 indexed id,
        address indexed owner,
        bytes32 dataHash,
        string category
    );

    event LicenseRequested(
        uint256 indexed requestId,
        uint256 indexed dataAssetId,
        address indexed requester,
        Purpose purpose,
        uint256 requestedDuration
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

    function requestLicense(
        uint256 dataAssetId,
        Purpose purpose,
        uint256 requestedDuration
    ) external returns (uint256) {
        require(
            dataAssets[dataAssetId].owner != address(0),
            "Data asset does not exist"
        );

        require(
            requestedDuration > 0,
            "Duration must be greater than zero"
        );

        uint256 requestId = nextRequestId;

        licenseRequests[requestId] = LicenseRequest({
            id: requestId,
            dataAssetId: dataAssetId,
            requester: msg.sender,
            purpose: purpose,
            requestedDuration: requestedDuration,
            status: RequestStatus.PENDING,
            createdAt: block.timestamp
        });

        nextRequestId++;

        emit LicenseRequested(
            requestId,
            dataAssetId,
            msg.sender,
            purpose,
            requestedDuration
        );

        return requestId;
    }
}