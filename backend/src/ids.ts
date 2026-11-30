const maxUint256 = (1n << 256n) - 1n;

export function parsePositiveUint256(value: unknown, label: string): bigint {
  if (typeof value !== "string" || !/^[1-9][0-9]{0,77}$/.test(value)) {
    throw new Error(`${label} must be a positive decimal integer without leading zeros`);
  }

  const id = BigInt(value);
  if (id > maxUint256) throw new Error(`${label} exceeds the uint256 maximum`);
  return id;
}
