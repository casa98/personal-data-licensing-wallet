import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { network } from "hardhat";

describe("DataLicensing", async function () {
  const { viem } = await network.create();

  it("Should register a data asset", async function () {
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
});