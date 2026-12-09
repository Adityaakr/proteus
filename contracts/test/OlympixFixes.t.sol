// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {DealEscrow} from "../src/DealEscrow.sol";
import {MockUSDC} from "../src/MockUSDC.sol";

/// @dev 6-decimal token that burns 1% on every transfer, standing in for a fee-on-transfer stablecoin.
contract FeeOnTransferUSDC is ERC20 {
    constructor() ERC20("Fee USDC", "fUSDC") {}

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function _update(address from, address to, uint256 value) internal override {
        if (from != address(0) && to != address(0) && value > 1) {
            uint256 fee = value / 100;
            super._update(from, address(0), fee);
            value -= fee;
        }
        super._update(from, to, value);
    }
}

/// @notice Regression tests for the fixes recorded in OLYMPIX_SUBMISSION.md.
contract OlympixFixesTest is Test {
    DealEscrow escrow;
    MockUSDC usdc;

    uint256 buyerPk = 0xB0B;
    uint256 sellerPk = 0x5E11;
    address buyer;
    address seller;
    address payee = address(0xBEEF);
    address owner = address(0x0A11CE);
    address arbiter = address(0xA1B1);

    uint256 constant PREPAID = 1_440_000_000; // $1,440 in micro-USDC
    uint64 start;
    uint64 end;
    uint64 grace = 3 days;

    function setUp() public {
        buyer = vm.addr(buyerPk);
        seller = vm.addr(sellerPk);
        usdc = new MockUSDC();
        escrow = new DealEscrow(address(usdc), owner, arbiter);
        usdc.mint(buyer, 10_000_000_000);
        vm.prank(buyer);
        usdc.approve(address(escrow), type(uint256).max);
        start = uint64(block.timestamp);
        end = start + 30 days;
    }

    /* ----------------------------- helpers ----------------------------- */

    function terms(uint256 dealId, address token) internal view returns (DealEscrow.Terms memory t) {
        t = DealEscrow.Terms({
            dealId: dealId,
            buyer: buyer,
            seller: seller,
            payee: payee,
            usdc: token,
            productId: keccak256("order-support"),
            unitNum: 960_000,
            unitDen: 1,
            maxUnits: 1500,
            prepaid: PREPAID,
            start: start,
            end: end,
            grace: grace,
            publicTermsHash: keccak256("public terms"),
            nonce: 1,
            expiry: uint64(block.timestamp + 1 hours)
        });
    }

    function sign(uint256 pk, bytes32 digest) internal pure returns (bytes memory) {
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(pk, digest);
        return abi.encodePacked(r, s, v);
    }

    function fund(uint256 dealId) internal {
        DealEscrow.Terms memory t = terms(dealId, address(usdc));
        bytes32 digest = escrow.hashTerms(t);
        escrow.createAndFundDeal(t, sign(buyerPk, digest), sign(sellerPk, digest));
    }

    function settle(uint256 dealId, uint256 amount, uint256 units, uint256 nonce) internal {
        DealEscrow.Deal memory deal = escrow.getDeal(dealId);
        bytes32 root = keccak256(abi.encode("receipts", nonce));
        DealEscrow.Acceptance memory a = DealEscrow.Acceptance({
            dealId: dealId,
            termsHash: deal.termsHash,
            cumulativeAmount: amount,
            cumulativeUnits: units,
            receiptsRoot: root,
            nonce: nonce,
            expiry: uint64(block.timestamp + 1 hours)
        });
        DealEscrow.Delivery memory d = DealEscrow.Delivery({dealId: dealId, receiptsRoot: root, cumulativeUnits: units});
        escrow.settleAcceptedUsage(dealId, a, sign(buyerPk, escrow.hashAcceptance(a)), d, sign(sellerPk, escrow.hashDelivery(d)));
    }

    /* -------- F-01: the escrow itself can never be a party ------------ */

    function test_fix_rejectsEscrowAsPayee() public {
        DealEscrow.Terms memory t = terms(1, address(usdc));
        t.payee = address(escrow);
        bytes32 digest = escrow.hashTerms(t);
        vm.expectRevert(DealEscrow.BadTerms.selector);
        escrow.createAndFundDeal(t, sign(buyerPk, digest), sign(sellerPk, digest));
    }

    function test_fix_rejectsEscrowAsBuyer() public {
        DealEscrow.Terms memory t = terms(1, address(usdc));
        t.buyer = address(escrow);
        bytes32 digest = escrow.hashTerms(t);
        vm.expectRevert(DealEscrow.BadTerms.selector);
        escrow.createAndFundDeal(t, sign(buyerPk, digest), sign(sellerPk, digest));
    }

    function test_fix_rejectsEscrowAsSeller() public {
        DealEscrow.Terms memory t = terms(1, address(usdc));
        t.seller = address(escrow);
        bytes32 digest = escrow.hashTerms(t);
        vm.expectRevert(DealEscrow.BadTerms.selector);
        escrow.createAndFundDeal(t, sign(buyerPk, digest), sign(sellerPk, digest));
    }

    /* ------- F-02: funding credits only what actually arrived ---------- */

    function test_fix_rejectsFeeOnTransferDeposit() public {
        FeeOnTransferUSDC feeToken = new FeeOnTransferUSDC();
        DealEscrow feeEscrow = new DealEscrow(address(feeToken), owner, arbiter);
        feeToken.mint(buyer, 10_000_000_000);
        vm.prank(buyer);
        feeToken.approve(address(feeEscrow), type(uint256).max);

        DealEscrow.Terms memory t = terms(1, address(feeToken));
        bytes32 digest = feeEscrow.hashTerms(t);
        vm.expectRevert(DealEscrow.BadTerms.selector);
        feeEscrow.createAndFundDeal(t, sign(buyerPk, digest), sign(sellerPk, digest));
    }

    function test_fix_standardTokenStillFunds() public {
        fund(1);
        (uint256 dep,,, uint256 rem) = escrow.balances(1);
        assertEq(dep, PREPAID);
        assertEq(rem, PREPAID);
        assertEq(usdc.balanceOf(address(escrow)), PREPAID);
    }

    /* ---- F-03: a fully settled deal closes instead of reverting ------- */

    function test_fix_fullySettledDealCloses() public {
        fund(1);
        settle(1, PREPAID, 100, 1);
        assertEq(uint256(escrow.getDeal(1).status), uint256(DealEscrow.Status.Funded));

        vm.warp(uint256(end) + uint256(grace));
        uint256 buyerBefore = usdc.balanceOf(buyer);
        escrow.refundUnused(1);

        assertEq(usdc.balanceOf(buyer), buyerBefore, "nothing to refund");
        assertEq(uint256(escrow.getDeal(1).status), uint256(DealEscrow.Status.Closed));
        (,,, uint256 rem) = escrow.balances(1);
        assertEq(rem, 0);

        vm.expectRevert(DealEscrow.WrongStatus.selector);
        escrow.refundUnused(1);
    }

    function test_fix_partialSettlementStillRefunds() public {
        fund(1);
        settle(1, 96_000_000, 100, 1);
        vm.warp(uint256(end) + uint256(grace));
        uint256 before = usdc.balanceOf(buyer);
        escrow.refundUnused(1);
        assertEq(usdc.balanceOf(buyer), before + PREPAID - 96_000_000);
        assertEq(uint256(escrow.getDeal(1).status), uint256(DealEscrow.Status.Closed));
    }
}
