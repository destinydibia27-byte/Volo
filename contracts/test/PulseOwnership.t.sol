// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "../src/PulseAutomation.sol";
import "./PulseAutomation.t.sol"; // MockUSDC

/// Who may do what: the owner, the executor, and everyone else. The point of these tests is that
/// the owner can do exactly one thing (replace the executor) and nothing to anyone's money, that
/// ownership can neither be lost by a typo nor renounced, and that the executor cannot choose an
/// amount.
contract PulseOwnershipTest is Test {
    event ExecutorUpdated(address indexed newExecutor);
    event ExecutionRejected(uint256 indexed id, string reason);
    event OwnershipTransferStarted(address indexed previousOwner, address indexed newOwner);

    MockUSDC usdc;
    PulseAutomation pulse;

    address deployer = address(0xD00D); // throwaway key that ran the deployment
    address safe = address(0x5AFE); // the real owner (a multisig in real life)
    address executor = address(0xE8EC);
    address user = address(0xA11CE);
    address savings = address(0x5A71);
    address stranger = address(0xBAD);

    uint256 constant USDC = 1e6;
    uint256 constant WEEK = 7 days;
    uint256 constant FRIDAY_TS = 1_800_000_000;
    uint8 constant FRIDAY = 5;

    uint256 id;

    function setUp() public {
        vm.warp(FRIDAY_TS);
        usdc = new MockUSDC();
        // The deployer runs the deployment but the OWNER is somebody else.
        vm.prank(deployer);
        pulse = new PulseAutomation(executor, safe);

        usdc.mint(user, 1_000 * USDC);
        vm.prank(user);
        usdc.approve(address(pulse), type(uint256).max);

        vm.prank(user);
        id = pulse.createPermission(
            address(usdc), savings, 10 * USDC, 10 * USDC, WEEK, block.timestamp + 365 days,
            FRIDAY, PulseAutomation.Op.GTE, 0
        );
    }

    function _run(uint256 amount) internal {
        vm.prank(executor);
        pulse.execute(id, amount);
    }

    // ------------------------------------------------------------- who the owner is

    function test_owner_isWhoWasPassedIn_notTheDeployer() public view {
        assertEq(pulse.owner(), safe);
        assertTrue(pulse.owner() != deployer);
    }

    function test_deployer_hasNoPowerAtAll() public {
        vm.prank(deployer);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, deployer));
        pulse.setExecutor(deployer);

        vm.prank(deployer);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, deployer));
        pulse.transferOwnership(deployer);
    }

    function test_constructor_refusesZeroOwnerAndZeroExecutor() public {
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableInvalidOwner.selector, address(0)));
        new PulseAutomation(executor, address(0));

        vm.expectRevert("Pulse: bad executor");
        new PulseAutomation(address(0), safe);
    }

    // ------------------------------------------------------------- what the owner can do

    function test_owner_canReplaceTheExecutor_andOnlyTheNewOneWorks() public {
        address fresh = address(0xFE55);
        vm.expectEmit(true, false, false, true);
        emit ExecutorUpdated(fresh);
        vm.prank(safe);
        pulse.setExecutor(fresh);

        vm.prank(executor);
        vm.expectRevert("Pulse: caller is not executor");
        pulse.execute(id, 10 * USDC);

        vm.prank(fresh);
        pulse.execute(id, 10 * USDC);
        assertEq(usdc.balanceOf(savings), 10 * USDC);
    }

    function test_setExecutor_onlyTheOwner() public {
        for (uint256 i = 0; i < 3; i++) {
            address who = i == 0 ? stranger : (i == 1 ? executor : user);
            vm.prank(who);
            vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, who));
            pulse.setExecutor(who);
        }
        assertEq(pulse.executor(), executor);
    }

    function test_owner_canHaltEveryExecution_bySettingTheExecutorToZero() public {
        vm.prank(safe);
        pulse.setExecutor(address(0));
        assertEq(pulse.executor(), address(0));

        // The old executor is out, and nobody can call as address(0), so nothing can run.
        vm.prank(executor);
        vm.expectRevert("Pulse: caller is not executor");
        pulse.execute(id, 10 * USDC);
        vm.prank(stranger);
        vm.expectRevert("Pulse: caller is not executor");
        pulse.execute(id, 10 * USDC);
        assertEq(usdc.balanceOf(savings), 0);

        // And it can be switched back on.
        vm.prank(safe);
        pulse.setExecutor(executor);
        _run(10 * USDC);
        assertEq(usdc.balanceOf(savings), 10 * USDC);
    }

    // ------------------------------------------------- what the owner can NOT do

    function test_owner_cannotTouchAnyUsersPermission() public {
        vm.startPrank(safe);
        vm.expectRevert("Pulse: not owner");
        pulse.pause(id);
        vm.expectRevert("Pulse: not owner");
        pulse.cancel(id);
        vm.stopPrank();
        assertEq(uint8(pulse.getPermission(id).status), uint8(PulseAutomation.Status.Active));
    }

    function test_owner_cannotExecute_unlessItIsAlsoTheExecutor() public {
        vm.prank(safe);
        vm.expectRevert("Pulse: caller is not executor");
        pulse.execute(id, 10 * USDC);
        assertEq(usdc.balanceOf(savings), 0);
    }

    function test_contractNeverHoldsFunds_evenIfSomeoneSendsItAnApproval() public {
        _run(10 * USDC);
        assertEq(usdc.balanceOf(address(pulse)), 0);
        assertEq(usdc.balanceOf(savings), 10 * USDC);
    }

    // ------------------------------------------------------------- two-step ownership

    function test_transferOwnership_isTwoStep_andOldOwnerKeepsPowerUntilAccepted() public {
        address next = address(0x4E87);
        vm.expectEmit(true, true, false, false);
        emit OwnershipTransferStarted(safe, next);
        vm.prank(safe);
        pulse.transferOwnership(next);

        assertEq(pulse.owner(), safe, "nothing changes until the new owner accepts");
        assertEq(pulse.pendingOwner(), next);

        // The old owner can still act, the pending one cannot yet.
        vm.prank(next);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, next));
        pulse.setExecutor(next);
        vm.prank(safe);
        pulse.setExecutor(executor);
    }

    function test_transferOwnership_toTheWrongAddress_isHarmlessBecauseItIsNeverAccepted() public {
        address typo = address(0x7190); // nobody holds this key
        vm.prank(safe);
        pulse.transferOwnership(typo);
        // The owner is unchanged and can simply name the right address instead.
        assertEq(pulse.owner(), safe);
        vm.prank(safe);
        pulse.transferOwnership(address(0x4E87));
        assertEq(pulse.pendingOwner(), address(0x4E87));
    }

    function test_acceptOwnership_onlyThePendingOwner_thenTheOldOwnerLosesPower() public {
        address next = address(0x4E87);
        vm.prank(safe);
        pulse.transferOwnership(next);

        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger));
        pulse.acceptOwnership();

        vm.prank(next);
        pulse.acceptOwnership();
        assertEq(pulse.owner(), next);
        assertEq(pulse.pendingOwner(), address(0));

        vm.prank(safe);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, safe));
        pulse.setExecutor(safe);
        vm.prank(next);
        pulse.setExecutor(address(0xFE55));
    }

    function test_renounceOwnership_isDisabled_forTheOwnerAndForEveryoneElse() public {
        vm.prank(safe);
        vm.expectRevert("Pulse: renouncing ownership is disabled");
        pulse.renounceOwnership();
        assertEq(pulse.owner(), safe);

        vm.prank(stranger);
        vm.expectRevert(abi.encodeWithSelector(Ownable.OwnableUnauthorizedAccount.selector, stranger));
        pulse.renounceOwnership();
        assertEq(pulse.owner(), safe);
    }

    // ------------------------------------------------- the amount is fixed at creation

    function test_creation_requiresAnAmountAboveZeroAndWithinTheWeeklyCap() public {
        vm.startPrank(user);
        vm.expectRevert("Pulse: bad caps");
        pulse.createPermission(
            address(usdc), savings, 0, 10 * USDC, WEEK, block.timestamp + 30 days, FRIDAY, PulseAutomation.Op.GTE, 0
        );
        vm.expectRevert("Pulse: bad caps");
        pulse.createPermission(
            address(usdc), savings, 10 * USDC + 1, 10 * USDC, WEEK, block.timestamp + 30 days, FRIDAY, PulseAutomation.Op.GTE, 0
        );
        vm.stopPrank();
    }

    function test_executor_cannotPickASmallerAmount() public {
        vm.expectEmit(true, false, false, true);
        emit ExecutionRejected(id, "Amount is not the approved amount");
        _run(1 * USDC);
        assertEq(usdc.balanceOf(savings), 0);
    }

    function test_aWrongAmount_doesNotConsumeTheDay_soTheRightOneStillSendsToday() public {
        _run(3 * USDC); // refused
        _run(10 * USDC + 1); // refused
        assertEq(pulse.getPermission(id).lastExecutionDay, type(uint256).max);
        _run(10 * USDC); // the approved amount still goes through the same day
        assertEq(usdc.balanceOf(savings), 10 * USDC);
    }

    function testFuzz_executor_neverMovesAnythingExceptTheApprovedAmount(uint256 amount) public {
        vm.assume(amount != 10 * USDC);
        _run(amount);
        assertEq(usdc.balanceOf(savings), 0);
        assertEq(pulse.getPermission(id).spentInWindow, 0);
    }
}
