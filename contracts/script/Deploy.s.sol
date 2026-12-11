// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Script, console2} from "forge-std/Script.sol";
import {DealEscrow} from "../src/DealEscrow.sol";

/**
 * Deploy DealEscrow (Arc testnet, Arc mainnet or a local Arc anvil).
 *   USDC_ADDRESS   ERC-20 USDC interface (Arc: 0x3600000000000000000000000000000000000000)
 *   ESCROW_OWNER   owner (pause only), defaults to deployer
 *   ESCROW_ARBITER arbiter for disputes, defaults to deployer
 * Run: arc-forge script script/Deploy.s.sol --rpc-url <rpc> --private-key $DEPLOYER_PRIVATE_KEY --broadcast
 *
 * Writes deployments/<chainId>.json and deployments/latest.json. A redeploy keeps the record of the escrows before it:
 * the earlier `dealEscrow` moves to the front of `previousDealEscrows`, because deals signed against it keep settling
 * there (the API takes that list as ESCROW_PREVIOUS_ADDRESSES; see DEPLOYMENT.md, escrow migration).
 */
contract Deploy is Script {
    function run() external {
        address usdc = vm.envAddress("USDC_ADDRESS");
        address deployer = vm.addr(vm.envUint("DEPLOYER_PRIVATE_KEY"));
        address owner = vm.envOr("ESCROW_OWNER", deployer);
        address arbiter = vm.envOr("ESCROW_ARBITER", deployer);
        string memory path = string.concat("deployments/", vm.toString(block.chainid), ".json");

        vm.startBroadcast();
        DealEscrow escrow = new DealEscrow(usdc, owner, arbiter);
        vm.stopBroadcast();
        console2.log("DealEscrow deployed at", address(escrow));
        string memory previous = previousEscrows(path, address(escrow));

        string memory json = string.concat(
            '{"dealEscrow":"', vm.toString(address(escrow)),
            '","usdc":"', vm.toString(usdc),
            '","chainId":', vm.toString(block.chainid),
            ',"previousDealEscrows":[', previous, "]}"
        );
        vm.writeFile("deployments/latest.json", json);
        vm.writeFile(path, json);
    }

    /// The JSON array body (quoted addresses) of the escrows this deployment supersedes, newest first, without
    /// `current` or duplicates (a rerun after a failed broadcast or a dry run recorded `current` already).
    function previousEscrows(string memory path, address current) internal view returns (string memory out) {
        if (!vm.exists(path)) return "";
        string memory raw = vm.readFile(path);
        if (bytes(raw).length == 0 || !vm.keyExistsJson(raw, ".dealEscrow")) return "";
        address[] memory older = vm.keyExistsJson(raw, ".previousDealEscrows") ? vm.parseJsonAddressArray(raw, ".previousDealEscrows") : new address[](0);
        address[] memory all = new address[](older.length + 1);
        all[0] = vm.parseJsonAddress(raw, ".dealEscrow");
        for (uint256 i = 0; i < older.length; i++) all[i + 1] = older[i];
        for (uint256 i = 0; i < all.length; i++) {
            bool skip = all[i] == current;
            for (uint256 j = 0; j < i && !skip; j++) skip = all[j] == all[i];
            if (skip) continue;
            out = string.concat(out, bytes(out).length == 0 ? '"' : ',"', vm.toString(all[i]), '"');
        }
    }
}
