// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {Deploy} from "../script/Deploy.s.sol";
import {DealEscrow} from "../src/DealEscrow.sol";

/// @notice The deployment record Deploy.s.sol writes (deployments/<chainId>.json). Contract, per DEPLOYMENT.md (escrow
/// migration): `dealEscrow` is the escrow just deployed and `previousDealEscrows` lists the escrows it supersedes, newest
/// first, once each, never the current one. Runs the real script in-process (no RPC, no broadcast) on chain ids no real
/// deployment uses, removes those records and puts deployments/latest.json back afterwards.
/// One test function on purpose: forge runs a suite's tests in parallel and every run() rewrites deployments/latest.json.
contract DeployRecordTest is Test {
    string constant LATEST = "deployments/latest.json";
    address constant USDC = 0x3600000000000000000000000000000000000000;
    address constant OLD = 0x5085A8400C95B9Cf0c9a3552cCFf31eA45D06a46;
    address constant OLDER = 0x2222222222222222222222222222222222222222;
    string constant SEED_OLD = '{"dealEscrow":"0x5085A8400C95B9Cf0c9a3552cCFf31eA45D06a46","usdc":"0x3600000000000000000000000000000000000000"}';

    Deploy script;
    string path;

    function setUp() public {
        vm.setEnv("USDC_ADDRESS", vm.toString(USDC));
        vm.setEnv("DEPLOYER_PRIVATE_KEY", "0xA11CE");
        script = new Deploy();
    }

    function useChain(uint256 chainId, string memory seed) internal {
        vm.chainId(chainId);
        path = string.concat("deployments/", vm.toString(chainId), ".json");
        if (bytes(seed).length > 0) vm.writeFile(path, seed);
        else if (vm.exists(path)) vm.removeFile(path);
    }

    function record() internal view returns (address current, address[] memory previous) {
        string memory raw = vm.readFile(path);
        current = vm.parseJsonAddress(raw, ".dealEscrow");
        previous = vm.parseJsonAddressArray(raw, ".previousDealEscrows");
    }

    function test_deploymentRecord() public {
        bool hadLatest = vm.exists(LATEST);
        string memory latest = hadLatest ? vm.readFile(LATEST) : "";
        uint256 start = vm.snapshotState();

        // 1. First deploy on a chain: no predecessors.
        useChain(4_242_420, "");
        script.run();
        (address a1, address[] memory p1) = record();
        vm.removeFile(path);

        // 2. Redeploy: the old escrow moves to previousDealEscrows.
        vm.revertToState(start);
        useChain(4_242_421, SEED_OLD);
        script.run();
        (address a2, address[] memory p2) = record();
        vm.removeFile(path);

        // 3. The reported failure: a dry run (or a broadcast that failed after forge's local execution) already
        // rewrote the record to the not-yet-deployed address X. The nonce was not consumed, so the rerun deploys at X
        // again; X must not be listed as its own predecessor.
        vm.revertToState(start);
        useChain(4_242_422, SEED_OLD);
        uint256 beforeDryRun = vm.snapshotState();
        script.run();
        (address dryRun,) = record();
        vm.revertToState(beforeDryRun);
        script.run();
        (address a3, address[] memory p3) = record();
        vm.removeFile(path);

        // 4. Successive redeploys over a record with repeats: newest first, once each.
        vm.revertToState(start);
        useChain(4_242_423, '{"dealEscrow":"0x5085A8400C95B9Cf0c9a3552cCFf31eA45D06a46","usdc":"0x3600000000000000000000000000000000000000","previousDealEscrows":["0x2222222222222222222222222222222222222222","0x5085a8400c95b9cf0c9a3552ccff31ea45d06a46","0x2222222222222222222222222222222222222222"]}');
        script.run();
        (address first,) = record();
        script.run();
        (address a4, address[] memory p4) = record();
        vm.removeFile(path);

        // Put the committed file back before asserting, so a failing assertion leaves no residue.
        if (hadLatest) vm.writeFile(LATEST, latest);
        else vm.removeFile(LATEST);

        assertTrue(a1.code.length > 0, "dealEscrow is the deployed contract");
        assertEq(address(DealEscrow(a1).USDC()), USDC);
        assertEq(p1.length, 0, "first deploy");

        assertTrue(a2 != OLD);
        assertEq(p2.length, 1, "redeploy");
        assertEq(p2[0], OLD);

        assertEq(a3, dryRun, "same nonce, same address");
        assertEq(p3.length, 1, "rerun after dry run lists only the real predecessor");
        assertEq(p3[0], OLD);

        assertTrue(a4 != first);
        assertEq(p4.length, 3, "successive redeploys");
        assertEq(p4[0], first);
        assertEq(p4[1], OLD);
        assertEq(p4[2], OLDER);
    }
}
