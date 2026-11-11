import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { network } from "hardhat";

describe("DataLicensing", async function () {
  const { viem, networkHelpers } = await network.create();

  it("should register a data asset", async function () {
    const [carlos] = await viem.getWalletClients();

    const dataLicensing = await viem.deployContract("DataLicensing");

    const dataHash =
      "0x1111111111111111111111111111111111111111111111111111111111111111";

    await dataLicensing.write.registerDataAsset(
      [dataHash, "Fitness"],
      {
        account: carlos.account,
      },
    );

    const dataAsset = await dataLicensing.read.dataAssets([1n]);

    assert.equal(dataAsset[0], 1n);
    assert.equal(
        dataAsset[1].toLowerCase(),
        carlos.account.address.toLowerCase(),
    );
    assert.equal(dataAsset[2], dataHash);
    assert.equal(dataAsset[3], "Fitness");
    assert.ok(dataAsset[4] > 0n);
  });

  it("should allow a user to request a license", async function () {
    const [owner, requester] = await viem.getWalletClients();
  
    const dataLicensing = await viem.deployContract("DataLicensing");
  
    const dataHash =
      "0x1111111111111111111111111111111111111111111111111111111111111111";
  
    await dataLicensing.write.registerDataAsset([
      dataHash,
      "Health and fitness",
    ]);
  
    const requestedDuration = 30n * 24n * 60n * 60n;
  
    await dataLicensing.write.requestLicense(
      [1n, 0, requestedDuration],
      {
        account: requester.account,
      }
    );
  
    const request = await dataLicensing.read.licenseRequests([1n]);
  
    assert.equal(request[0], 1n);
    assert.equal(request[1], 1n);
    assert.equal(
      request[2].toLowerCase(),
      requester.account.address.toLowerCase()
    );
    assert.equal(request[3], 0);
    assert.equal(request[4], requestedDuration);
    assert.equal(request[5], 0);
  });

  it("should reject a license request for a non-existing data asset", async function () {
    const [, requester] = await viem.getWalletClients();
  
    const dataLicensing = await viem.deployContract("DataLicensing");
  
    const requestedDuration = 30n * 24n * 60n * 60n;
  
    await assert.rejects(
      dataLicensing.write.requestLicense(
        [999n, 0, requestedDuration],
        {
          account: requester.account,
        }
      )
    );
  });

  it("should reject a license request with zero duration", async function () {
    const [, requester] = await viem.getWalletClients();
  
    const dataLicensing = await viem.deployContract("DataLicensing");
  
    const dataHash =
      "0x1111111111111111111111111111111111111111111111111111111111111111";
  
    await dataLicensing.write.registerDataAsset([
      dataHash,
      "Health and fitness",
    ]);
  
    // await assert.doesNotReject(
    await assert.rejects(
      dataLicensing.write.requestLicense(
        [1n, 0, 0n],
        {
          account: requester.account,
        }
      )
    );
  });

  it("should allow the data owner to approve a license request", async function () {
    const [owner, requester] = await viem.getWalletClients();
  
    const dataLicensing = await viem.deployContract("DataLicensing");
  
    const dataHash =
      "0x1111111111111111111111111111111111111111111111111111111111111111";
  
    await dataLicensing.write.registerDataAsset([
      dataHash,
      "Health and fitness",
    ]);
  
    const requestedDuration = 30n * 24n * 60n * 60n;
  
    await dataLicensing.write.requestLicense(
      [1n, 0, requestedDuration],
      {
        account: requester.account,
      }
    );
  
    await dataLicensing.write.reviewLicenseRequest(
      [1n, true],
      {
        account: owner.account,
      }
    );
  
    const request = await dataLicensing.read.licenseRequests([1n]);
    const license = await dataLicensing.read.licenses([1n]);
  
    // RequestStatus.APPROVED
    assert.equal(request[5], 1);
  
    assert.equal(license[0], 1n);
    assert.equal(license[1], 1n);
  
    assert.equal(
      license[2].toLowerCase(),
      requester.account.address.toLowerCase()
    );
  
    assert.equal(license[3], 0);
    assert.equal(license[5], false);
    assert.equal(license[6], false);
  });

  it("should allow the data owner to reject a license request", async function () {
    const [owner, requester] = await viem.getWalletClients();
  
    const dataLicensing = await viem.deployContract("DataLicensing");
  
    const dataHash =
      "0x1111111111111111111111111111111111111111111111111111111111111111";
  
    await dataLicensing.write.registerDataAsset([
      dataHash,
      "Health and fitness",
    ]);
  
    const requestedDuration = 30n * 24n * 60n * 60n;
  
    await dataLicensing.write.requestLicense(
      [1n, 0, requestedDuration],
      {
        account: requester.account,
      }
    );
  
    await dataLicensing.write.reviewLicenseRequest(
      [1n, false],
      {
        account: owner.account,
      }
    );
  
    const request = await dataLicensing.read.licenseRequests([1n]);
  
    // RequestStatus.APPROVED
    assert.equal(request[5], 2);

    // Proves that No license was created
    assert.equal(await dataLicensing.read.nextLicenseId(), 1n);
  });

  it("should reject review attempts from someone who is not the data owner", async function () {
    const [, requester, randomUser] = await viem.getWalletClients();
  
    const dataLicensing = await viem.deployContract("DataLicensing");
  
    const dataHash =
      "0x1111111111111111111111111111111111111111111111111111111111111111";
  
    await dataLicensing.write.registerDataAsset([
      dataHash,
      "Health and fitness",
    ]);
  
    const requestedDuration = 30n * 24n * 60n * 60n;
  
    await dataLicensing.write.requestLicense(
      [1n, 0, requestedDuration],
      {
        account: requester.account,
      }
    );
  
    await assert.rejects(
      dataLicensing.write.reviewLicenseRequest(
        [1n, true],
        {
          // Try to make the transaction using this account
          account: randomUser.account,
        }
      )
    );
  });

  it("should reject reviewing the same request twice", async function () {
    const [owner, requester] = await viem.getWalletClients();
  
    const dataLicensing = await viem.deployContract("DataLicensing");
  
    const dataHash =
      "0x1111111111111111111111111111111111111111111111111111111111111111";
  
    await dataLicensing.write.registerDataAsset([
      dataHash,
      "Health and fitness",
    ]);
  
    const requestedDuration = 30n * 24n * 60n * 60n;
  
    await dataLicensing.write.requestLicense(
      [1n, 0, requestedDuration],
      {
        account: requester.account,
      }
    );
  
    await dataLicensing.write.reviewLicenseRequest(
      [1n, true],
      {
        account: owner.account,
      }
    );
  
    await assert.rejects(
      dataLicensing.write.reviewLicenseRequest(
        [1n, false],
        {
          account: owner.account,
        }
      )
    );
  });

  it("should allow the intended recipient to accept the license", async function () {
    const [owner, requester] = await viem.getWalletClients();
  
    const dataLicensing = await viem.deployContract("DataLicensing");
  
    const dataHash =
      "0x1111111111111111111111111111111111111111111111111111111111111111";
  
    await dataLicensing.write.registerDataAsset([
      dataHash,
      "Health and fitness",
    ]);
  
    const requestedDuration = 30n * 24n * 60n * 60n;
  
    await dataLicensing.write.requestLicense(
      [1n, 0, requestedDuration],
      {
        account: requester.account,
      }
    );
  
    await dataLicensing.write.reviewLicenseRequest(
      [1n, true],
      {
        account: owner.account,
      }
    );
  
    await dataLicensing.write.acceptLicense(
      [1n],
      {
        account: requester.account,
      }
    );
  
    const license = await dataLicensing.read.licenses([1n]);
  
    // license[5] corresponds to "accepted" bool property.
    assert.equal(license[5], true);
  });

  it("should reject acceptance from someone who is not the intended recipient", async function () {
    const [owner, requester, randomUser] = await viem.getWalletClients();
  
    const dataLicensing = await viem.deployContract("DataLicensing");
  
    const dataHash =
      "0x1111111111111111111111111111111111111111111111111111111111111111";
  
    await dataLicensing.write.registerDataAsset([
      dataHash,
      "Health and fitness",
    ]);
  
    const requestedDuration = 30n * 24n * 60n * 60n;
  
    await dataLicensing.write.requestLicense(
      [1n, 0, requestedDuration],
      {
        account: requester.account,
      }
    );
  
    await dataLicensing.write.reviewLicenseRequest(
      [1n, true],
      {
        account: owner.account,
      }
    );
  
    await assert.rejects(
      dataLicensing.write.acceptLicense(
        [1n],
        {
          account: randomUser.account,
        }
      )
    );
  });

  it("should reject accepting the same license twice", async function () {
    const [owner, requester] = await viem.getWalletClients();
  
    const dataLicensing = await viem.deployContract("DataLicensing");
  
    const dataHash =
      "0x1111111111111111111111111111111111111111111111111111111111111111";
  
    await dataLicensing.write.registerDataAsset([
      dataHash,
      "Health and fitness",
    ]);
  
    const requestedDuration = 30n * 24n * 60n * 60n;
  
    await dataLicensing.write.requestLicense(
      [1n, 0, requestedDuration],
      {
        account: requester.account,
      }
    );
  
    await dataLicensing.write.reviewLicenseRequest(
      [1n, true],
      {
        account: owner.account,
      }
    );
  
    await dataLicensing.write.acceptLicense(
      [1n],
      {
        account: requester.account,
      }
    );
  
    await assert.rejects(
      dataLicensing.write.acceptLicense(
        [1n],
        {
          account: requester.account,
        }
      )
    );
  });

  it("should allow the data owner to revoke a license", async function () {
    const [owner, requester] = await viem.getWalletClients();
  
    const dataLicensing = await viem.deployContract("DataLicensing");
  
    const dataHash =
      "0x1111111111111111111111111111111111111111111111111111111111111111";
  
    await dataLicensing.write.registerDataAsset([
      dataHash,
      "Health and fitness",
    ]);
  
    const requestedDuration = 30n * 24n * 60n * 60n;
  
    await dataLicensing.write.requestLicense(
      [1n, 0, requestedDuration],
      {
        account: requester.account,
      }
    );
  
    await dataLicensing.write.reviewLicenseRequest(
      [1n, true],
      {
        account: owner.account,
      }
    );
  
    await dataLicensing.write.revokeLicense(
      [1n],
      {
        account: owner.account,
      }
    );
  
    const license = await dataLicensing.read.licenses([1n]);
  
    // [6] is the revoked property
    assert.equal(license[6], true);
  });

  it("should reject revocation from someone who is not the data owner", async function () {
    const [owner, requester, randomUser] = await viem.getWalletClients();
  
    const dataLicensing = await viem.deployContract("DataLicensing");
  
    const dataHash =
      "0x1111111111111111111111111111111111111111111111111111111111111111";
  
    await dataLicensing.write.registerDataAsset([
      dataHash,
      "Health and fitness",
    ]);
  
    const requestedDuration = 30n * 24n * 60n * 60n;
  
    await dataLicensing.write.requestLicense(
      [1n, 0, requestedDuration],
      {
        account: requester.account,
      }
    );
  
    await dataLicensing.write.reviewLicenseRequest(
      [1n, true],
      {
        account: owner.account,
      }
    );
  
    await assert.rejects(
      dataLicensing.write.revokeLicense(
        [1n],
        {
          account: randomUser.account,
        }
      )
    );
  });

  it("should reject revoking the same license twice", async function () {
    const [owner, requester] = await viem.getWalletClients();
  
    const dataLicensing = await viem.deployContract("DataLicensing");
  
    const dataHash =
      "0x1111111111111111111111111111111111111111111111111111111111111111";
  
    await dataLicensing.write.registerDataAsset([
      dataHash,
      "Health and fitness",
    ]);
  
    const requestedDuration = 30n * 24n * 60n * 60n;
  
    await dataLicensing.write.requestLicense(
      [1n, 0, requestedDuration],
      {
        account: requester.account,
      }
    );
  
    await dataLicensing.write.reviewLicenseRequest(
      [1n, true],
      {
        account: owner.account,
      }
    );
  
    await dataLicensing.write.revokeLicense(
      [1n],
      {
        account: owner.account,
      }
    );
  
    await assert.rejects(
      dataLicensing.write.revokeLicense(
        [1n],
        {
          account: owner.account,
        }
      )
    );
  });

  it("should return true for an accepted and active license", async function () {
    const [owner, requester] = await viem.getWalletClients();
  
    const dataLicensing = await viem.deployContract("DataLicensing");
  
    const dataHash =
      "0x1111111111111111111111111111111111111111111111111111111111111111";
  
    await dataLicensing.write.registerDataAsset([
      dataHash,
      "Health and fitness",
    ]);
  
    const requestedDuration = 30n * 24n * 60n * 60n;
  
    await dataLicensing.write.requestLicense(
      [1n, 0, requestedDuration],
      {
        account: requester.account,
      }
    );
  
    await dataLicensing.write.reviewLicenseRequest(
      [1n, true],
      {
        account: owner.account,
      }
    );
  
    await dataLicensing.write.acceptLicense(
      [1n],
      {
        account: requester.account,
      }
    );
  
    const isValid = await dataLicensing.read.isLicenseValid([1n]);
  
    assert.equal(isValid, true);
  });

  it("should return false for a license that has not been accepted", async function () {
    const [owner, requester] = await viem.getWalletClients();
  
    const dataLicensing = await viem.deployContract("DataLicensing");
  
    const dataHash =
      "0x1111111111111111111111111111111111111111111111111111111111111111";
  
    await dataLicensing.write.registerDataAsset([
      dataHash,
      "Health and fitness",
    ]);
  
    const requestedDuration = 30n * 24n * 60n * 60n;
  
    await dataLicensing.write.requestLicense(
      [1n, 0, requestedDuration],
      {
        account: requester.account,
      }
    );
  
    await dataLicensing.write.reviewLicenseRequest(
      [1n, true],
      {
        account: owner.account,
      }
    );
  
    const isValid = await dataLicensing.read.isLicenseValid([1n]);
  
    assert.equal(isValid, false);
  });

  it("should return false for a non-existing license", async function () {
    const dataLicensing = await viem.deployContract("DataLicensing");
  
    const isValid = await dataLicensing.read.isLicenseValid([999n]);
  
    assert.equal(isValid, false);
  });

  it("should return false after a license expires", async function () {
    const [owner, requester] = await viem.getWalletClients();
  
    const dataLicensing = await viem.deployContract("DataLicensing");
  
    const dataHash =
      "0x1111111111111111111111111111111111111111111111111111111111111111";
  
    await dataLicensing.write.registerDataAsset([
      dataHash,
      "Health and fitness",
    ]);
  
    const requestedDuration = 24n * 60n * 60n; // 1 day
  
    await dataLicensing.write.requestLicense(
      [1n, 0, requestedDuration],
      {
        account: requester.account,
      }
    );
  
    await dataLicensing.write.reviewLicenseRequest(
      [1n, true],
      {
        account: owner.account,
      }
    );
  
    await dataLicensing.write.acceptLicense(
      [1n],
      {
        account: requester.account,
      }
    );
  
    let isValid = await dataLicensing.read.isLicenseValid([1n]);
  
    assert.equal(isValid, true);
  
    // .increase() mines a new block with its timestamp moved 
    // forward by the number of seconds specified
    await networkHelpers.time.increase(
      requestedDuration + 1n
    );
  
    isValid = await dataLicensing.read.isLicenseValid([1n]);
  
    assert.equal(isValid, false);
  });
});