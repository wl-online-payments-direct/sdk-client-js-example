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
// noinspection ES6UnusedImports
import * as sdk from 'onlinepayments-sdk-client-js';

import Logo from '../components/Logo.js';
import StorageService from '../services/StorageService.js';
import Pages from '../constants/pages.js';
import FormField from '../components/FormField.js';
import Loader from '../components/Loader.js';
import NumberFormatter from '../utilities/NumberFormatter.js';
import PaymentRequestUtility from '../utilities/PaymentRequestUtility.js';
import PaymentProductService from '@javascript-sdk-example/shared/services/PaymentProductService';

const ACCOUNT_ON_FILE_FIELDS = ['expiryDate', 'cardholderName'];

/**
 * The "account on file" page.
 * Renders a page for entering cvv with prefilled values from a selected account on file.
 *
 * @returns {{mount: ((function(HTMLElement): Promise<void>)|*)}}
 * @constructor
 */
const AccountOnFilePage = () => {
    /** @type sdk.PaymentProduct */
    let paymentProduct;

    /** @type HTMLFormElement */
    let form;

    /** @type sdk.OnlinePaymentSdk */
    let sdkClient;

    let accountOnFile;

    /** @type string[] */
    let writableFields = [];

    /**
     * Checks whether the selected payment product has the given field.
     *
     * @param {string} id
     * @returns {boolean}
     */
    const hasField = (id) => !!paymentProduct?.fields.find((field) => field.id === id);

    /**
     * Applies the payment product mask of the given field to a value.
     *
     * @param {string} key
     * @param {string} [value]
     * @returns {string}
     */
    const getMaskedValue = (key, value) => {
        const paymentRequest = PaymentRequestUtility.get(paymentProduct, key, value);

        return paymentRequest?.getField(key).getMaskedValue() ?? value ?? '';
    };

    /**
     * Returns the page HTML.
     *
     * @param {sdk.PaymentContextWithAmount} paymentDetails
     * @returns {string}
     */
    const getTemplate = (paymentDetails) => {
        return `
            <div class="page flex column center">
                ${Logo.render()}
                <h1 class="m-0">Pay with a credit card</h1>
                <p class="self-start m-0"><strong>Total amount: ${NumberFormatter.formatAmount(paymentDetails.amountOfMoney)} ${paymentDetails.amountOfMoney.currencyCode}</strong></p>
                <p class="self-start m-0">Selected card type: ${paymentProduct?.label}</p>
                <a href="${Pages.Payment}" class="button link self-start">← Back to payment method selection</a>
                <form class="form" id="creditCardForm">
                    ${FormField.getInputField('Card number', 'cardNumber', 'text', true, {}, accountOnFile.label ?? '', true)}
                    <div class="flex row">
                        ${FormField.getInputField('Expiry date', 'expiryDate', 'text', true, {}, getMaskedValue('expiryDate', accountOnFile.getValue('expiryDate')), !writableFields.includes('expiryDate'))}
                        ${hasField('cvv') ? FormField.getInputField('Security code', 'cvv', 'number', true, { step: 1 }) : ''}
                    </div>
                    ${FormField.getInputField('Cardholder name', 'cardholderName', 'text', true, {}, accountOnFile.getValue('cardholderName') ?? '', !writableFields.includes('cardholderName'))}
                    <div id="networks"></div>
                    <button class="button primary" type="submit">Pay now</button>
                </form>
                <div id="error" class="error"></div>
            </div>
        `;
    };

    /**
     * Initializes the form validators for CVV and the writable account on file fields
     * Uses the PaymentRequest object from the SDK to format (mask)
     */
    const setValidatorsAndFormatters = () => {
        ['cvv', ...writableFields].forEach((key) => {
            // add formatting on input
            form.elements[key]?.addEventListener('input', (e) => {
                e.target.value = getMaskedValue(key, e.target.value);
            });

            // add validation on change
            form.elements[key]?.addEventListener('change', (e) => {
                const paymentRequest = PaymentRequestUtility.get(paymentProduct, key, e.target.value);
                if (!paymentRequest.getField(key).validate().isValid) {
                    e.target.classList.add('error');
                } else {
                    e.target.classList.remove('error');
                }
            });
        });
    };

    /**
     * Validates the payment data and stores data if valid.
     * Redirects to the Finalize page.
     *
     * @param {SubmitEvent} e
     */
    const processPayment = (e) => {
        e.preventDefault();
        e.stopPropagation();

        const errorPlaceholder = document.getElementById('error');
        const cvv = form.elements['cvv']?.value ?? '';
        const paymentRequest = PaymentRequestUtility.get(paymentProduct);
        paymentRequest.setAccountOnFile(accountOnFile);

        if (hasField('cvv')) {
            paymentRequest.setValue('cvv', cvv);
        }

        writableFields
            .filter((field) => form.elements[field].value !== getMaskedValue(field, accountOnFile.getValue(field)))
            .forEach((field) => paymentRequest.setValue(field, form.elements[field].value));

        const validationResult = paymentRequest.validate();
        if (!validationResult.isValid) {
            errorPlaceholder.innerText =
                'Errors: ' +
                validationResult.errors
                    .map((error) => `${error.paymentProductFieldId}: ${error.errorMessage}`)
                    .join(', ');
            return;
        }

        errorPlaceholder.innerText = '';

        StorageService.setPaymentRequest(paymentRequest);
        StorageService.setCardPaymentSpecificData({
            token: accountOnFile.id,
            cvv,
            paymentProductId: paymentProduct.id
        });

        window.location.href = Pages.Finalize;
    };

    /**
     * Initializes the page and mounts it to the mounting point.
     *
     * @param {HTMLElement} mountingPoint
     * @returns {Promise<void>}
     */
    const init = async (mountingPoint) => {
        Loader.show();

        sdkClient = sdk.init(StorageService.getSessionData());
        const context = StorageService.getPaymentContext();

        paymentProduct = await PaymentProductService.getPaymentProduct(
            sdkClient,
            StorageService.getPaymentProductId(),
            context
        ).catch((error) => console.error(error));

        if (!paymentProduct) {
            window.location = Pages.Payment;
        }

        accountOnFile = paymentProduct.accountsOnFile.find((aof) => aof.id === StorageService.getAccountOnFileId());
        writableFields = ACCOUNT_ON_FILE_FIELDS.filter((field) => hasField(field) && accountOnFile?.isWritable(field));

        mountingPoint.innerHTML = getTemplate(context);
        form = document.getElementById('creditCardForm');
        form.addEventListener('submit', processPayment);

        setValidatorsAndFormatters();
        Loader.hide();
    };

    /**
     * Mounts the page to the mounting point.
     *
     * @param {HTMLElement} mountingPoint
     * @returns {Promise<void>}
     */
    const mount = (mountingPoint) => {
        if (!StorageService.getSessionData() || !StorageService.getPaymentContext()) {
            window.location = Pages.Home;
        } else if (!StorageService.getPaymentProductId() || !StorageService.getAccountOnFileId()) {
            window.location = Pages.Payment;
        } else {
            return init(mountingPoint);
        }
    };

    return { mount };
};

export default AccountOnFilePage();
