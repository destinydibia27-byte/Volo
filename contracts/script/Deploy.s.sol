// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Script.sol";
import "../src/PulseAutomation.sol";

/// Usage:
///   OWNER_ADDRESS=0x... EXECUTOR_ADDRESS=0x... forge script script/Deploy.s.sol:Deploy \
///     --rpc-url $ARBITRUM_SEPOLIA_RPC_URL --private-key $DEPLOYER_PRIVATE_KEY --broadcast
///
/// OWNER_ADDRESS is who controls setExecutor(). It is deliberately NOT the deployer: the deploying
/// key only pays for the deployment and holds no power afterwards, so losing it costs nothing.
/// Point it at a multisig (a Safe) or a hardware wallet you control.
contract Deploy is Script {
    function run() external returns (PulseAutomation pulse) {
        address owner = vm.envAddress("OWNER_ADDRESS");
        address executor = vm.envAddress("EXECUTOR_ADDRESS");
        require(owner != address(0), "OWNER_ADDRESS not set");
        require(executor != address(0), "EXECUTOR_ADDRESS not set");

        vm.startBroadcast();
        pulse = new PulseAutomation(executor, owner);
        vm.stopBroadcast();

        console2.log("PulseAutomation deployed at:", address(pulse));
        console2.log("owner:", pulse.owner());
        console2.log("executor:", pulse.executor());
    }
}
