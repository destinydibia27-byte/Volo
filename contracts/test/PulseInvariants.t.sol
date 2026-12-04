// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import "../src/PulseAutomation.sol";
import "./PulseAutomation.t.sol"; // MockUSDC

/// Plays random sequences of actions against the contract: people creating, pausing and cancelling
/// permissions, the executor (and strangers) trying random amounts, the owner swapping or halting
/// the executor, and time jumping around. It keeps its own record ("ghost" state) of what must be
/// true, and flags a violation whenever the contract does something the rules forbid.
contract PulseHandler is Test {
    PulseAutomation public pulse;
    MockUSDC public usdc;
    address public safe;

    address[3] public users;
    address[2] public recipients;
    uint256[] public ids;

    uint256 constant USDC = 1e6;
    uint256 public constant START_BALANCE = 1_000_000 * USDC;

    // what each permission was created with (it must never change)
    mapping(uint256 => address) public gOwner;
    mapping(uint256 => address) public gRecipient;
    mapping(uint256 => uint256) public gAmount;
    mapping(uint256 => uint256) public gCap;
    mapping(uint256 => uint256) public gWindow;
    mapping(uint256 => uint256) public gExpires;
    mapping(uint256 => uint8) public gWeekday;
    mapping(uint256 => bool) public gCancelled;
    mapping(uint256 => bool) public gPaused;
    mapping(uint256 => bool) public gSentOnce;
    mapping(uint256 => uint256) public gLastSendDay;

    uint256 public gTotalSent;
    uint256 public sends;
    uint256 public refusals;
    string public violation;

    constructor(PulseAutomation _pulse, MockUSDC _usdc, address _safe, address[3] memory _users, address[2] memory _recipients) {
        pulse = _pulse;
        usdc = _usdc;
        safe = _safe;
        users = _users;
        recipients = _recipients;
    }

    function idCount() external view returns (uint256) {
        return ids.length;
    }

    function _flag(string memory why) internal {
        if (bytes(violation).length == 0) violation = why;
    }

    function _pick(uint256 seed) internal view returns (uint256 id, bool ok) {
        if (ids.length == 0) return (0, false);
        return (ids[seed % ids.length], true);
    }

    function create(uint256 u, uint256 r, uint256 amt, uint256 cap, uint256 weekday, uint256 lifetimeDays, uint256 windowWeeks) external {
        address user = users[u % 3];
        address recipient = recipients[r % 2];
        amt = bound(amt, 1, 5 * USDC);
        // With a 1-week window and a weekday schedule only one send fits per window, so the weekly cap
        // could never be reached. Longer windows (1 to 4 weeks) let several sends land in one window,
        // which is where the cap really has to hold.
        cap = bound(cap, amt, 12 * USDC);
        uint256 window = bound(windowWeeks, 1, 4) * 7 days;
        uint8 wd = uint8(weekday % 7);
        uint256 expires = block.timestamp + bound(lifetimeDays, 1, 60) * 1 days;
        vm.prank(user);
        uint256 id = pulse.createPermission(address(usdc), recipient, amt, cap, window, expires, wd, PulseAutomation.Op.GTE, 0);
        ids.push(id);
        gOwner[id] = user;
        gRecipient[id] = recipient;
        gAmount[id] = amt;
        gCap[id] = cap;
        gWindow[id] = window;
        gExpires[id] = expires;
        gWeekday[id] = wd;
    }

    /// Anyone calls execute with some amount. Mostly nonsense: wrong day, wrong amount, wrong caller.
    function execute(uint256 idSeed, uint256 amtSeed, bool approvedAmount, bool legitCaller) external {
        (uint256 id, bool ok) = _pick(idSeed);
        if (!ok) return;
        address caller = legitCaller ? pulse.executor() : address(uint160(0xBAD0 + (amtSeed % 5)));
        uint256 amount = approvedAmount ? gAmount[id] : bound(amtSeed, 0, 30 * USDC);
        _tryExecute(id, amount, caller);
    }

    /// Behaves like the real worker: jumps to the permission's own weekday and sends the approved
    /// amount as the executor. This is what makes real sends common, so the rules are really tested.
    function executeOnItsDay(uint256 idSeed, uint256 hour) external {
        (uint256 id, bool ok) = _pick(idSeed);
        if (!ok) return;
        uint256 day = block.timestamp / 1 days;
        uint256 add = (uint256(gWeekday[id]) + 7 - ((day + 4) % 7)) % 7;
        if (add != 0) vm.warp((day + add) * 1 days + bound(hour, 0, 23) * 1 hours);
        _tryExecute(id, gAmount[id], pulse.executor());
    }

    function _tryExecute(uint256 id, uint256 amount, address caller) internal {
        address recipient = gRecipient[id];
        uint256 before = usdc.balanceOf(recipient);
        uint256 day = block.timestamp / 1 days;
        uint8 today = uint8((day + 4) % 7);

        vm.prank(caller);
        try pulse.execute(id, amount) {
            uint256 got = usdc.balanceOf(recipient) - before;
            if (got == 0) {
                refusals++;
                return;
            }
            // ----- something was sent: every rule must have held
            sends++;
            gTotalSent += got;
            if (caller != pulse.executor()) _flag("a send was triggered by someone who is not the executor");
            if (got != gAmount[id]) _flag("a send was not exactly the approved amount");
            if (amount != gAmount[id]) _flag("a send happened for an amount other than the approved one");
            if (gCancelled[id]) _flag("a cancelled permission sent funds");
            if (gPaused[id]) _flag("a paused permission sent funds");
            if (today != gWeekday[id]) _flag("a send happened on the wrong weekday");
            if (block.timestamp >= gExpires[id]) _flag("a send happened after expiry");
            if (gSentOnce[id] && gLastSendDay[id] == day) _flag("two sends in the same UTC day");
            gSentOnce[id] = true;
            gLastSendDay[id] = day;
        } catch {
            // a revert moves nothing; the state invariants check that nothing leaked
            refusals++;
        }
    }

    function warp(uint256 secs) external {
        vm.warp(block.timestamp + bound(secs, 1, 3 days));
    }

    function pause(uint256 idSeed) external {
        (uint256 id, bool ok) = _pick(idSeed);
        if (!ok) return;
        vm.prank(gOwner[id]);
        try pulse.pause(id) {
            gPaused[id] = true;
        } catch {}
    }

    function resume(uint256 idSeed) external {
        (uint256 id, bool ok) = _pick(idSeed);
        if (!ok) return;
        vm.prank(gOwner[id]);
        try pulse.resume(id) {
            gPaused[id] = false;
        } catch {}
    }

    function cancel(uint256 idSeed) external {
        (uint256 id, bool ok) = _pick(idSeed);
        if (!ok) return;
        vm.prank(gOwner[id]);
        try pulse.cancel(id) {
            gCancelled[id] = true;
            gPaused[id] = false;
        } catch {}
    }

    /// Someone who does not own a permission tries to pause or cancel it. It must always fail.
    function strangerTampers(uint256 idSeed, bool doCancel) external {
        (uint256 id, bool ok) = _pick(idSeed);
        if (!ok) return;
        address who = address(0xBAD0);
        vm.prank(who);
        if (doCancel) {
            try pulse.cancel(id) { _flag("a stranger cancelled someone else's permission"); } catch {}
        } else {
            try pulse.pause(id) { _flag("a stranger paused someone else's permission"); } catch {}
        }
    }

    /// The owner swaps the executor for a fresh address, or halts everything with address(0).
    function ownerRotatesOrHalts(uint256 seed, bool halt) external {
        vm.prank(safe);
        pulse.setExecutor(halt ? address(0) : address(uint160(0xE000 + (seed % 7))));
    }
}

contract PulseInvariantsTest is Test {
    MockUSDC usdc;
    PulseAutomation pulse;
    PulseHandler handler;

    address safe = address(0x5AFE);
    address[3] users = [address(0xA11CE), address(0xB0B), address(0xCA401)];
    address[2] recipients = [address(0x5A71), address(0xD07)];
    uint256 constant USDC = 1e6;
    uint256 constant START = 1_000_000 * USDC;

    function setUp() public {
        vm.warp(1_800_000_000);
        usdc = new MockUSDC();
        pulse = new PulseAutomation(address(0xE8EC), safe);
        for (uint256 i = 0; i < 3; i++) {
            usdc.mint(users[i], START);
            vm.prank(users[i]);
            usdc.approve(address(pulse), type(uint256).max);
        }
        handler = new PulseHandler(pulse, usdc, safe, users, recipients);

        targetContract(address(handler));
        bytes4[] memory selectors = new bytes4[](9);
        selectors[0] = PulseHandler.create.selector;
        selectors[1] = PulseHandler.execute.selector;
        selectors[2] = PulseHandler.warp.selector;
        selectors[3] = PulseHandler.pause.selector;
        selectors[4] = PulseHandler.resume.selector;
        selectors[5] = PulseHandler.cancel.selector;
        selectors[6] = PulseHandler.strangerTampers.selector;
        selectors[7] = PulseHandler.ownerRotatesOrHalts.selector;
        selectors[8] = PulseHandler.executeOnItsDay.selector;
        targetSelector(FuzzSelector({addr: address(handler), selectors: selectors}));
    }

    /// No rule was ever broken (wrong weekday, twice a day, wrong amount, after expiry, by a
    /// stranger, after pause or cancel...).
    function invariant_noRuleIsEverBroken() public view {
        assertEq(handler.violation(), "");
    }

    /// Whatever happens, a permission's terms never change after creation.
    function invariant_termsNeverChange() public view {
        for (uint256 i = 0; i < handler.idCount(); i++) {
            PulseAutomation.Permission memory p = pulse.getPermission(handler.ids(i));
            assertEq(p.owner, handler.gOwner(i), "owner changed");
            assertEq(p.recipient, handler.gRecipient(i), "recipient changed");
            assertEq(p.amountPerExecution, handler.gAmount(i), "amount changed");
            assertEq(p.maxPerWindow, handler.gCap(i), "cap changed");
            assertEq(p.windowSeconds, handler.gWindow(i), "window length changed");
            assertEq(p.expiresAt, handler.gExpires(i), "expiry changed");
            assertEq(p.weekday, handler.gWeekday(i), "weekday changed");
        }
    }

    /// A window never spends more than its cap.
    function invariant_spendingNeverExceedsTheCap() public view {
        for (uint256 i = 0; i < handler.idCount(); i++) {
            PulseAutomation.Permission memory p = pulse.getPermission(handler.ids(i));
            assertLe(p.spentInWindow, p.maxPerWindow);
        }
    }

    /// A cancelled permission stays cancelled.
    function invariant_cancelledStaysCancelled() public view {
        for (uint256 i = 0; i < handler.idCount(); i++) {
            if (handler.gCancelled(i)) {
                assertEq(uint8(pulse.getPermission(handler.ids(i)).status), uint8(PulseAutomation.Status.Cancelled));
            }
        }
    }

    /// The contract never holds funds, and the money only ever moves from users to the chosen
    /// recipients, by exactly the amounts the executor sent (nothing leaks anywhere else).
    function invariant_moneyOnlyMovesFromUsersToRecipients() public view {
        assertEq(usdc.balanceOf(address(pulse)), 0, "the contract holds funds");
        uint256 usersTotal;
        for (uint256 i = 0; i < 3; i++) usersTotal += usdc.balanceOf(users[i]);
        uint256 recipientsTotal;
        for (uint256 i = 0; i < 2; i++) recipientsTotal += usdc.balanceOf(recipients[i]);
        assertEq(usersTotal + recipientsTotal, 3 * START, "funds appeared or vanished");
        assertEq(recipientsTotal, handler.gTotalSent(), "recipients received something that was not recorded as sent");
    }

    function invariant_callSummary() public view {
        // Not a rule: shows the run exercised real sends and refusals.
        console2.log("permissions", handler.idCount());
        console2.log("sends", handler.sends());
        console2.log("refusals", handler.refusals());
    }
}
