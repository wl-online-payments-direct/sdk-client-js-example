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
import * as sdk from 'onlinepayments-sdk-client-js';

import StorageService from '../services/StorageService.js';
import Pages from '../constants/pages.js';
import Loader from '../components/Loader.js';
import Logo from '../components/Logo.js';
import NumberFormatter from '../utilities/NumberFormatter.js';
import EncryptionService from '../services/EncryptionService.js';
import PaymentProductService from '@javascript-sdk-example/shared/services/PaymentProductService';
import GooglePayUtility, { GOOGLE_PAY_CONTAINER_ID } from '@javascript-sdk-example/shared/utilities/GooglePayUtility';

/**
 * A Google Pay page.
 * Renders the Google Pay button and, after the payment sheet closes, the customer details.
 *
 * @returns {{mount: ((function(HTMLElement): Promise<void>)|*)}}
 * @constructor
 */
const GooglePayPage = () => {
    /** @type sdk.OnlinePaymentSdk */
    let sdkClient;

    /** @type sdk.PaymentProduct */
    let paymentProduct;

    /** @type sdk.PaymentContextWithAmount */
    let paymentContext;

    /** @type sdk.GooglePayInstance | null */
    let googlePay = null;

    /**
     * With authorizePayment the token arrives there, not in paymentSuccess.
     *
     * @type string | undefined
     */
    let encryptedPaymentData;

    let isActive = false;

    /**
     * Returns the page HTML.
     *
     * @param {sdk.PaymentContextWithAmount} context
     * @returns {string}
     */
    const getTemplate = (context) => {
        return `
            <div class="page flex column center">
                ${Logo.render()}
                <h1 class="m-0">Pay with Google Pay</h1>
                <p class="self-start m-0"><strong>Total amount: ${NumberFormatter.formatAmount(context.amountOfMoney)} ${context.amountOfMoney.currencyCode}</strong></p>
                <a href="${Pages.Payment}" class="button link self-start">← Back to payment method selection</a>
                <div id="googlePayPanel" class="form google-pay-panel form-max-height invisible">
                    <p class="m-0">Pay with a card saved in your Google account.</p>
                    <p class="m-0">Shipping is calculated in the Google Pay window.</p>
                    <div id="${GOOGLE_PAY_CONTAINER_ID}" class="google-pay-button"></div>
                </div>
                <div id="customerDetails" class="form google-pay-panel" hidden>
                    <h2 class="m-0">Customer details</h2>
                    <dl id="customerDetailsList" class="google-pay-summary"></dl>
                    <button id="continueButton" type="button" class="button primary">Continue</button>
                </div>
                <div id="errorMessage" class="error"></div>
            </div>
        `;
    };

    /**
     * Shows an error message.
     *
     * @param {string} message
     */
    const showError = (message) => {
        const errorMessage = document.getElementById('errorMessage');

        if (errorMessage) {
            errorMessage.textContent = message;
        }
    };

    /**
     * Returns a description list value: the lines of an address, a text, or "-".
     *
     * @param {string | string[] | undefined} value
     * @returns {HTMLElement}
     */
    const createValue = (value) => {
        const dd = document.createElement('dd');
        const lines = Array.isArray(value) ? value : [value];

        if (!value || lines.length === 0) {
            dd.textContent = '-';
            return dd;
        }

        lines.forEach((line) => {
            const div = document.createElement('div');
            div.textContent = line;
            dd.appendChild(div);
        });

        return dd;
    };

    /**
     * Shows the customer details from the Google Pay result instead of the Google Pay button.
     *
     * @param {sdk.GooglePayPaymentResult} result
     */
    const showCustomerDetails = (result) => {
        const formatAddress = (address) => (address ? GooglePayUtility.formatAddress(address) : undefined);
        const rows = [
            ['Card', result.cardDescription],
            ['Total', `${NumberFormatter.formatAmount(result.total)} ${result.total.currencyCode}`],
            ['Shipping option', result.shippingOptionId],
            ['Email', result.email],
            ['Shipping address', formatAddress(result.shippingAddress)],
            ['Billing address', formatAddress(result.billingAddress)]
        ];

        const list = document.getElementById('customerDetailsList');
        list.replaceChildren();

        rows.forEach(([label, value]) => {
            const dt = document.createElement('dt');
            dt.textContent = label;
            list.append(dt, createValue(value));
        });

        document.getElementById('continueButton').onclick = () => continuePayment(result);
        document.getElementById('googlePayPanel').hidden = true;
        document.getElementById('customerDetails').hidden = false;
        showError('');
    };

    /**
     * Encrypts the Google Pay token, stores the payment request and redirects to the Finalize Payment Page.
     *
     * @param {sdk.GooglePayPaymentResult} result
     * @returns {Promise<void>}
     */
    const continuePayment = async (result) => {
        const token = result.encryptedPaymentData ?? encryptedPaymentData;

        if (!token) {
            return;
        }

        const paymentRequest = new sdk.PaymentRequest(paymentProduct);

        paymentRequest.setValue('encryptedPaymentData', token);

        if (!paymentRequest.validate().isValid) {
            showError('The Google Pay payment data is not valid.');
            return;
        }

        try {
            await EncryptionService.encrypt(sdkClient, paymentRequest);
            StorageService.setPaymentRequest(paymentRequest, result.total);
            window.location.href = Pages.Finalize;
        } catch (error) {
            showError(error.message);
        }
    };

    /**
     * Removes the Google Pay button when the customer leaves the page.
     */
    const leavePage = () => {
        isActive = false;
        googlePay?.unmount();
        googlePay = null;
    };

    /**
     * Mounts the Google Pay button.
     *
     * @returns {Promise<void>}
     */
    const mountGooglePay = async () => {
        const instance = await sdkClient
            .googlePay(paymentContext)
            .config(
                GooglePayUtility.createConfig(paymentContext.amountOfMoney.amount, (result) => {
                    encryptedPaymentData = result.encryptedPaymentData;
                })
            )
            .on('paymentSuccess', showCustomerDetails)
            .on('paymentError', (error) => showError(error.message))
            .mount(GOOGLE_PAY_CONTAINER_ID);

        if (!isActive) {
            instance.unmount();
            return;
        }

        googlePay = instance;
        document.getElementById('googlePayPanel').classList.remove('invisible');
    };

    /**
     * Initializes the page and mounts it to the mounting point.
     *
     * @param {HTMLElement} mountingPoint
     * @returns {Promise<void>}
     */
    const init = async (mountingPoint) => {
        Loader.show();

        try {
            paymentContext = StorageService.getPaymentContext();
            sdkClient = sdk.init(StorageService.getSessionData());
            paymentProduct = await PaymentProductService.getPaymentProduct(
                sdkClient,
                Number(StorageService.getPaymentProductId()),
                paymentContext
            );

            if (!paymentProduct) {
                window.location.href = Pages.Payment;
                return;
            }

            mountingPoint.innerHTML = getTemplate(paymentContext);
            isActive = true;
            window.addEventListener('hashchange', leavePage, { once: true });
            await mountGooglePay().catch((error) =>
                showError(GooglePayUtility.isNotAvailable(error) ? 'Google Pay is not available.' : error.message)
            );
        } finally {
            Loader.hide();
        }
    };

    /**
     * Mounts the page to the mounting point.
     *
     * @param {HTMLElement} mountingPoint
     * @returns {Promise<void>}
     */
    const mount = (mountingPoint) => {
        if (!StorageService.getSessionData()) {
            window.location = Pages.Home;
        } else if (!StorageService.getPaymentProductId() || !StorageService.getPaymentContext()) {
            window.location = Pages.Payment;
        } else {
            return init(mountingPoint);
        }
    };

    return { mount };
};

export default GooglePayPage();
