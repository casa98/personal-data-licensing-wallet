import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

export default buildModule("DataLicensingModule", (m) => {
  const dataLicensing = m.contract("DataLicensing");

  return { dataLicensing };
});