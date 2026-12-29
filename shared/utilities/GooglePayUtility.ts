/*
 * Do not remove or alter the notices in this preamble.
 *
 * This software is owned by Worldline and may not be be altered, copied, reproduced, republished, uploaded, posted, transmitted or distributed in any way, without the prior written consent of Worldline.
 *
 * Copyright © 2026 Worldline and/or its affiliates.
 *
 * All rights reserved. License grant and user rights and obligations according to the applicable license agreement.
 *
 * Please contact Worldline for questions regarding license and user rights.
 */
import {
    type GooglePayAddress,
    GooglePayAddressFormat,
    GooglePayButtonSizeMode,
    GooglePayButtonType,
    type GooglePayConfig,
    type GooglePayDisplayItem,
    GooglePayDisplayItemType,
    GooglePayError,
    GooglePayErrorReason,
    type GooglePayPaymentResult,
    type GooglePayShippingOption
} from 'onlinepayments-sdk-client-js';

export const GOOGLE_PAY_CONTAINER_ID = 'google-pay-container';

const SHIPPING_OPTIONS: GooglePayShippingOption[] = [
    { id: 'standard', label: 'Standard', description: 'Delivery in 3-5 business days' },
    { id: 'express', label: 'Express', description: 'Delivery in 1-2 business days' }
];

// Shipping costs in the smallest currency unit, like the payment context amount.
const SHIPPING_COSTS: Record<string, number> = {
    standard: 500,
    express: 1000
};

const getDisplayItems = (cartAmount: number, shippingCost?: number): GooglePayDisplayItem[] => [
    { label: 'Subtotal', type: GooglePayDisplayItemType.SUBTOTAL, amount: cartAmount },
    ...(shippingCost !== undefined
        ? [{ label: 'Shipping', type: GooglePayDisplayItemType.SHIPPING_OPTION, amount: shippingCost }]
        : [])
];

const GooglePayUtility = () => {
    // With authorizePayment the token arrives only there, so the page keeps it with onAuthorize.
    const createConfig = (
        cartAmount: number,
        onAuthorize?: (result: GooglePayPaymentResult) => void
    ): GooglePayConfig => ({
        // Replace with your PSPID, the merchant ID of the mock API (MERCHANT_ID in mock-api/.env).
        pspid: 'YourPSPID',
        merchantName: 'Demo Shop',
        button: {
            type: GooglePayButtonType.PAY,
            sizeMode: GooglePayButtonSizeMode.FILL
        },
        emailRequired: true,
        shipping: {
            phoneNumberRequired: true,
            options: SHIPPING_OPTIONS,
            defaultSelectedOptionId: 'standard'
        },
        billingAddress: {
            format: GooglePayAddressFormat.FULL,
            phoneNumberRequired: true
        },
        displayItems: getDisplayItems(cartAmount),
        totalLabel: 'Total',
        // Called when the payment sheet opens and when the customer changes the shipping address, the shipping option
        // or the card.
        updatePaymentData: async (change) => {
            const shippingCost = SHIPPING_COSTS[change.shippingOptionId ?? 'standard'] ?? 0;

            return {
                total: cartAmount + shippingCost,
                displayItems: getDisplayItems(cartAmount, shippingCost)
            };
        },
        // Called when the customer confirms the payment. Validate the order (address, amount) before accepting it.
        authorizePayment: async (result) => {
            onAuthorize?.(result);

            return { success: true };
        }
    });

    const formatAddress = (address: GooglePayAddress): string[] =>
        [
            address.name,
            address.address1,
            address.address2,
            address.address3,
            [address.postalCode, address.locality].filter(Boolean).join(' '),
            address.administrativeArea,
            address.countryCode,
            address.phoneNumber
        ].filter((line): line is string => Boolean(line));

    // Google Pay is not available for this customer or this session: the page does not show the Google Pay button.
    const isNotAvailable = (error: unknown): boolean =>
        error instanceof GooglePayError && error.reason === GooglePayErrorReason.NOT_AVAILABLE;

    return { createConfig, formatAddress, isNotAvailable };
};

export default GooglePayUtility();
