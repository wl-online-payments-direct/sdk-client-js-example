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
import { useEffect, useRef, useState } from 'react';
import { useLoader } from '../../components/Loader/Loader.tsx';
import { Link, useNavigate } from 'react-router-dom';
import StorageService from '@shared/services/StorageService';
import {
    type GooglePayAddress,
    type GooglePayPaymentResult,
    init,
    type OnlinePaymentSdk,
    type PaymentContextWithAmount,
    PaymentProduct,
    PaymentRequest,
    type SdkError
} from 'onlinepayments-sdk-client-js';
import NumberFormatter from '@shared/utilities/NumberFormatter';
import EncryptionService from '@shared/services/EncryptionService';
import GooglePayUtility, { GOOGLE_PAY_CONTAINER_ID } from '@shared/utilities/GooglePayUtility';
import translations from '../../translations/translations.ts';
import Logo from '../../components/Logo/Logo.tsx';
import PaymentProductService from '@shared/services/PaymentProductService.ts';

const AddressLines = ({ address }: { address?: GooglePayAddress }) =>
    address ? GooglePayUtility.formatAddress(address).map((line, index) => <div key={index}>{line}</div>) : '-';

const GooglePayPage = () => {
    const { show, hide } = useLoader();
    const sdk = useRef<OnlinePaymentSdk>(null);
    // With authorizePayment the token arrives there, not in paymentSuccess.
    const encryptedPaymentData = useRef<string>(undefined);
    const navigate = useNavigate();

    const [paymentContext, setPaymentContext] = useState<PaymentContextWithAmount>();
    const [paymentProduct, setPaymentProduct] = useState<PaymentProduct>();
    const [paymentResult, setPaymentResult] = useState<GooglePayPaymentResult>();
    const [isMounted, setIsMounted] = useState(false);
    const [errorMessage, setErrorMessage] = useState('');

    useEffect(() => {
        const sessionData = StorageService.getSessionData();
        const context = StorageService.getPaymentContext();
        const paymentProductId = StorageService.getPaymentProductId();

        if (!sessionData || !context) {
            navigate('/');
            return;
        }

        if (!paymentProductId) {
            navigate('/payment');
            return;
        }

        // StrictMode runs the effect twice in development: a component mounted after cleanup is removed again.
        let isActive = true;
        let unmount: (() => void) | undefined;

        const initData = async () => {
            show();

            try {
                setPaymentContext(context);
                sdk.current = init(sessionData);

                const product = await PaymentProductService.getPaymentProduct(
                    sdk.current,
                    Number(paymentProductId),
                    context
                );

                if (!product) {
                    navigate('/payment');
                    return;
                }

                setPaymentProduct(product);

                const googlePay = await sdk.current
                    .googlePay(context)
                    .config(
                        GooglePayUtility.createConfig(context.amountOfMoney.amount, (result) => {
                            encryptedPaymentData.current = result.encryptedPaymentData;
                        })
                    )
                    .on('paymentSuccess', (result) => {
                        setErrorMessage('');
                        setPaymentResult(result);
                    })
                    .on('paymentError', (error) => setErrorMessage(error.message))
                    .mount(GOOGLE_PAY_CONTAINER_ID);

                if (!isActive) {
                    googlePay.unmount();
                    return;
                }

                unmount = () => googlePay.unmount();
                setIsMounted(true);
            } finally {
                hide();
            }
        };

        initData().catch((error: SdkError) =>
            setErrorMessage(
                GooglePayUtility.isNotAvailable(error) ? translations.google_pay_not_available : error.message
            )
        );

        return () => {
            isActive = false;
            unmount?.();
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const continuePayment = async () => {
        const token = paymentResult?.encryptedPaymentData ?? encryptedPaymentData.current;

        if (!sdk.current || !paymentProduct || !paymentResult || !token) {
            return;
        }

        const paymentRequest = new PaymentRequest(paymentProduct);

        paymentRequest.setValue('encryptedPaymentData', token);

        if (!paymentRequest.validate().isValid) {
            setErrorMessage(translations.google_pay_data_not_valid);
            return;
        }

        try {
            await EncryptionService.encrypt(sdk.current, paymentRequest);
            StorageService.setPaymentRequest(paymentRequest, paymentResult.total);
            navigate('/payment/finalize');
        } catch (error) {
            setErrorMessage((error as SdkError).message);
        }
    };

    const currencyCode = paymentContext?.amountOfMoney.currencyCode;
    const formatAmount = (amount: number) => NumberFormatter.formatAmount(currencyCode ?? 'EUR', amount);

    return (
        <div className='page flex column center'>
            <Logo />
            <h1 className='m-0'>{translations.pay_with_google_pay}</h1>
            <p className='self-start m-0'>
                <strong>
                    {translations.total_amount} {paymentContext && formatAmount(paymentContext.amountOfMoney.amount)}{' '}
                    {currencyCode}
                </strong>
            </p>
            <Link to='/payment/' className='button link self-start'>
                {translations.back_to_payment_method_selection}
            </Link>
            <div
                className={`form google-pay-panel form-max-height ${isMounted ? '' : 'invisible'}`}
                hidden={!!paymentResult}
            >
                <p className='m-0'>{translations.google_pay_description}</p>
                <p className='m-0'>{translations.google_pay_shipping_info}</p>
                <div className='google-pay-button' id={GOOGLE_PAY_CONTAINER_ID}></div>
            </div>
            {paymentResult && (
                <div className='form google-pay-panel'>
                    <h2 className='m-0'>{translations.customer_details}</h2>
                    <dl className='google-pay-summary'>
                        <dt>{translations.card}</dt>
                        <dd>{paymentResult.cardDescription ?? '-'}</dd>
                        <dt>{translations.total}</dt>
                        <dd>
                            {formatAmount(paymentResult.total.amount)} {currencyCode}
                        </dd>
                        <dt>{translations.shipping_option}</dt>
                        <dd>{paymentResult.shippingOptionId ?? '-'}</dd>
                        <dt>{translations.email}</dt>
                        <dd>{paymentResult.email ?? '-'}</dd>
                        <dt>{translations.shipping_address}</dt>
                        <dd>
                            <AddressLines address={paymentResult.shippingAddress} />
                        </dd>
                        <dt>{translations.billing_address}</dt>
                        <dd>
                            <AddressLines address={paymentResult.billingAddress} />
                        </dd>
                    </dl>
                    <button type='button' className='button primary' onClick={continuePayment}>
                        {translations.continue}
                    </button>
                </div>
            )}
            {errorMessage && (
                <div id='errorMessage' className='error'>
                    {errorMessage}
                </div>
            )}
        </div>
    );
};

export default GooglePayPage;
