import { network } from "hardhat";

const CONTRACT_ADDRESS =
  "0x00776a5A8F03549808Cc6090Bb95278AB47491e3";

const { viem } = await network.create();

const dataLicensing = await viem.getContractAt(
  "DataLicensing",
  CONTRACT_ADDRESS,
);

const nextDataAssetId =
  await dataLicensing.read.nextDataAssetId();

console.log("Next data asset ID:", nextDataAssetId);

const [
  id,
  owner,
  dataHash,
  category,
  createdAt,
] = await dataLicensing.read.dataAssets([1n]);

console.log("\nData Asset #1");
console.log("ID:", id);
console.log("Owner:", owner);
console.log("Data hash:", dataHash);
console.log("Category:", category);
console.log("Created at:", createdAt);
console.log(
  "Created at (UTC):",
  new Date(Number(createdAt) * 1000).toISOString(),
);