// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.34;

/// @title Personal Data Licensing
/// @notice Registers references to off-chain personal data
/// and manages license requests and licenses.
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

    struct License {
        uint256 id;
        uint256 dataAssetId;
        address recipient;
        Purpose purpose;
        uint256 expiresAt;
        bool accepted;
        bool revoked;
        uint256 createdAt;
    }

    uint256 public nextDataAssetId = 1;
    mapping(uint256 => DataAsset) public dataAssets;

    uint256 public nextRequestId = 1;
    mapping(uint256 => LicenseRequest) public licenseRequests;

    uint256 public nextLicenseId = 1;
    mapping(uint256 => License) public licenses;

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

    event LicenseRequestReviewed(
        uint256 indexed requestId,
        RequestStatus status
    );

    event LicenseGranted(
        uint256 indexed licenseId,
        uint256 indexed requestId,
        uint256 indexed dataAssetId,
        address recipient,
        Purpose purpose,
        uint256 expiresAt
    );

    event LicenseAccepted(
        uint256 indexed licenseId,
        address indexed recipient
    );

    event LicenseRevoked(
        uint256 indexed licenseId,
        address indexed owner
    );

    function registerDataAsset(
        bytes32 dataHash,
        string calldata category
    ) external returns (uint256) {
        require(
            dataHash != bytes32(0),
            "Data hash cannot be empty"
        );

        require(
            bytes(category).length > 0,
            "Category cannot be empty"
        );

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

    function reviewLicenseRequest(
        uint256 requestId,
        bool approve
    ) external {
        LicenseRequest storage request = licenseRequests[requestId];

        require(
            request.requester != address(0),
            "License request does not exist"
        );

        require(
            request.status == RequestStatus.PENDING,
            "License request already reviewed"
        );

        DataAsset storage dataAsset = dataAssets[request.dataAssetId];

        require(
            dataAsset.owner == msg.sender,
            "Only the data owner can review this request"
        );

        if (!approve) {
            request.status = RequestStatus.REJECTED;

            emit LicenseRequestReviewed(
                requestId,
                RequestStatus.REJECTED
            );

            return;
        }

        request.status = RequestStatus.APPROVED;

        uint256 licenseId = nextLicenseId;

        licenses[licenseId] = License({
            id: licenseId,
            dataAssetId: request.dataAssetId,
            recipient: request.requester,
            purpose: request.purpose,
            expiresAt: block.timestamp + request.requestedDuration,
            accepted: false,
            revoked: false,
            createdAt: block.timestamp
        });

        nextLicenseId++;

        emit LicenseRequestReviewed(
            requestId,
            RequestStatus.APPROVED
        );

        emit LicenseGranted(
            licenseId,
            requestId,
            request.dataAssetId,
            request.requester,
            request.purpose,
            licenses[licenseId].expiresAt
        );
    }

    function acceptLicense(uint256 licenseId) external {
        License storage license = licenses[licenseId];

        require(
            license.recipient != address(0),
            "License does not exist"
        );

        require(
            license.recipient == msg.sender,
            "Only the intended recipient can accept this license"
        );

        require(
            !license.accepted,
            "License already accepted"
        );

        require(
            !license.revoked,
            "License has been revoked"
        );

        require(
            block.timestamp < license.expiresAt,
            "License has expired"
        );

        license.accepted = true;

        emit LicenseAccepted(
            licenseId,
            msg.sender
        );
    }

    function revokeLicense(uint256 licenseId) external {
        License storage license = licenses[licenseId];

        require(
            license.recipient != address(0),
            "License does not exist"
        );

        DataAsset storage dataAsset = dataAssets[license.dataAssetId];

        require(
            dataAsset.owner == msg.sender,
            "Only the data owner can revoke this license"
        );

        require(
            !license.revoked,
            "License already revoked"
        );

        license.revoked = true;

        emit LicenseRevoked(
            licenseId,
            msg.sender
        );
    }

    function isLicenseValid(
        uint256 licenseId,
        address recipient
    ) external view returns (bool) {
        License storage license = licenses[licenseId];

        if (license.recipient == address(0)) {
            return false;
        }

        return (
            license.recipient == recipient &&
            license.accepted &&
            !license.revoked &&
            block.timestamp < license.expiresAt
        );
    }
}