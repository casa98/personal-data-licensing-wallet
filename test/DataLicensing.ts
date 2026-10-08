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
});