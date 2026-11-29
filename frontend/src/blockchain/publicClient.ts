import { createClient, http } from "viem";
import { sepolia } from "./config";

export const publicClient = createClient({ chain: sepolia, transport: http() });
