import { network } from "hardhat";

const CONTRACT_ADDRESS =
  "0x00776a5A8F03549808Cc6090Bb95278AB47491e3";

const { viem } = await network.create();

const dataLicensing = await viem.getContractAt(
  "DataLicensing",
  CONTRACT_ADDRESS,
);

const dataHash =
  "0x1111111111111111111111111111111111111111111111111111111111111111";

const transactionHash =
  await dataLicensing.write.registerDataAsset([
    dataHash,
    "Health and fitness",
  ]);

console.log("Transaction hash:", transactionHash);